import { randomBytes } from "crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import {
  ArticleType,
  ExternalFeedArticleStatus,
  ExternalSourceStatus,
  ExternalSyncLogStatus,
  PostStatus,
  Prisma,
} from "@prisma/client";
import slugify from "slugify";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import { RedisService } from "../../redis/redis.service";
import { fetchTextWithSsrfProtection } from "../../common/utils/ssrf.util";
import { decryptSecret, encryptSecret } from "../../common/utils/crypto.util";
import {
  AdminExternalSourcesQueryDto,
  AdminFeedArticlesQueryDto,
  AdminSyncLogsQueryDto,
  CreateExternalSourceDto,
  PauseExternalSourceDto,
  ResumeExternalSourceDto,
  TestConnectionDto,
  TestRetryExternalSourceDto,
  UpdateExternalSourceDto,
  UpdateGlobalFeedSettingsDto,
} from "./dto/admin-external-sources.dto";

const SETTINGS_ID = "default";
const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
const EXTERNAL_SOURCES_SUMMARY_CACHE_KEY = "admin:external-sources:summary";
const EXTERNAL_SOURCES_SUMMARY_TTL_SECONDS = 60;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_FEED_ITEMS_PER_SYNC = 50;

interface ParsedFeedEntry {
  externalId: string;
  title: string;
  summary: string | null;
  externalUrl: string;
  tags: string[];
  publishedAt: Date | null;
}

@Injectable()
export class AdminExternalSourcesService {
  private readonly logger = new Logger(AdminExternalSourcesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  private get encryptionSecret(): string {
    return (
      this.configService.get<string>("CREDENTIALS_ENCRYPTION_KEY") ||
      this.configService.get<string>("JWT_ACCESS_SECRET") ||
      "web3broadcast-default-secret"
    );
  }

  async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.redisService.del(EXTERNAL_SOURCES_SUMMARY_CACHE_KEY),
      this.redisService.del("admin:content:summary"),
      this.redisService.delPattern("admin:dashboard:overview:*"),
      this.redisService.del("admin:dashboard:stats"),
    ]);
  }

  async getOverview(query: AdminExternalSourcesQueryDto = {}) {
    const where: Prisma.ExternalSourceWhereInput = {};
    if (query.status && query.status !== "ALL") {
      where.status = query.status as ExternalSourceStatus;
    }
    if (query.contentType && query.contentType !== "ALL") {
      where.contentTypes = { has: query.contentType };
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { name: { contains: term, mode: "insensitive" } },
        { domain: { contains: term, mode: "insensitive" } },
        { feedUrl: { contains: term, mode: "insensitive" } },
      ];
    }

    const orderBy: Prisma.ExternalSourceOrderByWithRelationInput =
      query.sort === "name_asc"
        ? { name: "asc" }
        : query.sort === "most_synced"
          ? { totalCount: "desc" }
          : query.sort === "last_sync"
            ? { lastSyncAt: "desc" }
            : { createdAt: "desc" };

    const [summary, sources, settings] = await Promise.all([
      this.getSummary(),
      this.prisma.externalSource.findMany({
        where,
        include: {
          _count: {
            select: {
              articles: {
                where: { status: ExternalFeedArticleStatus.PENDING },
              },
            },
          },
        },
        orderBy,
      }),
      this.getSettings(),
    ]);

    return {
      summary,
      sources: sources.map((s) => this._formatSource(s, s._count.articles)),
      settings,
    };
  }

  async testConnection(dto: TestConnectionDto) {
    const feedUrl = dto.feedUrl.trim();
    try {
      this._validateFeedUrl(feedUrl);
      const parsed = await this._fetchAndParseFeed(feedUrl, dto.apiKey?.trim());
      return {
        valid: true,
        detectedFormat: parsed.format,
        itemCount: parsed.entries.length,
        malformedCount: parsed.malformedCount,
        preview: parsed.entries.slice(0, 5).map((e) => ({
          title: e.title,
          externalUrl: e.externalUrl,
          publishedAt: e.publishedAt,
        })),
      };
    } catch (err: any) {
      return {
        valid: false,
        detectedFormat: null,
        itemCount: 0,
        malformedCount: 0,
        preview: [],
        error: err?.message || "Connection failed",
      };
    }
  }

  async syncAllSources(actorId: string) {
    const sources = await this.prisma.externalSource.findMany({
      where: { status: ExternalSourceStatus.ACTIVE, isEnabled: true },
      select: { id: true, name: true },
      orderBy: { createdAt: "asc" },
    });

    const results = [];
    for (const s of sources) {
      const res = await this.syncSource(s.id, actorId);
      results.push({ name: s.name, ...res });
    }

    return {
      totalSources: sources.length,
      syncedCount: results.filter(
        (r) => r.status !== ExternalSyncLogStatus.ERROR,
      ).length,
      results,
    };
  }

  async getSummary() {
    const cached = await this.redisService.getJson<Record<string, unknown>>(
      EXTERNAL_SOURCES_SUMMARY_CACHE_KEY,
    );
    if (cached) return cached;

    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const weekAgo = new Date(now.getTime() - 7 * dayMs);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * dayMs);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * dayMs);
    const dayAgo = new Date(now.getTime() - dayMs);

    const [
      totalSources,
      activeSources,
      newSourcesThisWeek,
      errorSources,
      totalArticlesSynced,
      syncedCurrent30d,
      syncedPrev30d,
      latestSync,
      errorsLast24h,
    ] = await Promise.all([
      this.prisma.externalSource.count(),
      this.prisma.externalSource.count({
        where: { status: ExternalSourceStatus.ACTIVE },
      }),
      this.prisma.externalSource.count({
        where: { createdAt: { gte: weekAgo } },
      }),
      this.prisma.externalSource.count({
        where: { status: ExternalSourceStatus.ERROR },
      }),
      this.prisma.externalFeedArticle.count(),
      this.prisma.externalFeedArticle.count({
        where: { createdAt: { gte: thirtyDaysAgo } },
      }),
      this.prisma.externalFeedArticle.count({
        where: { createdAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo } },
      }),
      this.prisma.externalFeedSyncLog.findFirst({
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
      this.prisma.externalFeedSyncLog.count({
        where: {
          status: ExternalSyncLogStatus.ERROR,
          createdAt: { gte: dayAgo },
        },
      }),
    ]);

    const syncedChangePct =
      syncedPrev30d === 0
        ? syncedCurrent30d > 0
          ? 100
          : 0
        : Math.round(
            ((syncedCurrent30d - syncedPrev30d) / syncedPrev30d) * 1000,
          ) / 10;

    const summary = {
      connectedSources: totalSources,
      activeSources: {
        count: activeSources,
        newThisWeek: newSourcesThisWeek,
      },
      articlesSynced: {
        count: totalArticlesSynced,
        changePct: syncedChangePct,
      },
      lastGlobalSyncAt: latestSync?.createdAt ?? null,
      syncErrors: {
        sourcesWithErrors: errorSources,
        errorsLast24h,
      },
    };

    await this.redisService.setJson(
      EXTERNAL_SOURCES_SUMMARY_CACHE_KEY,
      summary,
      EXTERNAL_SOURCES_SUMMARY_TTL_SECONDS,
    );
    return summary;
  }

  async getSourceDetail(id: string) {
    const source = await this.prisma.externalSource.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            articles: { where: { status: ExternalFeedArticleStatus.PENDING } },
          },
        },
      },
    });
    if (!source) throw new NotFoundException("External source not found");
    return this._formatSource(source, source._count.articles);
  }

  async createSource(dto: CreateExternalSourceDto, actorId: string) {
    const feedUrl = dto.feedUrl.trim();
    const domain = this._validateFeedUrl(feedUrl);

    const existing = await this.prisma.externalSource.findUnique({
      where: { feedUrl },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        "An external source with this feed URL already exists",
      );
    }

    const created = await this.prisma.externalSource.create({
      data: {
        name: dto.name.trim(),
        domain,
        feedUrl,
        logoUrl: dto.logoUrl?.trim() || null,
        description: dto.description?.trim() || null,
        integrationMethod: dto.integrationMethod ?? "RSS",
        apiKey: dto.apiKey?.trim()
          ? encryptSecret(dto.apiKey.trim(), this.encryptionSecret)
          : null,
        contentTypes: dto.contentTypes?.length
          ? dto.contentTypes
          : ["ARTICLES_NEWS"],
        syncFrequencyMinutes: dto.syncFrequencyMinutes ?? 30,
        categories: dto.categories ?? [],
        autoImport: dto.autoImport ?? true,
        status: ExternalSourceStatus.ACTIVE,
        isEnabled: true,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "external_source.created",
        targetType: "external_source",
        targetId: created.id,
        details: { name: created.name, feedUrl },
      },
    });

    let syncResult = null;
    if (dto.syncImmediately) {
      syncResult = await this.syncSource(created.id, actorId);
    } else {
      await this.invalidateCaches();
    }

    const latest = await this.getSourceDetail(created.id);
    return { ...latest, syncResult };
  }

  async updateSource(
    id: string,
    dto: UpdateExternalSourceDto,
    actorId: string,
  ) {
    const source = await this.prisma.externalSource.findUnique({
      where: { id },
    });
    if (!source) throw new NotFoundException("External source not found");

    const data: Prisma.ExternalSourceUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.feedUrl !== undefined) {
      const url = dto.feedUrl.trim();
      data.domain = this._validateFeedUrl(url);
      data.feedUrl = url;
    }
    if (dto.integrationMethod !== undefined) {
      data.integrationMethod = dto.integrationMethod;
    }
    if (dto.apiKey !== undefined) {
      data.apiKey = dto.apiKey.trim()
        ? encryptSecret(dto.apiKey.trim(), this.encryptionSecret)
        : null;
    }
    if (dto.contentTypes !== undefined) data.contentTypes = dto.contentTypes;
    if (dto.description !== undefined) {
      data.description = dto.description.trim() || null;
    }
    if (dto.syncFrequencyMinutes !== undefined) {
      data.syncFrequencyMinutes = dto.syncFrequencyMinutes;
    }
    if (dto.categories !== undefined) data.categories = dto.categories;
    if (dto.autoImport !== undefined) data.autoImport = dto.autoImport;
    if (dto.isEnabled !== undefined) {
      data.isEnabled = dto.isEnabled;
      data.status = dto.isEnabled
        ? ExternalSourceStatus.ACTIVE
        : ExternalSourceStatus.PAUSED;
    }

    const updated = await this.prisma.externalSource.update({
      where: { id },
      data,
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "external_source.updated",
        targetType: "external_source",
        targetId: id,
        details: { name: updated.name },
      },
    });

    await this.invalidateCaches();
    return this.getSourceDetail(id);
  }

  async pauseSource(id: string, dto: PauseExternalSourceDto, actorId: string) {
    const source = await this.prisma.externalSource.findUnique({
      where: { id },
    });
    if (!source) throw new NotFoundException("External source not found");

    const reason = dto.reason?.trim() || "Manually paused by administrator";
    const [updated] = await this.prisma.$transaction([
      this.prisma.externalSource.update({
        where: { id },
        data: {
          status: ExternalSourceStatus.PAUSED,
          isEnabled: false,
          pausedReason: reason,
        },
      }),
      this.prisma.externalFeedSyncLog.create({
        data: {
          sourceId: id,
          status: ExternalSyncLogStatus.PAUSED,
          message: reason,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "external_source.paused",
          targetType: "external_source",
          targetId: id,
          details: { name: source.name, reason },
        },
      }),
    ]);

    await this.invalidateCaches();
    return this._formatSource(updated);
  }

  async resumeSource(
    id: string,
    actorId: string,
    dto: ResumeExternalSourceDto = {},
  ) {
    const source = await this.prisma.externalSource.findUnique({
      where: { id },
    });
    if (!source) throw new NotFoundException("External source not found");

    await this.prisma.externalSource.update({
      where: { id },
      data: {
        status: ExternalSourceStatus.ACTIVE,
        isEnabled: true,
        pausedReason: null,
        lastError: null,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "external_source.resumed",
        targetType: "external_source",
        targetId: id,
        details: { name: source.name },
      },
    });

    let syncResult = null;
    if (dto.syncImmediately !== false) {
      syncResult = await this.syncSource(id, actorId);
    } else {
      await this.invalidateCaches();
    }

    const detail = await this.getSourceDetail(id);
    return { ...detail, syncResult };
  }

  async deleteSource(id: string, actorId: string) {
    const source = await this.prisma.externalSource.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
    if (!source) throw new NotFoundException("External source not found");

    await this.prisma.$transaction([
      this.prisma.externalSource.delete({ where: { id } }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "external_source.deleted",
          targetType: "external_source",
          targetId: id,
          details: { name: source.name },
        },
      }),
    ]);

    await this.invalidateCaches();
    return { id, deleted: true };
  }

  async testAndRetrySource(
    id: string,
    dto: TestRetryExternalSourceDto,
    actorId: string,
  ) {
    const source = await this.prisma.externalSource.findUnique({
      where: { id },
    });
    if (!source) throw new NotFoundException("External source not found");

    const updates: Prisma.ExternalSourceUpdateInput = {};
    if (dto.feedUrl?.trim()) {
      const feedUrl = dto.feedUrl.trim();
      updates.domain = this._validateFeedUrl(feedUrl);
      updates.feedUrl = feedUrl;
    }
    if (dto.apiKey !== undefined) {
      updates.apiKey = dto.apiKey.trim()
        ? encryptSecret(dto.apiKey.trim(), this.encryptionSecret)
        : null;
    }
    if (Object.keys(updates).length > 0) {
      await this.prisma.externalSource.update({
        where: { id },
        data: updates,
      });
    }

    return this.syncSource(id, actorId);
  }

  async syncSource(id: string, actorId: string) {
    const source = await this.prisma.externalSource.findUnique({
      where: { id },
    });
    if (!source) throw new NotFoundException("External source not found");

    const settings = await this.getSettings();
    const now = new Date();

    let entries: ParsedFeedEntry[] = [];
    let parseErrors = 0;

    try {
      this._validateFeedUrl(source.feedUrl);
      const parsed = await this._fetchAndParseFeed(
        source.feedUrl,
        source.apiKey
          ? decryptSecret(source.apiKey, this.encryptionSecret)
          : undefined,
      );
      entries = parsed.entries;
      parseErrors = parsed.malformedCount;
    } catch (err: any) {
      const errorMessage = err?.message || "Failed to connect to feed URL";
      await this.prisma.$transaction([
        this.prisma.externalSource.update({
          where: { id },
          data: {
            status: ExternalSourceStatus.ERROR,
            lastSyncAt: now,
            lastError: errorMessage,
            errorCount: { increment: 1 },
          },
        }),
        this.prisma.externalFeedSyncLog.create({
          data: {
            sourceId: id,
            status: ExternalSyncLogStatus.ERROR,
            errorCount: 1,
            message: errorMessage,
          },
        }),
      ]);
      await this.invalidateCaches();
      return {
        sourceId: id,
        status: ExternalSyncLogStatus.ERROR,
        importedCount: 0,
        skippedCount: 0,
        errorCount: 1,
        message: errorMessage,
      };
    }

    const shouldAutoImport = source.autoImport && settings.autoImportMode;
    let importedCount = 0;
    let pendingCount = 0;
    let skippedCount = 0;

    for (const entry of entries.slice(0, MAX_FEED_ITEMS_PER_SYNC)) {
      const existing = await this.prisma.externalFeedArticle.findUnique({
        where: {
          sourceId_externalId: {
            sourceId: source.id,
            externalId: entry.externalId,
          },
        },
        select: { id: true },
      });
      if (existing) {
        skippedCount++;
        continue;
      }

      if (settings.duplicateDetection) {
        const dup = await this.prisma.externalFeedArticle.findFirst({
          where: { title: { equals: entry.title, mode: "insensitive" } },
          select: { id: true },
        });
        if (dup) {
          skippedCount++;
          continue;
        }
      }

      const feedArticle = await this.prisma.externalFeedArticle.create({
        data: {
          sourceId: source.id,
          externalId: entry.externalId,
          title: entry.title,
          summary: entry.summary,
          externalUrl: entry.externalUrl,
          tags: entry.tags.length ? entry.tags : source.categories.slice(0, 3),
          status: ExternalFeedArticleStatus.PENDING,
          publishedAt: entry.publishedAt ?? now,
        },
      });

      if (shouldAutoImport) {
        await this._publishFeedArticle(
          feedArticle.id,
          source.name,
          settings.contentReviewRequired,
          actorId,
        );
        importedCount++;
      } else {
        pendingCount++;
      }
    }

    const logStatus =
      parseErrors > 0
        ? ExternalSyncLogStatus.WARNING
        : ExternalSyncLogStatus.SUCCESS;

    const message =
      parseErrors > 0
        ? `Feed returned ${parseErrors} malformed entries — skipped automatically`
        : `${importedCount} imported · ${pendingCount} pending · ${skippedCount} skipped`;

    await this.prisma.$transaction([
      this.prisma.externalSource.update({
        where: { id },
        data: {
          status: ExternalSourceStatus.ACTIVE,
          isEnabled: true,
          lastSyncAt: now,
          lastError: null,
          totalCount: {
            increment: importedCount + pendingCount + skippedCount,
          },
          importedCount: { increment: importedCount },
          skippedCount: { increment: skippedCount },
        },
      }),
      this.prisma.externalFeedSyncLog.create({
        data: {
          sourceId: id,
          status: logStatus,
          importedCount,
          skippedCount,
          errorCount: parseErrors,
          message,
        },
      }),
    ]);

    await this.invalidateCaches();
    return {
      sourceId: id,
      status: logStatus,
      importedCount,
      pendingCount,
      skippedCount,
      errorCount: parseErrors,
      message,
    };
  }

  async listFeedArticles(query: AdminFeedArticlesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 15;
    const sort = query.sort ?? "newest";
    const where = this._buildFeedArticleWhere(query);

    const orderBy: Prisma.ExternalFeedArticleOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ publishedAt: "asc" }, { createdAt: "asc" }]
        : sort === "source_asc"
          ? [{ source: { name: "asc" } }, { createdAt: "desc" }]
          : [{ publishedAt: "desc" }, { createdAt: "desc" }];

    const [items, total] = await Promise.all([
      this.prisma.externalFeedArticle.findMany({
        where,
        include: {
          source: { select: { id: true, name: true, domain: true } },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.externalFeedArticle.count({ where }),
    ]);

    return {
      data: items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async exportFeedArticlesCsv(
    query: AdminFeedArticlesQueryDto,
  ): Promise<string> {
    const where = this._buildFeedArticleWhere(query);
    const items = await this.prisma.externalFeedArticle.findMany({
      where,
      include: { source: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });

    const header = [
      "ID",
      "Source",
      "Title",
      "Status",
      "Tags",
      "External URL",
      "Published At",
      "Imported At",
    ];
    const lines = [
      header.join(","),
      ...items.map((item) =>
        [
          item.id,
          item.source.name,
          item.title,
          item.status,
          item.tags.join("; "),
          item.externalUrl,
          item.publishedAt ? item.publishedAt.toISOString() : "",
          item.importedAt ? item.importedAt.toISOString() : "",
        ]
          .map((v) => this._csvEscape(v))
          .join(","),
      ),
    ];
    return lines.join("\n");
  }

  async importFeedArticle(feedArticleId: string, actorId: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id: feedArticleId },
      include: { source: { select: { id: true, name: true } } },
    });
    if (!item) throw new NotFoundException("Feed article not found");
    if (item.status === ExternalFeedArticleStatus.IMPORTED) {
      return {
        id: item.id,
        status: item.status,
        articleId: item.articleId,
        articleSlug: item.articleSlug,
      };
    }

    const settings = await this.getSettings();
    const published = await this._publishFeedArticle(
      item.id,
      item.source.name,
      settings.contentReviewRequired,
      actorId,
    );

    await this.prisma.externalSource.update({
      where: { id: item.source.id },
      data: {
        importedCount: { increment: 1 },
        ...(item.status === ExternalFeedArticleStatus.SKIPPED
          ? { skippedCount: { decrement: 1 } }
          : {}),
      },
    });

    await this.invalidateCaches();
    return published;
  }

  async skipFeedArticle(feedArticleId: string) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id: feedArticleId },
      select: { id: true, sourceId: true, status: true },
    });
    if (!item) throw new NotFoundException("Feed article not found");
    if (item.status === ExternalFeedArticleStatus.SKIPPED) {
      return { id: item.id, status: item.status };
    }

    await this.prisma.$transaction([
      this.prisma.externalFeedArticle.update({
        where: { id: feedArticleId },
        data: { status: ExternalFeedArticleStatus.SKIPPED },
      }),
      this.prisma.externalSource.update({
        where: { id: item.sourceId },
        data: { skippedCount: { increment: 1 } },
      }),
    ]);

    await this.invalidateCaches();
    return { id: feedArticleId, status: ExternalFeedArticleStatus.SKIPPED };
  }

  async autoImportAllPending(actorId: string) {
    const pending = await this.prisma.externalFeedArticle.findMany({
      where: { status: ExternalFeedArticleStatus.PENDING },
      include: { source: { select: { id: true, name: true } } },
      take: 200,
    });

    const settings = await this.getSettings();
    let importedCount = 0;

    for (const item of pending) {
      await this._publishFeedArticle(
        item.id,
        item.source.name,
        settings.contentReviewRequired,
        actorId,
      );
      await this.prisma.externalSource.update({
        where: { id: item.source.id },
        data: { importedCount: { increment: 1 } },
      });
      importedCount++;
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "external_source.auto_import_all",
        targetType: "external_feed_article",
        targetId: "all_pending",
        details: { importedCount },
      },
    });

    await this.invalidateCaches();
    return { importedCount };
  }

  async listSyncLogs(query: AdminSyncLogsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const hours = query.hours ?? 24;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    const where: Prisma.ExternalFeedSyncLogWhereInput = {
      createdAt: { gte: since },
      ...(query.sourceId ? { sourceId: query.sourceId } : {}),
      ...(query.status && query.status !== "ALL"
        ? { status: query.status as ExternalSyncLogStatus }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.externalFeedSyncLog.findMany({
        where,
        include: { source: { select: { id: true, name: true, domain: true } } },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.externalFeedSyncLog.count({ where }),
    ]);

    return {
      data: items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async exportSyncLogsCsv(query: AdminSyncLogsQueryDto): Promise<string> {
    const hours = query.hours ?? 24;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const items = await this.prisma.externalFeedSyncLog.findMany({
      where: {
        createdAt: { gte: since },
        ...(query.sourceId ? { sourceId: query.sourceId } : {}),
        ...(query.status && query.status !== "ALL"
          ? { status: query.status as ExternalSyncLogStatus }
          : {}),
      },
      include: { source: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });

    const header = [
      "ID",
      "Source",
      "Status",
      "Imported",
      "Skipped",
      "Errors",
      "Message",
      "Timestamp",
    ];
    const lines = [
      header.join(","),
      ...items.map((l) =>
        [
          l.id,
          l.source.name,
          l.status,
          String(l.importedCount),
          String(l.skippedCount),
          String(l.errorCount),
          l.message ?? "",
          l.createdAt.toISOString(),
        ]
          .map((v) => this._csvEscape(v))
          .join(","),
      ),
    ];
    return lines.join("\n");
  }

  async getSettings() {
    let settings = await this.prisma.externalFeedSettings.findUnique({
      where: { id: SETTINGS_ID },
    });
    if (!settings) {
      settings = await this.prisma.externalFeedSettings.create({
        data: { id: SETTINGS_ID },
      });
    }
    return settings;
  }

  async updateSettings(dto: UpdateGlobalFeedSettingsDto, actorId: string) {
    const updated = await this.prisma.externalFeedSettings.upsert({
      where: { id: SETTINGS_ID },
      update: { ...dto, updatedById: actorId },
      create: { id: SETTINGS_ID, ...dto, updatedById: actorId },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "external_source.settings_updated",
        targetType: "external_feed_settings",
        targetId: SETTINGS_ID,
        details: dto as unknown as Prisma.InputJsonValue,
      },
    });

    return updated;
  }

  private async _publishFeedArticle(
    feedArticleId: string,
    sourceName: string,
    requireReview: boolean,
    actorId: string,
  ) {
    const item = await this.prisma.externalFeedArticle.findUnique({
      where: { id: feedArticleId },
    });
    if (!item) throw new NotFoundException("Feed article not found");

    const authorId = actorId || SYSTEM_USER_ID;
    const baseSlug =
      slugify(item.title, { lower: true, strict: true }).slice(0, 80) ||
      "external-news";
    const slug = `${baseSlug}-${randomBytes(3).toString("hex")}`;
    const now = new Date();
    const status = requireReview
      ? PostStatus.PENDING_REVIEW
      : PostStatus.PUBLISHED;

    const createdArticle = await this.prisma.article.create({
      data: {
        authorId,
        type: ArticleType.NEWS,
        title: item.title,
        slug,
        summary: item.summary,
        excerpt: item.summary,
        content: item.summary
          ? `${item.summary}\n\nSource: ${item.externalUrl}`
          : `Read full story at ${item.externalUrl}`,
        source: sourceName,
        tags: item.tags,
        status,
        publishedAt: status === PostStatus.PUBLISHED ? now : null,
      },
      select: { id: true, slug: true },
    });

    await this.prisma.externalFeedArticle.update({
      where: { id: feedArticleId },
      data: {
        status: ExternalFeedArticleStatus.IMPORTED,
        articleId: createdArticle.id,
        articleSlug: createdArticle.slug,
        importedAt: now,
      },
    });

    return {
      id: feedArticleId,
      status: ExternalFeedArticleStatus.IMPORTED,
      articleId: createdArticle.id,
      articleSlug: createdArticle.slug,
    };
  }

  private async _fetchAndParseFeed(
    feedUrl: string,
    apiKey?: string,
  ): Promise<{
    format: "RSS" | "ATOM" | "JSON";
    entries: ParsedFeedEntry[];
    malformedCount: number;
  }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const headers: Record<string, string> = {
        "User-Agent": "Web3BroadcastFeedBot/1.0",
        Accept:
          "application/rss+xml, application/atom+xml, application/json, application/xml, text/xml;q=0.9, */*;q=0.8",
      };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const rawText = await fetchTextWithSsrfProtection(feedUrl, {
        signal: controller.signal,
        headers,
      });
      const trimmed = rawText.trim();
      if (trimmed.startsWith("{")) {
        return { format: "JSON", ...this._parseJsonFeed(trimmed) };
      }
      const format = /<feed\b/i.test(trimmed) ? "ATOM" : "RSS";
      return { format, ...this._parseXmlFeed(trimmed) };
    } finally {
      clearTimeout(timer);
    }
  }

  private _parseJsonFeed(text: string): {
    entries: ParsedFeedEntry[];
    malformedCount: number;
  } {
    const parsed = JSON.parse(text) as { items?: any[] };
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const entries: ParsedFeedEntry[] = [];
    let malformedCount = 0;

    for (const item of rawItems) {
      const title = typeof item?.title === "string" ? item.title.trim() : "";
      const url = typeof item?.url === "string" ? item.url.trim() : "";
      if (!title || !url) {
        malformedCount++;
        continue;
      }
      const id = String(item.id || url).slice(0, 300);
      const summary =
        typeof item.summary === "string"
          ? item.summary.trim().slice(0, 500)
          : typeof item.content_text === "string"
            ? item.content_text.trim().slice(0, 500)
            : null;
      const tags = Array.isArray(item.tags)
        ? item.tags.filter((t: unknown) => typeof t === "string").slice(0, 6)
        : [];
      const pub = item.date_published ? new Date(item.date_published) : null;
      entries.push({
        externalId: id,
        title,
        summary,
        externalUrl: url,
        tags,
        publishedAt: pub && !Number.isNaN(pub.getTime()) ? pub : null,
      });
    }
    return { entries, malformedCount };
  }

  private _parseXmlFeed(xml: string): {
    entries: ParsedFeedEntry[];
    malformedCount: number;
  } {
    const itemMatches =
      xml.match(/<(item|entry)\b[^>]*>[\s\S]*?<\/\1>/gi) ?? [];
    const entries: ParsedFeedEntry[] = [];
    let malformedCount = 0;

    for (const block of itemMatches) {
      const title = this._extractTag(block, "title");
      const link =
        this._extractTag(block, "link") || this._extractAtomLink(block);
      if (!title || !link) {
        malformedCount++;
        continue;
      }
      const guid =
        this._extractTag(block, "guid") ||
        this._extractTag(block, "id") ||
        link;
      const desc =
        this._extractTag(block, "description") ||
        this._extractTag(block, "summary");
      const pubRaw =
        this._extractTag(block, "pubDate") ||
        this._extractTag(block, "published") ||
        this._extractTag(block, "updated");
      const pubDate = pubRaw ? new Date(pubRaw) : null;

      const catMatches =
        block.match(/<category[^>]*>([\s\S]*?)<\/category>/gi) ?? [];
      const tags = catMatches
        .map((c) => this._cleanXmlText(c.replace(/<\/?category[^>]*>/gi, "")))
        .filter(Boolean)
        .slice(0, 6);

      entries.push({
        externalId: guid.slice(0, 300),
        title: title.slice(0, 300),
        summary: desc ? desc.slice(0, 500) : null,
        externalUrl: link.slice(0, 600),
        tags,
        publishedAt:
          pubDate && !Number.isNaN(pubDate.getTime()) ? pubDate : null,
      });
    }

    return { entries, malformedCount };
  }

  private _extractTag(xml: string, tag: string): string | null {
    const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
    const match = xml.match(regex);
    if (!match) return null;
    return this._cleanXmlText(match[1]);
  }

  private _extractAtomLink(xml: string): string | null {
    const match = xml.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
    return match ? match[1].trim() : null;
  }

  private _cleanXmlText(raw: string): string {
    return raw
      .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  private _validateFeedUrl(rawUrl: string): string {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new BadRequestException("Invalid feed URL");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new BadRequestException("Feed URL must use http or https");
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "::1" ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      throw new BadRequestException(
        "Private or local feed URLs are not allowed",
      );
    }
    return host.replace(/^www\./, "");
  }

  private _buildFeedArticleWhere(
    query: AdminFeedArticlesQueryDto,
  ): Prisma.ExternalFeedArticleWhereInput {
    const where: Prisma.ExternalFeedArticleWhereInput = {};
    if (query.sourceId) where.sourceId = query.sourceId;
    if (query.status && query.status !== "ALL") {
      where.status = query.status as ExternalFeedArticleStatus;
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { title: { contains: term, mode: "insensitive" } },
        { summary: { contains: term, mode: "insensitive" } },
        { source: { name: { contains: term, mode: "insensitive" } } },
      ];
    }
    return where;
  }

  private _formatSource(
    s: Prisma.ExternalSourceGetPayload<Record<string, never>>,
    pendingCount = 0,
  ) {
    const { apiKey, ...safe } = s;
    const importRatePct =
      s.totalCount > 0 ? Math.round((s.importedCount / s.totalCount) * 100) : 0;

    let nextSyncAt: Date | null = null;
    let nextSyncInMinutes: number | null = null;
    if (s.status === ExternalSourceStatus.ACTIVE && s.isEnabled) {
      const base = s.lastSyncAt ?? s.createdAt;
      nextSyncAt = new Date(
        base.getTime() + s.syncFrequencyMinutes * 60 * 1000,
      );
      nextSyncInMinutes = Math.max(
        0,
        Math.round((nextSyncAt.getTime() - Date.now()) / 60_000),
      );
    }

    return {
      ...safe,
      hasApiKey: Boolean(apiKey),
      pendingCount,
      importRatePct,
      nextSyncAt,
      nextSyncInMinutes,
    };
  }

  private _csvEscape(value: string): string {
    return escapeCsvCell(value);
  }
}
