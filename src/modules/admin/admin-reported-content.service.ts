import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  AccountStatus,
  ArticleVisibility,
  PostStatus,
  Prisma,
  ReportSeverity,
  ReportTargetType,
  ResearchPaperStatus,
  Role,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { MessagingService } from "../messaging/messaging.service";
import { NotificationsService } from "../notifications/notifications.service";
import { revokeAllSessions } from "../../common/auth/session-revocation";
import {
  AdminReportedContentQueryDto,
  AssignReviewerDto,
  CreatePlatformReportDto,
  DismissReportedContentDto,
  HideReportedContentDto,
  RemoveReportedContentDto,
  UpdateReportModerationRulesDto,
  WarnReportedAuthorDto,
} from "./dto/admin-reported-content.dto";

const REPORT_RULES_CONFIG_ID = "report_rules";
const REPORTED_SUMMARY_CACHE_KEY = "admin:reported-content:summary";
const REPORTED_SUMMARY_TTL_SECONDS = 60;

export interface ReportEscalationRules {
  autoEscalateToCriticalReports: number;
  autoHideCriticalReports: number;
  autoFreezeAfterWarnings: number;
  alertAdminScamReportsIn1h: number;
  priorityReviewWindowHours: number;
}

const DEFAULT_REPORT_RULES: ReportEscalationRules = {
  autoEscalateToCriticalReports: 20,
  autoHideCriticalReports: 15,
  autoFreezeAfterWarnings: 3,
  alertAdminScamReportsIn1h: 5,
  priorityReviewWindowHours: 2,
};

const SEVERITY_RANK: Record<ReportSeverity, number> = {
  [ReportSeverity.CRITICAL]: 4,
  [ReportSeverity.HIGH]: 3,
  [ReportSeverity.MEDIUM]: 2,
  [ReportSeverity.LOW]: 1,
};

export interface TargetMetadata {
  targetType: ReportTargetType;
  targetId: string;
  title: string;
  excerpt: string | null;
  slug: string | null;
  publishedAt: Date | null;
  authorId: string;
  authorName: string;
  authorRole: Role;
  authorUsername: string | null;
}

const AUTHOR_SELECT = {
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
} as const;

@Injectable()
export class AdminReportedContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly messagingService: MessagingService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.redisService.del(REPORTED_SUMMARY_CACHE_KEY),
      this.redisService.del("admin:content:summary"),
      this.redisService.del("admin:account-actions:summary"),
      this.redisService.delPattern("admin:dashboard:overview:*"),
      this.redisService.del("admin:dashboard:stats"),
    ]);
  }

  async getModerationRules(): Promise<{
    rules: ReportEscalationRules;
    updatedAt: Date;
  }> {
    let config = await this.prisma.contentModerationConfig.findUnique({
      where: { id: REPORT_RULES_CONFIG_ID },
    });
    if (!config) {
      config = await this.prisma.contentModerationConfig.create({
        data: {
          id: REPORT_RULES_CONFIG_ID,
          autoModerationRules:
            DEFAULT_REPORT_RULES as unknown as Prisma.InputJsonValue,
          contentPolicy: [],
        },
      });
    }
    const raw = (config.autoModerationRules ?? {}) as Record<string, unknown>;
    return {
      rules: {
        autoEscalateToCriticalReports:
          typeof raw.autoEscalateToCriticalReports === "number"
            ? raw.autoEscalateToCriticalReports
            : DEFAULT_REPORT_RULES.autoEscalateToCriticalReports,
        autoHideCriticalReports:
          typeof raw.autoHideCriticalReports === "number"
            ? raw.autoHideCriticalReports
            : DEFAULT_REPORT_RULES.autoHideCriticalReports,
        autoFreezeAfterWarnings:
          typeof raw.autoFreezeAfterWarnings === "number"
            ? raw.autoFreezeAfterWarnings
            : DEFAULT_REPORT_RULES.autoFreezeAfterWarnings,
        alertAdminScamReportsIn1h:
          typeof raw.alertAdminScamReportsIn1h === "number"
            ? raw.alertAdminScamReportsIn1h
            : DEFAULT_REPORT_RULES.alertAdminScamReportsIn1h,
        priorityReviewWindowHours:
          typeof raw.priorityReviewWindowHours === "number"
            ? raw.priorityReviewWindowHours
            : DEFAULT_REPORT_RULES.priorityReviewWindowHours,
      },
      updatedAt: config.updatedAt,
    };
  }

  async saveModerationRules(
    dto: UpdateReportModerationRulesDto,
    actorId: string,
  ) {
    const rules: ReportEscalationRules = {
      autoEscalateToCriticalReports: dto.autoEscalateToCriticalReports,
      autoHideCriticalReports: dto.autoHideCriticalReports,
      autoFreezeAfterWarnings: dto.autoFreezeAfterWarnings,
      alertAdminScamReportsIn1h: dto.alertAdminScamReportsIn1h,
      priorityReviewWindowHours: dto.priorityReviewWindowHours,
    };

    const updated = await this.prisma.contentModerationConfig.upsert({
      where: { id: REPORT_RULES_CONFIG_ID },
      update: {
        autoModerationRules: rules as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
      create: {
        id: REPORT_RULES_CONFIG_ID,
        autoModerationRules: rules as unknown as Prisma.InputJsonValue,
        contentPolicy: [],
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "reported_content.rules_updated",
        targetType: "content_moderation_config",
        targetId: REPORT_RULES_CONFIG_ID,
        details: rules as unknown as Prisma.InputJsonValue,
      },
    });

    return { rules, updatedAt: updated.updatedAt };
  }

  async listReviewers() {
    const admins = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: AccountStatus.ACTIVE,
        role: Role.ADMIN,
      },
      select: AUTHOR_SELECT,
      orderBy: { createdAt: "asc" },
    });
    return admins.map((a) => ({
      id: a.id,
      name: this._resolveName(a),
      email: a.email,
    }));
  }

  async getSummary() {
    const cached = await this.redisService.getJson<Record<string, unknown>>(
      REPORTED_SUMMARY_CACHE_KEY,
    );
    if (cached) return cached;

    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const yesterday = new Date(now.getTime() - dayMs);
    const weekAgo = new Date(now.getTime() - 7 * dayMs);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * dayMs);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * dayMs);

    const [
      openReports,
      newSinceYesterday,
      resolvedCurrent30d,
      resolvedPrev30d,
      uniqueReportersWeek,
    ] = await Promise.all([
      this.prisma.platformReport.findMany({
        where: { status: "OPEN" },
        select: {
          targetType: true,
          targetId: true,
          severity: true,
        },
      }),
      this.prisma.platformReport.count({
        where: { status: "OPEN", createdAt: { gte: yesterday } },
      }),
      this.prisma.platformReport.findMany({
        where: {
          status: { in: ["RESOLVED", "DISMISSED"] },
          resolvedAt: { gte: thirtyDaysAgo },
        },
        select: {
          createdAt: true,
          resolvedAt: true,
          resolutionAction: true,
          status: true,
        },
      }),
      this.prisma.platformReport.count({
        where: {
          status: { in: ["RESOLVED", "DISMISSED"] },
          resolvedAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo },
        },
      }),
      this.prisma.platformReport.findMany({
        where: { createdAt: { gte: weekAgo } },
        select: { reporterId: true },
        distinct: ["reporterId"],
      }),
    ]);

    const grouped = new Map<
      string,
      { targetType: ReportTargetType; count: number; maxSev: ReportSeverity }
    >();
    for (const r of openReports) {
      const key = `${r.targetType}:${r.targetId}`;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          targetType: r.targetType,
          count: 1,
          maxSev: r.severity,
        });
      } else {
        existing.count++;
        if (SEVERITY_RANK[r.severity] > SEVERITY_RANK[existing.maxSev]) {
          existing.maxSev = r.severity;
        }
      }
    }

    const tabCounts: Record<string, number> = {
      ALL: grouped.size,
      ARTICLE: 0,
      JOB: 0,
      EVENT: 0,
      AIRDROP: 0,
      AMBASSADOR: 0,
      BOUNTY: 0,
      RESEARCH: 0,
      PROJECT: 0,
    };
    const severityCounts: Record<ReportSeverity, number> = {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };

    for (const item of grouped.values()) {
      tabCounts[item.targetType] = (tabCounts[item.targetType] ?? 0) + 1;
      const effSev = this._effectiveSeverity(item.count, item.maxSev);
      severityCounts[effSev]++;
    }

    const resolvedCount = resolvedCurrent30d.length;
    const resolvedChangePct =
      resolvedPrev30d === 0
        ? resolvedCount > 0
          ? 100
          : 0
        : Math.round(
            ((resolvedCount - resolvedPrev30d) / resolvedPrev30d) * 1000,
          ) / 10;

    const resolutionMinutes = resolvedCurrent30d
      .filter((r) => r.resolvedAt)
      .map(
        (r) =>
          Math.max(0, r.resolvedAt!.getTime() - r.createdAt.getTime()) / 60_000,
      );
    const avgResolutionMinutes = resolutionMinutes.length
      ? Math.round(
          resolutionMinutes.reduce((a, b) => a + b, 0) /
            resolutionMinutes.length,
        )
      : 0;

    const actionedCount = resolvedCurrent30d.filter(
      (r) => r.status === "RESOLVED" && r.resolutionAction !== "DISMISSED",
    ).length;
    const actionRatePct =
      resolvedCount > 0 ? Math.round((actionedCount / resolvedCount) * 100) : 0;

    const summary = {
      kpis: {
        pendingReview: { count: grouped.size, newSinceYesterday },
        criticalPriority: { count: severityCounts.CRITICAL },
        resolved30d: { count: resolvedCount, changePct: resolvedChangePct },
        avgResolution: {
          minutes: avgResolutionMinutes,
          formatted: this._formatDuration(avgResolutionMinutes),
        },
        actionRate: { percentage: actionRatePct },
        uniqueReportersThisWeek: { count: uniqueReportersWeek.length },
      },
      tabCounts,
      severityCounts,
    };

    await this.redisService.setJson(
      REPORTED_SUMMARY_CACHE_KEY,
      summary,
      REPORTED_SUMMARY_TTL_SECONDS,
    );
    return summary;
  }

  async listReportedContent(query: AdminReportedContentQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const sort = query.sort ?? "newest";

    const [openReports, summary] = await Promise.all([
      this.prisma.platformReport.findMany({
        where: {
          status: "OPEN",
          ...(query.targetType ? { targetType: query.targetType } : {}),
          ...(query.reason?.trim()
            ? {
                reason: { contains: query.reason.trim(), mode: "insensitive" },
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 2000,
      }),
      this.getSummary(),
    ]);

    const groups = new Map<
      string,
      {
        targetType: ReportTargetType;
        targetId: string;
        count: number;
        maxSev: ReportSeverity;
        latestAt: Date;
        reasonCounts: Map<string, number>;
        assignedToId: string | null;
      }
    >();

    for (const r of openReports) {
      const key = `${r.targetType}:${r.targetId}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          targetType: r.targetType,
          targetId: r.targetId,
          count: 0,
          maxSev: r.severity,
          latestAt: r.createdAt,
          reasonCounts: new Map(),
          assignedToId: r.assignedToId,
        };
        groups.set(key, g);
      }
      g.count++;
      if (SEVERITY_RANK[r.severity] > SEVERITY_RANK[g.maxSev]) {
        g.maxSev = r.severity;
      }
      if (r.createdAt > g.latestAt) g.latestAt = r.createdAt;
      g.reasonCounts.set(r.reason, (g.reasonCounts.get(r.reason) ?? 0) + 1);
      if (!g.assignedToId && r.assignedToId) g.assignedToId = r.assignedToId;
    }

    const enriched = await Promise.all(
      [...groups.values()].map(async (g) => {
        const meta = await this._loadTargetMetadata(g.targetType, g.targetId);
        const severity = this._effectiveSeverity(g.count, g.maxSev);
        const topReason =
          [...g.reasonCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ??
          "Reported content";
        return {
          targetType: g.targetType,
          targetId: g.targetId,
          title: meta?.title ?? "Removed or unavailable content",
          slug: meta?.slug ?? null,
          author: meta
            ? {
                id: meta.authorId,
                name: meta.authorName,
                role: meta.authorRole,
                username: meta.authorUsername,
              }
            : null,
          severity,
          totalReports: g.count,
          topReason,
          assignedToId: g.assignedToId,
          latestReportedAt: g.latestAt,
        };
      }),
    );

    const term = query.search?.trim().toLowerCase();
    const filtered = enriched.filter((item) => {
      if (query.severity && item.severity !== query.severity) return false;
      if (term) {
        const matchTitle = item.title.toLowerCase().includes(term);
        const matchAuthor =
          item.author?.name.toLowerCase().includes(term) ?? false;
        const matchReason = item.topReason.toLowerCase().includes(term);
        if (!matchTitle && !matchAuthor && !matchReason) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === "oldest") {
        return a.latestReportedAt.getTime() - b.latestReportedAt.getTime();
      }
      if (sort === "most_reported") {
        return b.totalReports - a.totalReports;
      }
      if (sort === "highest_severity") {
        return (
          SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
          b.totalReports - a.totalReports
        );
      }
      return b.latestReportedAt.getTime() - a.latestReportedAt.getTime();
    });

    const total = filtered.length;
    const start = (page - 1) * limit;

    return {
      summary,
      data: filtered.slice(start, start + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getReportedContentDetail(
    targetType: ReportTargetType,
    targetId: string,
  ) {
    const [reports, meta] = await Promise.all([
      this.prisma.platformReport.findMany({
        where: { targetType, targetId, status: "OPEN" },
        include: {
          reporter: { select: AUTHOR_SELECT },
          assignedTo: { select: AUTHOR_SELECT },
        },
        orderBy: { createdAt: "desc" },
      }),
      this._loadTargetMetadata(targetType, targetId),
    ]);

    if (reports.length === 0 && !meta) {
      throw new NotFoundException("Reported content item not found");
    }

    const totalReports = reports.length;
    const maxSev = reports.reduce<ReportSeverity>(
      (acc, r) =>
        SEVERITY_RANK[r.severity] > SEVERITY_RANK[acc] ? r.severity : acc,
      ReportSeverity.LOW,
    );
    const severity = this._effectiveSeverity(totalReports, maxSev);

    const reasonMap = new Map<string, number>();
    for (const r of reports) {
      reasonMap.set(r.reason, (reasonMap.get(r.reason) ?? 0) + 1);
    }
    const reportReasonsBreakdown = [...reasonMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => ({
        reason,
        count,
        percentage:
          totalReports > 0 ? Math.round((count / totalReports) * 100) : 0,
      }));

    const authorPriorReportsCount = meta
      ? await this.prisma.platformReport.count({
          where: {
            targetAuthorId: meta.authorId,
            NOT: { targetType, targetId },
          },
        })
      : 0;

    const assigned = reports.find((r) => r.assignedTo)?.assignedTo ?? null;

    return {
      targetType,
      targetId,
      severity,
      totalReports,
      content: meta,
      authorPriorReportsCount,
      assignedTo: assigned
        ? { id: assigned.id, name: this._resolveName(assigned) }
        : null,
      reportReasonsBreakdown,
      reporters: reports.map((r) => {
        const name = this._resolveName(r.reporter);
        return {
          reportId: r.id,
          id: r.reporter.id,
          name,
          initials: this._computeInitials(name),
          role: r.reporter.role,
          reason: r.reason,
          details: r.details,
          createdAt: r.createdAt,
        };
      }),
    };
  }

  async removeReportedContent(
    targetType: ReportTargetType,
    targetId: string,
    dto: RemoveReportedContentDto,
    actorId: string,
  ) {
    const meta = await this._loadTargetMetadata(targetType, targetId);
    if (!meta) throw new NotFoundException("Target content not found");

    const now = new Date();
    const reason = dto.reason.trim();
    const internalNotes = dto.internalNotes?.trim() || null;

    await this._softDeleteTarget(targetType, targetId, now);

    await this.prisma.platformReport.updateMany({
      where: { targetType, targetId, status: "OPEN" },
      data: {
        status: "RESOLVED",
        resolutionAction: "REMOVED",
        internalNotes,
        resolvedById: actorId,
        resolvedAt: now,
      },
    });

    if (dto.alsoFreezeAuthor && meta.authorId !== actorId) {
      await this.prisma.user.update({
        where: { id: meta.authorId },
        data: { status: AccountStatus.FROZEN },
      });
      await revokeAllSessions(this.prisma, this.redisService, meta.authorId);
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "reported_content.removed",
        targetType: targetType.toLowerCase(),
        targetId,
        details: {
          reason,
          internalNotes,
          alsoFreezeAuthor: Boolean(dto.alsoFreezeAuthor),
        },
      },
    });

    await this.notificationsService.notify(
      meta.authorId,
      "CONTENT_MODERATION",
      "Content removed",
      `Your ${targetType.toLowerCase()} "${meta.title}" was removed. Reason: ${reason}`,
      { targetType, targetId },
    );

    await this.invalidateCaches();
    return {
      targetType,
      targetId,
      removed: true,
      authorFrozen: Boolean(dto.alsoFreezeAuthor),
    };
  }

  async hideReportedContent(
    targetType: ReportTargetType,
    targetId: string,
    dto: HideReportedContentDto,
    actorId: string,
  ) {
    const meta = await this._loadTargetMetadata(targetType, targetId);
    if (!meta) throw new NotFoundException("Target content not found");

    const now = new Date();
    const reason = dto.reason.trim();

    await this._hideTarget(targetType, targetId, reason, actorId, now);

    await this.prisma.platformReport.updateMany({
      where: { targetType, targetId, status: "OPEN" },
      data: {
        status: "RESOLVED",
        resolutionAction: `HIDDEN:${dto.duration}`,
        resolvedById: actorId,
        resolvedAt: now,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "reported_content.hidden",
        targetType: targetType.toLowerCase(),
        targetId,
        details: { duration: dto.duration, reason },
      },
    });

    await this.notificationsService.notify(
      meta.authorId,
      "CONTENT_MODERATION",
      "Content temporarily hidden",
      reason,
      { targetType, targetId, duration: dto.duration },
    );

    await this.invalidateCaches();
    return { targetType, targetId, hidden: true, duration: dto.duration };
  }

  async dismissReportedContent(
    targetType: ReportTargetType,
    targetId: string,
    dto: DismissReportedContentDto,
    actorId: string,
  ) {
    const now = new Date();
    const updated = await this.prisma.platformReport.updateMany({
      where: { targetType, targetId, status: "OPEN" },
      data: {
        status: "DISMISSED",
        resolutionAction: "DISMISSED",
        internalNotes: dto.note?.trim() || null,
        resolvedById: actorId,
        resolvedAt: now,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "reported_content.dismissed",
        targetType: targetType.toLowerCase(),
        targetId,
        details: { dismissedCount: updated.count, note: dto.note ?? null },
      },
    });

    await this.invalidateCaches();
    return { targetType, targetId, dismissedCount: updated.count };
  }

  async warnReportedAuthor(
    targetType: ReportTargetType,
    targetId: string,
    dto: WarnReportedAuthorDto,
    actorId: string,
  ) {
    const meta = await this._loadTargetMetadata(targetType, targetId);
    if (!meta) throw new NotFoundException("Target content not found");

    const reason = dto.reason.trim();
    const message = dto.message.trim();
    const warning = await this.prisma.authorWarning.create({
      data: {
        userId: meta.authorId,
        articleId:
          targetType === ReportTargetType.ARTICLE ||
          targetType === ReportTargetType.EVENT
            ? targetId
            : null,
        issuedById: actorId,
        reason,
        message,
      },
    });

    const totalWarnings = await this.prisma.authorWarning.count({
      where: { userId: meta.authorId },
    });
    const { rules } = await this.getModerationRules();

    let autoFrozen = false;
    if (
      totalWarnings >= rules.autoFreezeAfterWarnings &&
      meta.authorId !== actorId
    ) {
      await this.prisma.user.update({
        where: { id: meta.authorId },
        data: { status: AccountStatus.FROZEN },
      });
      await revokeAllSessions(this.prisma, this.redisService, meta.authorId);
      autoFrozen = true;
    }

    await Promise.allSettled([
      this.messagingService.sendSystemMessage(
        meta.authorId,
        `Official Warning — ${reason}`,
        message,
      ),
      this.notificationsService.notify(
        meta.authorId,
        "AUTHOR_WARNING",
        "Official content warning",
        `${reason}: ${message}`,
        { targetType, targetId, warningId: warning.id, totalWarnings },
      ),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "author.warned",
          targetType: "user",
          targetId: meta.authorId,
          details: {
            contentType: targetType,
            contentId: targetId,
            reason,
            totalWarnings,
            autoFrozen,
          },
        },
      }),
    ]);

    await this.invalidateCaches();
    return {
      warningId: warning.id,
      authorId: meta.authorId,
      totalWarnings,
      autoFrozen,
    };
  }

  async assignReviewer(dto: AssignReviewerDto, actorId: string) {
    const admin = await this.prisma.user.findFirst({
      where: { id: dto.adminId, role: Role.ADMIN, deletedAt: null },
      select: { id: true, email: true },
    });
    if (!admin) throw new NotFoundException("Admin reviewer not found");

    const where: Prisma.PlatformReportWhereInput = { status: "OPEN" };
    if (dto.scope === "CRITICAL_ONLY") {
      where.severity = ReportSeverity.CRITICAL;
    } else if (dto.scope === "SELECTED") {
      if (!dto.targets?.length) {
        throw new BadRequestException("Provide targets when scope is SELECTED");
      }
      where.OR = dto.targets.map((t) => ({
        targetType: t.targetType,
        targetId: t.targetId,
      }));
    }

    const updated = await this.prisma.platformReport.updateMany({
      where,
      data: {
        assignedToId: dto.adminId,
        assignedNotes: dto.notes?.trim() || null,
      },
    });

    await Promise.allSettled([
      this.notificationsService.notify(
        dto.adminId,
        "MODERATION_ASSIGNMENT",
        "Moderation queue assigned to you",
        dto.notes?.trim()
          ? `You have been assigned ${updated.count} pending report(s). Notes: ${dto.notes.trim()}`
          : `You have been assigned ${updated.count} pending report(s) to review.`,
        { assignedCount: updated.count, scope: dto.scope },
      ),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "reported_content.reviewer_assigned",
          targetType: "user",
          targetId: dto.adminId,
          details: { scope: dto.scope, assignedCount: updated.count },
        },
      }),
    ]);

    return {
      adminId: dto.adminId,
      scope: dto.scope,
      assignedCount: updated.count,
    };
  }

  async createReport(reporterId: string, dto: CreatePlatformReportDto) {
    const meta = await this._loadTargetMetadata(dto.targetType, dto.targetId);
    if (!meta) throw new NotFoundException("Target content not found");
    if (meta.authorId === reporterId) {
      throw new BadRequestException("You cannot report your own content");
    }

    const existing = await this.prisma.platformReport.findFirst({
      where: {
        targetType: dto.targetType,
        targetId: dto.targetId,
        reporterId,
        status: "OPEN",
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException("You have already reported this content");
    }

    const { rules } = await this.getModerationRules();
    const currentOpenCount = await this.prisma.platformReport.count({
      where: {
        targetType: dto.targetType,
        targetId: dto.targetId,
        status: "OPEN",
      },
    });
    const nextCount = currentOpenCount + 1;
    const isScam = /scam|fraud|phish|private key/i.test(dto.reason);
    const severity =
      nextCount >= rules.autoEscalateToCriticalReports ||
      (isScam && nextCount >= 5)
        ? ReportSeverity.CRITICAL
        : nextCount >= 10 || isScam
          ? ReportSeverity.HIGH
          : nextCount >= 5
            ? ReportSeverity.MEDIUM
            : ReportSeverity.LOW;

    const report = await this.prisma.platformReport.create({
      data: {
        targetType: dto.targetType,
        targetId: dto.targetId,
        targetAuthorId: meta.authorId,
        reporterId,
        reason: dto.reason.trim(),
        details: dto.details?.trim() || null,
        severity,
      },
    });

    if (
      severity === ReportSeverity.CRITICAL &&
      nextCount >= rules.autoHideCriticalReports
    ) {
      await this._hideTarget(
        dto.targetType,
        dto.targetId,
        "Auto-hidden due to critical report volume",
        reporterId,
        new Date(),
      );
    }

    await this.invalidateCaches();
    return {
      reportId: report.id,
      targetType: dto.targetType,
      targetId: dto.targetId,
      severity,
      openReportsCount: nextCount,
    };
  }

  private async _loadTargetMetadata(
    targetType: ReportTargetType,
    targetId: string,
  ): Promise<TargetMetadata | null> {
    if (
      targetType === ReportTargetType.ARTICLE ||
      targetType === ReportTargetType.EVENT
    ) {
      const a = await this.prisma.article.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          title: true,
          excerpt: true,
          summary: true,
          slug: true,
          publishedAt: true,
          createdAt: true,
          author: { select: AUTHOR_SELECT },
        },
      });
      if (!a) return null;
      return {
        targetType,
        targetId: a.id,
        title: a.title,
        excerpt: a.excerpt ?? a.summary ?? null,
        slug: a.slug,
        publishedAt: a.publishedAt ?? a.createdAt,
        authorId: a.author.id,
        authorName: this._resolveName(a.author),
        authorRole: a.author.role,
        authorUsername: a.author.profile?.username ?? null,
      };
    }

    if (targetType === ReportTargetType.JOB) {
      const j = await this.prisma.jobPost.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          title: true,
          description: true,
          slug: true,
          publishedAt: true,
          createdAt: true,
          owner: { select: AUTHOR_SELECT },
        },
      });
      if (!j) return null;
      return {
        targetType,
        targetId: j.id,
        title: j.title,
        excerpt: j.description.slice(0, 300),
        slug: j.slug,
        publishedAt: j.publishedAt ?? j.createdAt,
        authorId: j.owner.id,
        authorName: this._resolveName(j.owner),
        authorRole: j.owner.role,
        authorUsername: j.owner.profile?.username ?? null,
      };
    }

    if (
      targetType === ReportTargetType.AIRDROP ||
      targetType === ReportTargetType.BOUNTY
    ) {
      const a = await this.prisma.airdrop.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          title: true,
          description: true,
          slug: true,
          publishedAt: true,
          createdAt: true,
          owner: { select: AUTHOR_SELECT },
        },
      });
      if (!a) return null;
      return {
        targetType,
        targetId: a.id,
        title: a.title,
        excerpt: a.description.slice(0, 300),
        slug: a.slug,
        publishedAt: a.publishedAt ?? a.createdAt,
        authorId: a.owner.id,
        authorName: this._resolveName(a.owner),
        authorRole: a.owner.role,
        authorUsername: a.owner.profile?.username ?? null,
      };
    }

    if (targetType === ReportTargetType.AMBASSADOR) {
      const p = await this.prisma.ambassadorProgram.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          title: true,
          description: true,
          slug: true,
          publishedAt: true,
          createdAt: true,
          owner: { select: AUTHOR_SELECT },
        },
      });
      if (!p) return null;
      return {
        targetType,
        targetId: p.id,
        title: p.title,
        excerpt: p.description.slice(0, 300),
        slug: p.slug,
        publishedAt: p.publishedAt ?? p.createdAt,
        authorId: p.owner.id,
        authorName: this._resolveName(p.owner),
        authorRole: p.owner.role,
        authorUsername: p.owner.profile?.username ?? null,
      };
    }

    if (targetType === ReportTargetType.RESEARCH) {
      const r = await this.prisma.researchPaper.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          title: true,
          abstract: true,
          publicationDate: true,
          createdAt: true,
          author: { select: AUTHOR_SELECT },
        },
      });
      if (!r) return null;
      return {
        targetType,
        targetId: r.id,
        title: r.title,
        excerpt: r.abstract?.slice(0, 300) ?? null,
        slug: null,
        publishedAt: r.publicationDate ?? r.createdAt,
        authorId: r.author.id,
        authorName: this._resolveName(r.author),
        authorRole: r.author.role,
        authorUsername: r.author.profile?.username ?? null,
      };
    }

    const proj = await this.prisma.project.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        name: true,
        description: true,
        slug: true,
        createdAt: true,
        owner: { select: AUTHOR_SELECT },
      },
    });
    if (!proj) return null;
    return {
      targetType,
      targetId: proj.id,
      title: proj.name,
      excerpt: proj.description?.slice(0, 300) ?? null,
      slug: proj.slug,
      publishedAt: proj.createdAt,
      authorId: proj.owner.id,
      authorName: this._resolveName(proj.owner),
      authorRole: proj.owner.role,
      authorUsername: proj.owner.profile?.username ?? null,
    };
  }

  private async _softDeleteTarget(
    targetType: ReportTargetType,
    targetId: string,
    now: Date,
  ) {
    switch (targetType) {
      case ReportTargetType.ARTICLE:
      case ReportTargetType.EVENT:
        await this.prisma.article.update({
          where: { id: targetId },
          data: { deletedAt: now },
        });
        break;
      case ReportTargetType.JOB:
        await this.prisma.jobPost.update({
          where: { id: targetId },
          data: { deletedAt: now },
        });
        break;
      case ReportTargetType.AIRDROP:
      case ReportTargetType.BOUNTY:
        await this.prisma.airdrop.update({
          where: { id: targetId },
          data: { deletedAt: now },
        });
        break;
      case ReportTargetType.AMBASSADOR:
        await this.prisma.ambassadorProgram.update({
          where: { id: targetId },
          data: { deletedAt: now },
        });
        break;
      case ReportTargetType.RESEARCH:
        await this.prisma.researchPaper.update({
          where: { id: targetId },
          data: { deletedAt: now },
        });
        break;
      case ReportTargetType.PROJECT:
        await this.prisma.project.update({
          where: { id: targetId },
          data: { deletedAt: now },
        });
        break;
    }
  }

  private async _hideTarget(
    targetType: ReportTargetType,
    targetId: string,
    reason: string,
    actorId: string,
    now: Date,
  ) {
    switch (targetType) {
      case ReportTargetType.ARTICLE:
      case ReportTargetType.EVENT:
        await this.prisma.article.update({
          where: { id: targetId },
          data: {
            hiddenAt: now,
            hiddenReason: reason,
            hiddenById: actorId,
            visibility: ArticleVisibility.PRIVATE,
          },
        });
        break;
      case ReportTargetType.JOB:
        await this.prisma.jobPost.update({
          where: { id: targetId },
          data: { status: PostStatus.DRAFT },
        });
        break;
      case ReportTargetType.AIRDROP:
      case ReportTargetType.BOUNTY:
        await this.prisma.airdrop.update({
          where: { id: targetId },
          data: { status: PostStatus.DRAFT },
        });
        break;
      case ReportTargetType.AMBASSADOR:
        await this.prisma.ambassadorProgram.update({
          where: { id: targetId },
          data: { status: PostStatus.DRAFT },
        });
        break;
      case ReportTargetType.RESEARCH:
        await this.prisma.researchPaper.update({
          where: { id: targetId },
          data: { status: ResearchPaperStatus.DRAFT },
        });
        break;
      case ReportTargetType.PROJECT:
        await this.prisma.project.update({
          where: { id: targetId },
          data: { status: PostStatus.DRAFT },
        });
        break;
    }
  }

  private _effectiveSeverity(
    reportCount: number,
    storedMax: ReportSeverity,
  ): ReportSeverity {
    const byCount =
      reportCount >= 20
        ? ReportSeverity.CRITICAL
        : reportCount >= 10
          ? ReportSeverity.HIGH
          : reportCount >= 5
            ? ReportSeverity.MEDIUM
            : ReportSeverity.LOW;
    return SEVERITY_RANK[byCount] >= SEVERITY_RANK[storedMax]
      ? byCount
      : storedMax;
  }

  private _formatDuration(totalMinutes: number): string {
    if (totalMinutes <= 0) return "0m";
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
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
}
