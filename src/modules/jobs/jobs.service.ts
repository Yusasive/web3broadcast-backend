import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";
import { generateUniqueSlug, paginate } from "../../common/utils";
import { CreateJobDto, JobQueryDto, UpdateJobDto } from "./dto/job.dto";
import { SubscribersService } from "../subscribers/subscribers.service";

@Injectable()
export class JobsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private subscribersService: SubscribersService,
  ) {}

  private readonly jobInclude = {
    owner: { include: { profile: true } },
    category: true,
  } as const;

  private notifyOnPublish(entity: {
    title: string;
    description?: string | null;
    slug: string;
  }) {
    this.subscribersService
      .notifySubscribers(
        "jobs",
        entity.title,
        (entity.description ?? "").slice(0, 200),
        `/jobs/${entity.slug}`,
      )
      .catch(() => {});
  }

  async create(ownerId: string, data: CreateJobDto) {
    const slug = await generateUniqueSlug(data.title, (s) =>
      this.prisma.jobPost.findUnique({ where: { slug: s } }),
    );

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
      include: this.jobInclude,
    });

    await this.redisService.delPattern("jobs:list:*");

    if (data.status === "PUBLISHED") this.notifyOnPublish(job);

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
          ...this.jobInclude,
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

    const result = paginate(items, total, query);
    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const job = await this.prisma.jobPost.findUnique({
      where: { id, deletedAt: null },
      include: {
        ...this.jobInclude,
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
      include: this.jobInclude,
    });

    await this.redisService.delPattern("jobs:*");

    if (
      (job.status as string) !== "PUBLISHED" &&
      data.status === ("PUBLISHED" as any)
    ) {
      this.notifyOnPublish(updated);
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const job = await this.prisma.jobPost.findUnique({ where: { id } });
    if (!job || job.deletedAt) throw new NotFoundException("Job not found");
    if (job.ownerId !== userId && userRole !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }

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

    const existing = await this.prisma.jobApplication.findUnique({
      where: { jobId_applicantId: { jobId, applicantId } },
    });
    if (existing)
      throw new BadRequestException("You have already applied for this job");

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
    if (job.ownerId !== userId && userRole !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }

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

    return paginate(items, total, query);
  }

  async getMyApplications(userId: string, query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where: { applicantId: userId },
        include: {
          job: {
            include: { owner: { include: { profile: true } }, category: true },
          },
        },
        orderBy: { updatedAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.jobApplication.count({ where: { applicantId: userId } }),
    ]);

    return paginate(items.map(this._formatApplicationSummary), total, query);
  }

  async getMyApplicationDetail(applicationId: string, userId: string) {
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: {
        job: {
          include: { owner: { include: { profile: true } }, category: true },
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

    return {
      ...application,
      statusOverview: {
        currentStage,
        nextStage:
          currentIdx < stageOrder.length - 1
            ? stageOrder[currentIdx + 1]
            : null,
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
    });

    if (!application || application.applicantId !== userId) {
      throw new NotFoundException("Application not found");
    }
    if (application.withdrawnAt)
      throw new BadRequestException("Application already withdrawn");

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
}
