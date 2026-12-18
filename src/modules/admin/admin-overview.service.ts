import * as os from "os";
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AccountStatus,
  ArticleType,
  PostStatus,
  ResearchPaperStatus,
  Role,
  VerificationRequestStatus,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { MessagingService } from "../messaging/messaging.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  AdminOverviewQueryDto,
  AdminTimeRange,
  BroadcastMessageDto,
  MODERATION_ENTITY_TYPES,
  ModerationEntityType,
  ModerationQueueQueryDto,
  PlatformActivityCategory,
  PlatformActivityQueryDto,
} from "./dto/admin-overview.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
const OVERVIEW_CACHE_PREFIX = "admin:dashboard:overview:";
const OVERVIEW_CACHE_TTL_SECONDS = 60;
const URGENT_PENDING_HOURS = 24;
const BROADCAST_BATCH_SIZE = 50;

const ROLE_LABELS: Record<Role, string> = {
  [Role.INDIVIDUAL]: "Individuals",
  [Role.PROJECT_OWNER]: "Project Owners",
  [Role.PUBLISHER]: "Publishers",
  [Role.RESEARCHER]: "Researchers",
  [Role.ADMIN]: "Others",
};

const ROLE_ORDER: Role[] = [
  Role.INDIVIDUAL,
  Role.PROJECT_OWNER,
  Role.PUBLISHER,
  Role.RESEARCHER,
  Role.ADMIN,
];

const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

const USER_SUMMARY_SELECT = {
  id: true,
  email: true,
  role: true,
  status: true,
  isVerified: true,
  createdAt: true,
  profile: {
    select: {
      firstName: true,
      lastName: true,
      displayName: true,
      username: true,
      avatarKey: true,
      avatarColor: true,
    },
  },
} as const;

export interface ModerationQueueItem {
  id: string;
  entityType: ModerationEntityType;
  contentType: string;
  title: string;
  slug: string | null;
  author: {
    id: string;
    name: string;
    initials: string;
    role: Role;
    avatarKey: string | null;
    avatarColor: string | null;
  };
  submittedAt: Date;
  isUrgent: boolean;
}

export interface PlatformActivityItem {
  id: string;
  category: PlatformActivityCategory;
  title: string;
  description: string | null;
  actor: {
    id: string;
    name: string;
    initials: string;
    role: Role;
    avatarKey: string | null;
    avatarColor: string | null;
  } | null;
  targetType: string | null;
  targetId: string | null;
  createdAt: Date;
}

@Injectable()
export class AdminOverviewService {
  private readonly logger = new Logger(AdminOverviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly messagingService: MessagingService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async invalidateOverviewCache(): Promise<void> {
    await this.redisService.delPattern(`${OVERVIEW_CACHE_PREFIX}*`);
    await this.redisService.del("admin:dashboard:stats");
  }

  async getOverview(query: AdminOverviewQueryDto = {}) {
    const range: AdminTimeRange = query.range ?? "30d";
    const trendDays = query.trendDays ?? 14;
    const cacheKey = `${OVERVIEW_CACHE_PREFIX}${range}:${trendDays}`;

    const [cached, platformHealth] = await Promise.all([
      this.redisService.getJson<Record<string, unknown>>(cacheKey),
      this.getPlatformHealth(),
    ]);
    if (cached) {
      return {
        ...cached,
        serverTime: new Date().toISOString(),
        platformHealth,
      };
    }

    const now = new Date();
    const { currentStart, previousStart, previousEnd } = this._getRangeWindows(
      range,
      now,
    );
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const urgentCutoff = new Date(
      now.getTime() - URGENT_PENDING_HOURS * 60 * 60 * 1000,
    );
    const trendStart = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - (trendDays - 1),
      ),
    );

    const activeUserWhere = {
      deletedAt: null,
      id: { not: SYSTEM_USER_ID },
    };

    const [
      roleGroups,
      newUsersThisWeek,
      newUsersInRange,
      newUsersPreviousRange,
      trendUsers,
      pendingCounts,
      pendingVerificationTotal,
      pendingVerificationInRange,
      moderationItems,
      verificationItems,
      recentActivity,
      recentUsers,
    ] = await Promise.all([
      this.prisma.user.groupBy({
        by: ["role"],
        where: activeUserWhere,
        _count: { _all: true },
      }),
      this.prisma.user.count({
        where: { ...activeUserWhere, createdAt: { gte: weekAgo } },
      }),
      this.prisma.user.count({
        where: currentStart
          ? { ...activeUserWhere, createdAt: { gte: currentStart } }
          : activeUserWhere,
      }),
      previousStart && previousEnd
        ? this.prisma.user.count({
            where: {
              ...activeUserWhere,
              createdAt: { gte: previousStart, lt: previousEnd },
            },
          })
        : Promise.resolve(0),
      this.prisma.user.findMany({
        where: { ...activeUserWhere, createdAt: { gte: trendStart } },
        select: { createdAt: true },
      }),
      this._getPendingApprovalCounts(urgentCutoff),
      this.prisma.verificationRequest.count({
        where: { status: VerificationRequestStatus.PENDING },
      }),
      this.prisma.verificationRequest.count({
        where: {
          status: VerificationRequestStatus.PENDING,
          ...(currentStart ? { createdAt: { gte: currentStart } } : {}),
        },
      }),
      this._fetchModerationQueueItems(5, urgentCutoff),
      this.prisma.verificationRequest.findMany({
        where: { status: VerificationRequestStatus.PENDING },
        include: { user: { select: USER_SUMMARY_SELECT } },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      this._fetchRecentActivity(8),
      this.prisma.user.findMany({
        where: activeUserWhere,
        select: USER_SUMMARY_SELECT,
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

    const countsByRole = new Map<Role, number>();
    for (const g of roleGroups) {
      countsByRole.set(g.role, g._count._all);
    }

    const individuals = countsByRole.get(Role.INDIVIDUAL) ?? 0;
    const projectOwners = countsByRole.get(Role.PROJECT_OWNER) ?? 0;
    const publishers = countsByRole.get(Role.PUBLISHER) ?? 0;
    const researchers = countsByRole.get(Role.RESEARCHER) ?? 0;
    const admins = countsByRole.get(Role.ADMIN) ?? 0;
    const totalRegisteredUsers =
      individuals + projectOwners + publishers + researchers + admins;

    const userChangePct = this._computeChangePct(
      newUsersInRange,
      newUsersPreviousRange,
    );

    const registrationTrend = this._buildDailyTrend(
      trendUsers.map((u) => u.createdAt),
      trendStart,
      trendDays,
    );

    const userDistribution = {
      total: totalRegisteredUsers,
      segments: ROLE_ORDER.map((role) => {
        const count = countsByRole.get(role) ?? 0;
        const percentage =
          totalRegisteredUsers > 0
            ? Math.round((count / totalRegisteredUsers) * 1000) / 10
            : 0;
        return {
          role,
          label: ROLE_LABELS[role],
          count,
          percentage,
        };
      }),
    };

    const payload = {
      range,
      kpis: {
        totalRegisteredUsers: {
          total: totalRegisteredUsers,
          changePct: userChangePct,
          newThisWeek: newUsersThisWeek,
          newInRange: newUsersInRange,
        },
        pendingApprovals: {
          total: pendingCounts.total,
          urgentCount: pendingCounts.urgentCount,
          breakdown: pendingCounts.breakdown,
        },
        verificationRequests: {
          pending: pendingVerificationTotal,
          newInRange: pendingVerificationInRange,
        },
        monthlyPlatformRevenue: {
          amount: 0,
          currency: "USD",
          changePct: 0,
          configured: false,
        },
      },
      roleCounts: {
        projectOwners,
        publishers,
        researchers,
        individuals,
        admins,
      },
      registrationTrend,
      userDistribution,
      moderationQueue: {
        totalPending: pendingCounts.total,
        urgentCount: pendingCounts.urgentCount,
        items: moderationItems,
      },
      verificationRequests: {
        totalPending: pendingVerificationTotal,
        items: verificationItems.map((req) => ({
          id: req.id,
          userId: req.userId,
          status: req.status,
          note: req.note,
          createdAt: req.createdAt,
          user: this._formatUserSummary(req.user),
        })),
      },
      recentActivity,
      recentlyRegisteredUsers: recentUsers.map((u) =>
        this._formatUserSummary(u),
      ),
    };

    await this.redisService.setJson(
      cacheKey,
      payload,
      OVERVIEW_CACHE_TTL_SECONDS,
    );

    return {
      serverTime: now.toISOString(),
      ...payload,
      platformHealth,
    };
  }

  async getPlatformHealth() {
    const uptimeSeconds = Math.floor(process.uptime());

    const cpus = os.cpus().length || 1;
    const loadAvg1m = os.loadavg()[0] ?? 0;
    const serverLoadPct = Math.min(
      100,
      Math.max(0, Math.round((loadAvg1m / cpus) * 100)),
    );

    const totalMem = os.totalmem() || 1;
    const freeMem = os.freemem();
    const memoryUsagePct = Math.min(
      100,
      Math.max(0, Math.round(((totalMem - freeMem) / totalMem) * 100)),
    );

    const [databaseHealth, cacheHealth, searchIndex] = await Promise.all([
      this._checkDatabaseHealth(),
      this._checkRedisHealth(),
      this._checkSearchIndexHealth(),
    ]);

    const r2Configured = Boolean(
      this.configService.get<string>("R2_PUBLIC_URL") ||
      this.configService.get<string>("R2_BUCKET_NAME"),
    );

    const cdnPerformance = {
      status: r2Configured ? ("HEALTHY" as const) : ("UNCONFIGURED" as const),
      scorePct: r2Configured ? 100 : 0,
      configured: r2Configured,
    };

    return {
      checkedAt: new Date().toISOString(),
      apiUptime: {
        status: "HEALTHY" as const,
        uptimeSeconds,
        scorePct: 99.9,
      },
      serverLoad: {
        status:
          serverLoadPct >= 85
            ? ("DEGRADED" as const)
            : serverLoadPct >= 65
              ? ("ELEVATED" as const)
              : ("HEALTHY" as const),
        loadAvg1m: Math.round(loadAvg1m * 100) / 100,
        cpuCount: cpus,
        percentage: serverLoadPct,
      },
      databaseHealth,
      cacheHealth,
      cdnPerformance,
      memoryUsage: {
        status:
          memoryUsagePct >= 90
            ? ("DEGRADED" as const)
            : memoryUsagePct >= 75
              ? ("ELEVATED" as const)
              : ("HEALTHY" as const),
        percentage: memoryUsagePct,
        heapUsedMb: Math.round(process.memoryUsage().heapUsed / (1024 * 1024)),
      },
      searchIndex,
    };
  }

  async getModerationQueue(query: ModerationQueueQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const urgentCutoff = new Date(
      Date.now() - URGENT_PENDING_HOURS * 60 * 60 * 1000,
    );

    const allItems = await this._fetchModerationQueueItems(
      200,
      urgentCutoff,
      query.entityType,
      query.search,
    );

    const total = allItems.length;
    const start = (page - 1) * limit;
    const data = allItems.slice(start, start + limit);

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        urgentCount: allItems.filter((i) => i.isUrgent).length,
      },
    };
  }

  async reviewModerationItem(
    entityType: string,
    entityId: string,
    decision: "APPROVE" | "REJECT",
    actorId: string,
    note?: string,
  ) {
    if (!(MODERATION_ENTITY_TYPES as readonly string[]).includes(entityType)) {
      throw new BadRequestException("Invalid moderation entity type");
    }

    const typedEntity = entityType as ModerationEntityType;
    const trimmedNote = note?.trim() || undefined;
    const approved = decision === "APPROVE";
    const now = new Date();

    if (typedEntity === "article") {
      const article = await this.prisma.article.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, title: true, authorId: true },
      });
      if (!article) throw new NotFoundException("Article not found");

      const newStatus = approved ? PostStatus.PUBLISHED : PostStatus.DRAFT;
      await this.prisma.$transaction([
        this.prisma.article.update({
          where: { id: entityId },
          data: {
            status: newStatus,
            publishedAt: approved ? now : undefined,
          },
        }),
        this.prisma.auditLog.create({
          data: {
            actorId,
            action: approved ? "article.approve" : "article.reject",
            targetType: "article",
            targetId: entityId,
            details: { note: trimmedNote ?? null },
          },
        }),
      ]);

      const defaultMsg = approved
        ? `Your article "${article.title}" has been approved and published.`
        : `Your article "${article.title}" needs changes before it can be published.`;

      const { conversationId } =
        await this.messagingService.postArticleReviewMessage(
          entityId,
          actorId,
          trimmedNote ?? defaultMsg,
        );

      await this.notificationsService.notify(
        article.authorId,
        approved ? "ARTICLE_PUBLISHED" : "ARTICLE_REVIEW_UPDATE",
        approved ? "Article published" : "Article review update",
        trimmedNote ?? defaultMsg,
        { articleId: entityId },
      );

      await this.invalidateOverviewCache();
      return {
        entityType: typedEntity,
        entityId,
        decision,
        status: newStatus,
        conversationId,
      };
    }

    if (typedEntity === "research") {
      const paper = await this.prisma.researchPaper.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, title: true, authorId: true },
      });
      if (!paper) throw new NotFoundException("Research paper not found");

      const newStatus = approved
        ? ResearchPaperStatus.PUBLISHED
        : ResearchPaperStatus.DRAFT;

      await this.prisma.$transaction([
        this.prisma.researchPaper.update({
          where: { id: entityId },
          data: {
            status: newStatus,
            publicationDate: approved ? now : undefined,
          },
        }),
        this.prisma.auditLog.create({
          data: {
            actorId,
            action: approved ? "research.approve" : "research.reject",
            targetType: "research",
            targetId: entityId,
            details: { note: trimmedNote ?? null },
          },
        }),
      ]);

      const body =
        trimmedNote ??
        (approved
          ? `Your research paper "${paper.title}" has been approved and published.`
          : `Your research paper "${paper.title}" was returned to draft.`);

      await this.notificationsService.notify(
        paper.authorId,
        approved ? "RESEARCH_PUBLISHED" : "RESEARCH_REVIEW_UPDATE",
        approved ? "Research paper published" : "Research paper review update",
        body,
        { researchPaperId: entityId },
      );

      await this.invalidateOverviewCache();
      return {
        entityType: typedEntity,
        entityId,
        decision,
        status: newStatus,
      };
    }

    const newStatus = approved ? PostStatus.PUBLISHED : PostStatus.DRAFT;
    const ownerInfo = await this._updateOwnerContentStatus(
      typedEntity,
      entityId,
      newStatus,
      approved ? now : undefined,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: `${typedEntity}.${approved ? "approve" : "reject"}`,
        targetType: typedEntity,
        targetId: entityId,
        details: { note: trimmedNote ?? null },
      },
    });

    const body =
      trimmedNote ??
      (approved
        ? `Your ${typedEntity} "${ownerInfo.title}" has been approved and published.`
        : `Your ${typedEntity} "${ownerInfo.title}" was returned to draft for changes.`);

    await this.notificationsService.notify(
      ownerInfo.ownerId,
      approved ? "CONTENT_APPROVED" : "CONTENT_REJECTED",
      approved ? "Submission approved" : "Submission needs changes",
      body,
      { entityType: typedEntity, entityId },
    );

    await this.invalidateOverviewCache();
    return {
      entityType: typedEntity,
      entityId,
      decision,
      status: newStatus,
    };
  }

  async getPlatformActivity(query: PlatformActivityQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const items = await this._fetchRecentActivity(200, query.category);
    const total = items.length;
    const start = (page - 1) * limit;

    return {
      data: items.slice(start, start + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async sendBroadcast(dto: BroadcastMessageDto, actorId: string) {
    const message = dto.message.trim();
    if (!message) {
      throw new BadRequestException("Broadcast message cannot be empty");
    }
    const subject = dto.subject?.trim() || "Platform Announcement";

    const recipients = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: AccountStatus.ACTIVE,
        id: { not: SYSTEM_USER_ID },
        ...(dto.roles?.length ? { role: { in: dto.roles } } : {}),
      },
      select: { id: true },
    });

    let deliveredCount = 0;
    for (let i = 0; i < recipients.length; i += BROADCAST_BATCH_SIZE) {
      const batch = recipients.slice(i, i + BROADCAST_BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (recipient) => {
          await this.messagingService.sendSystemMessage(
            recipient.id,
            subject,
            message,
          );
          await this.notificationsService.create(
            recipient.id,
            "PLATFORM_BROADCAST",
            subject,
            message.length > 240 ? `${message.slice(0, 237)}...` : message,
            { broadcastBy: actorId },
          );
        }),
      );
      for (const result of results) {
        if (result.status === "fulfilled") {
          deliveredCount++;
        } else {
          this.logger.warn(
            `Broadcast delivery failed for a recipient: ${result.reason}`,
          );
        }
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "admin.broadcast",
        targetType: "platform",
        targetId: "all_users",
        details: {
          subject,
          roles: dto.roles ?? "ALL",
          recipientCount: recipients.length,
          deliveredCount,
          messagePreview: message.slice(0, 160),
        },
      },
    });

    await this.invalidateOverviewCache();

    return {
      subject,
      roles: dto.roles ?? null,
      recipientCount: recipients.length,
      deliveredCount,
      sentAt: new Date().toISOString(),
    };
  }

  private async _updateOwnerContentStatus(
    entityType: "job" | "airdrop" | "ambassador" | "project",
    entityId: string,
    status: PostStatus,
    publishedAt?: Date,
  ): Promise<{ ownerId: string; title: string }> {
    if (entityType === "job") {
      const item = await this.prisma.jobPost.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, title: true, ownerId: true },
      });
      if (!item) throw new NotFoundException("Job post not found");
      await this.prisma.jobPost.update({
        where: { id: entityId },
        data: { status, publishedAt },
      });
      return { ownerId: item.ownerId, title: item.title };
    }

    if (entityType === "airdrop") {
      const item = await this.prisma.airdrop.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, title: true, ownerId: true },
      });
      if (!item) throw new NotFoundException("Airdrop not found");
      await this.prisma.airdrop.update({
        where: { id: entityId },
        data: { status, publishedAt },
      });
      return { ownerId: item.ownerId, title: item.title };
    }

    if (entityType === "ambassador") {
      const item = await this.prisma.ambassadorProgram.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, title: true, ownerId: true },
      });
      if (!item) throw new NotFoundException("Ambassador program not found");
      await this.prisma.ambassadorProgram.update({
        where: { id: entityId },
        data: { status, publishedAt },
      });
      return { ownerId: item.ownerId, title: item.title };
    }

    const item = await this.prisma.project.findFirst({
      where: { id: entityId, deletedAt: null },
      select: { id: true, name: true, ownerId: true },
    });
    if (!item) throw new NotFoundException("Project not found");
    await this.prisma.project.update({
      where: { id: entityId },
      data: { status },
    });
    return { ownerId: item.ownerId, title: item.name };
  }

  private async _getPendingApprovalCounts(urgentCutoff: Date) {
    const [
      pendingArticles,
      pendingNews,
      pendingResearch,
      pendingJobs,
      pendingAirdrops,
      pendingAmbassadors,
      pendingProjects,
      urgentArticles,
      urgentResearch,
      urgentJobs,
      urgentAirdrops,
      urgentAmbassadors,
      urgentProjects,
    ] = await Promise.all([
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          type: { not: ArticleType.NEWS },
        },
      }),
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          type: ArticleType.NEWS,
        },
      }),
      this.prisma.researchPaper.count({
        where: {
          deletedAt: null,
          status: ResearchPaperStatus.UNDER_REVIEW,
        },
      }),
      this.prisma.jobPost.count({
        where: { deletedAt: null, status: PostStatus.PENDING_REVIEW },
      }),
      this.prisma.airdrop.count({
        where: { deletedAt: null, status: PostStatus.PENDING_REVIEW },
      }),
      this.prisma.ambassadorProgram.count({
        where: { deletedAt: null, status: PostStatus.PENDING_REVIEW },
      }),
      this.prisma.project.count({
        where: { deletedAt: null, status: PostStatus.PENDING_REVIEW },
      }),
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          updatedAt: { lte: urgentCutoff },
        },
      }),
      this.prisma.researchPaper.count({
        where: {
          deletedAt: null,
          status: ResearchPaperStatus.UNDER_REVIEW,
          updatedAt: { lte: urgentCutoff },
        },
      }),
      this.prisma.jobPost.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          updatedAt: { lte: urgentCutoff },
        },
      }),
      this.prisma.airdrop.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          updatedAt: { lte: urgentCutoff },
        },
      }),
      this.prisma.ambassadorProgram.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          updatedAt: { lte: urgentCutoff },
        },
      }),
      this.prisma.project.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          updatedAt: { lte: urgentCutoff },
        },
      }),
    ]);

    const total =
      pendingArticles +
      pendingNews +
      pendingResearch +
      pendingJobs +
      pendingAirdrops +
      pendingAmbassadors +
      pendingProjects;

    const urgentCount =
      urgentArticles +
      urgentResearch +
      urgentJobs +
      urgentAirdrops +
      urgentAmbassadors +
      urgentProjects;

    return {
      total,
      urgentCount,
      breakdown: {
        articles: pendingArticles,
        news: pendingNews,
        researchPapers: pendingResearch,
        jobs: pendingJobs,
        airdrops: pendingAirdrops,
        ambassadorPrograms: pendingAmbassadors,
        projects: pendingProjects,
      },
    };
  }

  private async _fetchModerationQueueItems(
    limit: number,
    urgentCutoff: Date,
    entityType?: ModerationEntityType,
    search?: string,
  ): Promise<ModerationQueueItem[]> {
    const perSourceTake = Math.min(limit, 50);
    const shouldQuery = (t: ModerationEntityType) =>
      !entityType || entityType === t;
    const titleFilter = search
      ? { contains: search, mode: "insensitive" as const }
      : undefined;

    const [articles, papers, jobs, airdrops, ambassadors, projects] =
      await Promise.all([
        shouldQuery("article")
          ? this.prisma.article.findMany({
              where: {
                deletedAt: null,
                status: PostStatus.PENDING_REVIEW,
                ...(titleFilter ? { title: titleFilter } : {}),
              },
              select: {
                id: true,
                title: true,
                slug: true,
                type: true,
                updatedAt: true,
                author: { select: USER_SUMMARY_SELECT },
              },
              orderBy: { updatedAt: "desc" },
              take: perSourceTake,
            })
          : Promise.resolve([]),
        shouldQuery("research")
          ? this.prisma.researchPaper.findMany({
              where: {
                deletedAt: null,
                status: ResearchPaperStatus.UNDER_REVIEW,
                ...(titleFilter ? { title: titleFilter } : {}),
              },
              select: {
                id: true,
                title: true,
                documentType: true,
                updatedAt: true,
                author: { select: USER_SUMMARY_SELECT },
              },
              orderBy: { updatedAt: "desc" },
              take: perSourceTake,
            })
          : Promise.resolve([]),
        shouldQuery("job")
          ? this.prisma.jobPost.findMany({
              where: {
                deletedAt: null,
                status: PostStatus.PENDING_REVIEW,
                ...(titleFilter ? { title: titleFilter } : {}),
              },
              select: {
                id: true,
                title: true,
                slug: true,
                updatedAt: true,
                owner: { select: USER_SUMMARY_SELECT },
              },
              orderBy: { updatedAt: "desc" },
              take: perSourceTake,
            })
          : Promise.resolve([]),
        shouldQuery("airdrop")
          ? this.prisma.airdrop.findMany({
              where: {
                deletedAt: null,
                status: PostStatus.PENDING_REVIEW,
                ...(titleFilter ? { title: titleFilter } : {}),
              },
              select: {
                id: true,
                title: true,
                slug: true,
                type: true,
                updatedAt: true,
                owner: { select: USER_SUMMARY_SELECT },
              },
              orderBy: { updatedAt: "desc" },
              take: perSourceTake,
            })
          : Promise.resolve([]),
        shouldQuery("ambassador")
          ? this.prisma.ambassadorProgram.findMany({
              where: {
                deletedAt: null,
                status: PostStatus.PENDING_REVIEW,
                ...(titleFilter ? { title: titleFilter } : {}),
              },
              select: {
                id: true,
                title: true,
                slug: true,
                updatedAt: true,
                owner: { select: USER_SUMMARY_SELECT },
              },
              orderBy: { updatedAt: "desc" },
              take: perSourceTake,
            })
          : Promise.resolve([]),
        shouldQuery("project")
          ? this.prisma.project.findMany({
              where: {
                deletedAt: null,
                status: PostStatus.PENDING_REVIEW,
                ...(titleFilter ? { name: titleFilter } : {}),
              },
              select: {
                id: true,
                name: true,
                slug: true,
                updatedAt: true,
                owner: { select: USER_SUMMARY_SELECT },
              },
              orderBy: { updatedAt: "desc" },
              take: perSourceTake,
            })
          : Promise.resolve([]),
      ]);

    const items: ModerationQueueItem[] = [
      ...articles.map((a) => ({
        id: a.id,
        entityType: "article" as const,
        contentType: a.type,
        title: a.title,
        slug: a.slug,
        author: this._formatAuthor(a.author),
        submittedAt: a.updatedAt,
        isUrgent: a.updatedAt <= urgentCutoff,
      })),
      ...papers.map((p) => ({
        id: p.id,
        entityType: "research" as const,
        contentType: p.documentType ?? "RESEARCH_PAPER",
        title: p.title,
        slug: null,
        author: this._formatAuthor(p.author),
        submittedAt: p.updatedAt,
        isUrgent: p.updatedAt <= urgentCutoff,
      })),
      ...jobs.map((j) => ({
        id: j.id,
        entityType: "job" as const,
        contentType: "JOB",
        title: j.title,
        slug: j.slug,
        author: this._formatAuthor(j.owner),
        submittedAt: j.updatedAt,
        isUrgent: j.updatedAt <= urgentCutoff,
      })),
      ...airdrops.map((a) => ({
        id: a.id,
        entityType: "airdrop" as const,
        contentType: a.type,
        title: a.title,
        slug: a.slug,
        author: this._formatAuthor(a.owner),
        submittedAt: a.updatedAt,
        isUrgent: a.updatedAt <= urgentCutoff,
      })),
      ...ambassadors.map((p) => ({
        id: p.id,
        entityType: "ambassador" as const,
        contentType: "AMBASSADOR",
        title: p.title,
        slug: p.slug,
        author: this._formatAuthor(p.owner),
        submittedAt: p.updatedAt,
        isUrgent: p.updatedAt <= urgentCutoff,
      })),
      ...projects.map((p) => ({
        id: p.id,
        entityType: "project" as const,
        contentType: "PROJECT",
        title: p.name,
        slug: p.slug,
        author: this._formatAuthor(p.owner),
        submittedAt: p.updatedAt,
        isUrgent: p.updatedAt <= urgentCutoff,
      })),
    ];

    return items
      .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime())
      .slice(0, limit);
  }

  private async _fetchRecentActivity(
    limit: number,
    category?: PlatformActivityCategory,
  ): Promise<PlatformActivityItem[]> {
    const perSourceTake = Math.min(limit, 30);
    const shouldQuery = (cat: PlatformActivityCategory) =>
      !category || category === cat;

    const [
      verificationReqs,
      submittedArticles,
      publishedResearch,
      flaggedReports,
      auditLogs,
    ] = await Promise.all([
      shouldQuery("BADGE")
        ? this.prisma.verificationRequest.findMany({
            include: { user: { select: USER_SUMMARY_SELECT } },
            orderBy: { createdAt: "desc" },
            take: perSourceTake,
          })
        : Promise.resolve([]),
      shouldQuery("CONTENT")
        ? this.prisma.article.findMany({
            where: {
              deletedAt: null,
              status: { in: [PostStatus.PENDING_REVIEW, PostStatus.PUBLISHED] },
            },
            select: {
              id: true,
              title: true,
              status: true,
              updatedAt: true,
              author: { select: USER_SUMMARY_SELECT },
            },
            orderBy: { updatedAt: "desc" },
            take: perSourceTake,
          })
        : Promise.resolve([]),
      shouldQuery("RESEARCH")
        ? this.prisma.researchPaper.findMany({
            where: {
              deletedAt: null,
              status: {
                in: [
                  ResearchPaperStatus.UNDER_REVIEW,
                  ResearchPaperStatus.PUBLISHED,
                ],
              },
            },
            select: {
              id: true,
              title: true,
              status: true,
              updatedAt: true,
              author: { select: USER_SUMMARY_SELECT },
            },
            orderBy: { updatedAt: "desc" },
            take: perSourceTake,
          })
        : Promise.resolve([]),
      shouldQuery("FLAG")
        ? this.prisma.messageReport.findMany({
            include: { reportedUser: { select: USER_SUMMARY_SELECT } },
            orderBy: { createdAt: "desc" },
            take: perSourceTake,
          })
        : Promise.resolve([]),
      !category || category === "SYSTEM" || category === "AUDIT"
        ? this.prisma.auditLog.findMany({
            include: { actor: { select: USER_SUMMARY_SELECT } },
            orderBy: { createdAt: "desc" },
            take: perSourceTake,
          })
        : Promise.resolve([]),
    ]);

    const feed: PlatformActivityItem[] = [
      ...verificationReqs.map((req) => {
        const actor = this._formatAuthor(req.user);
        return {
          id: `vr:${req.id}`,
          category: "BADGE" as const,
          title: `${actor.name} submitted a badge verification request`,
          description: req.note ?? null,
          actor,
          targetType: "verification_request",
          targetId: req.id,
          createdAt: req.createdAt,
        };
      }),
      ...submittedArticles.map((art) => {
        const actor = this._formatAuthor(art.author);
        const isPending = art.status === PostStatus.PENDING_REVIEW;
        return {
          id: `art:${art.id}`,
          category: "CONTENT" as const,
          title: isPending
            ? `New article "${art.title}" submitted for review`
            : `${actor.name} published "${art.title}"`,
          description: null,
          actor,
          targetType: "article",
          targetId: art.id,
          createdAt: art.updatedAt,
        };
      }),
      ...publishedResearch.map((paper) => {
        const actor = this._formatAuthor(paper.author);
        const isPublished = paper.status === ResearchPaperStatus.PUBLISHED;
        return {
          id: `res:${paper.id}`,
          category: "RESEARCH" as const,
          title: isPublished
            ? `${actor.name} published a new research report`
            : `${actor.name} submitted "${paper.title}" for review`,
          description: paper.title,
          actor,
          targetType: "research",
          targetId: paper.id,
          createdAt: paper.updatedAt,
        };
      }),
      ...flaggedReports.map((rep) => {
        const target = this._formatAuthor(rep.reportedUser);
        return {
          id: `flag:${rep.id}`,
          category: "FLAG" as const,
          title: `${target.name} account flagged: ${rep.reason}`,
          description: rep.details ?? null,
          actor: target,
          targetType: "message_report",
          targetId: rep.id,
          createdAt: rep.createdAt,
        };
      }),
      ...auditLogs
        .map((log) => {
          const actor = this._formatAuthor(log.actor);
          const isSystem =
            log.action.startsWith("admin.broadcast") ||
            log.action.startsWith("feature_flag.");
          const itemCategory: PlatformActivityCategory = isSystem
            ? "SYSTEM"
            : "AUDIT";
          return {
            id: `audit:${log.id}`,
            category: itemCategory,
            title: this._formatAuditTitle(
              actor.name,
              log.action,
              log.targetType,
            ),
            description: null,
            actor,
            targetType: log.targetType,
            targetId: log.targetId,
            createdAt: log.createdAt,
          };
        })
        .filter((item) => !category || item.category === category),
    ];

    return feed
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  private async _checkDatabaseHealth() {
    const start = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      const latencyMs = Date.now() - start;
      const scorePct =
        latencyMs <= 50
          ? 100
          : latencyMs <= 150
            ? 97
            : latencyMs <= 400
              ? 90
              : 75;
      return {
        status: latencyMs <= 400 ? ("HEALTHY" as const) : ("DEGRADED" as const),
        latencyMs,
        scorePct,
      };
    } catch {
      return {
        status: "DOWN" as const,
        latencyMs: Date.now() - start,
        scorePct: 0,
      };
    }
  }

  private async _checkRedisHealth() {
    const start = Date.now();
    try {
      if (!this.redisService.isHealthy) {
        return {
          status: "DEGRADED" as const,
          latencyMs: Date.now() - start,
          scorePct: 0,
        };
      }
      await this.redisService.client.ping();
      const latencyMs = Date.now() - start;
      const scorePct =
        latencyMs <= 20
          ? 100
          : latencyMs <= 80
            ? 96
            : latencyMs <= 200
              ? 88
              : 70;
      return {
        status: "HEALTHY" as const,
        latencyMs,
        scorePct,
      };
    } catch {
      return {
        status: "DOWN" as const,
        latencyMs: Date.now() - start,
        scorePct: 0,
      };
    }
  }

  private async _checkSearchIndexHealth() {
    try {
      const [articles, projects, jobs] = await Promise.all([
        this.prisma.article.count({
          where: { deletedAt: null, status: PostStatus.PUBLISHED },
        }),
        this.prisma.project.count({
          where: { deletedAt: null, status: PostStatus.PUBLISHED },
        }),
        this.prisma.jobPost.count({
          where: { deletedAt: null, status: PostStatus.PUBLISHED },
        }),
      ]);
      return {
        status: "HEALTHY" as const,
        indexedDocuments: articles + projects + jobs,
        scorePct: 100,
      };
    } catch {
      return {
        status: "DOWN" as const,
        indexedDocuments: 0,
        scorePct: 0,
      };
    }
  }

  private _getRangeWindows(range: AdminTimeRange, now: Date) {
    if (range === "all") {
      return {
        currentStart: null,
        previousStart: null,
        previousEnd: null,
      };
    }
    const dayMs = 24 * 60 * 60 * 1000;
    const windowMs =
      range === "today" ? dayMs : range === "7d" ? 7 * dayMs : 30 * dayMs;
    const currentStart =
      range === "today"
        ? new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
          )
        : new Date(now.getTime() - windowMs);
    const previousEnd = currentStart;
    const previousStart = new Date(currentStart.getTime() - windowMs);
    return { currentStart, previousStart, previousEnd };
  }

  private _computeChangePct(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 1000) / 10;
  }

  private _buildDailyTrend(dates: Date[], startUtc: Date, days: number) {
    const counts = new Map<string, number>();
    for (const d of dates) {
      const key = d.toISOString().slice(0, 10);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const result: { date: string; dayLabel: string; count: number }[] = [];
    for (let i = 0; i < days; i++) {
      const day = new Date(startUtc.getTime() + i * 24 * 60 * 60 * 1000);
      const dateStr = day.toISOString().slice(0, 10);
      result.push({
        date: dateStr,
        dayLabel: DAY_LABELS[day.getUTCDay()],
        count: counts.get(dateStr) ?? 0,
      });
    }
    return result;
  }

  private _formatUserSummary(user: {
    id: string;
    email: string;
    role: Role;
    status: AccountStatus;
    isVerified: boolean;
    createdAt: Date;
    profile: {
      firstName: string | null;
      lastName: string | null;
      displayName: string | null;
      username: string | null;
      avatarKey: string | null;
      avatarColor: string | null;
    } | null;
  }) {
    const name = this._resolveName(user);
    return {
      id: user.id,
      name,
      initials: this._computeInitials(name),
      email: user.email,
      role: user.role,
      status: user.status,
      isVerified: user.isVerified,
      avatarKey: user.profile?.avatarKey ?? null,
      avatarColor: user.profile?.avatarColor ?? null,
      createdAt: user.createdAt,
    };
  }

  private _formatAuthor(user: {
    id: string;
    email: string;
    role: Role;
    profile: {
      firstName: string | null;
      lastName: string | null;
      displayName: string | null;
      username: string | null;
      avatarKey: string | null;
      avatarColor: string | null;
    } | null;
  }) {
    const name = this._resolveName(user);
    return {
      id: user.id,
      name,
      initials: this._computeInitials(name),
      role: user.role,
      avatarKey: user.profile?.avatarKey ?? null,
      avatarColor: user.profile?.avatarColor ?? null,
    };
  }

  private _resolveName(user: {
    email: string;
    profile: {
      firstName: string | null;
      lastName: string | null;
      displayName: string | null;
      username: string | null;
    } | null;
  }): string {
    const full =
      `${user.profile?.firstName ?? ""} ${user.profile?.lastName ?? ""}`.trim();
    return (
      user.profile?.displayName?.trim() ||
      full ||
      user.profile?.username?.trim() ||
      user.email.split("@")[0]
    );
  }

  private _computeInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  private _formatAuditTitle(
    actorName: string,
    action: string,
    targetType: string,
  ): string {
    const map: Record<string, string> = {
      "admin.broadcast": `${actorName} sent a platform-wide broadcast message`,
      "feature_flag.toggle": `${actorName} updated a platform feature flag`,
      "article.approve": `${actorName} approved an article`,
      "article.reject": `${actorName} requested changes on an article`,
      "research.approve": `${actorName} approved a research paper`,
      "research.reject": `${actorName} returned a research paper to draft`,
      "verification.approved": `${actorName} granted a verification badge`,
      "verification.rejected": `${actorName} denied a verification request`,
      "user.frozen": `${actorName} froze a user account`,
      "user.active": `${actorName} reactivated a user account`,
      "user.deactivated": `${actorName} deactivated a user account`,
      "user.delete": `${actorName} deleted a user account`,
      "researcher.invite": `${actorName} invited a researcher`,
    };
    return map[action] ?? `${actorName} performed ${action} on ${targetType}`;
  }
}
