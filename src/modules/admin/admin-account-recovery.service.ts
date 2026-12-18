import { randomBytes } from "crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AccountRecoveryStatus, AccountStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { MessagingService } from "../messaging/messaging.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  AdminRecoveryQueryDto,
  AnswerAssessmentStatus,
  ApproveRecoveryDto,
  BulkReviewRecoveryDto,
  InitiateRecoveryDto,
  RecoveryRiskLevel,
  RecoveryTab,
  RejectRecoveryDto,
  SaveRecoveryTemplateDto,
  SubmitRecoveryAnswersDto,
  UpdateRecoveryReviewDto,
  UpdateRecoverySettingsDto,
} from "./dto/admin-account-recovery.dto";

const CONFIG_ID = "default";
const RECOVERY_SUMMARY_CACHE_KEY = "admin:account-recovery:summary";
const RECOVERY_SUMMARY_TTL_SECONDS = 60;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RecoveryQuestion {
  id: string;
  text: string;
  enabled: boolean;
  required: boolean;
}

export interface RecoveryAnswerRecord {
  questionId: string;
  questionText: string;
  answer: string;
  assessment: AnswerAssessmentStatus;
}

export interface RecoveryTimelineEvent {
  type: string;
  label: string;
  actor: string;
  occurredAt: string;
}

const DEFAULT_RECOVERY_QUESTIONS: RecoveryQuestion[] = [
  {
    id: "q1",
    text: "Why was your account suspended or deleted, and do you take responsibility for the reason?",
    enabled: true,
    required: true,
  },
  {
    id: "q2",
    text: "Have you violated any Web3broadcast platform policies? If yes, which ones and how do you plan to comply going forward?",
    enabled: true,
    required: true,
  },
  {
    id: "q3",
    text: "Describe any steps you have taken since your account was removed to address the issue.",
    enabled: true,
    required: true,
  },
  {
    id: "q4",
    text: "Provide any documentation or evidence that supports your appeal (screenshots, receipts, communications).",
    enabled: true,
    required: false,
  },
  {
    id: "q5",
    text: "What value did your account bring to the Web3broadcast community and what will you contribute if restored?",
    enabled: true,
    required: true,
  },
  {
    id: "q6",
    text: "Confirm that you have read and agree to abide by the updated Web3broadcast Terms of Service.",
    enabled: true,
    required: true,
  },
  {
    id: "q7",
    text: "Is there anything else you would like the review team to consider before making a final decision?",
    enabled: false,
    required: false,
  },
];

const REQUEST_USER_SELECT = {
  id: true,
  email: true,
  originalEmail: true,
  role: true,
  status: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  profile: {
    select: {
      firstName: true,
      lastName: true,
      displayName: true,
      username: true,
      avatarKey: true,
      avatarColor: true,
      country: true,
      location: true,
    },
  },
} as const;

@Injectable()
export class AdminAccountRecoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
    private readonly messagingService: MessagingService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.redisService.del(RECOVERY_SUMMARY_CACHE_KEY),
      this.redisService.del("admin:account-actions:summary"),
      this.redisService.del("admin:users:summary"),
      this.redisService.delPattern("admin:dashboard:overview:*"),
      this.redisService.del("admin:dashboard:stats"),
    ]);
  }

  async getConfig() {
    let config = await this.prisma.accountRecoveryConfig.findUnique({
      where: { id: CONFIG_ID },
    });
    if (!config) {
      config = await this.prisma.accountRecoveryConfig.create({
        data: {
          id: CONFIG_ID,
          answerDeadlineDays: 7,
          minScoreToApprove: 60,
          questions:
            DEFAULT_RECOVERY_QUESTIONS as unknown as Prisma.InputJsonValue,
        },
      });
    }
    const questions = this._parseQuestions(config.questions);
    return {
      answerDeadlineDays: config.answerDeadlineDays,
      minScoreToApprove: config.minScoreToApprove,
      questions: questions.length ? questions : DEFAULT_RECOVERY_QUESTIONS,
      updatedAt: config.updatedAt,
    };
  }

  async updateSettings(dto: UpdateRecoverySettingsDto, actorId: string) {
    const existing = await this.getConfig();
    const updated = await this.prisma.accountRecoveryConfig.upsert({
      where: { id: CONFIG_ID },
      update: {
        answerDeadlineDays: dto.answerDeadlineDays,
        minScoreToApprove: dto.minScoreToApprove,
        updatedById: actorId,
      },
      create: {
        id: CONFIG_ID,
        answerDeadlineDays: dto.answerDeadlineDays,
        minScoreToApprove: dto.minScoreToApprove,
        questions: existing.questions as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "recovery.settings_updated",
        targetType: "account_recovery_config",
        targetId: CONFIG_ID,
        details: {
          answerDeadlineDays: dto.answerDeadlineDays,
          minScoreToApprove: dto.minScoreToApprove,
        },
      },
    });

    return {
      answerDeadlineDays: updated.answerDeadlineDays,
      minScoreToApprove: updated.minScoreToApprove,
      updatedAt: updated.updatedAt,
    };
  }

  async saveTemplate(dto: SaveRecoveryTemplateDto, actorId: string) {
    const normalized: RecoveryQuestion[] = dto.questions.map((q) => ({
      id: q.id.trim(),
      text: q.text.trim(),
      enabled: q.enabled,
      required: q.required ?? true,
    }));

    const existing = await this.getConfig();
    const updated = await this.prisma.accountRecoveryConfig.upsert({
      where: { id: CONFIG_ID },
      update: {
        questions: normalized as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
      create: {
        id: CONFIG_ID,
        answerDeadlineDays: existing.answerDeadlineDays,
        minScoreToApprove: existing.minScoreToApprove,
        questions: normalized as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "recovery.template_updated",
        targetType: "account_recovery_config",
        targetId: CONFIG_ID,
        details: {
          totalQuestions: normalized.length,
          enabledQuestions: normalized.filter((q) => q.enabled).length,
        },
      },
    });

    return {
      questions: normalized,
      updatedAt: updated.updatedAt,
    };
  }

  async getSummary() {
    const cached = await this.redisService.getJson<Record<string, unknown>>(
      RECOVERY_SUMMARY_CACHE_KEY,
    );
    if (cached) return cached;

    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const weekAgo = new Date(now.getTime() - 7 * dayMs);
    const todayStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );

    const [
      statusGroups,
      newThisWeek,
      submittedToday,
      approvedThisMonth,
      rejectedThisMonth,
    ] = await Promise.all([
      this.prisma.accountRecoveryRequest.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      this.prisma.accountRecoveryRequest.count({
        where: { createdAt: { gte: weekAgo } },
      }),
      this.prisma.accountRecoveryRequest.count({
        where: { answersSubmittedAt: { gte: todayStart } },
      }),
      this.prisma.accountRecoveryRequest.count({
        where: {
          status: AccountRecoveryStatus.APPROVED,
          decidedAt: { gte: monthStart },
        },
      }),
      this.prisma.accountRecoveryRequest.count({
        where: {
          status: AccountRecoveryStatus.REJECTED,
          decidedAt: { gte: monthStart },
        },
      }),
    ]);

    const countByStatus = new Map<AccountRecoveryStatus, number>();
    for (const g of statusGroups) {
      countByStatus.set(g.status, g._count._all);
    }

    const requestReceived =
      countByStatus.get(AccountRecoveryStatus.REQUEST_RECEIVED) ?? 0;
    const awaitingOnly =
      countByStatus.get(AccountRecoveryStatus.AWAITING_ANSWERS) ?? 0;
    const answersSubmitted =
      countByStatus.get(AccountRecoveryStatus.ANSWERS_SUBMITTED) ?? 0;
    const underReview =
      countByStatus.get(AccountRecoveryStatus.UNDER_REVIEW) ?? 0;
    const approved = countByStatus.get(AccountRecoveryStatus.APPROVED) ?? 0;
    const rejected = countByStatus.get(AccountRecoveryStatus.REJECTED) ?? 0;

    const total =
      requestReceived +
      awaitingOnly +
      answersSubmitted +
      underReview +
      approved +
      rejected;

    const summary = {
      kpis: {
        totalRequests: { count: total, newThisWeek },
        answersSubmitted: {
          count: answersSubmitted + underReview,
          submittedToday,
        },
        approvedThisMonth: { count: approvedThisMonth },
        rejectedThisMonth: { count: rejectedThisMonth },
      },
      tabCounts: {
        ALL: total,
        AWAITING_ANSWERS: requestReceived + awaitingOnly,
        READY_TO_REVIEW: answersSubmitted,
        UNDER_REVIEW: underReview,
        APPROVED: approved,
        REJECTED: rejected,
      },
    };

    await this.redisService.setJson(
      RECOVERY_SUMMARY_CACHE_KEY,
      summary,
      RECOVERY_SUMMARY_TTL_SECONDS,
    );
    return summary;
  }

  async listRequests(query: AdminRecoveryQueryDto) {
    const tab: RecoveryTab = query.tab ?? "ALL";
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const sort = query.sort ?? "newest";

    const where = this._buildListWhere(tab, query.search);
    const orderBy: Prisma.AccountRecoveryRequestOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ createdAt: "asc" }]
        : sort === "highest_score"
          ? [{ overallScore: "desc" }, { createdAt: "desc" }]
          : sort === "lowest_score"
            ? [{ overallScore: "asc" }, { createdAt: "desc" }]
            : [{ createdAt: "desc" }];

    const [items, total, summary, config] = await Promise.all([
      this.prisma.accountRecoveryRequest.findMany({
        where,
        include: { user: { select: REQUEST_USER_SELECT } },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.accountRecoveryRequest.count({ where }),
      this.getSummary(),
      this.getConfig(),
    ]);

    return {
      tab,
      summary,
      settings: {
        answerDeadlineDays: config.answerDeadlineDays,
        minScoreToApprove: config.minScoreToApprove,
      },
      data: items.map((r) => this._formatRequest(r)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async exportRequestsCsv(query: AdminRecoveryQueryDto): Promise<string> {
    const tab: RecoveryTab = query.tab ?? "ALL";
    const where = this._buildListWhere(tab, query.search);
    const items = await this.prisma.accountRecoveryRequest.findMany({
      where,
      include: { user: { select: REQUEST_USER_SELECT } },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });

    const header = [
      "Request ID",
      "User Name",
      "Handle",
      "Email",
      "Role",
      "Status",
      "Answered",
      "Score",
      "Risk Level",
      "Requested At",
      "Decided At",
    ];

    const lines = [
      header.join(","),
      ...items.map((r) => {
        const f = this._formatRequest(r);
        return [
          f.id,
          f.user.name,
          f.user.username ? `@${f.user.username}` : "",
          f.user.email,
          f.user.role,
          f.status,
          `${f.completion.answered}/${f.completion.total}`,
          f.overallScore !== null ? String(f.overallScore) : "",
          f.riskLevel ?? "",
          f.createdAt.toISOString(),
          f.decidedAt ? f.decidedAt.toISOString() : "",
        ]
          .map((v) => this._csvEscape(v))
          .join(",");
      }),
    ];

    return lines.join("\n");
  }

  async getRequestDetail(id: string) {
    const req = await this.prisma.accountRecoveryRequest.findUnique({
      where: { id },
      include: { user: { select: REQUEST_USER_SELECT } },
    });
    if (!req) throw new NotFoundException("Recovery request not found");
    return this._formatRequest(req);
  }

  async initiateRecovery(dto: InitiateRecoveryDto, actorId: string) {
    const raw = dto.identifier.trim();
    const handle = raw.startsWith("@") ? raw.slice(1) : raw;

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(UUID_REGEX.test(raw) ? [{ id: raw }] : []),
          { email: { equals: raw.toLowerCase(), mode: "insensitive" } },
          { originalEmail: { equals: raw.toLowerCase(), mode: "insensitive" } },
          {
            profile: {
              OR: [
                { username: { equals: handle, mode: "insensitive" } },
                { displayName: { contains: raw, mode: "insensitive" } },
              ],
            },
          },
        ],
      },
      select: REQUEST_USER_SELECT,
    });

    if (!user) {
      throw new NotFoundException(
        "No user found matching that handle, email, or name",
      );
    }

    const isRecoverable =
      Boolean(user.deletedAt) ||
      user.status === AccountStatus.FROZEN ||
      user.status === AccountStatus.DEACTIVATED;
    if (!isRecoverable) {
      throw new BadRequestException(
        "Account recovery can only be initiated for deleted, frozen, or hidden accounts",
      );
    }

    const activeExisting = await this.prisma.accountRecoveryRequest.findFirst({
      where: {
        userId: user.id,
        status: {
          in: [
            AccountRecoveryStatus.REQUEST_RECEIVED,
            AccountRecoveryStatus.AWAITING_ANSWERS,
            AccountRecoveryStatus.ANSWERS_SUBMITTED,
            AccountRecoveryStatus.UNDER_REVIEW,
          ],
        },
      },
    });
    if (activeExisting) {
      throw new ConflictException(
        "An active recovery request already exists for this user",
      );
    }

    const config = await this.getConfig();
    const enabledQuestions = config.questions.filter((q) => q.enabled);
    const sendNow = dto.sendQuestionnaire !== false;
    const now = new Date();
    const deadlineAt = sendNow
      ? new Date(
          now.getTime() + config.answerDeadlineDays * 24 * 60 * 60 * 1000,
        )
      : null;
    const token = randomBytes(32).toString("hex");

    const timeline: RecoveryTimelineEvent[] = [
      {
        type: "RECEIVED",
        label: "Recovery request initiated by admin",
        actor: "Admin",
        occurredAt: now.toISOString(),
      },
      ...(sendNow
        ? [
            {
              type: "QUESTIONNAIRE_SENT",
              label: "Questionnaire sent — awaiting response",
              actor: "Admin",
              occurredAt: now.toISOString(),
            },
          ]
        : []),
    ];

    const created = await this.prisma.accountRecoveryRequest.create({
      data: {
        userId: user.id,
        status: sendNow
          ? AccountRecoveryStatus.AWAITING_ANSWERS
          : AccountRecoveryStatus.REQUEST_RECEIVED,
        token,
        questionsSnapshot: enabledQuestions as unknown as Prisma.InputJsonValue,
        answers: [],
        timeline: timeline as unknown as Prisma.InputJsonValue,
        questionnaireSentAt: sendNow ? now : null,
        answerDeadlineAt: deadlineAt,
      },
      include: { user: { select: REQUEST_USER_SELECT } },
    });

    if (sendNow) {
      await this._sendQuestionnaireEmail(
        user,
        token,
        config.answerDeadlineDays,
      );
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "recovery.initiated",
        targetType: "account_recovery",
        targetId: created.id,
        details: { userId: user.id, sendQuestionnaire: sendNow },
      },
    });

    await this.invalidateCaches();
    return this._formatRequest(created);
  }

  async sendQuestionnaire(id: string, actorId: string) {
    const req = await this.prisma.accountRecoveryRequest.findUnique({
      where: { id },
      include: { user: { select: REQUEST_USER_SELECT } },
    });
    if (!req) throw new NotFoundException("Recovery request not found");

    const config = await this.getConfig();
    const enabledQuestions = config.questions.filter((q) => q.enabled);
    const now = new Date();
    const deadlineAt = new Date(
      now.getTime() + config.answerDeadlineDays * 24 * 60 * 60 * 1000,
    );
    const timeline = this._appendTimeline(req.timeline, {
      type: "QUESTIONNAIRE_SENT",
      label: "Questionnaire sent — awaiting response",
      actor: "Admin",
      occurredAt: now.toISOString(),
    });

    const updated = await this.prisma.accountRecoveryRequest.update({
      where: { id },
      data: {
        status: AccountRecoveryStatus.AWAITING_ANSWERS,
        questionsSnapshot: enabledQuestions as unknown as Prisma.InputJsonValue,
        questionnaireSentAt: now,
        answerDeadlineAt: deadlineAt,
        timeline: timeline as unknown as Prisma.InputJsonValue,
      },
      include: { user: { select: REQUEST_USER_SELECT } },
    });

    await this._sendQuestionnaireEmail(
      req.user,
      req.token,
      config.answerDeadlineDays,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "recovery.questionnaire_sent",
        targetType: "account_recovery",
        targetId: id,
        details: { userId: req.userId },
      },
    });

    await this.invalidateCaches();
    return this._formatRequest(updated);
  }

  async sendReminder(id: string, actorId: string) {
    const req = await this.prisma.accountRecoveryRequest.findUnique({
      where: { id },
      include: { user: { select: REQUEST_USER_SELECT } },
    });
    if (!req) throw new NotFoundException("Recovery request not found");
    if (req.status !== AccountRecoveryStatus.AWAITING_ANSWERS) {
      throw new BadRequestException(
        "Reminders can only be sent for requests awaiting user answers",
      );
    }

    const now = new Date();
    const timeline = this._appendTimeline(req.timeline, {
      type: "REMINDER_SENT",
      label: "Reminder sent to user",
      actor: "Admin",
      occurredAt: now.toISOString(),
    });

    await this.prisma.accountRecoveryRequest.update({
      where: { id },
      data: {
        lastReminderSentAt: now,
        timeline: timeline as unknown as Prisma.InputJsonValue,
      },
    });

    const recipientEmail = req.user.originalEmail ?? req.user.email;
    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    await this.emailService.sendNotificationEmail(
      recipientEmail,
      this._resolveName(req.user),
      "Reminder: Complete your account recovery questionnaire",
      "Your account recovery questionnaire is still awaiting your response. Please complete it before the deadline so our team can review your appeal.",
      `${frontendUrl}/account-recovery/${req.token}`,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "recovery.reminder_sent",
        targetType: "account_recovery",
        targetId: id,
        details: { userId: req.userId },
      },
    });

    return { requestId: id, remindedAt: now.toISOString() };
  }

  async updateReview(
    id: string,
    dto: UpdateRecoveryReviewDto,
    actorId: string,
  ) {
    const req = await this.prisma.accountRecoveryRequest.findUnique({
      where: { id },
      include: { user: { select: REQUEST_USER_SELECT } },
    });
    if (!req) throw new NotFoundException("Recovery request not found");

    const now = new Date();
    let answers = this._parseAnswers(req.answers);
    if (dto.answerAssessments?.length) {
      const assessMap = new Map(
        dto.answerAssessments.map((a) => [a.questionId, a.status]),
      );
      answers = answers.map((a) => ({
        ...a,
        assessment: assessMap.get(a.questionId) ?? a.assessment,
      }));
    }

    const nextScore = dto.overallScore ?? req.overallScore;
    const nextRisk =
      dto.riskLevel ??
      (nextScore !== null ? this._scoreToRisk(nextScore) : req.riskLevel);

    const shouldTransitionToReview =
      dto.markUnderReview !== false &&
      req.status === AccountRecoveryStatus.ANSWERS_SUBMITTED;

    const timeline = shouldTransitionToReview
      ? this._appendTimeline(req.timeline, {
          type: "UNDER_REVIEW",
          label: "Under admin review",
          actor: "Admin",
          occurredAt: now.toISOString(),
        })
      : this._parseTimeline(req.timeline);

    const updated = await this.prisma.accountRecoveryRequest.update({
      where: { id },
      data: {
        status: shouldTransitionToReview
          ? AccountRecoveryStatus.UNDER_REVIEW
          : req.status,
        overallScore: nextScore,
        riskLevel: nextRisk,
        adminNotes:
          dto.adminNotes !== undefined ? dto.adminNotes : req.adminNotes,
        answers: answers as unknown as Prisma.InputJsonValue,
        reviewedById: actorId,
        timeline: timeline as unknown as Prisma.InputJsonValue,
      },
      include: { user: { select: REQUEST_USER_SELECT } },
    });

    await this.invalidateCaches();
    return this._formatRequest(updated);
  }

  async approveRequest(id: string, dto: ApproveRecoveryDto, actorId: string) {
    const req = await this.prisma.accountRecoveryRequest.findUnique({
      where: { id },
      include: { user: { select: REQUEST_USER_SELECT } },
    });
    if (!req) throw new NotFoundException("Recovery request not found");
    if (req.status === AccountRecoveryStatus.APPROVED) {
      throw new BadRequestException("Recovery request is already approved");
    }

    const now = new Date();
    const conditions = dto.conditionsOfReinstatement?.trim() || null;

    const emailToRestore = req.user.originalEmail || req.user.email;
    if (req.user.deletedAt) {
      const conflict = await this.prisma.user.findFirst({
        where: { email: emailToRestore, id: { not: req.userId } },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictException(
          "Cannot restore account because the original email address is already in use",
        );
      }
    }

    const timeline = this._appendTimeline(req.timeline, {
      type: "APPROVED",
      label: "Recovery approved and account restored",
      actor: "Admin",
      occurredAt: now.toISOString(),
    });

    const [updated] = await this.prisma.$transaction([
      this.prisma.accountRecoveryRequest.update({
        where: { id },
        data: {
          status: AccountRecoveryStatus.APPROVED,
          conditionsOfReinstatement: conditions,
          reviewedById: actorId,
          decidedAt: now,
          timeline: timeline as unknown as Prisma.InputJsonValue,
        },
        include: { user: { select: REQUEST_USER_SELECT } },
      }),
      this.prisma.user.update({
        where: { id: req.userId },
        data: {
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          ...(req.user.deletedAt
            ? { email: emailToRestore, originalEmail: null }
            : {}),
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "recovery.approved",
          targetType: "account_recovery",
          targetId: id,
          details: { userId: req.userId, conditions },
        },
      }),
    ]);

    const welcomeBody = conditions
      ? `Welcome back! Your account has been restored. Conditions of reinstatement: ${conditions}`
      : "Welcome back! Your account recovery appeal has been approved and full access has been restored.";

    await Promise.allSettled([
      this.messagingService.sendSystemMessage(
        req.userId,
        "Account Recovery Approved",
        welcomeBody,
      ),
      this.notificationsService.notify(
        req.userId,
        "ACCOUNT_STATUS_UPDATE",
        "Account restored",
        welcomeBody,
        { recoveryRequestId: id },
      ),
    ]);

    await this.invalidateCaches();
    return this._formatRequest(updated);
  }

  async rejectRequest(id: string, dto: RejectRecoveryDto, actorId: string) {
    const req = await this.prisma.accountRecoveryRequest.findUnique({
      where: { id },
      include: { user: { select: REQUEST_USER_SELECT } },
    });
    if (!req) throw new NotFoundException("Recovery request not found");

    const now = new Date();
    const reason = dto.reason?.trim() || null;
    const timeline = this._appendTimeline(req.timeline, {
      type: "REJECTED",
      label: reason
        ? `Recovery request rejected — ${reason}`
        : "Recovery request rejected",
      actor: "Admin",
      occurredAt: now.toISOString(),
    });

    const [updated] = await this.prisma.$transaction([
      this.prisma.accountRecoveryRequest.update({
        where: { id },
        data: {
          status: AccountRecoveryStatus.REJECTED,
          rejectReason: reason,
          reviewedById: actorId,
          decidedAt: now,
          timeline: timeline as unknown as Prisma.InputJsonValue,
        },
        include: { user: { select: REQUEST_USER_SELECT } },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "recovery.rejected",
          targetType: "account_recovery",
          targetId: id,
          details: { userId: req.userId, reason },
        },
      }),
    ]);

    const recipientEmail = req.user.originalEmail ?? req.user.email;
    await this.emailService
      .sendNotificationEmail(
        recipientEmail,
        this._resolveName(req.user),
        "Account Recovery Decision",
        reason
          ? `Your account recovery request was not approved. Reason: ${reason}`
          : "Your account recovery request was reviewed and could not be approved at this time.",
      )
      .catch(() => {});

    await this.invalidateCaches();
    return this._formatRequest(updated);
  }

  async bulkReview(dto: BulkReviewRecoveryDto, actorId: string) {
    const eligibleStatuses = [
      AccountRecoveryStatus.ANSWERS_SUBMITTED,
      AccountRecoveryStatus.UNDER_REVIEW,
    ];

    const requests = await this.prisma.accountRecoveryRequest.findMany({
      where: {
        status: { in: eligibleStatuses },
        ...(dto.requestIds?.length ? { id: { in: dto.requestIds } } : {}),
      },
      select: { id: true },
      take: 200,
    });

    let affectedCount = 0;
    const skippedIds: string[] = [];

    for (const r of requests) {
      try {
        if (dto.decision === "APPROVE") {
          await this.approveRequest(
            r.id,
            { conditionsOfReinstatement: dto.conditionsOfReinstatement },
            actorId,
          );
        } else {
          await this.rejectRequest(r.id, { reason: dto.reason }, actorId);
        }
        affectedCount++;
      } catch {
        skippedIds.push(r.id);
      }
    }

    await this.invalidateCaches();
    return {
      decision: dto.decision,
      affectedCount,
      skippedIds,
    };
  }

  async getQuestionnaireByToken(token: string) {
    const req = await this.prisma.accountRecoveryRequest.findUnique({
      where: { token },
      include: { user: { select: REQUEST_USER_SELECT } },
    });
    if (!req) throw new NotFoundException("Recovery questionnaire not found");

    const isExpired =
      req.answerDeadlineAt && req.answerDeadlineAt.getTime() < Date.now();
    const questions = this._parseQuestions(req.questionsSnapshot);

    return {
      id: req.id,
      status: req.status,
      isExpired: Boolean(isExpired),
      answerDeadlineAt: req.answerDeadlineAt,
      userName: this._resolveName(req.user),
      questions,
    };
  }

  async submitAnswersByToken(token: string, dto: SubmitRecoveryAnswersDto) {
    const req = await this.prisma.accountRecoveryRequest.findUnique({
      where: { token },
    });
    if (!req) throw new NotFoundException("Recovery questionnaire not found");

    if (
      req.status !== AccountRecoveryStatus.AWAITING_ANSWERS &&
      req.status !== AccountRecoveryStatus.REQUEST_RECEIVED
    ) {
      throw new BadRequestException(
        "Answers have already been submitted for this recovery request",
      );
    }

    if (req.answerDeadlineAt && req.answerDeadlineAt.getTime() < Date.now()) {
      throw new BadRequestException(
        "The deadline to submit this recovery questionnaire has passed",
      );
    }

    const questions = this._parseQuestions(req.questionsSnapshot);
    const answerById = new Map(
      dto.answers.map((a) => [a.questionId, a.answer.trim()]),
    );

    const formattedAnswers: RecoveryAnswerRecord[] = questions.map((q) => {
      const answer = answerById.get(q.id) ?? "";
      const assessment: AnswerAssessmentStatus =
        answer.length >= 40 ? "PASS" : answer.length >= 15 ? "NEUTRAL" : "FAIL";
      return {
        questionId: q.id,
        questionText: q.text,
        answer,
        assessment,
      };
    });

    const overallScore = this._computeInitialScore(formattedAnswers);
    const riskLevel = this._scoreToRisk(overallScore);
    const now = new Date();
    const timeline = this._appendTimeline(req.timeline, {
      type: "ANSWERS_SUBMITTED",
      label: "Answers submitted by user",
      actor: "User",
      occurredAt: now.toISOString(),
    });

    await this.prisma.accountRecoveryRequest.update({
      where: { id: req.id },
      data: {
        status: AccountRecoveryStatus.ANSWERS_SUBMITTED,
        answers: formattedAnswers as unknown as Prisma.InputJsonValue,
        overallScore,
        riskLevel,
        answersSubmittedAt: now,
        timeline: timeline as unknown as Prisma.InputJsonValue,
      },
    });

    await this.invalidateCaches();
    return {
      requestId: req.id,
      status: AccountRecoveryStatus.ANSWERS_SUBMITTED,
      submittedAt: now.toISOString(),
    };
  }

  private async _sendQuestionnaireEmail(
    user: Prisma.UserGetPayload<{ select: typeof REQUEST_USER_SELECT }>,
    token: string,
    deadlineDays: number,
  ) {
    const recipientEmail = user.originalEmail ?? user.email;
    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const link = `${frontendUrl}/account-recovery/${token}`;
    await this.emailService
      .sendNotificationEmail(
        recipientEmail,
        this._resolveName(user),
        "Web3Broadcast Account Recovery Questionnaire",
        `We have initiated the account recovery review process for your account. Please complete the questionnaire within ${deadlineDays} days so our team can review your appeal.`,
        link,
      )
      .catch(() => {});
  }

  private _buildListWhere(
    tab: RecoveryTab,
    search?: string,
  ): Prisma.AccountRecoveryRequestWhereInput {
    const where: Prisma.AccountRecoveryRequestWhereInput = {};

    if (tab === "AWAITING_ANSWERS") {
      where.status = {
        in: [
          AccountRecoveryStatus.REQUEST_RECEIVED,
          AccountRecoveryStatus.AWAITING_ANSWERS,
        ],
      };
    } else if (tab === "READY_TO_REVIEW") {
      where.status = AccountRecoveryStatus.ANSWERS_SUBMITTED;
    } else if (tab === "UNDER_REVIEW") {
      where.status = AccountRecoveryStatus.UNDER_REVIEW;
    } else if (tab === "APPROVED") {
      where.status = AccountRecoveryStatus.APPROVED;
    } else if (tab === "REJECTED") {
      where.status = AccountRecoveryStatus.REJECTED;
    }

    if (search?.trim()) {
      const term = search.trim();
      const handle = term.startsWith("@") ? term.slice(1) : term;
      where.user = {
        OR: [
          { email: { contains: term, mode: "insensitive" } },
          { originalEmail: { contains: term, mode: "insensitive" } },
          {
            profile: {
              OR: [
                { firstName: { contains: term, mode: "insensitive" } },
                { lastName: { contains: term, mode: "insensitive" } },
                { displayName: { contains: term, mode: "insensitive" } },
                { username: { contains: handle, mode: "insensitive" } },
              ],
            },
          },
        ],
      };
    }

    return where;
  }

  private _formatRequest(
    req: Prisma.AccountRecoveryRequestGetPayload<{
      include: { user: { select: typeof REQUEST_USER_SELECT } };
    }>,
  ) {
    const questions = this._parseQuestions(req.questionsSnapshot);
    const answers = this._parseAnswers(req.answers);
    const answeredCount = answers.filter(
      (a) => a.answer.trim().length > 0,
    ).length;
    const totalQuestions = questions.length || answers.length;
    const displayEmail = req.user.originalEmail ?? req.user.email;
    const name = this._resolveName(req.user);

    return {
      id: req.id,
      userId: req.userId,
      status: req.status,
      step: this._statusToStep(req.status),
      overallScore: req.overallScore,
      riskLevel: req.riskLevel,
      adminNotes: req.adminNotes,
      conditionsOfReinstatement: req.conditionsOfReinstatement,
      rejectReason: req.rejectReason,
      completion: {
        answered: answeredCount,
        total: totalQuestions,
      },
      questions,
      answers,
      timeline: this._parseTimeline(req.timeline),
      questionnaireSentAt: req.questionnaireSentAt,
      answerDeadlineAt: req.answerDeadlineAt,
      answersSubmittedAt: req.answersSubmittedAt,
      lastReminderSentAt: req.lastReminderSentAt,
      decidedAt: req.decidedAt,
      createdAt: req.createdAt,
      user: {
        id: req.user.id,
        name,
        initials: this._computeInitials(name),
        username: req.user.profile?.username ?? null,
        email: displayEmail,
        role: req.user.role,
        status: req.user.status,
        country:
          req.user.profile?.country ?? req.user.profile?.location ?? null,
        avatarKey: req.user.profile?.avatarKey ?? null,
        avatarColor: req.user.profile?.avatarColor ?? null,
        deletedAt: req.user.deletedAt ?? req.user.updatedAt,
      },
    };
  }

  private _statusToStep(status: AccountRecoveryStatus): number {
    switch (status) {
      case AccountRecoveryStatus.REQUEST_RECEIVED:
        return 1;
      case AccountRecoveryStatus.AWAITING_ANSWERS:
        return 2;
      case AccountRecoveryStatus.ANSWERS_SUBMITTED:
        return 3;
      case AccountRecoveryStatus.UNDER_REVIEW:
        return 4;
      case AccountRecoveryStatus.APPROVED:
      case AccountRecoveryStatus.REJECTED:
        return 5;
    }
  }

  private _computeInitialScore(answers: RecoveryAnswerRecord[]): number {
    if (answers.length === 0) return 0;
    const points = answers.reduce((sum, a) => {
      if (a.assessment === "PASS") return sum + 100;
      if (a.assessment === "NEUTRAL") return sum + 60;
      return sum + 20;
    }, 0);
    return Math.round(points / answers.length);
  }

  private _scoreToRisk(score: number): RecoveryRiskLevel {
    if (score >= 65) return "LOW";
    if (score >= 45) return "MEDIUM";
    return "HIGH";
  }

  private _parseQuestions(raw: Prisma.JsonValue): RecoveryQuestion[] {
    if (!Array.isArray(raw)) return [];
    return raw as unknown as RecoveryQuestion[];
  }

  private _parseAnswers(raw: Prisma.JsonValue): RecoveryAnswerRecord[] {
    if (!Array.isArray(raw)) return [];
    return raw as unknown as RecoveryAnswerRecord[];
  }

  private _parseTimeline(raw: Prisma.JsonValue): RecoveryTimelineEvent[] {
    if (!Array.isArray(raw)) return [];
    return raw as unknown as RecoveryTimelineEvent[];
  }

  private _appendTimeline(
    raw: Prisma.JsonValue,
    event: RecoveryTimelineEvent,
  ): RecoveryTimelineEvent[] {
    return [event, ...this._parseTimeline(raw)];
  }

  private _resolveName(user: {
    email: string;
    originalEmail?: string | null;
    profile: {
      firstName: string | null;
      lastName: string | null;
      displayName: string | null;
      username: string | null;
    } | null;
  }): string {
    const full =
      `${user.profile?.firstName ?? ""} ${user.profile?.lastName ?? ""}`.trim();
    const email = user.originalEmail ?? user.email;
    return (
      user.profile?.displayName?.trim() ||
      full ||
      user.profile?.username?.trim() ||
      email.split("@")[0]
    );
  }

  private _computeInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  private _csvEscape(value: string): string {
    return escapeCsvCell(value);
  }
}
