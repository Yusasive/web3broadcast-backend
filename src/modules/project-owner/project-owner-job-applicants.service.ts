import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { EmailService } from "../email/email.service";
import {
  EmailApplicantsDto,
  JobApplicantsQueryDto,
} from "./dto/project-owner.dto";

const STAGE_LABEL: Record<string, string> = {
  APPLIED: "New",
  SCREENING: "In Review",
  INTERVIEW: "Interview",
  OFFER: "Offer Sent",
  DECISION: "Decision",
  REJECTED: "Rejected",
};

@Injectable()
export class ProjectOwnerJobApplicantsService {
  constructor(
    private prisma: PrismaService,
    private emailService: EmailService,
  ) {}

  private buildWhere(
    userId: string,
    filters: { search?: string; jobId?: string; stage?: string },
  ) {
    const where: any = {
      job: { ownerId: userId, deletedAt: null },
      withdrawnAt: null,
    };
    if (filters.jobId) where.jobId = filters.jobId;
    if (filters.stage) where.currentStage = filters.stage;
    if (filters.search) {
      where.OR = [
        {
          applicant: {
            profile: {
              firstName: { contains: filters.search, mode: "insensitive" },
            },
          },
        },
        {
          applicant: {
            profile: {
              lastName: { contains: filters.search, mode: "insensitive" },
            },
          },
        },
        {
          applicant: {
            profile: {
              username: { contains: filters.search, mode: "insensitive" },
            },
          },
        },
        {
          applicant: {
            email: { contains: filters.search, mode: "insensitive" },
          },
        },
        { job: { title: { contains: filters.search, mode: "insensitive" } } },
      ];
    }
    return where;
  }

  async getOverview(userId: string) {
    const baseWhere = { job: { ownerId: userId, deletedAt: null } };

    const [all, applied, screening, interview, offer, rejected, roles] =
      await Promise.all([
        this.prisma.jobApplication.count({
          where: { ...baseWhere, withdrawnAt: null },
        }),
        this.prisma.jobApplication.count({
          where: { ...baseWhere, withdrawnAt: null, currentStage: "APPLIED" },
        }),
        this.prisma.jobApplication.count({
          where: {
            ...baseWhere,
            withdrawnAt: null,
            currentStage: "SCREENING",
          },
        }),
        this.prisma.jobApplication.count({
          where: {
            ...baseWhere,
            withdrawnAt: null,
            currentStage: "INTERVIEW",
          },
        }),
        this.prisma.jobApplication.count({
          where: { ...baseWhere, withdrawnAt: null, currentStage: "OFFER" },
        }),
        this.prisma.jobApplication.count({
          where: { ...baseWhere, withdrawnAt: null, currentStage: "REJECTED" },
        }),
        this.prisma.jobPost.findMany({
          where: { ownerId: userId, deletedAt: null },
          select: {
            id: true,
            title: true,
            _count: {
              select: { applications: { where: { withdrawnAt: null } } },
            },
          },
        }),
      ]);

    const jobs = roles
      .map((j) => ({ id: j.id, title: j.title, count: j._count.applications }))
      .filter((j) => j.count > 0)
      .sort((a, b) => b.count - a.count);

    const decision = await this.prisma.jobApplication.count({
      where: { ...baseWhere, withdrawnAt: null, currentStage: "DECISION" },
    });

    // Tabs: the four busiest roles, with everything else grouped as "Other".
    const top = jobs.slice(0, 4);
    const otherCount = jobs.slice(4).reduce((n, j) => n + j.count, 0);
    const tabs = [
      { id: null, title: "All Jobs", count: all },
      ...top,
      ...(otherCount
        ? [
            {
              id: null,
              title: "Other",
              count: otherCount,
              otherJobIds: jobs.slice(4).map((j) => j.id),
            },
          ]
        : []),
    ];

    return {
      stats: {
        all,
        new: applied,
        inReview: screening,
        interviewing: interview,
        // Offer extended covers the Offer and Decision stages.
        offerExtended: offer + decision,
        rejected,
      },
      totalRoles: jobs.length,
      jobs,
      tabs,
    };
  }

  async listApplicants(userId: string, query: JobApplicantsQueryDto) {
    const {
      search,
      jobId,
      stage,
      sort = "applied",
      order = "desc",
      page = 1,
      limit = 20,
    } = query;
    const where = this.buildWhere(userId, { search, jobId, stage });
    const dir = order === "asc" ? "asc" : "desc";
    const orderBy: any =
      sort === "applicant"
        ? [
            { applicant: { profile: { firstName: dir } } },
            { createdAt: "desc" },
          ]
        : sort === "role"
          ? [{ job: { title: dir } }, { createdAt: "desc" }]
          : sort === "stage"
            ? [{ currentStage: dir }, { createdAt: "desc" }]
            : sort === "matchScore"
              ? [
                  { matchScore: { sort: dir, nulls: "last" } },
                  { createdAt: "desc" },
                ]
              : [{ createdAt: dir }];

    const [items, total] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where,
        include: {
          job: { select: { id: true, title: true, slug: true } },
          applicant: {
            select: {
              id: true,
              email: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  username: true,
                  avatarKey: true,
                  location: true,
                },
              },
            },
          },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.jobApplication.count({ where }),
    ]);

    return {
      data: items.map((a) => this._formatRow(a)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async exportCsv(userId: string, query: JobApplicantsQueryDto) {
    const where = this.buildWhere(userId, {
      search: query.search,
      jobId: query.jobId,
      stage: query.stage,
    });

    const items = await this.prisma.jobApplication.findMany({
      where,
      include: {
        job: { select: { title: true } },
        applicant: {
          select: {
            email: true,
            profile: {
              select: {
                firstName: true,
                lastName: true,
                username: true,
                location: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const header = [
      "Name",
      "Email",
      "Role Applied",
      "Stage",
      "Match Score",
      "Applied",
      "Location",
    ];
    const rows = items.map((a) => {
      const p = a.applicant.profile;
      const name =
        `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
        p?.username ||
        "";
      return [
        name,
        a.applicant.email,
        a.job.title,
        a.currentStage,
        a.matchScore != null ? String(a.matchScore) : "",
        a.createdAt.toISOString().slice(0, 10),
        p?.location ?? "",
      ];
    });

    return [header, ...rows]
      .map((row) => row.map((cell) => this._csvEscape(cell)).join(","))
      .join("\n");
  }

  async emailApplicants(userId: string, dto: EmailApplicantsDto) {
    const where = dto.applicationIds?.length
      ? {
          id: { in: dto.applicationIds },
          job: { ownerId: userId, deletedAt: null },
        }
      : this.buildWhere(userId, {
          search: dto.search,
          jobId: dto.jobId,
          stage: dto.stage,
        });

    const items = await this.prisma.jobApplication.findMany({
      where,
      include: {
        applicant: {
          select: {
            email: true,
            profile: { select: { firstName: true, username: true } },
          },
        },
      },
    });

    if (items.length === 0) {
      throw new BadRequestException("No matching applicants to email");
    }

    await Promise.all(
      items.map((a) =>
        this.emailService.sendNotificationEmail(
          a.applicant.email,
          a.applicant.profile?.firstName ??
            a.applicant.profile?.username ??
            "there",
          dto.subject,
          dto.message,
        ),
      ),
    );

    return { sent: items.length };
  }

  private _csvEscape(value: string): string {
    if (/[",\n]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }

  private _formatRow(a: any) {
    const p = a.applicant.profile;
    return {
      id: a.id,
      applicant: {
        id: a.applicant.id,
        name:
          `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
          p?.username ||
          null,
        username: p?.username ?? null,
        email: a.applicant.email,
        avatarKey: p?.avatarKey ?? null,
        location: p?.location ?? null,
      },
      job: { id: a.job.id, title: a.job.title, slug: a.job.slug },
      stage: a.currentStage,
      stageLabel: STAGE_LABEL[a.currentStage] ?? a.currentStage,
      matchScore: a.matchScore,
      appliedAt: a.createdAt,
      interviewDate: a.interviewDate,
      checkedIn: !!a.interviewCheckedIn,
    };
  }
}
