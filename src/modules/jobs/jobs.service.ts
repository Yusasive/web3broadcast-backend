import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import slugify from "slugify";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";
import { CreateJobDto, JobQueryDto, UpdateJobDto } from "./dto/job.dto";
import { SubscribersService } from "../subscribers/subscribers.service";

@Injectable()
export class JobsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private subscribersService: SubscribersService,
  ) {}

  async create(ownerId: string, data: CreateJobDto) {
    const slug = await this.generateUniqueSlug(data.title);

    const job = await this.prisma.jobPost.create({
      data: {
        ownerId,
        title: data.title,
        slug,
        company: data.company,
        description: data.description,
        requirements: data.requirements,
        benefits: data.benefits,
        categoryId: data.categoryId,
        jobType: data.jobType,
        locationType: data.locationType,
        location: data.location,
        salaryMin: data.salaryMin,
        salaryMax: data.salaryMax,
        salaryCurrency: data.salaryCurrency,
        applicationUrl: data.applicationUrl,
        status: (data.status as any) || "DRAFT",
        deadline: data.deadline,
        department: data.department,
        jobLevels: data.jobLevels,
        candidateLocation: data.candidateLocation,
        requiredSkills: data.requiredSkills,
        salaryRange: data.salaryRange,
        acceptInternalMessages: data.acceptInternalMessages || false,
        publishedAt: data.status === "PUBLISHED" ? new Date() : undefined,
        scheduledAt: data.scheduledAt,
      },
      include: { owner: { include: { profile: true } }, category: true },
    });

    await this.redisService.delPattern("jobs:list:*");

    if (data.status === "PUBLISHED") {
      this.subscribersService
        .notifySubscribers(
          "jobs",
          job.title,
          (job.description ?? "").slice(0, 200),
          `/jobs/${job.slug}`,
        )
        .catch(() => {});
    }

    return job;
  }

  async findAll(query: JobQueryDto) {
    const cacheKey = `jobs:list:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : { status: "PUBLISHED" }),
    };
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { company: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }
    if (query.jobType) where.jobType = query.jobType;
    if (query.locationType) where.locationType = query.locationType;
    if (query.categoryId) where.categoryId = query.categoryId;

    const [items, total] = await Promise.all([
      this.prisma.jobPost.findMany({
        where,
        include: {
          owner: { include: { profile: true } },
          category: true,
          _count: { select: { applications: true } },
        },
        orderBy: {
          [query.sort || "createdAt"]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.jobPost.count({ where }),
    ]);

    const result = {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };

    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const job = await this.prisma.jobPost.findUnique({
      where: { id, deletedAt: null },
      include: {
        owner: { include: { profile: true } },
        category: true,
        _count: { select: { applications: true } },
      },
    });
    if (!job) throw new NotFoundException("Job not found");
    return job;
  }

  async update(
    id: string,
    userId: string,
    userRole: string,
    data: UpdateJobDto,
  ) {
    const job = await this.prisma.jobPost.findUnique({ where: { id } });
    if (!job || job.deletedAt) throw new NotFoundException("Job not found");
    if (job.ownerId !== userId && userRole !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }

    const updated = await this.prisma.jobPost.update({
      where: { id },
      data: {
        ...(data as any),
        publishedAt:
          data.status === ("PUBLISHED" as any) ? new Date() : undefined,
      },
      include: { owner: { include: { profile: true } }, category: true },
    });

    await this.redisService.delPattern("jobs:*");

    if (
      (job.status as string) !== "PUBLISHED" &&
      data.status === ("PUBLISHED" as any)
    ) {
      this.subscribersService
        .notifySubscribers(
          "jobs",
          updated.title,
          (updated.description ?? "").slice(0, 200),
          `/jobs/${updated.slug}`,
        )
        .catch(() => {});
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const job = await this.prisma.jobPost.findUnique({ where: { id } });
    if (!job || job.deletedAt) throw new NotFoundException("Job not found");
    if (job.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");

    await this.prisma.jobPost.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("jobs:*");
    return { message: "Job deleted" };
  }

  async apply(jobId: string, applicantId: string, data: any) {
    const job = await this.prisma.jobPost.findUnique({ where: { id: jobId } });
    if (!job || job.deletedAt || (job.status as any) !== "PUBLISHED") {
      throw new NotFoundException("Job not found or not active");
    }
    if (job.ownerId === applicantId) {
      throw new BadRequestException("You cannot apply for your own job");
    }

    // Check duplicate application
    const existing = await this.prisma.jobApplication.findUnique({
      where: { jobId_applicantId: { jobId, applicantId } },
    });
    if (existing)
      throw new BadRequestException("You have already applied for this job");

    // Create conversation thread between owner and applicant
    const conversation = await this.prisma.conversation.create({
      data: {
        participants: {
          createMany: {
            data: [{ userId: job.ownerId }, { userId: applicantId }],
          },
        },
      },
    });

    const application = await this.prisma.jobApplication.create({
      data: {
        jobId,
        applicantId,
        coverLetter: data.coverLetter,
        resumeKey: data.resumeKey,
        conversationId: conversation.id,
      },
      include: { applicant: { include: { profile: true } } },
    });

    this.prisma.notification
      .create({
        data: {
          userId: job.ownerId,
          type: "NEW_JOB_APPLICATION",
          title: "New job application received",
          body: `Someone applied to "${job.title}"`,
          data: { jobId, applicationId: application.id },
        },
      })
      .catch(() => {});

    return application;
  }

  async getApplications(
    jobId: string,
    userId: string,
    userRole: string,
    query: PaginationQueryDto,
  ) {
    const job = await this.prisma.jobPost.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException("Job not found");
    if (job.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");

    const [items, total] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where: { jobId },
        include: { applicant: { include: { profile: true } } },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.jobApplication.count({ where: { jobId } }),
    ]);

    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 25)),
      },
    };
  }

  // ─── Individual: my applications ────────────────────────────────────────────

  async getMyApplications(userId: string, query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where: { applicantId: userId },
        include: {
          job: {
            include: {
              owner: { include: { profile: true } },
              category: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.jobApplication.count({ where: { applicantId: userId } }),
    ]);

    return {
      data: items.map(this._formatApplicationSummary),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };
  }

  async getMyApplicationDetail(applicationId: string, userId: string) {
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: {
        job: {
          include: {
            owner: { include: { profile: true } },
            category: true,
          },
        },
        rescheduleRequests: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!application || application.applicantId !== userId) {
      throw new NotFoundException("Application not found");
    }

    const stageOrder = [
      "APPLIED",
      "SCREENING",
      "INTERVIEW",
      "OFFER",
      "DECISION",
    ];
    const currentStage = application.currentStage as string;
    const currentIdx = stageOrder.indexOf(currentStage);
    const nextStage =
      currentIdx < stageOrder.length - 1 ? stageOrder[currentIdx + 1] : null;

    return {
      ...application,
      statusOverview: {
        currentStage,
        nextStage,
        nextDate: application.interviewDate ?? null,
        location: application.interviewLocation ?? null,
        isWithdrawn: !!application.withdrawnAt,
      },
      progressTimeline: stageOrder.map((stage, idx) => ({
        stage,
        completed: idx <= currentIdx && !application.withdrawnAt,
        active: stage === currentStage && !application.withdrawnAt,
      })),
    };
  }

  async withdrawApplication(
    applicationId: string,
    userId: string,
    reason?: string,
  ) {
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: { job: true },
    });

    if (!application || application.applicantId !== userId) {
      throw new NotFoundException("Application not found");
    }
    if (application.withdrawnAt) {
      throw new BadRequestException("Application already withdrawn");
    }

    return this.prisma.jobApplication.update({
      where: { id: applicationId },
      data: {
        withdrawnAt: new Date(),
        withdrawalReason: reason ?? null,
        status: "withdrawn",
      },
    });
  }

  async requestReschedule(
    applicationId: string,
    userId: string,
    requestedDate: Date,
    reason?: string,
  ) {
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
    });

    if (!application || application.applicantId !== userId) {
      throw new NotFoundException("Application not found");
    }
    if (application.withdrawnAt) {
      throw new BadRequestException(
        "Cannot reschedule a withdrawn application",
      );
    }
    if ((application.currentStage as string) !== "INTERVIEW") {
      throw new BadRequestException(
        "Reschedule is only available when application is in the INTERVIEW stage",
      );
    }

    return this.prisma.interviewReschedule.create({
      data: {
        applicationId,
        requestedDate,
        reason: reason ?? null,
        status: "PENDING",
      },
    });
  }

  private _formatApplicationSummary(app: any) {
    return {
      id: app.id,
      status: app.withdrawnAt ? "withdrawn" : app.status,
      currentStage: app.currentStage,
      interviewDate: app.interviewDate,
      withdrawnAt: app.withdrawnAt,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
      job: {
        id: app.job.id,
        title: app.job.title,
        company: app.job.company,
        slug: app.job.slug,
        jobType: app.job.jobType,
        locationType: app.job.locationType,
        location: app.job.location,
        category: app.job.category,
      },
    };
  }

  private async generateUniqueSlug(title: string): Promise<string> {
    let slug = slugify(title, { lower: true, strict: true });
    let existing = await this.prisma.jobPost.findUnique({ where: { slug } });
    let counter = 1;
    while (existing) {
      slug = `${slugify(title, { lower: true, strict: true })}-${counter}`;
      existing = await this.prisma.jobPost.findUnique({ where: { slug } });
      counter++;
    }
    return slug;
  }
}
