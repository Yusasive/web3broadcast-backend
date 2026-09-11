import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { PostStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";
import {
  generateUniqueSlug,
  paginate,
  assertOwner,
  requireActive,
  requireExists,
} from "../../common/utils";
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
        responsibilities: data.responsibilities,
        benefits: data.benefits,
        categoryId: data.categoryId,
        jobType: data.jobType,
        locationType: data.locationType,
        location: data.location,
        salaryMin: data.salaryMin,
        salaryMax: data.salaryMax,
        salaryCurrency: data.salaryCurrency,
        applicationUrl: data.applicationUrl,
        status: (data.status as PostStatus) ?? PostStatus.DRAFT,
        deadline: data.deadline,
        department: data.department,
        jobLevels: data.jobLevels,
        candidateLocation: data.candidateLocation,
        requiredSkills: data.requiredSkills,
        salaryRange: data.salaryRange,
        acceptInternalMessages: data.acceptInternalMessages || false,
        publishedAt:
          data.status === PostStatus.PUBLISHED ? new Date() : undefined,
        scheduledAt: data.scheduledAt,
      },
      include: this.jobInclude,
    });

    await this.redisService.delPattern("jobs:list:*");

    if (data.status === PostStatus.PUBLISHED) this.notifyOnPublish(job);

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
    const job = requireActive(
      await this.prisma.jobPost.findUnique({ where: { id } }),
      "Job",
    );
    assertOwner(job.ownerId, userId, userRole);

    const updated = await this.prisma.jobPost.update({
      where: { id },
      data: {
        ...(data as any),
        publishedAt:
          data.status === PostStatus.PUBLISHED ? new Date() : undefined,
      },
      include: this.jobInclude,
    });

    await this.redisService.delPattern("jobs:*");

    if (
      job.status !== PostStatus.PUBLISHED &&
      data.status === PostStatus.PUBLISHED
    ) {
      this.notifyOnPublish(updated);
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const job = requireActive(
      await this.prisma.jobPost.findUnique({ where: { id } }),
      "Job",
    );
    assertOwner(job.ownerId, userId, userRole);

    await this.prisma.jobPost.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("jobs:*");
    return { message: "Job deleted" };
  }

  async apply(jobId: string, applicantId: string, data: any) {
    const job = requireActive(
      await this.prisma.jobPost.findUnique({ where: { id: jobId } }),
      "Job",
    );
    if (job.status !== PostStatus.PUBLISHED) {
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

    const applicantProfile = await this.prisma.userProfile.findUnique({
      where: { userId: applicantId },
      select: {
        bio: true,
        location: true,
        country: true,
        publisherTitle: true,
        tagline: true,
        expertiseFocus: true,
      },
    });
    const breakdown = this.computeMatchBreakdown(
      job,
      applicantProfile,
      data.coverLetter,
    );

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
        matchScore: breakdown.overall,
        matchBreakdown: breakdown,
      },
      include: { applicant: { include: { profile: true } } },
    });

    await this.prisma.applicationActivity.create({
      data: {
        applicationId: application.id,
        actorId: null,
        action: "APPLICATION_RECEIVED",
        toStage: "APPLIED",
      },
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
    const job = requireExists(
      await this.prisma.jobPost.findUnique({ where: { id: jobId } }),
      "Job",
    );
    assertOwner(job.ownerId, userId, userRole);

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

  private extractKeywords(text: string | null | undefined): string[] {
    if (!text?.trim()) return [];
    return text
      .split(/[,/\n]/)
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k.length >= 2);
  }

  private keywordOverlapScore(
    keywords: string[],
    haystack: string,
  ): number | null {
    if (keywords.length === 0) return null;
    const lowerHaystack = haystack.toLowerCase();
    const matched = keywords.filter((k) => lowerHaystack.includes(k));
    return Math.round((matched.length / keywords.length) * 100);
  }

  /**
   * Scores an applicant against a job on 4 axes using only data that
   * actually exists (required skills, job level/dept, location mode/text,
   * cover letter) — no AI/resume-parsing involved, purely keyword overlap
   * and location-mode compatibility.
   */
  private computeMatchBreakdown(
    job: {
      requiredSkills: string | null;
      jobLevels: string | null;
      department: string | null;
      jobType: string;
      locationType: string;
      location: string | null;
      candidateLocation: string | null;
    },
    applicantProfile: {
      bio?: string | null;
      location?: string | null;
      country?: string | null;
      publisherTitle?: string | null;
      tagline?: string | null;
      expertiseFocus?: string[];
    } | null,
    coverLetter: string | null | undefined,
  ) {
    const bio = applicantProfile?.bio ?? "";
    const expertise = (applicantProfile?.expertiseFocus ?? []).join(" ");
    const letter = coverLetter ?? "";

    // Technical: job's required skills vs applicant's stated experience
    const technicalKeywords = this.extractKeywords(job.requiredSkills);
    const technical =
      this.keywordOverlapScore(
        technicalKeywords,
        `${letter} ${bio} ${expertise}`,
      ) ?? 50;

    // Experience: job's seniority/department/type vs applicant's stated experience
    const experienceKeywords = this.extractKeywords(
      [job.jobLevels, job.department, job.jobType.replace(/_/g, " ")]
        .filter(Boolean)
        .join(", "),
    );
    const experience =
      this.keywordOverlapScore(
        experienceKeywords,
        `${letter} ${bio} ${applicantProfile?.publisherTitle ?? ""} ${applicantProfile?.tagline ?? ""}`,
      ) ?? technical;

    // Culture/logistics fit: can this applicant actually work the job's location mode?
    let culture = 50;
    if (job.locationType === "REMOTE") {
      culture = 100;
    } else {
      const locationText = [job.candidateLocation, job.location]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const applicantLocationText = [
        applicantProfile?.location,
        applicantProfile?.country,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (locationText && applicantLocationText) {
        culture =
          applicantLocationText.includes(locationText) ||
          locationText.includes(applicantLocationText)
            ? 100
            : 40;
      }
    }

    // Communication: how much effort the applicant put into the cover letter
    const wordCount = letter.trim().split(/\s+/).filter(Boolean).length;
    const communication = letter.trim()
      ? Math.min(100, 40 + wordCount * 2)
      : 20;

    const overall = Math.round(
      (technical + experience + culture + communication) / 4,
    );

    return { technical, experience, culture, communication, overall };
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
