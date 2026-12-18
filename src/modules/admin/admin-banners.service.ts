import { Injectable, NotFoundException } from "@nestjs/common";
import { PlatformBanner, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  AdminBannersQueryDto,
  BannerPriority,
  BannerSortBy,
  BannerStatus,
  BannerTrackEvent,
  BannerType,
  CreateBannerDto,
  PauseBannerDto,
  UpdateBannerDto,
  UpdateBannerSettingsDto,
} from "./dto/admin-banners.dto";

const BANNER_SETTINGS_ID = "banner_settings";

export interface BannerGlobalSettings {
  maxSimultaneousBanners: number;
  allowUsersToDismiss: boolean;
  autoDismissAfterScroll: boolean;
  animateOnEntry: boolean;
  rememberDismissalsPerSession: boolean;
  showOnMobile: boolean;
}

const DEFAULT_BANNER_SETTINGS: BannerGlobalSettings = {
  maxSimultaneousBanners: 3,
  allowUsersToDismiss: true,
  autoDismissAfterScroll: false,
  animateOnEntry: true,
  rememberDismissalsPerSession: true,
  showOnMobile: true,
};

interface ChangeHistoryEntry {
  summary: string;
  type: "success" | "warning" | "info";
  timestamp: string;
}

@Injectable()
export class AdminBannersService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary() {
    await this.syncScheduledAndEndedStatuses();
    const banners = await this.prisma.platformBanner.findMany();

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const activeBanners = banners.filter(
      (b) => b.status === BannerStatus.LIVE,
    ).length;
    const newActiveThisWeek = banners.filter(
      (b) =>
        b.status === BannerStatus.LIVE &&
        b.publishedAt &&
        b.publishedAt >= sevenDaysAgo,
    ).length;
    const scheduled = banners.filter(
      (b) => b.status === BannerStatus.SCHEDULED,
    ).length;

    const impressions = banners.reduce((s, b) => s + b.impressions, 0);
    const totalClicks = banners.reduce((s, b) => s + b.clicks, 0);
    const avgCtrPct =
      impressions > 0
        ? Number(((totalClicks / impressions) * 100).toFixed(1))
        : 0;

    return {
      activeBanners,
      newActiveThisWeek,
      scheduled,
      impressions,
      totalClicks,
      avgCtrPct,
    };
  }

  async listBanners(query: AdminBannersQueryDto) {
    await this.syncScheduledAndEndedStatuses();

    const [allBanners, summary, settings] = await Promise.all([
      this.prisma.platformBanner.findMany({ orderBy: { createdAt: "desc" } }),
      this.getSummary(),
      this.getSettings(),
    ]);

    const statusCounts: Record<string, number> = {
      ALL: allBanners.length,
      LIVE: 0,
      SCHEDULED: 0,
      DRAFT: 0,
      PAUSED: 0,
      ENDED: 0,
    };
    for (const b of allBanners) {
      statusCounts[b.status] = (statusCounts[b.status] ?? 0) + 1;
    }

    const searchLower = query.search?.trim().toLowerCase() ?? "";
    const filtered = allBanners.filter((b) => {
      if (query.status && query.status !== BannerStatus.ALL) {
        if (b.status !== query.status) return false;
      }
      if (query.type && query.type !== BannerType.ALL) {
        if (b.type !== query.type) return false;
      }
      if (query.placement && query.placement !== "ALL") {
        if (!b.placements.includes(query.placement)) return false;
      }
      if (searchLower) {
        const hay = [
          b.name,
          b.mainMessage,
          b.subText ?? "",
          b.type,
          ...b.placements,
          ...b.targetAudience,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    const mapped = filtered.map((b) => this.formatBannerCard(b));
    const sortBy = query.sortBy ?? BannerSortBy.NEWEST;

    mapped.sort((a, b) => {
      if (sortBy === BannerSortBy.MOST_CLICKS) return b.clicks - a.clicks;
      if (sortBy === BannerSortBy.HIGHEST_CTR) return b.ctrPct - a.ctrPct;
      if (sortBy === BannerSortBy.PRIORITY) {
        return this.priorityRank(b.priority) - this.priorityRank(a.priority);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return {
      summary,
      statusCounts,
      settings,
      data: mapped,
    };
  }

  async getBannerDetail(id: string) {
    const banner = await this.prisma.platformBanner.findUnique({
      where: { id },
    });
    if (!banner) {
      throw new NotFoundException("Banner not found");
    }

    const card = this.formatBannerCard(banner);
    const dailyMap = this.asRecord(banner.dailyStats);
    const now = new Date();
    const dailyImpressions = Array.from({ length: 14 }, (_, idx) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (13 - idx));
      const key = d.toISOString().slice(0, 10);
      const entry = this.asRecord(dailyMap[key]);
      return {
        date: key,
        label: d.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
        impressions: Number(entry.impressions ?? 0),
        clicks: Number(entry.clicks ?? 0),
        dismissals: Number(entry.dismissals ?? 0),
      };
    });

    const changeHistory = Array.isArray(banner.changeHistory)
      ? banner.changeHistory
      : [];

    return {
      ...card,
      dailyImpressions,
      changeHistory,
    };
  }

  async exportBannerStatsCsv(id: string) {
    const detail = await this.getBannerDetail(id);
    const headers = ["Date", "Impressions", "CTA Clicks", "Dismissals"];
    const rows = detail.dailyImpressions.map((d) =>
      [d.date, d.impressions, d.clicks, d.dismissals].join(","),
    );
    return {
      filename: `banner-stats-${detail.id.slice(0, 8)}.csv`,
      body: [headers.join(","), ...rows].join("\n"),
    };
  }

  async createBanner(dto: CreateBannerDto, actorId: string) {
    const now = new Date();
    const startAt = dto.startAt ? new Date(dto.startAt) : null;
    const endAt = dto.endAt ? new Date(dto.endAt) : null;

    let status: BannerStatus = BannerStatus.DRAFT;
    let publishedAt: Date | null = null;
    if (dto.publishImmediately) {
      if (startAt && startAt > now) {
        status = BannerStatus.SCHEDULED;
      } else {
        status = BannerStatus.LIVE;
        publishedAt = now;
      }
    }

    const history: ChangeHistoryEntry[] = [
      {
        summary:
          status === BannerStatus.LIVE
            ? "Banner created and published"
            : status === BannerStatus.SCHEDULED
              ? "Banner created and scheduled"
              : "Banner created as draft",
        type: "success",
        timestamp: now.toISOString(),
      },
    ];

    const created = await this.prisma.platformBanner.create({
      data: {
        name: dto.name.trim(),
        type: dto.type ?? BannerType.ANNOUNCEMENT,
        priority: dto.priority ?? BannerPriority.HIGH,
        status,
        icon: dto.icon ?? "📢",
        mainMessage: dto.mainMessage.trim(),
        subText: dto.subText?.trim() ?? null,
        ctaButtonText: dto.ctaButtonText?.trim() ?? null,
        ctaLinkUrl: dto.ctaLinkUrl?.trim() ?? null,
        backgroundColor: dto.backgroundColor ?? "#0f293a",
        targetAudience:
          dto.targetAudience && dto.targetAudience.length > 0
            ? dto.targetAudience
            : ["ALL"],
        placements:
          dto.placements && dto.placements.length > 0
            ? dto.placements
            : ["SITE_WIDE_TOP"],
        positions:
          dto.positions && dto.positions.length > 0
            ? dto.positions
            : ["TOP_OF_PAGE"],
        startAt,
        endAt,
        dismissable: dto.dismissable ?? true,
        publishedAt,
        changeHistory: history as unknown as Prisma.InputJsonValue,
        createdById: actorId,
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "banners.created",
        targetType: "PlatformBanner",
        targetId: created.id,
        details: { name: created.name, status: created.status },
      },
    });

    return {
      message:
        status === BannerStatus.LIVE
          ? `Banner "${created.name}" published`
          : status === BannerStatus.SCHEDULED
            ? `Banner "${created.name}" scheduled`
            : `Banner "${created.name}" saved as draft`,
      data: this.formatBannerCard(created),
    };
  }

  async updateBanner(id: string, dto: UpdateBannerDto, actorId: string) {
    const existing = await this.prisma.platformBanner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Banner not found");
    }

    const history = this.appendHistory(
      existing.changeHistory,
      dto.mainMessage && dto.mainMessage !== existing.mainMessage
        ? "Main message text updated"
        : dto.targetAudience
          ? "Target audience updated"
          : "Banner configuration updated",
      "warning",
    );

    const updated = await this.prisma.platformBanner.update({
      where: { id },
      data: {
        name: dto.name ?? existing.name,
        type: dto.type ?? existing.type,
        priority: dto.priority ?? existing.priority,
        icon: dto.icon ?? existing.icon,
        mainMessage: dto.mainMessage ?? existing.mainMessage,
        subText: dto.subText !== undefined ? dto.subText : existing.subText,
        ctaButtonText:
          dto.ctaButtonText !== undefined
            ? dto.ctaButtonText
            : existing.ctaButtonText,
        ctaLinkUrl:
          dto.ctaLinkUrl !== undefined ? dto.ctaLinkUrl : existing.ctaLinkUrl,
        backgroundColor: dto.backgroundColor ?? existing.backgroundColor,
        targetAudience: dto.targetAudience ?? existing.targetAudience,
        placements: dto.placements ?? existing.placements,
        positions: dto.positions ?? existing.positions,
        startAt:
          dto.startAt !== undefined
            ? dto.startAt
              ? new Date(dto.startAt)
              : null
            : existing.startAt,
        endAt:
          dto.endAt !== undefined
            ? dto.endAt
              ? new Date(dto.endAt)
              : null
            : existing.endAt,
        dismissable: dto.dismissable ?? existing.dismissable,
        changeHistory: history as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    return {
      message: `Banner "${updated.name}" updated`,
      data: this.formatBannerCard(updated),
    };
  }

  async publishBanner(id: string, actorId: string) {
    const existing = await this.prisma.platformBanner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Banner not found");
    }

    const now = new Date();
    const nextStatus =
      existing.startAt && existing.startAt > now
        ? BannerStatus.SCHEDULED
        : BannerStatus.LIVE;
    const history = this.appendHistory(
      existing.changeHistory,
      nextStatus === BannerStatus.SCHEDULED
        ? "Banner scheduled"
        : "Banner published",
      "success",
    );

    const updated = await this.prisma.platformBanner.update({
      where: { id },
      data: {
        status: nextStatus,
        publishedAt: existing.publishedAt ?? now,
        pausedAt: null,
        pausedReason: null,
        changeHistory: history as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    return {
      message: `Banner "${updated.name}" ${nextStatus === BannerStatus.SCHEDULED ? "scheduled" : "published"}`,
      data: this.formatBannerCard(updated),
    };
  }

  async pauseBanner(id: string, dto: PauseBannerDto, actorId: string) {
    const existing = await this.prisma.platformBanner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Banner not found");
    }

    const history = this.appendHistory(
      existing.changeHistory,
      dto.reason ? `Banner paused (${dto.reason})` : "Banner paused",
      "warning",
    );

    const updated = await this.prisma.platformBanner.update({
      where: { id },
      data: {
        status: BannerStatus.PAUSED,
        pausedAt: new Date(),
        pausedReason: dto.reason ?? null,
        changeHistory: history as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    return {
      message: `${updated.name} paused`,
      data: this.formatBannerCard(updated),
    };
  }

  async resumeBanner(id: string, actorId: string) {
    const existing = await this.prisma.platformBanner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Banner not found");
    }

    const now = new Date();
    const nextStatus =
      existing.startAt && existing.startAt > now
        ? BannerStatus.SCHEDULED
        : BannerStatus.LIVE;
    const history = this.appendHistory(
      existing.changeHistory,
      "Banner resumed",
      "success",
    );

    const updated = await this.prisma.platformBanner.update({
      where: { id },
      data: {
        status: nextStatus,
        pausedAt: null,
        pausedReason: null,
        changeHistory: history as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    return {
      message: `${updated.name} resumed`,
      data: this.formatBannerCard(updated),
    };
  }

  async duplicateBanner(id: string, actorId: string) {
    const existing = await this.prisma.platformBanner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Banner not found");
    }

    const copy = await this.prisma.platformBanner.create({
      data: {
        name: `${existing.name} (Copy)`,
        type: existing.type,
        priority: existing.priority,
        status: BannerStatus.DRAFT,
        icon: existing.icon,
        mainMessage: existing.mainMessage,
        subText: existing.subText,
        ctaButtonText: existing.ctaButtonText,
        ctaLinkUrl: existing.ctaLinkUrl,
        backgroundColor: existing.backgroundColor,
        targetAudience: existing.targetAudience,
        placements: existing.placements,
        positions: existing.positions,
        startAt: existing.startAt,
        endAt: existing.endAt,
        dismissable: existing.dismissable,
        changeHistory: [
          {
            summary: `Duplicated from "${existing.name}"`,
            type: "info",
            timestamp: new Date().toISOString(),
          },
        ],
        createdById: actorId,
        updatedById: actorId,
      },
    });

    return {
      message: `Banner duplicated as "${copy.name}"`,
      data: this.formatBannerCard(copy),
    };
  }

  async deleteBanner(id: string, actorId: string) {
    const existing = await this.prisma.platformBanner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Banner not found");
    }

    await this.prisma.platformBanner.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "banners.deleted",
        targetType: "PlatformBanner",
        targetId: id,
        details: { name: existing.name },
      },
    });

    return { message: "Banner permanently deleted", id };
  }

  async getSettings(): Promise<BannerGlobalSettings> {
    const config = await this.prisma.contentModerationConfig.findUnique({
      where: { id: BANNER_SETTINGS_ID },
    });
    const stored = this.asRecord(config?.autoModerationRules);
    return {
      maxSimultaneousBanners:
        typeof stored.maxSimultaneousBanners === "number"
          ? stored.maxSimultaneousBanners
          : DEFAULT_BANNER_SETTINGS.maxSimultaneousBanners,
      allowUsersToDismiss:
        typeof stored.allowUsersToDismiss === "boolean"
          ? stored.allowUsersToDismiss
          : DEFAULT_BANNER_SETTINGS.allowUsersToDismiss,
      autoDismissAfterScroll:
        typeof stored.autoDismissAfterScroll === "boolean"
          ? stored.autoDismissAfterScroll
          : DEFAULT_BANNER_SETTINGS.autoDismissAfterScroll,
      animateOnEntry:
        typeof stored.animateOnEntry === "boolean"
          ? stored.animateOnEntry
          : DEFAULT_BANNER_SETTINGS.animateOnEntry,
      rememberDismissalsPerSession:
        typeof stored.rememberDismissalsPerSession === "boolean"
          ? stored.rememberDismissalsPerSession
          : DEFAULT_BANNER_SETTINGS.rememberDismissalsPerSession,
      showOnMobile:
        typeof stored.showOnMobile === "boolean"
          ? stored.showOnMobile
          : DEFAULT_BANNER_SETTINGS.showOnMobile,
    };
  }

  async saveSettings(dto: UpdateBannerSettingsDto, actorId: string) {
    const current = await this.getSettings();
    const next: BannerGlobalSettings = {
      maxSimultaneousBanners:
        dto.maxSimultaneousBanners ?? current.maxSimultaneousBanners,
      allowUsersToDismiss:
        dto.allowUsersToDismiss ?? current.allowUsersToDismiss,
      autoDismissAfterScroll:
        dto.autoDismissAfterScroll ?? current.autoDismissAfterScroll,
      animateOnEntry: dto.animateOnEntry ?? current.animateOnEntry,
      rememberDismissalsPerSession:
        dto.rememberDismissalsPerSession ??
        current.rememberDismissalsPerSession,
      showOnMobile: dto.showOnMobile ?? current.showOnMobile,
    };

    await this.prisma.contentModerationConfig.upsert({
      where: { id: BANNER_SETTINGS_ID },
      create: {
        id: BANNER_SETTINGS_ID,
        autoModerationRules: next as unknown as Prisma.InputJsonObject,
        contentPolicy: {},
        updatedById: actorId,
      },
      update: {
        autoModerationRules: next as unknown as Prisma.InputJsonObject,
        updatedById: actorId,
      },
    });

    return { message: "Banner settings saved", settings: next };
  }

  async getPublicActiveBanners(placement?: string, role?: string) {
    await this.syncScheduledAndEndedStatuses();
    const [settings, liveBanners] = await Promise.all([
      this.getSettings(),
      this.prisma.platformBanner.findMany({
        where: { status: BannerStatus.LIVE },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const matched = liveBanners
      .filter((b) => {
        if (
          placement &&
          !b.placements.includes(placement) &&
          !b.placements.includes("SITE_WIDE_TOP") &&
          !b.placements.includes("SITE_WIDE_TOP_BOTTOM")
        ) {
          return false;
        }
        if (
          role &&
          !b.targetAudience.includes("ALL") &&
          !b.targetAudience.includes(role)
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) => this.priorityRank(b.priority) - this.priorityRank(a.priority),
      )
      .slice(0, settings.maxSimultaneousBanners)
      .map((b) => this.formatBannerCard(b));

    return { settings, data: matched };
  }

  async trackPublicEvent(id: string, event: BannerTrackEvent) {
    const existing = await this.prisma.platformBanner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Banner not found");
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const dailyStats = { ...this.asRecord(existing.dailyStats) };
    const todayEntry = { ...this.asRecord(dailyStats[todayKey]) };

    if (event === BannerTrackEvent.IMPRESSION) {
      todayEntry.impressions = Number(todayEntry.impressions ?? 0) + 1;
    } else if (event === BannerTrackEvent.CLICK) {
      todayEntry.clicks = Number(todayEntry.clicks ?? 0) + 1;
    } else if (event === BannerTrackEvent.DISMISS) {
      todayEntry.dismissals = Number(todayEntry.dismissals ?? 0) + 1;
    }
    dailyStats[todayKey] = todayEntry;

    await this.prisma.platformBanner.update({
      where: { id },
      data: {
        impressions:
          event === BannerTrackEvent.IMPRESSION ? { increment: 1 } : undefined,
        clicks: event === BannerTrackEvent.CLICK ? { increment: 1 } : undefined,
        dismissals:
          event === BannerTrackEvent.DISMISS ? { increment: 1 } : undefined,
        dailyStats: dailyStats as Prisma.InputJsonObject,
      },
    });

    return { ok: true };
  }

  private async syncScheduledAndEndedStatuses() {
    const now = new Date();
    await Promise.all([
      this.prisma.platformBanner.updateMany({
        where: {
          status: BannerStatus.SCHEDULED,
          startAt: { lte: now },
          OR: [{ endAt: null }, { endAt: { gt: now } }],
        },
        data: { status: BannerStatus.LIVE, publishedAt: now },
      }),
      this.prisma.platformBanner.updateMany({
        where: {
          status: { in: [BannerStatus.LIVE, BannerStatus.SCHEDULED] },
          endAt: { lte: now },
        },
        data: { status: BannerStatus.ENDED },
      }),
    ]);
  }

  private formatBannerCard(b: PlatformBanner) {
    const ctrPct =
      b.impressions > 0
        ? Number(((b.clicks / b.impressions) * 100).toFixed(1))
        : 0;
    return {
      id: b.id,
      name: b.name,
      type: b.type,
      priority: b.priority,
      status: b.status,
      icon: b.icon,
      mainMessage: b.mainMessage,
      subText: b.subText,
      ctaButtonText: b.ctaButtonText,
      ctaLinkUrl: b.ctaLinkUrl,
      backgroundColor: b.backgroundColor,
      targetAudience: b.targetAudience,
      placements: b.placements,
      positions: b.positions,
      startAt: b.startAt?.toISOString() ?? null,
      endAt: b.endAt?.toISOString() ?? null,
      dismissable: b.dismissable,
      impressions: b.impressions,
      clicks: b.clicks,
      dismissals: b.dismissals,
      ctrPct,
      pausedAt: b.pausedAt?.toISOString() ?? null,
      pausedReason: b.pausedReason,
      publishedAt: b.publishedAt?.toISOString() ?? null,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    };
  }

  private priorityRank(priority: string): number {
    if (priority === BannerPriority.HIGH) return 3;
    if (priority === BannerPriority.MEDIUM) return 2;
    return 1;
  }

  private appendHistory(
    existing: unknown,
    summary: string,
    type: "success" | "warning" | "info",
  ): ChangeHistoryEntry[] {
    const list = Array.isArray(existing)
      ? ([...existing] as ChangeHistoryEntry[])
      : [];
    list.unshift({ summary, type, timestamp: new Date().toISOString() });
    return list.slice(0, 30);
  }

  private asRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }
}
