import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { PostStatus } from "@prisma/client";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ResumeDataDto } from "./dto/resume.dto";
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

  /** Fields that must be filled before a job can be launched or scheduled. */
  private assertLaunchReady(j: {
    title?: string | null;
    jobType?: string | null;
    locationType?: string | null;
    jobLevels?: string | null;
    department?: string | null;
    salaryMin?: unknown;
    salaryMax?: unknown;
    salaryRange?: string | null;
    description?: string | null;
    skills?: string[] | null;
    requiredSkills?: string | null;
    deadline?: Date | null;
  }) {
    const missing: string[] = [];
    if (!j.title) missing.push("job title");
    if (!j.jobType) missing.push("employment type");
    if (!j.locationType) missing.push("work location");
    if (!j.jobLevels) missing.push("work level");
    if (!j.department) missing.push("department");
    if (!j.salaryRange && (j.salaryMin == null || j.salaryMax == null)) {
      missing.push("salary range");
    }
    if (!j.description) missing.push("description");
    if (!j.skills?.length && !j.requiredSkills) missing.push("required skills");
    if (!j.deadline) missing.push("deadline");
    if (missing.length) {
      throw new BadRequestException(
        `Job is not ready to launch. Missing: ${missing.join(", ")}`,
      );
    }
    if (j.deadline! <= new Date()) {
      throw new BadRequestException(
        "The application deadline must be in the future",
      );
    }
  }

  /** Keeps the legacy single-string columns in step with the new list fields. */
  private builderColumns(data: any) {
    return {
      icon: data.icon,
      aboutCompany: data.aboutCompany,
      salaryPeriod: data.salaryPeriod,
      skills: data.skills,
      preferredSkills: data.preferredSkills,
      ...(data.skills && { requiredSkills: data.skills.join(", ") }),
      applicationRequirements: data.applicationRequirements
        ? JSON.parse(JSON.stringify(data.applicationRequirements))
        : undefined,
      benefitsList: data.benefitsList,
      ...(data.benefitsList && { benefits: data.benefitsList.join("\n") }),
      timezone: data.timezone,
      showApplicantCount: data.showApplicantCount,
      showSalary: data.showSalary,
      notifyOnEveryApplication: data.notifyOnEveryApplication,
      autoCloseWhenFull: data.autoCloseWhenFull,
      applicationLimit: data.applicationLimit,
      featuredRequested: data.featuredRequested,
    };
  }

  private async defaultCompany(ownerId: string): Promise<string> {
    const project = await this.prisma.project.findFirst({
      where: { ownerId },
      select: { name: true },
      orderBy: { createdAt: "asc" },
    });
    if (project?.name) return project.name;
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId: ownerId },
      select: { displayName: true },
    });
    return profile?.displayName ?? "";
  }

  /** Hides what the owner chose not to show publicly. */
  private maskPublic<T extends Record<string, any>>(job: T): T {
    const out: Record<string, any> = { ...job };
    if (!job.showApplicantCount) delete out._count;
    if (!job.showSalary) {
      out.salaryMin = null;
      out.salaryMax = null;
      out.salaryRange = null;
      out.salaryCurrency = null;
      out.salaryPeriod = null;
    }
    return out as T;
  }

  /** Scheduled jobs go live automatically at their scheduled time. */
  @Cron(CronExpression.EVERY_MINUTE, { name: "job-scheduled-publish" })
  async publishDueJobs() {
    const due = await this.prisma.jobPost.findMany({
      where: {
        status: PostStatus.SCHEDULED,
        deletedAt: null,
        scheduledAt: { lte: new Date() },
      },
    });
    for (const j of due) {
      const { count } = await this.prisma.jobPost.updateMany({
        where: { id: j.id, status: PostStatus.SCHEDULED },
        data: { status: PostStatus.PUBLISHED, publishedAt: new Date() },
      });
      if (count) this.notifyOnPublish(j);
    }
    if (due.length) await this.redisService.delPattern("jobs:*");
  }

  async create(ownerId: string, data: CreateJobDto) {
    const status = (data.status as PostStatus) ?? PostStatus.DRAFT;
    if (status === PostStatus.PUBLISHED || status === PostStatus.SCHEDULED) {
      this.assertLaunchReady(data);
    }
    const slug = await generateUniqueSlug(data.title, (s) =>
      this.prisma.jobPost.findUnique({ where: { slug: s } }),
    );

    const job = await this.prisma.jobPost.create({
      data: {
        ownerId,
        title: data.title,
        slug,
        company: data.company ?? (await this.defaultCompany(ownerId)),
        description: data.description ?? "",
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
        ...this.builderColumns(data),
        status,
        deadline: data.deadline,
        department: data.department,
        jobLevels: data.jobLevels,
        candidateLocation: data.candidateLocation,
        requiredSkills: data.requiredSkills,
        salaryRange: data.salaryRange,
        acceptInternalMessages: data.acceptInternalMessages ?? true,
        publishedAt: status === PostStatus.PUBLISHED ? new Date() : undefined,
        scheduledAt:
          status === PostStatus.SCHEDULED ? data.scheduledAt : undefined,
      },
      include: this.jobInclude,
    });

    await this.redisService.delPattern("jobs:list:*");

    if (status === PostStatus.PUBLISHED) this.notifyOnPublish(job);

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

    const result = paginate(
      items.map((j) => this.maskPublic(j)),
      total,
      query,
    );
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
    return this.maskPublic(job);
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

    if (
      data.status &&
      data.status !== job.status &&
      (data.status === PostStatus.PUBLISHED ||
        data.status === PostStatus.SCHEDULED)
    ) {
      this.assertLaunchReady({
        ...job,
        ...Object.fromEntries(
          Object.entries(data).filter(([, v]) => v !== undefined),
        ),
      });
    }

    const updated = await this.prisma.jobPost.update({
      where: { id },
      data: {
        ...(data as any),
        ...this.builderColumns(data),
        publishedAt:
          data.status === PostStatus.PUBLISHED && !job.publishedAt
            ? new Date()
            : undefined,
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

  /** Validates the structured resume the applicant sent (the apply body itself is free-form). */
  private async parseResume(raw: unknown) {
    if (raw == null) return undefined;
    if (typeof raw !== "object" || Array.isArray(raw)) {
      throw new BadRequestException("resume must be an object");
    }
    const dto = plainToInstance(ResumeDataDto, raw);
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    if (errors.length) {
      const msg = errors
        .flatMap((e) => [
          ...Object.values(e.constraints ?? {}),
          ...(e.children ?? []).flatMap((c) =>
            Object.values(c.constraints ?? {}).concat(
              (c.children ?? []).flatMap((g) =>
                Object.values(g.constraints ?? {}),
              ),
            ),
          ),
        ])
        .slice(0, 5)
        .join("; ");
      throw new BadRequestException(
        `Invalid resume details: ${msg || "check the fields"}`,
      );
    }
    for (const x of [...(dto.experience ?? []), ...(dto.education ?? [])]) {
      if (x.startYear && x.endYear && x.endYear < x.startYear) {
        throw new BadRequestException(
          "Resume end year can't be before the start year",
        );
      }
    }
    // Plain JSON copy so only whitelisted fields are stored.
    return JSON.parse(JSON.stringify(dto));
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
    if (job.pausedAt) {
      throw new BadRequestException("This listing is paused");
    }
    if (job.deadline && job.deadline < new Date()) {
      throw new BadRequestException("The application deadline has passed");
    }
    if (job.autoCloseWhenFull && job.applicationLimit) {
      const count = await this.prisma.jobApplication.count({
        where: { jobId, withdrawnAt: null },
      });
      if (count >= job.applicationLimit) {
        throw new BadRequestException(
          "This listing is no longer accepting applications",
        );
      }
    }
    const resumeData = await this.parseResume(data.resume);
    for (const req of (job.applicationRequirements as any[]) ?? []) {
      if (req.type === "RESUME" && !data.resumeKey) {
        throw new BadRequestException("A resume / CV is required");
      }
      if (req.type === "COVER_LETTER" && !data.coverLetter) {
        throw new BadRequestException("A cover letter is required");
      }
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
        resumeData,
        customResponses:
          data.customResponses && typeof data.customResponses === "object"
            ? data.customResponses
            : undefined,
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

    if (job.notifyOnEveryApplication) {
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
    }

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
