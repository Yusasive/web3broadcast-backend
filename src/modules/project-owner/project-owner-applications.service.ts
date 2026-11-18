import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { ProjectOwnerAmbassadorApplicantsService } from "./project-owner-ambassador-applicants.service";
import {
  ApplicationsQueryDto,
  SetInterviewDto,
  UpdateAmbassadorApplicationStatusDto,
  UpdateJobApplicationStageDto,
} from "./dto/project-owner.dto";

@Injectable()
export class ProjectOwnerApplicationsService {
  constructor(
    private prisma: PrismaService,
    private ambassadorApplicants: ProjectOwnerAmbassadorApplicantsService,
  ) {}

  async listApplications(userId: string, query: ApplicationsQueryDto) {
    const { search, type, statusGroup, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const fetchJobs = !type || type === "JOB";
    const fetchAmbassador = !type || type === "AMBASSADOR";

    // ── Job application filter conditions ──
    const jobConditions: any[] = [
      { job: { ownerId: userId, deletedAt: null } },
    ];

    if (statusGroup === "active") {
      jobConditions.push({ status: { notIn: ["rejected"] } });
      jobConditions.push({ withdrawnAt: null });
      jobConditions.push({ currentStage: { notIn: ["DECISION"] } });
    } else if (statusGroup === "completed") {
      jobConditions.push({ currentStage: "DECISION" });
      jobConditions.push({ withdrawnAt: null });
    } else if (statusGroup === "rejected") {
      jobConditions.push({
        OR: [{ status: "rejected" }, { withdrawnAt: { not: null } }],
      });
    }

    if (search) {
      jobConditions.push({
        OR: [
          {
            applicant: {
              profile: {
                firstName: { contains: search, mode: "insensitive" },
              },
            },
          },
          {
            applicant: {
              profile: {
                lastName: { contains: search, mode: "insensitive" },
              },
            },
          },
          {
            applicant: {
              profile: {
                username: { contains: search, mode: "insensitive" },
              },
            },
          },
          { job: { title: { contains: search, mode: "insensitive" } } },
        ],
      });
    }

    // ── Ambassador application filter conditions ──
    const ambassadorConditions: any[] = [
      { program: { ownerId: userId, deletedAt: null } },
    ];

    if (statusGroup === "active") {
      ambassadorConditions.push({ status: { notIn: ["rejected"] } });
      ambassadorConditions.push({ withdrawnAt: null });
    } else if (statusGroup === "completed") {
      ambassadorConditions.push({ status: "accepted" });
      ambassadorConditions.push({ withdrawnAt: null });
    } else if (statusGroup === "rejected") {
      ambassadorConditions.push({
        OR: [{ status: "rejected" }, { withdrawnAt: { not: null } }],
      });
    }

    if (search) {
      ambassadorConditions.push({
        OR: [
          {
            applicant: {
              profile: {
                firstName: { contains: search, mode: "insensitive" },
              },
            },
          },
          {
            applicant: {
              profile: {
                lastName: { contains: search, mode: "insensitive" },
              },
            },
          },
          {
            applicant: {
              profile: {
                username: { contains: search, mode: "insensitive" },
              },
            },
          },
          {
            program: { title: { contains: search, mode: "insensitive" } },
          },
        ],
      });
    }

    const [jobApps, ambassadorApps] = await Promise.all([
      fetchJobs
        ? this.prisma.jobApplication.findMany({
            where: { AND: jobConditions },
            include: {
              job: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                  company: true,
                  jobType: true,
                },
              },
              applicant: {
                select: {
                  id: true,
                  profile: {
                    select: {
                      firstName: true,
                      lastName: true,
                      username: true,
                      avatarKey: true,
                    },
                  },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      fetchAmbassador
        ? this.prisma.ambassadorApplication.findMany({
            where: { AND: ambassadorConditions },
            include: {
              program: {
                select: { id: true, title: true, slug: true },
              },
              applicant: {
                select: {
                  id: true,
                  profile: {
                    select: {
                      firstName: true,
                      lastName: true,
                      username: true,
                      avatarKey: true,
                    },
                  },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
    ]);

    const unified = [
      ...(jobApps as any[]).map((a) => ({
        id: a.id,
        type: "JOB" as const,
        program: {
          id: a.job.id,
          title: a.job.title,
          slug: a.job.slug,
          company: a.job.company,
          jobType: a.job.jobType,
        },
        applicant: this._formatApplicant(a.applicant),
        status: a.withdrawnAt ? "withdrawn" : a.status,
        currentStage: a.currentStage,
        interviewDate: a.interviewDate,
        interviewLocation: a.interviewLocation,
        conversationId: a.conversationId,
        withdrawnAt: a.withdrawnAt,
        appliedAt: a.createdAt,
      })),
      ...(ambassadorApps as any[]).map((a) => ({
        id: a.id,
        type: "AMBASSADOR" as const,
        program: {
          id: a.program.id,
          title: a.program.title,
          slug: a.program.slug,
          company: null,
          jobType: null,
        },
        applicant: this._formatApplicant(a.applicant),
        status: a.withdrawnAt ? "withdrawn" : a.status,
        currentStage: null,
        interviewDate: null,
        interviewLocation: null,
        conversationId: a.conversationId,
        withdrawnAt: a.withdrawnAt,
        appliedAt: a.createdAt,
      })),
    ].sort(
      (a, b) =>
        new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime(),
    );

    const total = unified.length;
    const paginated = unified.slice(skip, skip + limit);

    return {
      data: paginated,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async updateJobApplicationStage(
    appId: string,
    userId: string,
    dto: UpdateJobApplicationStageDto,
  ) {
    const app = await this.prisma.jobApplication.findFirst({
      where: { id: appId, job: { ownerId: userId, deletedAt: null } },
    });
    if (!app) throw new NotFoundException("Job application not found");

    const updated = await this.prisma.jobApplication.update({
      where: { id: appId },
      data: {
        currentStage: dto.stage as any,
        status: dto.stage === "REJECTED" ? "rejected" : "pending",
      },
    });

    await this.prisma.applicationActivity.create({
      data: {
        applicationId: appId,
        actorId: userId,
        action: "STAGE_CHANGE",
        fromStage: app.currentStage,
        toStage: dto.stage,
      },
    });

    return updated;
  }

  async setInterview(appId: string, userId: string, dto: SetInterviewDto) {
    const app = await this.prisma.jobApplication.findFirst({
      where: { id: appId, job: { ownerId: userId, deletedAt: null } },
    });
    if (!app) throw new NotFoundException("Job application not found");

    const updated = await this.prisma.jobApplication.update({
      where: { id: appId },
      data: {
        currentStage: "INTERVIEW",
        interviewDate: new Date(dto.interviewDate),
        interviewLocation: dto.interviewLocation ?? null,
      },
    });

    await this.prisma.applicationActivity.create({
      data: {
        applicationId: appId,
        actorId: userId,
        action: "INTERVIEW_SCHEDULED",
        fromStage: app.currentStage,
        toStage: "INTERVIEW",
        note: dto.interviewLocation ?? null,
      },
    });

    return updated;
  }

  /** Kept for the combined applications list; the real logic lives in the ambassador applicants service. */
  async updateAmbassadorApplicationStatus(
    appId: string,
    userId: string,
    dto: UpdateAmbassadorApplicationStatusDto,
  ) {
    return this.ambassadorApplicants.setStatus(
      appId,
      userId,
      dto.status as
        | "pending"
        | "review"
        | "accepted"
        | "waitlisted"
        | "rejected",
    );
  }

  private _formatApplicant(user: {
    id: string;
    profile?: {
      firstName?: string | null;
      lastName?: string | null;
      username?: string | null;
      avatarKey?: string | null;
    } | null;
  }) {
    const p = user.profile;
    return {
      id: user.id,
      name:
        `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
        p?.username ||
        null,
      username: p?.username ?? null,
      avatarKey: p?.avatarKey ?? null,
    };
  }
}
