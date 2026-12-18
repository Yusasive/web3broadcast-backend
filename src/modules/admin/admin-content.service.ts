import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ArticleVisibility, PostStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import { RedisService } from "../../redis/redis.service";
import { MessagingService } from "../messaging/messaging.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  AdminContentArticlesQueryDto,
  BulkContentActionDto,
  ContentTab,
  DeleteArticleDto,
  HideArticleDto,
  PolicySeverity,
  ReportArticleDto,
  UpdateAutoModerationRulesDto,
  UpdateContentPolicyDto,
  WarnAuthorDto,
} from "./dto/admin-content.dto";

const CONFIG_ID = "default";
const CONTENT_SUMMARY_CACHE_KEY = "admin:content:summary";
const CONTENT_SUMMARY_TTL_SECONDS = 60;
const AUTO_FLAG_WARNING_THRESHOLD = 3;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AutoModerationRules {
  scamKeywordDetection: boolean;
  autoHideOnTenReports: boolean;
  duplicateContentDetection: boolean;
  outboundLinkSafetyScan: boolean;
  newAuthorEnhancedMonitoring: boolean;
  highVelocityReportAlert: boolean;
}

export interface ContentPolicyRule {
  id: string;
  title: string;
  description: string;
  severity: PolicySeverity;
  enabled: boolean;
}

const DEFAULT_AUTO_MODERATION_RULES: AutoModerationRules = {
  scamKeywordDetection: true,
  autoHideOnTenReports: true,
  duplicateContentDetection: true,
  outboundLinkSafetyScan: true,
  newAuthorEnhancedMonitoring: false,
  highVelocityReportAlert: true,
};

const DEFAULT_CONTENT_POLICY: ContentPolicyRule[] = [
  {
    id: "factual-accuracy",
    title: "Factual accuracy",
    description:
      "Claims must be supported by verifiable sources. Financial projections must include risk disclaimers.",
    severity: "REQUIREMENT",
    enabled: true,
  },
  {
    id: "source-attribution",
    title: "Source attribution",
    description:
      "Original reporting must cite primary sources. Aggregated content must link to origin articles.",
    severity: "REQUIREMENT",
    enabled: true,
  },
  {
    id: "no-guaranteed-returns",
    title: "No guaranteed return claims",
    description:
      "Content claiming guaranteed investment returns will be hidden immediately.",
    severity: "PROHIBITED",
    enabled: true,
  },
  {
    id: "no-giveaway-scams",
    title: "No giveaway or scam content",
    description:
      "Fake giveaways, wallet address collection, and fraud patterns trigger auto-removal.",
    severity: "PROHIBITED",
    enabled: true,
  },
  {
    id: "no-insider-trading",
    title: "No insider trading content",
    description:
      'Content based on non-public information or "exclusive sources" without attribution.',
    severity: "PROHIBITED",
    enabled: true,
  },
  {
    id: "regulatory-compliance",
    title: "Regulatory compliance",
    description:
      "Content about specific tokens must include appropriate financial disclaimers.",
    severity: "WARNING",
    enabled: true,
  },
];

const ARTICLE_LIST_INCLUDE = {
  author: {
    select: {
      id: true,
      email: true,
      role: true,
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
    },
  },
  category: { select: { id: true, name: true, slug: true } },
  _count: {
    select: {
      comments: { where: { deletedAt: null } },
      shares: true,
      reports: { where: { status: "OPEN" } },
    },
  },
} as const;

type ArticleListRow = Prisma.ArticleGetPayload<{
  include: typeof ARTICLE_LIST_INCLUDE;
}>;

@Injectable()
export class AdminContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly messagingService: MessagingService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.redisService.del(CONTENT_SUMMARY_CACHE_KEY),
      this.redisService.delPattern("admin:dashboard:overview:*"),
      this.redisService.del("admin:dashboard:stats"),
    ]);
  }

  async getSummary() {
    const cached = await this.redisService.getJson<Record<string, unknown>>(
      CONTENT_SUMMARY_CACHE_KEY,
    );
    if (cached) return cached;

    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const todayStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const weekAgo = new Date(now.getTime() - 7 * dayMs);
    const twoWeeksAgo = new Date(now.getTime() - 14 * dayMs);

    const [
      allNonDeletedCount,
      liveCount,
      reportedCount,
      hiddenCount,
      deletedCount,
      publishedToday,
      avgViewsAgg,
      thisWeekViewsAgg,
      prevWeekViewsAgg,
      categories,
    ] = await Promise.all([
      this.prisma.article.count({
        where: { deletedAt: null, status: PostStatus.PUBLISHED },
      }),
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          hiddenAt: null,
        },
      }),
      this.prisma.article.count({
        where: {
          deletedAt: null,
          reports: { some: { status: "OPEN" } },
        },
      }),
      this.prisma.article.count({
        where: { deletedAt: null, hiddenAt: { not: null } },
      }),
      this.prisma.article.count({
        where: { deletedAt: { not: null } },
      }),
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          publishedAt: { gte: todayStart },
        },
      }),
      this.prisma.article.aggregate({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          hiddenAt: null,
        },
        _avg: { viewCount: true },
      }),
      this.prisma.article.aggregate({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          publishedAt: { gte: weekAgo },
        },
        _avg: { viewCount: true },
      }),
      this.prisma.article.aggregate({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          publishedAt: { gte: twoWeeksAgo, lt: weekAgo },
        },
        _avg: { viewCount: true },
      }),
      this.prisma.articleCategory.findMany({
        select: { id: true, name: true, slug: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const avgViews = Math.round(avgViewsAgg._avg.viewCount ?? 0);
    const curAvg = thisWeekViewsAgg._avg.viewCount ?? 0;
    const prevAvg = prevWeekViewsAgg._avg.viewCount ?? 0;
    const avgViewsChangePct =
      prevAvg === 0
        ? curAvg > 0
          ? 100
          : 0
        : Math.round(((curAvg - prevAvg) / prevAvg) * 1000) / 10;

    const summary = {
      kpis: {
        liveArticles: { count: liveCount, publishedToday },
        reported: { count: reportedCount },
        hidden: { count: hiddenCount },
        publishedToday: { count: publishedToday },
        avgViewsPerArticle: {
          value: avgViews,
          changePct: avgViewsChangePct,
        },
      },
      tabCounts: {
        ALL: allNonDeletedCount,
        LIVE: liveCount,
        REPORTED: reportedCount,
        HIDDEN: hiddenCount,
        DELETED: deletedCount,
      },
      categories,
    };

    await this.redisService.setJson(
      CONTENT_SUMMARY_CACHE_KEY,
      summary,
      CONTENT_SUMMARY_TTL_SECONDS,
    );
    return summary;
  }

  async listArticles(query: AdminContentArticlesQueryDto) {
    const tab: ContentTab = query.tab ?? "ALL";
    const page = query.page ?? 1;
    const limit = query.limit ?? 15;
    const sort = query.sort ?? "newest";

    const where = this._buildListWhere(tab, query.category, query.search);
    const orderBy: Prisma.ArticleOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ publishedAt: "asc" }, { createdAt: "asc" }]
        : sort === "most_views"
          ? [{ viewCount: "desc" }, { createdAt: "desc" }]
          : sort === "author_asc"
            ? [
                { author: { profile: { displayName: "asc" } } },
                { author: { email: "asc" } },
              ]
            : sort === "most_reported"
              ? [{ reports: { _count: "desc" } }, { createdAt: "desc" }]
              : [{ publishedAt: "desc" }, { createdAt: "desc" }];

    const [items, total, summary] = await Promise.all([
      this.prisma.article.findMany({
        where,
        include: ARTICLE_LIST_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.article.count({ where }),
      this.getSummary(),
    ]);

    return {
      tab,
      summary,
      data: items.map((a) => this._formatArticleItem(a)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async exportArticlesCsv(
    query: AdminContentArticlesQueryDto,
  ): Promise<string> {
    const tab: ContentTab = query.tab ?? "ALL";
    const where = this._buildListWhere(tab, query.category, query.search);
    const items = await this.prisma.article.findMany({
      where,
      include: ARTICLE_LIST_INCLUDE,
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 5000,
    });

    const header = [
      "ID",
      "Slug",
      "Title",
      "Author",
      "Author Role",
      "Category",
      "Status",
      "Views",
      "Likes",
      "Comments",
      "Shares",
      "Open Reports",
      "Published At",
    ];

    const lines = [
      header.join(","),
      ...items.map((a) => {
        const f = this._formatArticleItem(a);
        return [
          f.id,
          f.slug,
          f.title,
          f.author.name,
          f.author.role,
          f.category?.name ?? "",
          f.moderationStatus,
          String(f.engagement.views),
          String(f.engagement.likes),
          String(f.engagement.comments),
          String(f.engagement.shares),
          String(f.openReportsCount),
          (f.publishedAt ?? f.createdAt).toISOString(),
        ]
          .map((v) => this._csvEscape(v))
          .join(",");
      }),
    ];

    return lines.join("\n");
  }

  async getArticleDetail(articleId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: {
        ...ARTICLE_LIST_INCLUDE,
        reports: {
          where: { status: "OPEN" },
          include: {
            reporter: {
              select: {
                id: true,
                email: true,
                role: true,
                profile: {
                  select: {
                    firstName: true,
                    lastName: true,
                    displayName: true,
                    username: true,
                  },
                },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
    });
    if (!article) throw new NotFoundException("Article not found");

    const authorWarningsCount = await this.prisma.authorWarning.count({
      where: { userId: article.authorId },
    });

    const base = this._formatArticleItem(article);
    return {
      ...base,
      summary: article.summary,
      contentPreview: article.content.slice(0, 600),
      hiddenInternalNote: article.hiddenInternalNote,
      authorWarningsCount,
      reportFlags: article.reports.map((r) => ({
        id: r.id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        reporter: {
          id: r.reporter.id,
          name: this._resolveName(r.reporter),
          role: r.reporter.role,
        },
        createdAt: r.createdAt,
      })),
    };
  }

  async getArticleReports(articleId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { id: true, title: true, slug: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    const reports = await this.prisma.contentReport.findMany({
      where: { articleId },
      include: {
        reporter: {
          select: {
            id: true,
            email: true,
            role: true,
            profile: {
              select: {
                firstName: true,
                lastName: true,
                displayName: true,
                username: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return {
      articleId: article.id,
      title: article.title,
      totalReports: reports.length,
      openReports: reports.filter((r) => r.status === "OPEN").length,
      data: reports.map((r) => ({
        id: r.id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        reporter: {
          id: r.reporter.id,
          name: this._resolveName(r.reporter),
          role: r.reporter.role,
        },
        createdAt: r.createdAt,
      })),
    };
  }

  async dismissArticleReports(articleId: string, actorId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { id: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    const updated = await this.prisma.contentReport.updateMany({
      where: { articleId, status: "OPEN" },
      data: {
        status: "DISMISSED",
        resolvedById: actorId,
        resolvedAt: new Date(),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "article.reports_dismissed",
        targetType: "article",
        targetId: articleId,
        details: { dismissedCount: updated.count },
      },
    });

    await this.invalidateCaches();
    return { articleId, dismissedCount: updated.count };
  }

  async hideArticle(articleId: string, dto: HideArticleDto, actorId: string) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, deletedAt: null },
      select: { id: true, title: true, authorId: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    const now = new Date();
    const reason = dto.reason.trim();
    const internalNote = dto.internalNote?.trim() || null;

    await this.prisma.$transaction([
      this.prisma.article.update({
        where: { id: articleId },
        data: {
          hiddenAt: now,
          hiddenReason: reason,
          hiddenInternalNote: internalNote,
          hiddenById: actorId,
          visibility: ArticleVisibility.PRIVATE,
        },
      }),
      this.prisma.contentReport.updateMany({
        where: { articleId, status: "OPEN" },
        data: {
          status: "RESOLVED",
          resolvedById: actorId,
          resolvedAt: now,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "article.hidden",
          targetType: "article",
          targetId: articleId,
          details: { reason, internalNote },
        },
      }),
    ]);

    await this.notificationsService.notify(
      article.authorId,
      "CONTENT_MODERATION",
      "Article hidden from public view",
      `Your article "${article.title}" has been hidden. Reason: ${reason}`,
      { articleId },
    );

    await this.invalidateCaches();
    return { articleId, hidden: true, reason, hiddenAt: now.toISOString() };
  }

  async unhideArticle(articleId: string, actorId: string) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, deletedAt: null },
      select: { id: true, title: true, authorId: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    await this.prisma.$transaction([
      this.prisma.article.update({
        where: { id: articleId },
        data: {
          hiddenAt: null,
          hiddenReason: null,
          hiddenInternalNote: null,
          hiddenById: null,
          visibility: ArticleVisibility.PUBLIC,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "article.unhidden",
          targetType: "article",
          targetId: articleId,
          details: {},
        },
      }),
    ]);

    await this.notificationsService.notify(
      article.authorId,
      "CONTENT_MODERATION",
      "Article restored to public view",
      `Your article "${article.title}" is live on Web3Broadcast again.`,
      { articleId },
    );

    await this.invalidateCaches();
    return { articleId, hidden: false };
  }

  async deleteArticle(
    articleId: string,
    dto: DeleteArticleDto,
    actorId: string,
  ) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, deletedAt: null },
      select: { id: true, title: true, authorId: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    const now = new Date();
    const reason = dto.reason.trim();

    await this.prisma.$transaction([
      this.prisma.article.update({
        where: { id: articleId },
        data: { deletedAt: now },
      }),
      this.prisma.contentReport.updateMany({
        where: { articleId, status: "OPEN" },
        data: {
          status: "RESOLVED",
          resolvedById: actorId,
          resolvedAt: now,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "article.deleted",
          targetType: "article",
          targetId: articleId,
          details: { reason },
        },
      }),
    ]);

    await this.notificationsService.notify(
      article.authorId,
      "CONTENT_MODERATION",
      "Article removed",
      `Your article "${article.title}" has been permanently removed. Reason: ${reason}`,
      { articleId },
    );

    await this.invalidateCaches();
    return { articleId, deleted: true, reason };
  }

  async warnAuthor(articleId: string, dto: WarnAuthorDto, actorId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { id: true, title: true, authorId: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    const reason = dto.reason.trim();
    const message = dto.message.trim();

    const warning = await this.prisma.authorWarning.create({
      data: {
        userId: article.authorId,
        articleId: article.id,
        issuedById: actorId,
        reason,
        message,
      },
    });

    const totalWarnings = await this.prisma.authorWarning.count({
      where: { userId: article.authorId },
    });

    let autoFlagged = false;
    if (totalWarnings >= AUTO_FLAG_WARNING_THRESHOLD) {
      const existingOpenFlag = await this.prisma.messageReport.findFirst({
        where: {
          reportedUserId: article.authorId,
          status: "OPEN",
          reason: "3+ Author Warnings",
        },
        select: { id: true },
      });
      if (!existingOpenFlag) {
        await this.prisma.messageReport.create({
          data: {
            reporterId: actorId,
            reportedUserId: article.authorId,
            reason: "3+ Author Warnings",
            details: `Author reached ${totalWarnings} official content warnings. Latest: ${reason}`,
            status: "OPEN",
          },
        });
        autoFlagged = true;
      }
    }

    await Promise.allSettled([
      this.messagingService.sendSystemMessage(
        article.authorId,
        `Official Content Warning — ${reason}`,
        message,
      ),
      this.notificationsService.notify(
        article.authorId,
        "AUTHOR_WARNING",
        "Official content warning",
        `${reason}: ${message}`,
        { articleId, warningId: warning.id, totalWarnings },
      ),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "author.warned",
          targetType: "user",
          targetId: article.authorId,
          details: {
            articleId,
            reason,
            totalWarnings,
            autoFlagged,
          },
        },
      }),
    ]);

    await this.invalidateCaches();
    return {
      warningId: warning.id,
      authorId: article.authorId,
      totalWarnings,
      autoFlagged,
      createdAt: warning.createdAt,
    };
  }

  async bulkAction(dto: BulkContentActionDto, actorId: string) {
    const now = new Date();
    const reason = dto.reason?.trim() || "Bulk admin moderation action";
    let affectedCount = 0;

    if (dto.action === "HIDE") {
      const res = await this.prisma.article.updateMany({
        where: { id: { in: dto.articleIds }, deletedAt: null },
        data: {
          hiddenAt: now,
          hiddenReason: reason,
          hiddenById: actorId,
          visibility: ArticleVisibility.PRIVATE,
        },
      });
      affectedCount = res.count;
    } else if (dto.action === "UNHIDE") {
      const res = await this.prisma.article.updateMany({
        where: { id: { in: dto.articleIds }, deletedAt: null },
        data: {
          hiddenAt: null,
          hiddenReason: null,
          hiddenInternalNote: null,
          hiddenById: null,
          visibility: ArticleVisibility.PUBLIC,
        },
      });
      affectedCount = res.count;
    } else if (dto.action === "DELETE") {
      const res = await this.prisma.article.updateMany({
        where: { id: { in: dto.articleIds }, deletedAt: null },
        data: { deletedAt: now },
      });
      affectedCount = res.count;
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: `article.bulk_${dto.action.toLowerCase()}`,
        targetType: "article",
        targetId: "bulk",
        details: { affectedCount, reason, articleIds: dto.articleIds },
      },
    });

    await this.invalidateCaches();
    return { action: dto.action, affectedCount };
  }

  async getAutoModerationRules() {
    const config = await this._getOrCreateConfig();
    const raw = (config.autoModerationRules ?? {}) as Record<string, unknown>;
    return {
      rules: {
        scamKeywordDetection:
          typeof raw.scamKeywordDetection === "boolean"
            ? raw.scamKeywordDetection
            : DEFAULT_AUTO_MODERATION_RULES.scamKeywordDetection,
        autoHideOnTenReports:
          typeof raw.autoHideOnTenReports === "boolean"
            ? raw.autoHideOnTenReports
            : DEFAULT_AUTO_MODERATION_RULES.autoHideOnTenReports,
        duplicateContentDetection:
          typeof raw.duplicateContentDetection === "boolean"
            ? raw.duplicateContentDetection
            : DEFAULT_AUTO_MODERATION_RULES.duplicateContentDetection,
        outboundLinkSafetyScan:
          typeof raw.outboundLinkSafetyScan === "boolean"
            ? raw.outboundLinkSafetyScan
            : DEFAULT_AUTO_MODERATION_RULES.outboundLinkSafetyScan,
        newAuthorEnhancedMonitoring:
          typeof raw.newAuthorEnhancedMonitoring === "boolean"
            ? raw.newAuthorEnhancedMonitoring
            : DEFAULT_AUTO_MODERATION_RULES.newAuthorEnhancedMonitoring,
        highVelocityReportAlert:
          typeof raw.highVelocityReportAlert === "boolean"
            ? raw.highVelocityReportAlert
            : DEFAULT_AUTO_MODERATION_RULES.highVelocityReportAlert,
      },
      updatedAt: config.updatedAt,
    };
  }

  async saveAutoModerationRules(
    dto: UpdateAutoModerationRulesDto,
    actorId: string,
  ) {
    const rules: AutoModerationRules = {
      scamKeywordDetection: dto.scamKeywordDetection,
      autoHideOnTenReports: dto.autoHideOnTenReports,
      duplicateContentDetection: dto.duplicateContentDetection,
      outboundLinkSafetyScan: dto.outboundLinkSafetyScan,
      newAuthorEnhancedMonitoring: dto.newAuthorEnhancedMonitoring,
      highVelocityReportAlert: dto.highVelocityReportAlert,
    };

    const existing = await this._getOrCreateConfig();
    const updated = await this.prisma.contentModerationConfig.upsert({
      where: { id: CONFIG_ID },
      update: {
        autoModerationRules: rules as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
      create: {
        id: CONFIG_ID,
        autoModerationRules: rules as unknown as Prisma.InputJsonValue,
        contentPolicy: existing.contentPolicy as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "content.auto_moderation_rules_updated",
        targetType: "content_moderation_config",
        targetId: CONFIG_ID,
        details: rules as unknown as Prisma.InputJsonValue,
      },
    });

    return { rules, updatedAt: updated.updatedAt };
  }

  async getContentPolicy() {
    const config = await this._getOrCreateConfig();
    const rules = Array.isArray(config.contentPolicy)
      ? (config.contentPolicy as unknown as ContentPolicyRule[])
      : DEFAULT_CONTENT_POLICY;
    return {
      rules: rules.length ? rules : DEFAULT_CONTENT_POLICY,
      updatedAt: config.updatedAt,
    };
  }

  async saveContentPolicy(dto: UpdateContentPolicyDto, actorId: string) {
    const rules: ContentPolicyRule[] = dto.rules.map((r) => ({
      id: r.id.trim(),
      title: r.title.trim(),
      description: r.description.trim(),
      severity: r.severity,
      enabled: r.enabled ?? true,
    }));

    const existing = await this._getOrCreateConfig();
    const updated = await this.prisma.contentModerationConfig.upsert({
      where: { id: CONFIG_ID },
      update: {
        contentPolicy: rules as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
      create: {
        id: CONFIG_ID,
        autoModerationRules:
          existing.autoModerationRules as Prisma.InputJsonValue,
        contentPolicy: rules as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "content.policy_updated",
        targetType: "content_moderation_config",
        targetId: CONFIG_ID,
        details: { ruleCount: rules.length },
      },
    });

    return { rules, updatedAt: updated.updatedAt };
  }

  async reportArticle(
    articleId: string,
    reporterId: string,
    dto: ReportArticleDto,
  ) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, deletedAt: null },
      select: { id: true, title: true, authorId: true, hiddenAt: true },
    });
    if (!article) throw new NotFoundException("Article not found");
    if (article.authorId === reporterId) {
      throw new BadRequestException("You cannot report your own article");
    }

    const existing = await this.prisma.contentReport.findFirst({
      where: { articleId, reporterId, status: "OPEN" },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException("You have already reported this article");
    }

    const report = await this.prisma.contentReport.create({
      data: {
        articleId,
        reporterId,
        reason: dto.reason.trim(),
        details: dto.details?.trim() || null,
      },
    });

    const openReportsCount = await this.prisma.contentReport.count({
      where: { articleId, status: "OPEN" },
    });

    const { rules } = await this.getAutoModerationRules();
    let autoHidden = false;
    if (
      rules.autoHideOnTenReports &&
      !article.hiddenAt &&
      openReportsCount >= 10
    ) {
      await this.prisma.article.update({
        where: { id: articleId },
        data: {
          hiddenAt: new Date(),
          hiddenReason: "Auto-hidden after receiving 10+ user reports",
          visibility: ArticleVisibility.PRIVATE,
        },
      });
      autoHidden = true;
    }

    await this.invalidateCaches();
    return {
      reportId: report.id,
      articleId,
      openReportsCount,
      autoHidden,
    };
  }

  private async _getOrCreateConfig() {
    let config = await this.prisma.contentModerationConfig.findUnique({
      where: { id: CONFIG_ID },
    });
    if (!config) {
      config = await this.prisma.contentModerationConfig.create({
        data: {
          id: CONFIG_ID,
          autoModerationRules:
            DEFAULT_AUTO_MODERATION_RULES as unknown as Prisma.InputJsonValue,
          contentPolicy:
            DEFAULT_CONTENT_POLICY as unknown as Prisma.InputJsonValue,
        },
      });
    }
    return config;
  }

  private _buildListWhere(
    tab: ContentTab,
    category?: string,
    search?: string,
  ): Prisma.ArticleWhereInput {
    const where: Prisma.ArticleWhereInput = {};

    if (tab === "ALL") {
      where.deletedAt = null;
      where.status = PostStatus.PUBLISHED;
    } else if (tab === "LIVE") {
      where.deletedAt = null;
      where.status = PostStatus.PUBLISHED;
      where.hiddenAt = null;
    } else if (tab === "REPORTED") {
      where.deletedAt = null;
      where.reports = { some: { status: "OPEN" } };
    } else if (tab === "HIDDEN") {
      where.deletedAt = null;
      where.hiddenAt = { not: null };
    } else if (tab === "DELETED") {
      where.deletedAt = { not: null };
    }

    if (category?.trim() && category.trim().toLowerCase() !== "all") {
      const cat = category.trim();
      where.category = UUID_REGEX.test(cat)
        ? { id: cat }
        : { slug: { equals: cat, mode: "insensitive" } };
    }

    if (search?.trim()) {
      const term = search.trim();
      where.OR = [
        { title: { contains: term, mode: "insensitive" } },
        { excerpt: { contains: term, mode: "insensitive" } },
        { author: { email: { contains: term, mode: "insensitive" } } },
        {
          author: {
            profile: {
              OR: [
                { firstName: { contains: term, mode: "insensitive" } },
                { lastName: { contains: term, mode: "insensitive" } },
                { displayName: { contains: term, mode: "insensitive" } },
                { username: { contains: term, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    return where;
  }

  private _formatArticleItem(article: ArticleListRow) {
    const openReportsCount = article._count.reports;
    const moderationStatus = article.deletedAt
      ? ("DELETED" as const)
      : article.hiddenAt
        ? ("HIDDEN" as const)
        : openReportsCount > 0
          ? ("REPORTED" as const)
          : ("LIVE" as const);

    return {
      id: article.id,
      slug: article.slug,
      title: article.title,
      excerpt: article.excerpt ?? article.summary ?? null,
      type: article.type,
      tags: article.tags,
      coverImageKey: article.coverImageKey,
      moderationStatus,
      openReportsCount,
      hiddenAt: article.hiddenAt,
      hiddenReason: article.hiddenReason,
      deletedAt: article.deletedAt,
      publishedAt: article.publishedAt,
      createdAt: article.createdAt,
      category: article.category,
      author: {
        id: article.author.id,
        name: this._resolveName(article.author),
        username: article.author.profile?.username ?? null,
        role: article.author.role,
        avatarKey: article.author.profile?.avatarKey ?? null,
        avatarColor: article.author.profile?.avatarColor ?? null,
      },
      engagement: {
        views: article.viewCount,
        likes: article.likesCount,
        comments: article._count.comments,
        shares: article._count.shares,
      },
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

  private _csvEscape(value: string): string {
    return escapeCsvCell(value);
  }
}
