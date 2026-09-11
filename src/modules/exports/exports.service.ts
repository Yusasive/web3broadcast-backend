import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { assertOwner, requireActive } from "../../common/utils";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import * as ExcelJS from "exceljs";
import { PrismaService } from "../../prisma/prisma.service";
import { EXPORT_QUEUE } from "../../common/queue/queue.constants";

export type ExportFormat = "pdf" | "xlsx";
export type ExportType =
  | "job_applicants"
  | "ambassador_applicants"
  | "admin_users";

export interface ExportJobData {
  type: ExportType;
  entityId?: string;
  requestedBy: string;
}

@Injectable()
export class ExportsService {
  private readonly logger = new Logger(ExportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(EXPORT_QUEUE) private readonly exportQueue: Queue,
  ) {}

  // ── Job Applicant Export ──────────────────────────────────────────
  async exportJobApplicants(
    jobId: string,
    userId: string,
    userRole: string,
    format: ExportFormat,
  ) {
    const job = requireActive(
      await this.prisma.jobPost.findUnique({ where: { id: jobId } }),
      "Job",
    );
    assertOwner(job.ownerId, userId, userRole);

    const count = await this.prisma.jobApplication.count({ where: { jobId } });

    if (count >= 500) {
      // Async: queue and return 202
      const bullJob = await this.exportQueue.add("export", {
        type: "job_applicants",
        entityId: jobId,
        requestedBy: userId,
      } as ExportJobData);
      return {
        status: "queued",
        jobId: bullJob.id,
        message: "Large export queued. Poll /api/v1/exports/:jobId/status.",
      };
    }

    // Sync: generate inline
    const applications = await this.prisma.jobApplication.findMany({
      where: { jobId },
      include: { applicant: { include: { profile: true } } },
      orderBy: { createdAt: "desc" },
    });

    if (format === "xlsx") {
      return this.buildJobApplicantsXlsx(job.title, applications);
    }
    return this.buildJobApplicantsPdfHtml(job.title, applications);
  }

  // ── Ambassador Applicant Export ──────────────────────────────────
  async exportAmbassadorApplicants(
    programId: string,
    userId: string,
    userRole: string,
    format: ExportFormat,
  ) {
    const program = requireActive(
      await this.prisma.ambassadorProgram.findUnique({
        where: { id: programId },
      }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);

    const count = await this.prisma.ambassadorApplication.count({
      where: { programId },
    });

    if (count >= 500) {
      const bullJob = await this.exportQueue.add("export", {
        type: "ambassador_applicants",
        entityId: programId,
        requestedBy: userId,
      } as ExportJobData);
      return {
        status: "queued",
        jobId: bullJob.id,
        message: "Large export queued. Poll /api/v1/exports/:jobId/status.",
      };
    }

    const applications = await this.prisma.ambassadorApplication.findMany({
      where: { programId },
      include: { applicant: { include: { profile: true } } },
      orderBy: { createdAt: "desc" },
    });

    if (format === "xlsx") {
      return this.buildAmbassadorApplicantsXlsx(program.title, applications);
    }
    return this.buildAmbassadorApplicantsPdfHtml(program.title, applications);
  }

  // ── Admin: User Export ───────────────────────────────────────────
  async exportUsers(userId: string, format: ExportFormat) {
    const count = await this.prisma.user.count({ where: { deletedAt: null } });

    if (count >= 500) {
      const bullJob = await this.exportQueue.add("export", {
        type: "admin_users",
        requestedBy: userId,
      } as ExportJobData);
      return {
        status: "queued",
        jobId: bullJob.id,
        message: "Large export queued. Poll /api/v1/exports/:jobId/status.",
      };
    }

    const users = await this.prisma.user.findMany({
      where: { deletedAt: null },
      include: { profile: true },
      orderBy: { createdAt: "desc" },
    });

    if (format === "xlsx") {
      return this.buildUsersXlsx(users);
    }
    return this.buildUsersPdfHtml(users);
  }

  // ── Poll async job status ────────────────────────────────────────
  async getExportJobStatus(jobId: string) {
    const job = await this.exportQueue.getJob(jobId);
    if (!job) throw new NotFoundException("Export job not found");

    const state = await job.getState();
    return {
      jobId,
      status: state,
      progress: job.progress,
      returnValue: state === "completed" ? job.returnvalue : undefined,
      failedReason: state === "failed" ? job.failedReason : undefined,
    };
  }

  // ── XLSX Builders ────────────────────────────────────────────────
  async buildJobApplicantsXlsx(
    jobTitle: string,
    applications: any[],
  ): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Web3Broadcast";
    const ws = wb.addWorksheet("Applicants");

    ws.columns = [
      { header: "#", key: "num", width: 6 },
      { header: "Name", key: "name", width: 28 },
      { header: "Email", key: "email", width: 32 },
      { header: "Status", key: "status", width: 14 },
      { header: "Cover Letter", key: "coverLetter", width: 50 },
      { header: "Applied At", key: "appliedAt", width: 20 },
    ];

    // Style header row
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF6366F1" },
    };

    applications.forEach((app, i) => {
      ws.addRow({
        num: i + 1,
        name: app.applicant?.profile?.fullName || app.applicant?.email || "—",
        email: app.applicant?.email || "—",
        status: app.status || "PENDING",
        coverLetter: app.coverLetter || "—",
        appliedAt: app.createdAt?.toISOString().slice(0, 10) || "—",
      });
    });

    // Title row above header
    ws.spliceRows(1, 0, [`Job Applicants: ${jobTitle}`]);
    ws.getRow(1).font = { bold: true, size: 14 };
    ws.mergeCells(1, 1, 1, 6);

    return wb.xlsx.writeBuffer() as unknown as Promise<Buffer>;
  }

  async buildAmbassadorApplicantsXlsx(
    programTitle: string,
    applications: any[],
  ): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Web3Broadcast";
    const ws = wb.addWorksheet("Applicants");

    ws.columns = [
      { header: "#", key: "num", width: 6 },
      { header: "Name", key: "name", width: 28 },
      { header: "Email", key: "email", width: 32 },
      { header: "Status", key: "status", width: 14 },
      { header: "Applied At", key: "appliedAt", width: 20 },
    ];

    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF8B5CF6" },
    };

    applications.forEach((app, i) => {
      ws.addRow({
        num: i + 1,
        name: app.applicant?.profile?.fullName || app.applicant?.email || "—",
        email: app.applicant?.email || "—",
        status: app.status || "PENDING",
        appliedAt: app.createdAt?.toISOString().slice(0, 10) || "—",
      });
    });

    ws.spliceRows(1, 0, [`Ambassador Applicants: ${programTitle}`]);
    ws.getRow(1).font = { bold: true, size: 14 };
    ws.mergeCells(1, 1, 1, 5);

    return wb.xlsx.writeBuffer() as unknown as Promise<Buffer>;
  }

  async buildUsersXlsx(users: any[]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Web3Broadcast";
    const ws = wb.addWorksheet("Users");

    ws.columns = [
      { header: "#", key: "num", width: 6 },
      { header: "Email", key: "email", width: 32 },
      { header: "Role", key: "role", width: 18 },
      { header: "Status", key: "status", width: 14 },
      { header: "Verified", key: "verified", width: 10 },
      { header: "Joined", key: "joined", width: 20 },
    ];

    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF6366F1" },
    };

    users.forEach((u, i) => {
      ws.addRow({
        num: i + 1,
        email: u.email,
        role: u.role,
        status: u.status,
        verified: u.emailVerified ? "Yes" : "No",
        joined: u.createdAt?.toISOString().slice(0, 10) || "—",
      });
    });

    ws.spliceRows(1, 0, ["Web3Broadcast — User Export"]);
    ws.getRow(1).font = { bold: true, size: 14 };
    ws.mergeCells(1, 1, 1, 6);

    return wb.xlsx.writeBuffer() as unknown as Promise<Buffer>;
  }

  // ── PDF HTML Builders (for Puppeteer) ───────────────────────────
  buildJobApplicantsPdfHtml(jobTitle: string, applications: any[]): string {
    const rows = applications
      .map(
        (app, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${this.escapeHtml(app.applicant?.profile?.fullName || "—")}</td>
            <td>${this.escapeHtml(app.applicant?.email || "—")}</td>
            <td><span class="badge ${this.escapeHtml((app.status || "PENDING").toLowerCase())}">${this.escapeHtml(app.status || "PENDING")}</span></td>
            <td>${app.createdAt?.toISOString().slice(0, 10) || "—"}</td>
          </tr>`,
      )
      .join("");

    return this.wrapPdfHtml(
      `Job Applicants — ${this.escapeHtml(jobTitle)}`,
      `
          <table>
            <thead><tr><th>#</th><th>Name</th><th>Email</th><th>Status</th><th>Applied</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        `,
    );
  }

  buildAmbassadorApplicantsPdfHtml(
    programTitle: string,
    applications: any[],
  ): string {
    const rows = applications
      .map(
        (app, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${this.escapeHtml(app.applicant?.profile?.fullName || "—")}</td>
            <td>${this.escapeHtml(app.applicant?.email || "—")}</td>
            <td><span class="badge ${this.escapeHtml((app.status || "PENDING").toLowerCase())}">${this.escapeHtml(app.status || "PENDING")}</span></td>
            <td>${app.createdAt?.toISOString().slice(0, 10) || "—"}</td>
          </tr>`,
      )
      .join("");

    return this.wrapPdfHtml(
      `Ambassador Applicants — ${this.escapeHtml(programTitle)}`,
      `
          <table>
            <thead><tr><th>#</th><th>Name</th><th>Email</th><th>Status</th><th>Applied</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        `,
    );
  }

  buildUsersPdfHtml(users: any[]): string {
    const rows = users
      .map(
        (u, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${this.escapeHtml(u.email || "—")}</td>
            <td>${this.escapeHtml(u.role || "—")}</td>
            <td><span class="badge ${this.escapeHtml((u.status || "").toLowerCase())}">${this.escapeHtml(u.status || "—")}</span></td>
            <td>${u.createdAt?.toISOString().slice(0, 10) || "—"}</td>
          </tr>`,
      )
      .join("");

    return this.wrapPdfHtml(
      "Web3Broadcast — User Export",
      `
          <table>
            <thead><tr><th>#</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        `,
    );
  }

  // ── My Activities Export (individual dashboard) ──────────────────
  async buildMyActivitiesXlsx(activities: any[]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Web3Broadcast";
    const ws = wb.addWorksheet("Activities");

    ws.columns = [
      { header: "#", key: "num", width: 6 },
      { header: "Program / Project", key: "title", width: 40 },
      { header: "Category", key: "category", width: 20 },
      { header: "Status", key: "status", width: 16 },
      { header: "Date", key: "date", width: 20 },
    ];

    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF6366F1" },
    };

    activities.forEach((a, i) => {
      ws.addRow({
        num: i + 1,
        title: a.title || "—",
        category: a.type || "—",
        status: a.status || "—",
        date: a.createdAt
          ? new Date(a.createdAt).toISOString().slice(0, 10)
          : "—",
      });
    });

    ws.spliceRows(1, 0, ["My Activities"]);
    ws.getRow(1).font = { bold: true, size: 14 };
    ws.mergeCells(1, 1, 1, 5);

    return wb.xlsx.writeBuffer() as unknown as Promise<Buffer>;
  }

  buildMyActivitiesPdfHtml(activities: any[]): string {
    const rows = activities
      .map(
        (a, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${this.escapeHtml(a.title || "—")}</td>
            <td>${this.escapeHtml(a.type || "—")}</td>
            <td><span class="badge ${this.escapeHtml((a.status || "").toLowerCase())}">${this.escapeHtml(a.status || "—")}</span></td>
            <td>${a.createdAt ? new Date(a.createdAt).toISOString().slice(0, 10) : "—"}</td>
          </tr>`,
      )
      .join("");

    return this.wrapPdfHtml(
      "My Activities",
      `
          <table>
            <thead><tr><th>#</th><th>Program / Project</th><th>Category</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        `,
    );
  }

  private escapeHtml(str: string): string {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  private wrapPdfHtml(title: string, content: string): string {
    return `<!DOCTYPE html><html>
<head><meta charset="UTF-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Roboto, sans-serif; font-size: 11px; color: #1e293b; background: #fff; padding: 32px; }
  h1 { font-size: 18px; font-weight: 700; color: #6366f1; margin-bottom: 6px; }
  .meta { font-size: 10px; color: #64748b; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #6366f1; color: #fff; text-align: left; padding: 8px 10px; font-size: 10px; font-weight: 600; }
  td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; }
  tr:nth-child(even) td { background: #f8fafc; }
  .badge { padding: 2px 8px; border-radius: 999px; font-size: 9px; font-weight: 600; text-transform: uppercase; }
  .badge.pending { background: #fef9c3; color: #854d0e; }
  .badge.selected { background: #dcfce7; color: #166534; }
  .badge.rejected { background: #fee2e2; color: #991b1b; }
  .badge.active { background: #dcfce7; color: #166534; }
  .badge.frozen { background: #dbeafe; color: #1e40af; }
  footer { margin-top: 24px; font-size: 9px; color: #94a3b8; text-align: right; }
</style></head>
<body>
  <h1>${title}</h1>
  <p class="meta">Generated by Web3Broadcast on ${new Date().toISOString().slice(0, 10)}</p>
  ${content}
  <footer>© ${new Date().getFullYear()} Web3Broadcast — Confidential</footer>
</body></html>`;
  }
}
