import { randomBytes } from "crypto";
import { Injectable, NotFoundException } from "@nestjs/common";
import {
  AirdropType,
  ArticleType,
  ArticleVisibility,
  ExternalFeedArticleStatus,
  PostStatus,
  Prisma,
} from "@prisma/client";
import slugify from "slugify";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { SYNC_CONTENT_TYPES } from "./dto/admin-external-sources.dto";
import {
  AdminPublishedSyncedQueryDto,
  AdminSyncedContentQueryDto,
  ApproveSyncedItemDto,
  BulkIgnoreSyncedDto,
  IgnoreSyncedItemDto,
  ProceedSyncedItemDto,
  PublishAllSyncedDto,
  PublishSyncedItemDto,
  SyncedContentState,
  UnpublishAllSyncedDto,
  UnpublishSyncedItemDto,
  UpdateReviewQueueSettingsDto,
  UpdateSyncedFieldsDto,
} from "./dto/admin-synced-content.dto";

const SYNCED_SUMMARY_CACHE_KEY = "admin:synced-content:summary";
const SYNCED_SUMMARY_TTL_SECONDS = 60;
const REVIEW_QUEUE_SETTINGS_ID = "review_queue_settings";

export interface ReviewQueueSettings {
  autoSortByPriority: boolean;
  showDuplicateWarnings: boolean;
  requireAttribution: boolean;
  confirmBeforePublishing: boolean;
  showExternalRedirectNotice: boolean;
}

const DEFAULT_REVIEW_QUEUE_SETTINGS: ReviewQueueSettings = {
  autoSortByPriority: true,
  showDuplicateWarnings: true,
  requireAttribution: true,
  confirmBeforePublishing: true,
  showExternalRedirectNotice: true,
};

const ITEM_INCLUDE = {
  source: {
    select: {
      id: true,
      name: true,
      domain: true,
      logoUrl: true,
    },
  },
} as const;

type SyncedItemRow = Prisma.ExternalFeedArticleGetPayload<{
  include: typeof ITEM_INCLUDE;
}>;

@Injectable()
export class AdminSyncedContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
  ) {}

  async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.redisService.del(SYNCED_SUMMARY_CACHE_KEY),
      this.redisService.del("admin:external-sources:summary"),
      this.redisService.del("admin:content:summary"),
      this.redisService.delPattern("admin:dashboard:overview:*"),
    ]);
  }

  async getSummary() {
    const cached = await this.redisService.getJson<Record<string, unknown>>(
      SYNCED_SUMMARY_CACHE_KEY,
    );
    if (cached) return cached;

    const now = new Date();
    const todayStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );

    const [byType, byTypeToday, byStatus, sources] = await Promise.all([
      this.prisma.externalFeedArticle.groupBy({
        by: ["contentType"],
        _count: { _all: true },
      }),
      this.prisma.externalFeedArticle.groupBy({
        by: ["contentType"],
        where: { createdAt: { gte: todayStart } },
        _count: { _all: true },
      }),
      this.prisma.externalFeedArticle.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      this.prisma.externalSource.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const typeMap = new Map(byType.map((r) => [r.contentType, r._count._all]));
    const todayMap = new Map(
      byTypeToday.map((r) => [r.contentType, r._count._all]),
    );
    const statusMap = new Map(byStatus.map((r) => [r.status, r._count._all]));

    const contentTypes: Record<string, { count: number; newToday: number }> =
      {};
    let total = 0;
    for (const ct of SYNC_CONTENT_TYPES) {
      const count = typeMap.get(ct) ?? 0;
      total += count;
      contentTypes[ct] = { count, newToday: todayMap.get(ct) ?? 0 };
    }

    const summary = {
      total,
      contentTypes,
      stateCounts: {
        ALL: total,
        PENDING: statusMap.get(ExternalFeedArticleStatus.PENDING) ?? 0,
        PREVIEWED: statusMap.get(ExternalFeedArticleStatus.PREVIEWED) ?? 0,
        APPROVED: statusMap.get(ExternalFeedArticleStatus.IMPORTED) ?? 0,
        IGNORED: statusMap.get(ExternalFeedArticleStatus.SKIPPED) ?? 0,
        ERROR: statusMap.get(ExternalFeedArticleStatus.ERROR) ?? 0,
      },
      sources,
    };

    await this.redisService.setJson(
      SYNCED_SUMMARY_CACHE_KEY,
      summary,
      SYNCED_SUMMARY_TTL_SECONDS,
    );
    return summary;
  }

  async listItems(query: AdminSyncedContentQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 15;
    const sort = query.sort ?? "newest";
    const where = this._buildWhere(query);

    const orderBy: Prisma.ExternalFeedArticleOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ createdAt: "asc" }]
        : sort === "source_asc"
          ? [{ source: { name: "asc" } }, { createdAt: "desc" }]
          : [{ createdAt: "desc" }];

    const [items, total, summary] = await Promise.all([
      this.prisma.externalFeedArticle.findMany({
        where,
        include: ITEM_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.externalFeedArticle.count({ where }),
      this.getSummary(),
    ]);

    return {
      summary,
      data: items.map((item) => this._formatItem(item)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getProceedQueue(query: AdminSyncedContentQueryDto) {
    const where = this._buildWhere({ ...query, state: "PENDING" });
    const items = await this.prisma.externalFeedArticle.findMany({
      where,
      include: ITEM_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const breakdown: Record<string, number> = {};
    for (const ct of SYNC_CONTENT_TYPES) breakdown[ct] = 0;
    for (const item of items) {
      breakdown[item.contentType] = (breakdown[item.contentType] ?? 0) + 1;
    }

    return {
      totalPending: items.length,
      breakdown,
      queue: items.map((item) => this._formatItem(item)),
    };
  }

  async getItemDetail(id: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Synced content item not found");
    return this._formatItem(item);
  }

  async markPreviewed(id: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    if (item.status === ExternalFeedArticleStatus.PENDING) {
      const updated = await this.prisma.externalFeedArticle.update({
        where: { id },
        data: {
          status: ExternalFeedArticleStatus.PREVIEWED,
          previewedAt: new Date(),
        },
        include: ITEM_INCLUDE,
      });
      await this.invalidateCaches();
      return this._formatItem(updated);
    }

    return this._formatItem(item);
  }

  async proceedToCreateForm(
    id: string,
    dto: ProceedSyncedItemDto,
    actorId: string,
  ) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    const notes = dto.additionalNotes?.trim() || null;
    const existingMap =
      item.mappedFields &&
      typeof item.mappedFields === "object" &&
      !Array.isArray(item.mappedFields)
        ? (item.mappedFields as Record<string, unknown>)
        : {};

    const nextMapped = notes
      ? { ...existingMap, additionalNotes: notes }
      : existingMap;

    const updated = await this.prisma.externalFeedArticle.update({
      where: { id },
      data: {
        mappedFields: nextMapped as Prisma.InputJsonValue,
        ...(item.status === ExternalFeedArticleStatus.PENDING
          ? {
              status: ExternalFeedArticleStatus.PREVIEWED,
              previewedAt: new Date(),
            }
          : {}),
      },
      include: ITEM_INCLUDE,
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "synced_content.proceeded",
        targetType: "external_feed_article",
        targetId: id,
        details: { contentType: item.contentType, hasNotes: Boolean(notes) },
      },
    });

    await this.invalidateCaches();
    const formatted = this._formatItem(updated);
    return {
      ...formatted,
      additionalNotes: notes,
      targetFormRoute: this._targetFormRoute(item.contentType),
      prefillFields: formatted.fieldMapping,
    };
  }

  async getReviewQueueSettings(): Promise<{
    settings: ReviewQueueSettings;
    updatedAt: Date;
  }> {
    let config = await this.prisma.contentModerationConfig.findUnique({
      where: { id: REVIEW_QUEUE_SETTINGS_ID },
    });
    if (!config) {
      config = await this.prisma.contentModerationConfig.create({
        data: {
          id: REVIEW_QUEUE_SETTINGS_ID,
          autoModerationRules:
            DEFAULT_REVIEW_QUEUE_SETTINGS as unknown as Prisma.InputJsonValue,
          contentPolicy: [],
        },
      });
    }
    const raw = (config.autoModerationRules ?? {}) as Record<string, unknown>;
    return {
      settings: {
        autoSortByPriority:
          typeof raw.autoSortByPriority === "boolean"
            ? raw.autoSortByPriority
            : DEFAULT_REVIEW_QUEUE_SETTINGS.autoSortByPriority,
        showDuplicateWarnings:
          typeof raw.showDuplicateWarnings === "boolean"
            ? raw.showDuplicateWarnings
            : DEFAULT_REVIEW_QUEUE_SETTINGS.showDuplicateWarnings,
        requireAttribution:
          typeof raw.requireAttribution === "boolean"
            ? raw.requireAttribution
            : DEFAULT_REVIEW_QUEUE_SETTINGS.requireAttribution,
        confirmBeforePublishing:
          typeof raw.confirmBeforePublishing === "boolean"
            ? raw.confirmBeforePublishing
            : DEFAULT_REVIEW_QUEUE_SETTINGS.confirmBeforePublishing,
        showExternalRedirectNotice:
          typeof raw.showExternalRedirectNotice === "boolean"
            ? raw.showExternalRedirectNotice
            : DEFAULT_REVIEW_QUEUE_SETTINGS.showExternalRedirectNotice,
      },
      updatedAt: config.updatedAt,
    };
  }

  async saveReviewQueueSettings(
    dto: UpdateReviewQueueSettingsDto,
    actorId: string,
  ) {
    const settings: ReviewQueueSettings = {
      autoSortByPriority: dto.autoSortByPriority,
      showDuplicateWarnings: dto.showDuplicateWarnings,
      requireAttribution: dto.requireAttribution,
      confirmBeforePublishing: dto.confirmBeforePublishing,
      showExternalRedirectNotice: dto.showExternalRedirectNotice,
    };

    const updated = await this.prisma.contentModerationConfig.upsert({
      where: { id: REVIEW_QUEUE_SETTINGS_ID },
      update: {
        autoModerationRules: settings as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
      create: {
        id: REVIEW_QUEUE_SETTINGS_ID,
        autoModerationRules: settings as unknown as Prisma.InputJsonValue,
        contentPolicy: [],
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "synced_content.settings_updated",
        targetType: "content_moderation_config",
        targetId: REVIEW_QUEUE_SETTINGS_ID,
        details: settings as unknown as Prisma.InputJsonValue,
      },
    });

    return { settings, updatedAt: updated.updatedAt };
  }

  async updateFields(id: string, dto: UpdateSyncedFieldsDto) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    const existingMap =
      item.mappedFields &&
      typeof item.mappedFields === "object" &&
      !Array.isArray(item.mappedFields)
        ? (item.mappedFields as Record<string, unknown>)
        : {};

    const updated = await this.prisma.externalFeedArticle.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.summary !== undefined ? { summary: dto.summary.trim() } : {}),
        ...(dto.tags !== undefined ? { tags: dto.tags } : {}),
        ...(dto.externalUrl !== undefined
          ? { externalUrl: dto.externalUrl.trim() }
          : {}),
        ...(dto.mappedFields !== undefined
          ? {
              mappedFields: {
                ...existingMap,
                ...dto.mappedFields,
              } as Prisma.InputJsonValue,
            }
          : {}),
      },
      include: ITEM_INCLUDE,
    });

    return this._formatItem(updated);
  }

  async publishItem(id: string, dto: PublishSyncedItemDto, actorId: string) {
    if (
      dto.title !== undefined ||
      dto.summary !== undefined ||
      dto.tags !== undefined ||
      dto.externalUrl !== undefined ||
      dto.mappedFields !== undefined
    ) {
      await this.updateFields(id, dto);
    }

    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    const now = new Date();
    const formatted = this._formatItem(item);
    const fields = formatted.fieldMapping;
    const baseSlug =
      slugify(item.title, { lower: true, strict: true }).slice(0, 80) ||
      "synced-item";
    const slug = `${baseSlug}-${randomBytes(3).toString("hex")}`;
    const bodyText = item.summary
      ? `${item.summary}\n\nSource: ${item.externalUrl}`
      : `Read more at ${item.externalUrl}`;

    let entityId: string;
    let entitySlug: string;

    if (item.contentType === "JOBS") {
      const created = await this.prisma.jobPost.create({
        data: {
          ownerId: actorId,
          title: item.title,
          slug,
          company: String(fields.company || item.source.name),
          description: bodyText,
          location:
            typeof fields.location === "string" ? fields.location : null,
          salaryRange: typeof fields.salary === "string" ? fields.salary : null,
          applicationUrl: String(fields.applyUrl || item.externalUrl),
          status: PostStatus.PUBLISHED,
          publishedAt: now,
        },
        select: { id: true, slug: true },
      });
      entityId = created.id;
      entitySlug = created.slug;
    } else if (
      item.contentType === "AIRDROPS" ||
      item.contentType === "BOUNTIES"
    ) {
      const created = await this.prisma.airdrop.create({
        data: {
          ownerId: actorId,
          title: item.title,
          slug,
          description: bodyText,
          type:
            item.contentType === "BOUNTIES"
              ? AirdropType.BOUNTY
              : AirdropType.AIRDROP,
          tokenName: typeof fields.token === "string" ? fields.token : null,
          rewardAmount:
            typeof fields.reward === "string"
              ? fields.reward
              : typeof fields.value === "string"
                ? fields.value
                : null,
          websiteUrl: String(
            fields.claimUrl || fields.applyUrl || item.externalUrl,
          ),
          startDate: now,
          status: PostStatus.PUBLISHED,
          publishedAt: now,
        },
        select: { id: true, slug: true },
      });
      entityId = created.id;
      entitySlug = created.slug;
    } else if (item.contentType === "AMBASSADOR_PROGRAMS") {
      const created = await this.prisma.ambassadorProgram.create({
        data: {
          ownerId: actorId,
          title: item.title,
          slug,
          description: bodyText,
          rewards:
            typeof fields.compensation === "string"
              ? fields.compensation
              : null,
          status: PostStatus.PUBLISHED,
          publishedAt: now,
        },
        select: { id: true, slug: true },
      });
      entityId = created.id;
      entitySlug = created.slug;
    } else {
      const created = await this.prisma.article.create({
        data: {
          authorId: actorId,
          type:
            item.contentType === "EVENTS"
              ? ArticleType.EVENT
              : ArticleType.NEWS,
          title: item.title,
          slug,
          summary: item.summary,
          excerpt: item.summary,
          content: bodyText,
          source: String(fields.attribution || item.source.name),
          tags: item.tags,
          status: PostStatus.PUBLISHED,
          publishedAt: now,
        },
        select: { id: true, slug: true },
      });
      entityId = created.id;
      entitySlug = created.slug;
    }

    const updated = await this.prisma.externalFeedArticle.update({
      where: { id },
      data: {
        status: ExternalFeedArticleStatus.IMPORTED,
        articleId: entityId,
        articleSlug: entitySlug,
        importedAt: now,
        ignoreReason: null,
      },
      include: ITEM_INCLUDE,
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "synced_content.published",
        targetType: "external_feed_article",
        targetId: id,
        details: {
          contentType: item.contentType,
          publishedEntityId: entityId,
          finalNotes: dto.finalNotes?.trim() || null,
        },
      },
    });

    await this.invalidateCaches();
    return this._formatItem(updated);
  }

  async publishAll(dto: PublishAllSyncedDto, actorId: string) {
    const where: Prisma.ExternalFeedArticleWhereInput = dto.ids?.length
      ? { id: { in: dto.ids } }
      : {
          status: {
            in: [
              ExternalFeedArticleStatus.PENDING,
              ExternalFeedArticleStatus.PREVIEWED,
            ],
          },
          ...(dto.contentType ? { contentType: dto.contentType } : {}),
          ...(dto.sourceId ? { sourceId: dto.sourceId } : {}),
        };

    const items = await this.prisma.externalFeedArticle.findMany({
      where,
      select: { id: true, contentType: true },
      take: 200,
    });

    let publishedCount = 0;
    const skippedIds: string[] = [];
    const breakdown: Record<string, number> = {};

    for (const item of items) {
      try {
        await this.publishItem(item.id, {}, actorId);
        publishedCount++;
        breakdown[item.contentType] = (breakdown[item.contentType] ?? 0) + 1;
      } catch {
        skippedIds.push(item.id);
      }
    }

    return { publishedCount, breakdown, skippedIds };
  }

  async approveItem(id: string, dto: ApproveSyncedItemDto, actorId: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    let entityId = dto.publishedEntityId ?? item.articleId ?? null;
    let entitySlug = dto.publishedSlug ?? item.articleSlug ?? null;
    const now = new Date();

    if (!entityId && item.contentType === "ARTICLES_NEWS") {
      const baseSlug =
        slugify(item.title, { lower: true, strict: true }).slice(0, 80) ||
        "synced-article";
      const slug = `${baseSlug}-${randomBytes(3).toString("hex")}`;
      const created = await this.prisma.article.create({
        data: {
          authorId: actorId,
          type: ArticleType.NEWS,
          title: item.title,
          slug,
          summary: item.summary,
          excerpt: item.summary,
          content: item.summary
            ? `${item.summary}\n\nSource: ${item.externalUrl}`
            : `Read full story at ${item.externalUrl}`,
          source: item.source.name,
          tags: item.tags,
          status: PostStatus.PUBLISHED,
          publishedAt: now,
        },
        select: { id: true, slug: true },
      });
      entityId = created.id;
      entitySlug = created.slug;
    }

    const updated = await this.prisma.externalFeedArticle.update({
      where: { id },
      data: {
        status: ExternalFeedArticleStatus.IMPORTED,
        articleId: entityId,
        articleSlug: entitySlug,
        importedAt: now,
        ignoreReason: null,
      },
      include: ITEM_INCLUDE,
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "synced_content.approved",
        targetType: "external_feed_article",
        targetId: id,
        details: {
          contentType: item.contentType,
          publishedEntityId: entityId,
        },
      },
    });

    await this.invalidateCaches();
    return this._formatItem(updated);
  }

  async unpublishItem(
    id: string,
    actorId: string,
    dto: UnpublishSyncedItemDto = {},
  ) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    if (item.articleId) {
      if (
        item.contentType === "ARTICLES_NEWS" ||
        item.contentType === "EVENTS"
      ) {
        await this.prisma.article
          .update({
            where: { id: item.articleId },
            data: {
              status: PostStatus.DRAFT,
              visibility: ArticleVisibility.PRIVATE,
            },
          })
          .catch(() => {});
      } else if (item.contentType === "JOBS") {
        await this.prisma.jobPost
          .update({
            where: { id: item.articleId },
            data: { status: PostStatus.DRAFT },
          })
          .catch(() => {});
      } else if (
        item.contentType === "AIRDROPS" ||
        item.contentType === "BOUNTIES"
      ) {
        await this.prisma.airdrop
          .update({
            where: { id: item.articleId },
            data: { status: PostStatus.DRAFT },
          })
          .catch(() => {});
      } else if (item.contentType === "AMBASSADOR_PROGRAMS") {
        await this.prisma.ambassadorProgram
          .update({
            where: { id: item.articleId },
            data: { status: PostStatus.DRAFT },
          })
          .catch(() => {});
      }
    }

    const updated = await this.prisma.externalFeedArticle.update({
      where: { id },
      data: {
        status: ExternalFeedArticleStatus.PENDING,
        importedAt: null,
      },
      include: ITEM_INCLUDE,
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "synced_content.unpublished",
        targetType: "external_feed_article",
        targetId: id,
        details: {
          publishedEntityId: item.articleId,
          reason: dto.reason?.trim() || null,
        },
      },
    });

    await this.invalidateCaches();
    return this._formatItem(updated);
  }

  async listPublishedContent(query: AdminPublishedSyncedQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 15;
    const sort = query.sort ?? "newest_published";
    const staleCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const allPublished = await this.prisma.externalFeedArticle.findMany({
      where: { status: ExternalFeedArticleStatus.IMPORTED },
      include: ITEM_INCLUDE,
      orderBy: { importedAt: "desc" },
      take: 1000,
    });

    const articleIds = allPublished
      .filter(
        (i) =>
          i.articleId &&
          (i.contentType === "ARTICLES_NEWS" || i.contentType === "EVENTS"),
      )
      .map((i) => i.articleId!);

    const articleViewsMap = new Map<string, number>();
    if (articleIds.length > 0) {
      const articles = await this.prisma.article.findMany({
        where: { id: { in: articleIds } },
        select: { id: true, viewCount: true },
      });
      for (const a of articles) articleViewsMap.set(a.id, a.viewCount);
    }

    const enriched = allPublished.map((item) => {
      const formatted = this._formatItem(item);
      const views = item.articleId
        ? (articleViewsMap.get(item.articleId) ?? 0)
        : 0;
      const extClicks = Number(formatted.fieldMapping.externalClicks ?? 0) || 0;
      const ctrPct = views > 0 ? Math.round((extClicks / views) * 100) : 0;
      const publishedAt = item.importedAt ?? item.createdAt;
      const isStale = publishedAt <= staleCutoff;
      const hasExternalRedirect = item.contentType !== "ARTICLES_NEWS";
      return {
        ...formatted,
        views,
        extClicks,
        ctrPct,
        isStale,
        hasExternalRedirect,
        publishedAt,
      };
    });

    const totalPublished = enriched.length;
    const totalViews = enriched.reduce((sum, i) => sum + i.views, 0);
    const totalExtClicks = enriched.reduce((sum, i) => sum + i.extClicks, 0);
    const avgViewsPerItem =
      totalPublished > 0 ? Math.round(totalViews / totalPublished) : 0;
    const staleCount = enriched.filter((i) => i.isStale).length;

    const typeCounts: Record<string, number> = {};
    for (const ct of SYNC_CONTENT_TYPES) typeCounts[ct] = 0;
    for (const item of enriched) {
      typeCounts[item.contentType] = (typeCounts[item.contentType] ?? 0) + 1;
    }

    const publishedByType = SYNC_CONTENT_TYPES.map((ct) => ({
      contentType: ct,
      count: typeCounts[ct] ?? 0,
      percentage:
        totalPublished > 0
          ? Math.round(((typeCounts[ct] ?? 0) / totalPublished) * 1000) / 10
          : 0,
    }));

    const viewsOverTime = await this._buildPublishedViewsTrend(
      allPublished,
      14,
    );

    const term = query.search?.trim().toLowerCase();
    const filtered = enriched.filter((item) => {
      if (
        query.contentType &&
        query.contentType !== "ALL" &&
        item.contentType !== query.contentType
      ) {
        return false;
      }
      if (query.sourceId && item.source.id !== query.sourceId) return false;
      if (term) {
        const match =
          item.title.toLowerCase().includes(term) ||
          item.source.name.toLowerCase().includes(term) ||
          item.tags.some((t) => t.toLowerCase().includes(term));
        if (!match) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === "oldest_published") {
        return a.publishedAt.getTime() - b.publishedAt.getTime();
      }
      if (sort === "most_views") return b.views - a.views;
      if (sort === "most_clicks") return b.extClicks - a.extClicks;
      return b.publishedAt.getTime() - a.publishedAt.getTime();
    });

    const total = filtered.length;
    const start = (page - 1) * limit;

    return {
      kpis: {
        totalPublished: { count: totalPublished },
        totalViews: { count: totalViews },
        extClicks: { count: totalExtClicks },
        avgViewsPerItem: { value: avgViewsPerItem },
        needsReview: { count: staleCount },
      },
      tabCounts: {
        ALL: totalPublished,
        ...typeCounts,
      },
      viewsOverTime,
      publishedByType,
      data: filtered.slice(start, start + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getPublishedItemDetail(id: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Published synced item not found");

    const formatted = this._formatItem(item);
    let views = 0;
    const viewsLast14Days = this._emptyDailyBuckets(14);

    if (
      item.articleId &&
      (item.contentType === "ARTICLES_NEWS" || item.contentType === "EVENTS")
    ) {
      const start = new Date(viewsLast14Days[0].date);
      const [article, viewRows] = await Promise.all([
        this.prisma.article.findUnique({
          where: { id: item.articleId },
          select: { viewCount: true },
        }),
        this.prisma.articleView.findMany({
          where: { articleId: item.articleId, viewedAt: { gte: start } },
          select: { viewedAt: true },
        }),
      ]);
      views = article?.viewCount ?? 0;
      const byDay = new Map<string, number>();
      for (const v of viewRows) {
        const key = v.viewedAt.toISOString().slice(0, 10);
        byDay.set(key, (byDay.get(key) ?? 0) + 1);
      }
      for (const bucket of viewsLast14Days) {
        bucket.views = byDay.get(bucket.date) ?? 0;
      }
    }

    const extClicks = Number(formatted.fieldMapping.externalClicks ?? 0) || 0;
    const ctrPct = views > 0 ? Math.round((extClicks / views) * 100) : 0;

    return {
      ...formatted,
      views,
      extClicks,
      ctrPct,
      hasExternalRedirect: item.contentType !== "ARTICLES_NEWS",
      viewsLast14Days,
    };
  }

  async exportPublishedCsv(
    query: AdminPublishedSyncedQueryDto,
  ): Promise<string> {
    const res = await this.listPublishedContent({
      ...query,
      page: 1,
      limit: 5000,
    } as AdminPublishedSyncedQueryDto);
    const header = [
      "ID",
      "Title",
      "Content Type",
      "Source",
      "Views",
      "Ext. Clicks",
      "CTR (%)",
      "Stale",
      "Published At",
      "External URL",
    ];
    const escape = (v: string) =>
      /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const lines = [
      header.join(","),
      ...res.data.map((i) =>
        [
          i.id,
          i.title,
          i.contentType,
          i.source.name,
          String(i.views),
          String(i.extClicks),
          String(i.ctrPct),
          i.isStale ? "Yes" : "No",
          i.publishedAt.toISOString(),
          i.externalUrl,
        ]
          .map(escape)
          .join(","),
      ),
    ];
    return lines.join("\n");
  }

  async unpublishAllPublished(dto: UnpublishAllSyncedDto, actorId: string) {
    const where: Prisma.ExternalFeedArticleWhereInput = dto.ids?.length
      ? { id: { in: dto.ids }, status: ExternalFeedArticleStatus.IMPORTED }
      : {
          status: ExternalFeedArticleStatus.IMPORTED,
          ...(dto.contentType ? { contentType: dto.contentType } : {}),
        };

    const items = await this.prisma.externalFeedArticle.findMany({
      where,
      select: { id: true },
      take: 500,
    });

    let unpublishedCount = 0;
    for (const item of items) {
      await this.unpublishItem(item.id, actorId, { reason: dto.reason });
      unpublishedCount++;
    }

    return { unpublishedCount };
  }

  private async _buildPublishedViewsTrend(
    items: SyncedItemRow[],
    days: number,
  ) {
    const buckets = this._emptyDailyBuckets(days).map((b) => ({
      date: b.date,
      articles: 0,
      jobs: 0,
      events: 0,
      other: 0,
      total: 0,
    }));
    const start = new Date(buckets[0].date);
    const bucketMap = new Map(buckets.map((b) => [b.date, b]));

    const articleTypeById = new Map<string, string>();
    for (const item of items) {
      if (
        item.articleId &&
        (item.contentType === "ARTICLES_NEWS" || item.contentType === "EVENTS")
      ) {
        articleTypeById.set(item.articleId, item.contentType);
      }
    }

    if (articleTypeById.size > 0) {
      const views = await this.prisma.articleView.findMany({
        where: {
          articleId: { in: [...articleTypeById.keys()] },
          viewedAt: { gte: start },
        },
        select: { articleId: true, viewedAt: true },
      });
      for (const v of views) {
        const key = v.viewedAt.toISOString().slice(0, 10);
        const b = bucketMap.get(key);
        if (!b) continue;
        const ct = articleTypeById.get(v.articleId);
        if (ct === "EVENTS") b.events++;
        else b.articles++;
        b.total++;
      }
    }

    return buckets;
  }

  private _emptyDailyBuckets(days: number): { date: string; views: number }[] {
    const now = new Date();
    const startUtc = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - (days - 1),
      ),
    );
    const result: { date: string; views: number }[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(startUtc.getTime() + i * 24 * 60 * 60 * 1000);
      result.push({ date: d.toISOString().slice(0, 10), views: 0 });
    }
    return result;
  }

  async ignoreItem(id: string, dto: IgnoreSyncedItemDto, actorId: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    const reason = dto.reason?.trim() || null;
    const updated = await this.prisma.externalFeedArticle.update({
      where: { id },
      data: {
        status: ExternalFeedArticleStatus.SKIPPED,
        ignoreReason: reason,
      },
      include: ITEM_INCLUDE,
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "synced_content.ignored",
        targetType: "external_feed_article",
        targetId: id,
        details: { reason },
      },
    });

    await this.invalidateCaches();
    return this._formatItem(updated);
  }

  async ignoreAll(dto: BulkIgnoreSyncedDto, actorId: string) {
    const reason = dto.reason?.trim() || "Bulk ignored by administrator";
    const where: Prisma.ExternalFeedArticleWhereInput = dto.ids?.length
      ? { id: { in: dto.ids } }
      : {
          status: {
            in: [
              ExternalFeedArticleStatus.PENDING,
              ExternalFeedArticleStatus.PREVIEWED,
            ],
          },
          ...(dto.contentType ? { contentType: dto.contentType } : {}),
          ...(dto.sourceId ? { sourceId: dto.sourceId } : {}),
        };

    const res = await this.prisma.externalFeedArticle.updateMany({
      where,
      data: {
        status: ExternalFeedArticleStatus.SKIPPED,
        ignoreReason: reason,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "synced_content.bulk_ignored",
        targetType: "external_feed_article",
        targetId: "bulk",
        details: { ignoredCount: res.count, reason },
      },
    });

    await this.invalidateCaches();
    return { ignoredCount: res.count };
  }

  async checkDuplicates(id: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      include: ITEM_INCLUDE,
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    const titleFragment = item.title.slice(0, 40);

    const [feedDups, articleDups, jobDups, airdropDups] = await Promise.all([
      this.prisma.externalFeedArticle.findMany({
        where: {
          id: { not: id },
          OR: [
            { externalUrl: item.externalUrl },
            { title: { contains: titleFragment, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          title: true,
          status: true,
          externalUrl: true,
          source: { select: { name: true } },
        },
        take: 10,
      }),
      this.prisma.article.findMany({
        where: {
          deletedAt: null,
          title: { contains: titleFragment, mode: "insensitive" },
        },
        select: { id: true, title: true, slug: true, status: true },
        take: 5,
      }),
      this.prisma.jobPost.findMany({
        where: {
          deletedAt: null,
          title: { contains: titleFragment, mode: "insensitive" },
        },
        select: { id: true, title: true, slug: true, status: true },
        take: 5,
      }),
      this.prisma.airdrop.findMany({
        where: {
          deletedAt: null,
          title: { contains: titleFragment, mode: "insensitive" },
        },
        select: { id: true, title: true, slug: true, status: true },
        take: 5,
      }),
    ]);

    const matches = [
      ...feedDups.map((d) => ({
        location: "SYNC_QUEUE" as const,
        id: d.id,
        title: d.title,
        source: d.source.name,
        status: d.status,
      })),
      ...articleDups.map((d) => ({
        location: "ARTICLE" as const,
        id: d.id,
        title: d.title,
        slug: d.slug,
        status: d.status,
      })),
      ...jobDups.map((d) => ({
        location: "JOB" as const,
        id: d.id,
        title: d.title,
        slug: d.slug,
        status: d.status,
      })),
      ...airdropDups.map((d) => ({
        location: "AIRDROP" as const,
        id: d.id,
        title: d.title,
        slug: d.slug,
        status: d.status,
      })),
    ];

    const isDuplicate = matches.length > 0;
    if (isDuplicate !== item.isDuplicate) {
      await this.prisma.externalFeedArticle.update({
        where: { id },
        data: { isDuplicate },
      });
    }

    return { itemId: id, isDuplicate, matches };
  }

  async deleteItem(id: string, actorId: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id },
      select: { id: true, title: true },
    });
    if (!item) throw new NotFoundException("Synced content item not found");

    await this.prisma.$transaction([
      this.prisma.externalFeedArticle.delete({ where: { id } }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "synced_content.deleted",
          targetType: "external_feed_article",
          targetId: id,
          details: { title: item.title },
        },
      }),
    ]);

    await this.invalidateCaches();
    return { id, deleted: true };
  }

  private _buildWhere(
    query: Pick<
      AdminSyncedContentQueryDto,
      "contentType" | "state" | "sourceId" | "search"
    >,
  ): Prisma.ExternalFeedArticleWhereInput {
    const where: Prisma.ExternalFeedArticleWhereInput = {};

    if (query.contentType && query.contentType !== "ALL") {
      where.contentType = query.contentType;
    }

    if (query.state && query.state !== "ALL") {
      where.status = this._stateToPrismaStatus(query.state);
    }

    if (query.sourceId) {
      where.sourceId = query.sourceId;
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { title: { contains: term, mode: "insensitive" } },
        { summary: { contains: term, mode: "insensitive" } },
        { source: { name: { contains: term, mode: "insensitive" } } },
        { tags: { has: term } },
      ];
    }

    return where;
  }

  private _stateToPrismaStatus(
    state: Exclude<SyncedContentState, "ALL">,
  ): ExternalFeedArticleStatus {
    switch (state) {
      case "PENDING":
        return ExternalFeedArticleStatus.PENDING;
      case "PREVIEWED":
        return ExternalFeedArticleStatus.PREVIEWED;
      case "APPROVED":
        return ExternalFeedArticleStatus.IMPORTED;
      case "IGNORED":
        return ExternalFeedArticleStatus.SKIPPED;
      case "ERROR":
        return ExternalFeedArticleStatus.ERROR;
    }
  }

  private _prismaStatusToState(
    status: ExternalFeedArticleStatus,
  ): Exclude<SyncedContentState, "ALL"> {
    switch (status) {
      case ExternalFeedArticleStatus.PENDING:
        return "PENDING";
      case ExternalFeedArticleStatus.PREVIEWED:
        return "PREVIEWED";
      case ExternalFeedArticleStatus.IMPORTED:
        return "APPROVED";
      case ExternalFeedArticleStatus.SKIPPED:
        return "IGNORED";
      case ExternalFeedArticleStatus.ERROR:
        return "ERROR";
    }
  }

  private _formatItem(item: SyncedItemRow) {
    const storedMap =
      item.mappedFields &&
      typeof item.mappedFields === "object" &&
      !Array.isArray(item.mappedFields)
        ? (item.mappedFields as Record<string, unknown>)
        : {};

    const defaultMapping = this._defaultFieldMapping(item);

    const validationErrors = Array.isArray(item.validationErrors)
      ? item.validationErrors
      : [];

    const ageHours = (Date.now() - item.createdAt.getTime()) / (60 * 60 * 1000);
    const priority =
      ageHours <= 2 || item.contentType === "ARTICLES_NEWS"
        ? ("URGENT" as const)
        : ageHours <= 6
          ? ("NORMAL" as const)
          : ("LOW" as const);

    return {
      id: item.id,
      contentType: item.contentType,
      state: this._prismaStatusToState(item.status),
      priority,
      title: item.title,
      summary: item.summary,
      externalUrl: item.externalUrl,
      tags: item.tags,
      isDuplicate: item.isDuplicate,
      validationErrors,
      errorCount: validationErrors.length,
      ignoreReason: item.ignoreReason,
      fieldMapping: { ...defaultMapping, ...storedMap },
      publishedEntityId: item.articleId,
      publishedSlug: item.articleSlug,
      source: item.source,
      syncedAt: item.createdAt,
      publishedAt: item.publishedAt,
      previewedAt: item.previewedAt,
      importedAt: item.importedAt,
    };
  }

  private _defaultFieldMapping(item: SyncedItemRow): Record<string, unknown> {
    const baseReadTime = item.summary
      ? `${Math.max(1, Math.ceil(item.summary.split(/\s+/).length / 200))} min`
      : "2 min";

    switch (item.contentType) {
      case "JOBS":
        return {
          title: item.title,
          company: item.source.name,
          location: "Remote",
          salary: null,
          applyUrl: item.externalUrl,
          type: "Full-time",
        };
      case "EVENTS":
        return {
          title: item.title,
          date: item.publishedAt ? item.publishedAt.toISOString() : null,
          location: null,
          format: "Online",
          registerUrl: item.externalUrl,
          prize: null,
        };
      case "AIRDROPS":
        return {
          token: null,
          protocol: item.source.name,
          phase: null,
          eligibility: item.summary ?? null,
          claimUrl: item.externalUrl,
          value: null,
        };
      case "AMBASSADOR_PROGRAMS":
        return {
          protocol: item.source.name,
          spots: null,
          compensation: null,
          focus: item.summary ?? null,
          applyUrl: item.externalUrl,
          deadline: null,
        };
      case "BOUNTIES":
        return {
          title: item.title,
          protocol: item.source.name,
          reward: null,
          category: item.tags.join(" / ") || "General",
          applyUrl: item.externalUrl,
        };
      default:
        return {
          title: item.title,
          author: item.source.name,
          category: item.tags.join(" / ") || "General",
          readTime: baseReadTime,
          externalUrl: item.externalUrl,
        };
    }
  }

  private _targetFormRoute(contentType: string): string {
    const routes: Record<string, string> = {
      ARTICLES_NEWS: "/admin/content/articles/create",
      JOBS: "/admin/jobs/create",
      EVENTS: "/admin/events/create",
      AIRDROPS: "/admin/airdrops/create",
      AMBASSADOR_PROGRAMS: "/admin/ambassador/create",
      BOUNTIES: "/admin/bounties/create",
    };
    return routes[contentType] ?? "/admin/content/articles/create";
  }
}
