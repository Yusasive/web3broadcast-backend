import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { Prisma, PostStatus } from "@prisma/client";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { AmbassadorApplicantProfileDto } from "./dto/applicant-profile.dto";
import { normalizeCountry, regionOfCountry } from "./region.util";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PaginationQueryDto } from "../../common/dto";
import {
  generateUniqueSlug,
  paginate,
  assertOwner,
  requireActive,
  requireExists,
} from "../../common/utils";
import {
  AmbassadorQueryDto,
  CreateAmbassadorProgramDto,
  UpdateAmbassadorProgramDto,
} from "./dto/ambassador.dto";
import { SubscribersService } from "../subscribers/subscribers.service";

@Injectable()
export class AmbassadorService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private subscribersService: SubscribersService,
    private notificationsService: NotificationsService,
  ) {}

  private readonly programInclude = {
    owner: { include: { profile: true } },
  } as const;

  private notifyOnPublish(entity: {
    title: string;
    description?: string | null;
    slug: string;
  }) {
    this.subscribersService
      .notifySubscribers(
        "ambassador",
        entity.title,
        (entity.description ?? "").slice(0, 200),
        `/ambassador/${entity.slug}`,
      )
      .catch(() => {});
  }

  /** Fields that must be filled before a program can be launched or scheduled. */
  private assertLaunchReady(p: {
    title?: string | null;
    description?: string | null;
    category?: string | null;
    regionTags?: string[] | null;
    maxParticipants?: number | null;
    perks?: string[] | null;
    tasks?: string[] | null;
    skills?: string[] | null;
  }) {
    const missing: string[] = [];
    if (!p.title) missing.push("name");
    if (!p.description) missing.push("description");
    if (!p.category) missing.push("program type");
    if (!p.regionTags?.length) missing.push("region");
    if (!p.maxParticipants) missing.push("ambassador slots");
    if (!p.perks?.length) missing.push("perks");
    if (!p.tasks?.length) missing.push("tasks");
    if (!p.skills?.length) missing.push("skills");
    if (missing.length) {
      throw new BadRequestException(
        `Program is not ready to launch. Missing: ${missing.join(", ")}`,
      );
    }
  }

  private assertScoringWeights(c?: Record<string, number> | null) {
    if (!c) return;
    const sum = Object.values(c).reduce((n, v) => n + v, 0);
    if (sum !== 100) {
      throw new BadRequestException(
        `Scoring criteria weights must add up to 100 (currently ${sum})`,
      );
    }
  }

  /** Keeps the legacy single-string columns in step with the new list fields. */
  private builderColumns(data: any) {
    return {
      icon: data.icon,
      ambassadorRole: data.ambassadorRole,
      languages: data.languages,
      compensationType: data.compensationType,
      perks: data.perks,
      tasks: data.tasks,
      skills: data.skills,
      ...(data.perks && { perksAndBenefits: data.perks.join("\n") }),
      ...(data.skills && { requiredSkills: data.skills.join(", ") }),
      applicationRequirements: plain(data.applicationRequirements),
      ...(data.applicationRequirements?.motivationLetter !== undefined && {
        requireApplicationLetter: data.applicationRequirements.motivationLetter,
      }),
      customQuestions: data.customQuestions,
      scoringCriteria: plain(data.scoringCriteria),
      enableDirectMessaging: data.enableDirectMessaging,
      autoRejectBelowScore: data.autoRejectBelowScore,
      requireInterviewRound: data.requireInterviewRound,
      allowReapplication: data.allowReapplication,
      notifyOnEveryApplication: data.notifyOnEveryApplication,
      showApplicantCount: data.showApplicantCount,
    };
  }

  /** Scheduled programs go live automatically at their scheduled time. */
  @Cron(CronExpression.EVERY_MINUTE, { name: "ambassador-scheduled-publish" })
  async publishDuePrograms() {
    const due = await this.prisma.ambassadorProgram.findMany({
      where: {
        status: PostStatus.SCHEDULED,
        deletedAt: null,
        scheduledAt: { lte: new Date() },
      },
    });
    for (const p of due) {
      const { count } = await this.prisma.ambassadorProgram.updateMany({
        where: { id: p.id, status: PostStatus.SCHEDULED },
        data: { status: PostStatus.PUBLISHED, publishedAt: new Date() },
      });
      if (count) this.notifyOnPublish(p);
    }
    if (due.length) await this.redisService.delPattern("ambassador:*");
  }

  async create(ownerId: string, data: CreateAmbassadorProgramDto) {
    if (data.formFields) this.validateFormSchema(data.formFields);
    this.assertScoringWeights(data.scoringCriteria as any);
    const status = (data.status as PostStatus) ?? PostStatus.DRAFT;
    if (status === PostStatus.PUBLISHED || status === PostStatus.SCHEDULED) {
      this.assertLaunchReady(data);
    }

    const slug = await generateUniqueSlug(data.title, (s) =>
      this.prisma.ambassadorProgram.findUnique({ where: { slug: s } }),
    );

    const program = await this.prisma.ambassadorProgram.create({
      data: {
        ownerId,
        title: data.title,
        slug,
        description: data.description ?? "",
        requirements: data.requirements,
        category: data.category,
        rewards: data.rewards,
        rewardAmount: data.rewardAmount,
        rewardToken: data.rewardToken,
        coverImageKey: data.coverImageKey,
        formFields: data.formFields || [],
        startDate: data.startDate,
        endDate: data.endDate,
        maxParticipants: data.maxParticipants,
        openSpots: data.openSpots,
        perksAndBenefits: data.perksAndBenefits,
        requiredSkills: data.requiredSkills,
        regionTags: data.regionTags || [],
        requireApplicationLetter: data.requireApplicationLetter || false,
        ...this.builderColumns(data),
        // The window closes when the program ends unless a deadline is set.
        applicationDeadline: data.applicationDeadline ?? data.endDate,
        status,
        publishedAt: status === PostStatus.PUBLISHED ? new Date() : null,
        scheduledAt:
          status === PostStatus.SCHEDULED
            ? (data.scheduledAt ?? data.startDate)
            : data.scheduledAt,
      },
      include: this.programInclude,
    });

    await this.redisService.delPattern("ambassador:*");
    if (status === PostStatus.PUBLISHED) this.notifyOnPublish(program);

    return program;
  }

  async findAll(query: AmbassadorQueryDto) {
    const cacheKey = `ambassador:list:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : { status: "PUBLISHED" }),
    };
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.ambassadorProgram.findMany({
        where,
        include: {
          ...this.programInclude,
          _count: { select: { applications: true } },
        },
        orderBy: {
          [query.sort || "createdAt"]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.ambassadorProgram.count({ where }),
    ]);

    const result = paginate(
      items.map((p) => this.maskApplicantCount(p)),
      total,
      query,
    );
    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const program = await this.prisma.ambassadorProgram.findUnique({
      where: { id, deletedAt: null },
      include: {
        ...this.programInclude,
        _count: { select: { applications: true } },
      },
    });
    if (!program) throw new NotFoundException("Ambassador program not found");
    return this.maskApplicantCount(program);
  }

  /** Hides the applicant count when the owner chose not to show it publicly. */
  private maskApplicantCount<T extends { showApplicantCount: boolean }>(
    program: T,
  ): T {
    if (program.showApplicantCount) return program;
    const { _count, ...rest } = program as any;
    void _count;
    return rest as T;
  }

  async update(
    id: string,
    userId: string,
    userRole: string,
    data: UpdateAmbassadorProgramDto,
  ) {
    const program = requireActive(
      await this.prisma.ambassadorProgram.findUnique({ where: { id } }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);
    if (data.formFields) this.validateFormSchema(data.formFields);
    this.assertScoringWeights(data.scoringCriteria as any);

    if (
      data.status &&
      data.status !== program.status &&
      (data.status === PostStatus.PUBLISHED ||
        data.status === PostStatus.SCHEDULED)
    ) {
      this.assertLaunchReady({
        ...program,
        ...Object.fromEntries(
          Object.entries(data).filter(([, v]) => v !== undefined),
        ),
      });
    }

    const updated = await this.prisma.ambassadorProgram.update({
      where: { id },
      data: {
        ...(data as any),
        ...this.builderColumns(data),
        publishedAt:
          data.status === PostStatus.PUBLISHED && !program.publishedAt
            ? new Date()
            : undefined,
        scheduledAt:
          data.status === PostStatus.SCHEDULED
            ? (data.scheduledAt ?? data.startDate ?? program.startDate)
            : data.scheduledAt,
      },
      include: this.programInclude,
    });

    await this.redisService.delPattern("ambassador:*");

    if (
      program.status !== PostStatus.PUBLISHED &&
      data.status === PostStatus.PUBLISHED
    ) {
      this.notifyOnPublish(updated);
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const program = requireActive(
      await this.prisma.ambassadorProgram.findUnique({ where: { id } }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);

    await this.prisma.ambassadorProgram.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("ambassador:*");
    return { message: "Ambassador program deleted" };
  }

  /** Validates the self-reported applicant profile (the apply body is otherwise free-form). */
  private async parseApplicantProfile(raw: unknown) {
    if (raw == null) return undefined;
    if (typeof raw !== "object" || Array.isArray(raw)) {
      throw new BadRequestException("profile must be an object");
    }
    const dto = plainToInstance(AmbassadorApplicantProfileDto, raw);
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    if (errors.length) {
      const msg = errors
        .flatMap((e) => Object.values(e.constraints ?? {}))
        .slice(0, 5)
        .join("; ");
      throw new BadRequestException(`Invalid applicant profile: ${msg}`);
    }

    // Region and label come from the country, so they are consistent across applicants.
    // Applicants who choose GLOBAL keep it (worldwide reach, not a place).
    if (dto.country?.trim()) {
      const code = normalizeCountry(dto.country);
      if (!code) {
        throw new BadRequestException(
          "Unknown country. Use a two-letter country code (e.g. MX) or the English country name",
        );
      }
      dto.country = code;
      if (dto.region !== "GLOBAL") {
        const info = regionOfCountry(code)!;
        dto.region = info.region;
        dto.subRegion = info.subRegion;
      }
    } else if (dto.region && dto.region !== "GLOBAL" && !dto.subRegion) {
      dto.subRegion = undefined;
    }
    return dto;
  }

  private profileColumns(p?: AmbassadorApplicantProfileDto) {
    if (!p) return {};
    const platforms = p.platforms ?? [
      ...(p.twitterFollowers ? ["TWITTER"] : []),
      ...(p.discordMembers ? ["DISCORD"] : []),
      ...(p.telegramMembers ? ["TELEGRAM"] : []),
      ...(p.youtubeSubscribers ? ["YOUTUBE"] : []),
    ];
    return {
      region: p.region,
      subRegion: p.subRegion,
      city: p.city,
      country: p.country,
      languages: p.languages ?? [],
      platforms,
      twitterFollowers: p.twitterFollowers ?? 0,
      discordMembers: p.discordMembers ?? 0,
      telegramMembers: p.telegramMembers ?? 0,
      youtubeSubscribers: p.youtubeSubscribers ?? 0,
      engagementRate: p.engagementRate,
      about: p.about,
    };
  }

  /**
   * Preliminary 0-100 score from the self-reported profile, weighted by the
   * program's scoring criteria. Owners can override it with a manual score.
   */
  private autoScore(
    program: {
      scoringCriteria: unknown;
      skills: string[];
      regionTags: string[];
    },
    p: AmbassadorApplicantProfileDto | undefined,
    motivation: string,
  ) {
    const weights = ((program.scoringCriteria as Record<
      string,
      number
    > | null) ?? {
      communityReach: 30,
      contentQuality: 25,
      motivationFit: 20,
      technicalKnowledge: 15,
      regionalCoverage: 15,
    }) as Record<string, number>;

    const reach =
      (p?.twitterFollowers ?? 0) +
      (p?.discordMembers ?? 0) +
      (p?.telegramMembers ?? 0) +
      (p?.youtubeSubscribers ?? 0);
    const text = `${p?.about ?? ""} ${motivation}`.trim();
    const words = text.split(/\s+/).filter(Boolean).length;
    const lower = text.toLowerCase();
    const wanted = program.skills.map((x) => x.toLowerCase()).filter(Boolean);
    const tags = program.regionTags.map((t) => t.toLowerCase());
    const regionHit = [p?.region, p?.subRegion, p?.country]
      .filter(Boolean)
      .some((v) =>
        tags.some(
          (t) =>
            t.includes(String(v).toLowerCase()) ||
            String(v).toLowerCase().includes(t),
        ),
      );

    const parts: Record<string, number> = {
      // 1M combined reach is a perfect score; scaled logarithmically.
      communityReach: Math.min(
        100,
        Math.round((Math.log10(reach + 1) / 6) * 100),
      ),
      // 6% engagement is a perfect score.
      contentQuality:
        p?.engagementRate != null
          ? Math.min(100, Math.round((Number(p.engagementRate) / 6) * 100))
          : 40,
      motivationFit: Math.min(100, 30 + words * 2),
      technicalKnowledge: wanted.length
        ? Math.round(
            (wanted.filter((k) => lower.includes(k)).length / wanted.length) *
              100,
          )
        : 50,
      regionalCoverage: !tags.length
        ? 60
        : regionHit
          ? 100
          : p?.region === "GLOBAL"
            ? 70
            : 30,
    };
    const total = Math.round(
      Object.keys(parts).reduce(
        (n, k) => n + ((weights[k] ?? 0) * parts[k]) / 100,
        0,
      ),
    );
    return { score: total, breakdown: parts };
  }

  private async logActivity(
    applicationId: string,
    action: string,
    data: {
      actorId?: string | null;
      fromStatus?: string | null;
      toStatus?: string | null;
      note?: string | null;
    } = {},
  ) {
    await this.prisma.ambassadorApplicationActivity
      .create({ data: { applicationId, action, ...data } })
      .catch(() => {});
  }

  /** formResponses keys that each application requirement maps to. */
  private static readonly REQUIREMENT_KEYS: Record<string, string> = {
    resume: "resume",
    motivationLetter: "motivationLetter",
    socialProfiles: "socialProfiles",
    portfolio: "portfolio",
    videoIntro: "videoIntro",
    walletAddress: "walletAddress",
  };

  private assertRequirementsMet(requirements: any, responses: any) {
    if (!requirements) return;
    const r = { ...requirements, socialProfiles: true };
    for (const [flag, key] of Object.entries(
      AmbassadorService.REQUIREMENT_KEYS,
    )) {
      if (r[flag] && !responses?.[key]) {
        throw new BadRequestException(`"${key}" is required for this program`);
      }
    }
  }

  async apply(
    programId: string,
    applicantId: string,
    formResponses: any,
    rawProfile?: unknown,
  ) {
    const program = requireActive(
      await this.prisma.ambassadorProgram.findUnique({
        where: { id: programId },
      }),
      "Ambassador program",
    );
    if (program.ownerId === applicantId) {
      throw new BadRequestException("You cannot apply to your own program");
    }

    const now = new Date();
    if (program.status !== PostStatus.PUBLISHED || program.closedAt) {
      throw new BadRequestException(
        "This program is not accepting applications",
      );
    }
    if (program.startDate && program.startDate > now) {
      throw new BadRequestException("Applications have not opened yet");
    }
    if (program.applicationDeadline && program.applicationDeadline < now) {
      throw new BadRequestException("The application deadline has passed");
    }

    this.assertRequirementsMet(program.applicationRequirements, formResponses);
    const profile = await this.parseApplicantProfile(rawProfile);
    const scored = this.autoScore(
      program as any,
      profile,
      String(formResponses?.motivationLetter ?? ""),
    );
    const rejectBelow = program.autoRejectBelowScore;
    const autoRejected =
      !!profile && !!rejectBelow && scored.score < rejectBelow;
    const scoreData = profile
      ? {
          score: scored.score,
          scoreBreakdown: scored.breakdown as Prisma.InputJsonValue,
          scoreSource: "AUTO",
          ...(autoRejected && { status: "rejected" }),
        }
      : {};
    if (program.formFields) {
      this.validateFormResponses(program.formFields as any[], formResponses);
    }

    const existing = await this.prisma.ambassadorApplication.findUnique({
      where: { programId_applicantId: { programId, applicantId } },
    });
    if (existing) {
      const canReapply =
        program.allowReapplication &&
        (existing.status === "rejected" || existing.status === "withdrawn");
      if (!canReapply) {
        throw new BadRequestException("You have already applied");
      }
      const reapplied = await this.prisma.ambassadorApplication.update({
        where: { id: existing.id },
        data: {
          formResponses,
          status: "pending",
          withdrawnAt: null,
          withdrawalReason: null,
          acceptedAt: null,
          removedAt: null,
          score: null,
          scoreBreakdown: Prisma.DbNull,
          scoreSource: null,
          ...this.profileColumns(profile),
          ...scoreData,
        },
        include: { applicant: { include: { profile: true } } },
      });
      await this.logActivity(reapplied.id, "APPLIED", {
        toStatus: reapplied.status,
        note: "Re-applied",
      });
      this.notifyNewApplication(program, reapplied.id);
      return reapplied;
    }

    const conversation = await this.prisma.conversation.create({
      data: {
        participants: {
          createMany: {
            data: [{ userId: program.ownerId }, { userId: applicantId }],
          },
        },
      },
    });

    const application = await this.prisma.ambassadorApplication.create({
      data: {
        programId,
        applicantId,
        formResponses,
        conversationId: conversation.id,
        ...this.profileColumns(profile),
        ...scoreData,
      },
      include: { applicant: { include: { profile: true } } },
    });

    await this.logActivity(application.id, "APPLIED", { toStatus: "pending" });
    if (autoRejected) {
      await this.logActivity(application.id, "AUTO_REJECTED", {
        fromStatus: "pending",
        toStatus: "rejected",
        note: `Score ${scored.score} is below the program minimum of ${rejectBelow}`,
      });
    }
    this.notifyNewApplication(program, application.id);
    return application;
  }

  private notifyNewApplication(
    program: {
      id: string;
      ownerId: string;
      title: string;
      notifyOnEveryApplication: boolean;
    },
    applicationId: string,
  ) {
    if (!program.notifyOnEveryApplication) return;
    this.notificationsService
      .notify(
        program.ownerId,
        "APPLICATION_SUBMITTED",
        "New ambassador application received",
        `Someone applied to "${program.title}"`,
        { programId: program.id, applicationId },
      )
      .catch(() => {});
  }

  async getApplications(
    programId: string,
    userId: string,
    userRole: string,
    query: PaginationQueryDto & { status?: string },
  ) {
    const program = requireExists(
      await this.prisma.ambassadorProgram.findUnique({
        where: { id: programId },
      }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);

    const where: any = { programId };
    if (query.status) where.status = query.status;

    const [items, total] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where,
        include: { applicant: { include: { profile: true } } },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.ambassadorApplication.count({ where }),
    ]);

    return paginate(items, total, query);
  }

  async updateApplicationStatus(
    programId: string,
    appId: string,
    userId: string,
    userRole: string,
    status: string,
  ) {
    const program = requireExists(
      await this.prisma.ambassadorProgram.findUnique({
        where: { id: programId },
      }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);

    const validStatuses = [
      "pending",
      "review",
      "shortlisted",
      "selected",
      "accepted",
      "waitlisted",
      "rejected",
    ];
    if (!validStatuses.includes(status))
      throw new BadRequestException("Invalid status");

    const existing = await this.prisma.ambassadorApplication.findFirst({
      where: { id: appId, programId },
    });
    if (!existing) throw new NotFoundException("Application not found");

    const accepted = status === "selected" || status === "accepted";
    await this.logActivity(appId, "STATUS_CHANGE", {
      actorId: userId,
      fromStatus: existing.status,
      toStatus: status,
    });
    const updated = await this.prisma.ambassadorApplication.update({
      where: { id: appId },
      data: {
        status,
        acceptedAt: accepted ? (existing.acceptedAt ?? new Date()) : null,
        removedAt: accepted ? null : existing.removedAt,
      },
      include: { applicant: { include: { profile: true } } },
    });

    if (accepted || status === "rejected") {
      const type = accepted ? "APPLICATION_APPROVED" : "APPLICATION_REJECTED";
      const title = accepted
        ? `Your application to "${program.title}" was approved`
        : `Your application to "${program.title}" was not selected`;
      this.notificationsService
        .notify(updated.applicantId, type, title, undefined, {
          programId,
          applicationId: appId,
        })
        .catch(() => {});
    }

    return updated;
  }

  async getMyApplications(userId: string, query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where: { applicantId: userId },
        include: { program: { include: this.programInclude } },
        orderBy: { updatedAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.ambassadorApplication.count({
        where: { applicantId: userId },
      }),
    ]);

    const formatted = items.map((app) => ({
      id: app.id,
      status: app.withdrawnAt ? "withdrawn" : app.status,
      withdrawnAt: app.withdrawnAt,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
      program: {
        id: app.program.id,
        title: app.program.title,
        slug: app.program.slug,
        endDate: app.program.endDate,
        rewards: app.program.rewards,
      },
    }));

    return paginate(formatted, total, query);
  }

  async getMyApplicationDetail(applicationId: string, userId: string) {
    const application = await this.prisma.ambassadorApplication.findUnique({
      where: { id: applicationId },
      include: { program: { include: this.programInclude } },
    });

    if (!application || application.applicantId !== userId) {
      throw new NotFoundException("Application not found");
    }

    return {
      ...application,
      statusOverview: {
        currentStatus: application.withdrawnAt
          ? "withdrawn"
          : application.status,
        isWithdrawn: !!application.withdrawnAt,
        withdrawnAt: application.withdrawnAt,
        withdrawalReason: application.withdrawalReason,
      },
    };
  }

  async withdrawAmbassadorApplication(
    applicationId: string,
    userId: string,
    reason?: string,
  ) {
    const application = await this.prisma.ambassadorApplication.findUnique({
      where: { id: applicationId },
    });

    if (!application || application.applicantId !== userId) {
      throw new NotFoundException("Application not found");
    }
    if (application.withdrawnAt)
      throw new BadRequestException("Application already withdrawn");

    return this.prisma.ambassadorApplication.update({
      where: { id: applicationId },
      data: {
        withdrawnAt: new Date(),
        withdrawalReason: reason ?? null,
        status: "withdrawn",
      },
    });
  }

  private validateFormSchema(fields: any[]) {
    const validTypes = [
      "text",
      "textarea",
      "select",
      "multi-select",
      "radio",
      "checkbox",
      "file upload",
      "url",
      "email",
      "phone",
    ];
    for (const field of fields) {
      if (!field.label || !field.type) {
        throw new BadRequestException(
          "Each form field must have a label and type",
        );
      }
      if (!validTypes.includes(field.type)) {
        throw new BadRequestException(`Invalid field type: ${field.type}`);
      }
    }
  }

  private validateFormResponses(schema: any[], responses: any) {
    for (const field of schema) {
      if (field.required && !responses[field.id]) {
        throw new BadRequestException(`Field "${field.label}" is required`);
      }
    }
  }
}

/** Plain JSON copy so DTO class instances are stored as ordinary objects. */
function plain<T>(value: T): T | undefined {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
