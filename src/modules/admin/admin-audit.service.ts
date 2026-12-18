import { createHash } from "crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AccountStatus, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import { revokeAllSessions } from "../../common/auth/session-revocation";
import {
  AdminAuditQueryDto,
  AuditCategory,
  AuditDateRange,
  AuditExportFormat,
  AuditSeverity,
  EscalateAuditEventDto,
  ExportAuditLogDto,
  FlagAuditEventDto,
  FlagQueueFormalReviewDto,
  FlagSeverityAssessment,
  FormalReviewScope,
  FormalReviewSlaPriority,
  UpdateAuditAlertRulesDto,
  UpdateLogRetentionDto,
} from "./dto/admin-audit.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
const ALERT_RULES_CONFIG_ID = "audit_alert_rules";
const RETENTION_CONFIG_ID = "audit_retention_settings";

const ACTOR_INCLUDE = {
  actor: {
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
      adminAccessProfile: {
        select: {
          isSuperAdmin: true,
          roleTemplate: true,
        },
      },
    },
  },
} satisfies Prisma.AuditLogInclude;

export interface AuditAlertRuleItem {
  key: keyof AuditAlertRulesState;
  title: string;
  description: string;
  severity: "Critical" | "Warning" | "Info" | "Admin";
  enabled: boolean;
}

export interface AuditAlertRulesState {
  multipleFailed2fa: boolean;
  permissionEscalation: boolean;
  bulkContentDeletion: boolean;
  largePlatformBroadcast: boolean;
  firstLoginNewCountry: boolean;
  permanentUserDeletion: boolean;
  accessOutsideWorkingHours: boolean;
  rootPermissionModified: boolean;
  bruteForceLoginAttempts: boolean;
  adminLoginNewIp: boolean;
  massContentDeletion: boolean;
  apiRateLimitExceeded: boolean;
  feedSyncFailure: boolean;
  newAdminAccountCreated: boolean;
}

const DEFAULT_ALERT_RULES: AuditAlertRulesState = {
  multipleFailed2fa: true,
  permissionEscalation: true,
  bulkContentDeletion: true,
  largePlatformBroadcast: false,
  firstLoginNewCountry: true,
  permanentUserDeletion: true,
  accessOutsideWorkingHours: false,
  rootPermissionModified: true,
  bruteForceLoginAttempts: true,
  adminLoginNewIp: true,
  massContentDeletion: true,
  apiRateLimitExceeded: true,
  feedSyncFailure: false,
  newAdminAccountCreated: false,
};

const ALERT_RULE_CATALOG: Array<{
  key: keyof AuditAlertRulesState;
  title: string;
  description: string;
  severity: "Critical" | "Warning" | "Info" | "Admin";
}> = [
  {
    key: "bruteForceLoginAttempts",
    title: "Brute-force login attempts",
    description: "5+ failures in 5 minutes from same IP",
    severity: "Critical",
  },
  {
    key: "adminLoginNewIp",
    title: "Admin account login from new IP",
    description: "Login location differs from last 3 sessions",
    severity: "Warning",
  },
  {
    key: "massContentDeletion",
    title: "Mass content deletion",
    description: "More than 10 items deleted in 60 seconds",
    severity: "Critical",
  },
  {
    key: "apiRateLimitExceeded",
    title: "API rate limit exceeded",
    description: "Any client exceeds hourly request limit",
    severity: "Warning",
  },
  {
    key: "feedSyncFailure",
    title: "Feed sync failure",
    description: "Any source fails 3 consecutive syncs",
    severity: "Info",
  },
  {
    key: "newAdminAccountCreated",
    title: "New admin account created",
    description: "New Super Admin or Mod account added",
    severity: "Admin",
  },
  {
    key: "multipleFailed2fa",
    title: "Multiple failed 2FA attempts",
    description: "Alert after 3+ failures in 10 minutes from one IP",
    severity: "Critical",
  },
  {
    key: "permissionEscalation",
    title: "Permission escalation event",
    description: "Alert whenever any admin gains new section access",
    severity: "Critical",
  },
  {
    key: "bulkContentDeletion",
    title: "Bulk content deletion (10+ items)",
    description: "Alert when 10 or more items deleted within 5 minutes",
    severity: "Warning",
  },
  {
    key: "largePlatformBroadcast",
    title: "Platform broadcast to 10k+ users",
    description: "Require confirmation for large-scale broadcasts",
    severity: "Admin",
  },
  {
    key: "firstLoginNewCountry",
    title: "First login from new country",
    description: "Alert on admin authentication from an unrecognised country",
    severity: "Warning",
  },
  {
    key: "permanentUserDeletion",
    title: "User account permanently deleted",
    description: "Alert whenever a permanent account deletion occurs",
    severity: "Warning",
  },
  {
    key: "accessOutsideWorkingHours",
    title: "Access outside working hours",
    description: "Alert on admin logins between 11 PM - 6 AM local time",
    severity: "Info",
  },
  {
    key: "rootPermissionModified",
    title: "Root permission modified",
    description: "Alert on any change to Super Admin-level permissions",
    severity: "Critical",
  },
];

type RawAuditLogWithActor = Prisma.AuditLogGetPayload<{
  include: typeof ACTOR_INCLUDE;
}>;

export interface EnrichedAuditEvent {
  id: string;
  eventCode: string;
  action: string;
  title: string;
  description: string;
  category: Exclude<AuditCategory, AuditCategory.ALL>;
  sectionLabel: string;
  severity: Exclude<AuditSeverity, AuditSeverity.ALL>;
  actor: {
    id: string;
    name: string;
    email: string;
    initials: string;
    role: string;
    avatarKey: string | null;
    avatarColor: string | null;
  };
  target: {
    type: string | null;
    id: string | null;
    code: string | null;
    label: string;
  };
  ipAddress: string | null;
  location: string;
  deviceBrowser: string;
  flagged: boolean;
  flagInfo: Record<string, unknown> | null;
  escalated: boolean;
  locked: boolean;
  escalationInfo: Record<string, unknown> | null;
  shareUrl: string;
  details: Record<string, unknown>;
  createdAt: string;
  dateGroupKey: string;
  relativeTime: string;
}

@Injectable()
export class AdminAuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
  ) {}

  async getSummary() {
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setUTCHours(0, 0, 0, 0);
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      todayLogs,
      yesterdayCount,
      last24hLogs,
      activeAdmins,
      suspendedAdmins,
      recentResolvedReports,
      retentionSettings,
    ] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { createdAt: { gte: startOfToday } },
        select: { id: true, action: true, details: true, createdAt: true },
      }),
      this.prisma.auditLog.count({
        where: { createdAt: { gte: startOfYesterday, lt: startOfToday } },
      }),
      this.prisma.auditLog.findMany({
        where: { createdAt: { gte: twentyFourHoursAgo } },
        select: { action: true, details: true },
      }),
      this.prisma.user.count({
        where: {
          id: { not: SYSTEM_USER_ID },
          role: Role.ADMIN,
          deletedAt: null,
          status: AccountStatus.ACTIVE,
        },
      }),
      this.prisma.user.count({
        where: {
          id: { not: SYSTEM_USER_ID },
          role: Role.ADMIN,
          deletedAt: null,
          status: { not: AccountStatus.ACTIVE },
        },
      }),
      this.prisma.platformReport.findMany({
        where: { resolvedAt: { not: null } },
        orderBy: { resolvedAt: "desc" },
        take: 50,
        select: { createdAt: true, resolvedAt: true },
      }),
      this.getRetentionSettings(),
    ]);

    const actionsToday = todayLogs.length;
    const changePctVsYesterday =
      yesterdayCount === 0
        ? actionsToday > 0
          ? 100
          : 0
        : Math.round(((actionsToday - yesterdayCount) / yesterdayCount) * 100);

    let criticalEvents = 0;
    let contentActions = 0;
    for (const log of todayLogs) {
      const details = this.asRecord(log.details);
      const sev = this.resolveSeverity(log.action, details);
      if (sev === AuditSeverity.CRITICAL) criticalEvents += 1;
      const cat = this.resolveCategory(log.action);
      if (cat === AuditCategory.CONTENT) contentActions += 1;
    }

    let permissionChanges = 0;
    let warningsLast24h = 0;
    for (const log of last24hLogs) {
      if (this.resolveCategory(log.action) === AuditCategory.PERMISSIONS) {
        permissionChanges += 1;
      }
      const sev = this.resolveSeverity(log.action, this.asRecord(log.details));
      if (sev === AuditSeverity.HIGH || sev === AuditSeverity.WARNING) {
        warningsLast24h += 1;
      }
    }

    let avgResponseSeconds = 0;
    if (recentResolvedReports.length > 0) {
      const totalMs = recentResolvedReports.reduce((sum, r) => {
        if (!r.resolvedAt) return sum;
        return (
          sum + Math.max(0, r.resolvedAt.getTime() - r.createdAt.getTime())
        );
      }, 0);
      avgResponseSeconds = Math.round(
        totalMs / recentResolvedReports.length / 1000,
      );
    }

    return {
      actionsToday,
      changePctVsYesterday,
      warningsLast24h,
      criticalEvents,
      activeAdmins,
      allAdminsHealthy: suspendedAdmins === 0,
      suspendedAdmins,
      contentActions,
      permissionChangesLast24h: permissionChanges,
      eventsRetained: retentionSettings.eventsStored,
      retentionWindowDays: retentionSettings.retentionDays,
      avgResponseTimeSeconds: avgResponseSeconds,
      avgResponseTimeFormatted: this.formatDuration(avgResponseSeconds),
      eventsLoggedToday: actionsToday,
    };
  }

  async getAuditFeed(query: Partial<AdminAuditQueryDto>) {
    const range = query.range ?? AuditDateRange.TODAY;
    const categoryFilter = query.category ?? AuditCategory.ALL;
    const severityFilter = query.severity ?? AuditSeverity.ALL;
    const flaggedOnly = query.flaggedOnly === "true";
    const rangeStart = this.getRangeStart(range);

    const where: Prisma.AuditLogWhereInput = {};
    if (rangeStart) {
      where.createdAt = { gte: rangeStart };
    }
    if (query.adminId && query.adminId !== "all") {
      where.actorId = query.adminId;
    }

    const [rawLogs, summary, admins] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 1000,
        include: ACTOR_INCLUDE,
      }),
      this.getSummary(),
      this.prisma.user.findMany({
        where: {
          id: { not: SYSTEM_USER_ID },
          role: Role.ADMIN,
          deletedAt: null,
        },
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          profile: {
            select: {
              firstName: true,
              lastName: true,
              displayName: true,
            },
          },
          adminAccessProfile: {
            select: {
              isSuperAdmin: true,
              roleTemplate: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const enriched = rawLogs.map((log) => this.enrichLog(log));

    const searchLower = query.search?.trim().toLowerCase() ?? "";
    const searched = searchLower
      ? enriched.filter((e) => {
          return (
            e.eventCode.toLowerCase().includes(searchLower) ||
            e.title.toLowerCase().includes(searchLower) ||
            e.description.toLowerCase().includes(searchLower) ||
            e.action.toLowerCase().includes(searchLower) ||
            e.actor.name.toLowerCase().includes(searchLower) ||
            e.actor.email.toLowerCase().includes(searchLower) ||
            e.target.label.toLowerCase().includes(searchLower) ||
            (e.ipAddress ?? "").toLowerCase().includes(searchLower)
          );
        })
      : enriched;

    const categoryCounts: Record<string, number> = {
      ALL: searched.length,
      USERS: 0,
      CONTENT: 0,
      PERMISSIONS: 0,
      SECURITY: 0,
      MESSAGING: 0,
      SYSTEM: 0,
    };
    for (const item of searched) {
      categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
    }

    const filtered = searched.filter((item) => {
      if (
        categoryFilter !== AuditCategory.ALL &&
        item.category !== categoryFilter
      ) {
        return false;
      }
      if (
        severityFilter !== AuditSeverity.ALL &&
        item.severity !== severityFilter
      ) {
        return false;
      }
      if (flaggedOnly && !item.flagged) {
        return false;
      }
      return true;
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const paged = filtered.slice((page - 1) * limit, page * limit);

    return {
      summary,
      categoryCounts,
      admins: admins.map((a) => ({
        id: a.id,
        name: this.formatProfileName(a.profile, a.email),
        email: a.email,
        role: a.adminAccessProfile?.isSuperAdmin
          ? "SUPER_ADMIN"
          : (a.adminAccessProfile?.roleTemplate ?? a.role),
        status: a.status,
      })),
      data: paged,
      meta: {
        total,
        page,
        limit,
        totalPages,
        range,
      },
    };
  }

  async getEventDetail(id: string) {
    const log = await this.prisma.auditLog.findUnique({
      where: { id },
      include: ACTOR_INCLUDE,
    });
    if (!log) {
      throw new NotFoundException("Audit event not found");
    }

    const event = this.enrichLog(log);

    const windowStart = new Date(log.createdAt.getTime() - 15 * 60 * 1000);
    const windowEnd = new Date(log.createdAt.getTime() + 15 * 60 * 1000);
    const relatedLogs = await this.prisma.auditLog.findMany({
      where: {
        actorId: log.actorId,
        createdAt: { gte: windowStart, lte: windowEnd },
      },
      orderBy: { createdAt: "asc" },
      take: 10,
      include: ACTOR_INCLUDE,
    });

    const detailsTimeline = Array.isArray(event.details.timeline)
      ? (event.details.timeline as Array<Record<string, unknown>>)
      : null;

    const timeline = detailsTimeline
      ? detailsTimeline
      : relatedLogs.map((r) => {
          const enriched = this.enrichLog(r);
          return {
            id: enriched.id,
            eventCode: enriched.eventCode,
            label: enriched.title,
            actorName: enriched.actor.name,
            timestamp: enriched.createdAt,
            severity: enriched.severity,
            isCurrent: r.id === log.id,
          };
        });

    return {
      ...event,
      isCriticalWarning: event.severity === AuditSeverity.CRITICAL,
      timeline,
    };
  }

  async getAdminTrail(actorId: string, query: AdminAuditQueryDto) {
    const admin = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        profile: {
          select: { firstName: true, lastName: true, displayName: true },
        },
        adminAccessProfile: {
          select: { isSuperAdmin: true, roleTemplate: true },
        },
      },
    });
    if (!admin) {
      throw new NotFoundException("Admin user not found");
    }

    const feed = await this.getAuditFeed({
      ...query,
      adminId: actorId,
      range: query.range ?? AuditDateRange.ALL,
    });

    return {
      admin: {
        id: admin.id,
        name: this.formatProfileName(admin.profile, admin.email),
        email: admin.email,
        role: admin.adminAccessProfile?.isSuperAdmin
          ? "SUPER_ADMIN"
          : (admin.adminAccessProfile?.roleTemplate ?? admin.role),
        status: admin.status,
      },
      ...feed,
    };
  }

  async exportSingleEventJson(id: string, actorId: string) {
    const detail = await this.getEventDetail(id);
    const exportedAt = new Date().toISOString();
    const payload = {
      exportedAt,
      event: detail,
    };
    const serialized = JSON.stringify(payload, null, 2);
    const integrityHash = createHash("sha256").update(serialized).digest("hex");

    const signedOutput = JSON.stringify(
      {
        ...payload,
        integrityHash,
        hashAlgorithm: "SHA-256",
      },
      null,
      2,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "audit.event_exported",
        targetType: "AuditLog",
        targetId: id,
        details: {
          eventCode: detail.eventCode,
          format: "JSON",
          integrityHash,
        },
      },
    });

    return {
      filename: `${detail.eventCode.toLowerCase()}.json`,
      contentType: "application/json; charset=utf-8",
      integrityHash,
      body: signedOutput,
    };
  }

  async exportAuditLog(query: ExportAuditLogDto, actorId: string) {
    const format = query.format ?? AuditExportFormat.CSV;
    const range = query.range ?? AuditDateRange.TODAY;
    const rangeStart = this.getRangeStart(range);

    const where: Prisma.AuditLogWhereInput = {};
    if (rangeStart) {
      where.createdAt = { gte: rangeStart };
    }
    if (query.adminId && query.adminId !== "all") {
      where.actorId = query.adminId;
    }

    const rawLogs = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5000,
      include: ACTOR_INCLUDE,
    });

    let events = rawLogs.map((log) => this.enrichLog(log));
    if (query.category && query.category !== AuditCategory.ALL) {
      events = events.filter((e) => e.category === query.category);
    }
    if (query.severity && query.severity !== AuditSeverity.ALL) {
      events = events.filter((e) => e.severity === query.severity);
    }
    if (query.search?.trim()) {
      const q = query.search.trim().toLowerCase();
      events = events.filter(
        (e) =>
          e.eventCode.toLowerCase().includes(q) ||
          e.title.toLowerCase().includes(q) ||
          e.actor.name.toLowerCase().includes(q) ||
          e.action.toLowerCase().includes(q),
      );
    }

    const uniqueAdminIds = new Set(events.map((e) => e.actor.id));
    const exportedAt = new Date().toISOString();

    let body: string;
    let contentType: string;
    let filename: string;
    let integrityHash: string;

    if (format === AuditExportFormat.JSON) {
      const basePayload = {
        exportedAt,
        range,
        eventCount: events.length,
        adminCount: uniqueAdminIds.size,
        events,
      };
      const baseSerialized = JSON.stringify(basePayload, null, 2);
      integrityHash = createHash("sha256").update(baseSerialized).digest("hex");
      body = JSON.stringify(
        {
          ...basePayload,
          hashAlgorithm: "SHA-256",
          integrityHash,
        },
        null,
        2,
      );
      contentType = "application/json; charset=utf-8";
      filename = `audit-log-${range}-${exportedAt.slice(0, 10)}.json`;
    } else {
      const headers = [
        "Event Code",
        "Timestamp",
        "Severity",
        "Category",
        "Action",
        "Title",
        "Performed By",
        "Actor Email",
        "Target Type",
        "Target ID",
        "IP Address",
        "Location",
        "Flagged",
        "Escalated",
      ];
      const rows = events.map((e) =>
        [
          e.eventCode,
          e.createdAt,
          e.severity,
          e.category,
          e.action,
          e.title,
          e.actor.name,
          e.actor.email,
          e.target.type ?? "",
          e.target.id ?? "",
          e.ipAddress ?? "",
          e.location,
          e.flagged ? "Yes" : "No",
          e.escalated ? "Yes" : "No",
        ]
          .map((v) => this.escapeCsv(String(v)))
          .join(","),
      );
      const csvContent = [headers.join(","), ...rows].join("\n");
      integrityHash = createHash("sha256").update(csvContent).digest("hex");
      body = `${csvContent}\n# SHA-256: ${integrityHash}\n# Exported At: ${exportedAt}\n`;
      contentType = "text/csv; charset=utf-8";
      filename = `audit-log-${range}-${exportedAt.slice(0, 10)}.csv`;
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "audit.log_exported",
        targetType: "AuditLog",
        targetId: `export-${range}`,
        details: {
          format,
          range,
          eventCount: events.length,
          adminCount: uniqueAdminIds.size,
          integrityHash,
        },
      },
    });

    return {
      filename,
      contentType,
      integrityHash,
      eventCount: events.length,
      adminCount: uniqueAdminIds.size,
      body,
    };
  }

  async flagEvent(id: string, dto: FlagAuditEventDto, actorId: string) {
    const log = await this.prisma.auditLog.findUnique({ where: { id } });
    if (!log) {
      throw new NotFoundException("Audit event not found");
    }

    const existingDetails = this.asRecord(log.details);
    const flaggedAt = new Date().toISOString();
    const resolvedReason =
      dto.reason?.trim() || dto.reviewNote?.trim() || "Flagged for team review";
    const resolvedSeverity =
      dto.severity ?? dto.priority ?? FlagSeverityAssessment.MEDIUM;
    const resolvedNotes = dto.notes ?? dto.reviewNote ?? null;
    const resolvedNotify = dto.notify ?? "ALL_SUPER_ADMINS";

    const flagInfo = {
      flagged: true,
      reason: resolvedReason,
      severity: resolvedSeverity,
      notes: resolvedNotes,
      flaggedById: actorId,
      flaggedAt,
      notifyTarget: resolvedNotify,
    };

    const updatedDetails: Prisma.InputJsonObject = {
      ...(existingDetails as Prisma.InputJsonObject),
      flagged: true,
      flagInfo,
    };

    await this.prisma.auditLog.update({
      where: { id },
      data: { details: updatedDetails },
    });

    const eventCode = this.buildEventCode(id);
    let notifiedCount = 0;

    if (resolvedNotify && resolvedNotify !== "NONE") {
      if (resolvedNotify === "ALL_SUPER_ADMINS") {
        const superAdmins = await this.getSuperAdminRecipients();
        for (const admin of superAdmins) {
          await this.safeNotify(
            admin.id,
            "AUDIT_EVENT_FLAGGED",
            `Audit Event ${eventCode} Flagged (${resolvedSeverity})`,
            `Reason: ${resolvedReason}${resolvedNotes ? ` — ${resolvedNotes}` : ""}`,
            { auditEventId: id, eventCode, severity: resolvedSeverity },
          );
          notifiedCount += 1;
        }
      } else {
        const targetAdmin = await this.prisma.user.findUnique({
          where: { id: resolvedNotify },
          select: { id: true },
        });
        if (targetAdmin) {
          await this.safeNotify(
            targetAdmin.id,
            "AUDIT_EVENT_FLAGGED",
            `Audit Event ${eventCode} Flagged (${resolvedSeverity})`,
            `Reason: ${resolvedReason}${resolvedNotes ? ` — ${resolvedNotes}` : ""}`,
            { auditEventId: id, eventCode, severity: resolvedSeverity },
          );
          notifiedCount = 1;
        }
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "audit.event_flagged",
        targetType: "AuditLog",
        targetId: id,
        details: {
          eventCode,
          reason: resolvedReason,
          severity: resolvedSeverity,
          notifiedCount,
        },
      },
    });

    return {
      message: `Event ${eventCode} flagged for security review`,
      eventId: id,
      eventCode,
      flagInfo,
      notifiedCount,
    };
  }

  async escalateEvent(id: string, dto: EscalateAuditEventDto, actorId: string) {
    const log = await this.prisma.auditLog.findUnique({ where: { id } });
    if (!log) {
      throw new NotFoundException("Audit event not found");
    }

    const existingDetails = this.asRecord(log.details);
    const previousSeverity = this.resolveSeverity(log.action, existingDetails);
    const escalatedAt = new Date();
    const slaDeadline = new Date(escalatedAt.getTime() + 60 * 60 * 1000);
    const eventCode = this.buildEventCode(id);
    const resolvedJustification =
      dto.justification?.trim() ||
      dto.reason?.trim() ||
      "Escalated for immediate security investigation";

    const notifySuperAdmins = dto.notifySuperAdmins ?? true;
    const createIncidentTicket = dto.createIncidentTicket ?? true;
    const freezeAffectedAdmin = dto.freezeAffectedAdmin ?? false;
    const initiateIpInvestigation = dto.initiateIpInvestigation ?? true;
    const alertPlatformOwner = dto.alertPlatformOwner ?? true;

    const incidentTicketId = createIncidentTicket
      ? `INC-${this.shortNumericHash(`${id}-${escalatedAt.getTime()}`)}`
      : null;

    let notifiedSuperAdmins = 0;
    if (notifySuperAdmins || alertPlatformOwner) {
      const superAdmins = await this.getSuperAdminRecipients();
      for (const admin of superAdmins) {
        await this.safeNotify(
          admin.id,
          "AUDIT_EVENT_ESCALATED",
          `CRITICAL Escalation: ${eventCode} (1-Hour SLA)`,
          resolvedJustification,
          {
            auditEventId: id,
            eventCode,
            incidentTicketId,
            slaDeadline: slaDeadline.toISOString(),
          },
        );
        notifiedSuperAdmins += 1;
      }
    }

    let adminFrozen = false;
    if (
      freezeAffectedAdmin &&
      log.actorId &&
      log.actorId !== SYSTEM_USER_ID &&
      log.actorId !== actorId
    ) {
      const targetActor = await this.prisma.user.findUnique({
        where: { id: log.actorId },
        select: { id: true, status: true, role: true },
      });
      if (targetActor && targetActor.status !== AccountStatus.FROZEN) {
        await this.prisma.user.update({
          where: { id: targetActor.id },
          data: { status: AccountStatus.FROZEN },
        });
        await revokeAllSessions(this.prisma, this.redis, targetActor.id);
        adminFrozen = true;
      }
    }

    const escalationInfo = {
      escalated: true,
      locked: true,
      previousSeverity,
      newSeverity: AuditSeverity.CRITICAL,
      justification: resolvedJustification,
      escalatedById: actorId,
      escalatedAt: escalatedAt.toISOString(),
      slaWindowHours: 1,
      slaDeadline: slaDeadline.toISOString(),
      incidentTicketId,
      immediateActions: {
        notifySuperAdmins,
        createIncidentTicket,
        freezeAffectedAdmin,
        adminFrozen,
        initiateIpInvestigation,
        ipAddressUnderInvestigation: initiateIpInvestigation
          ? log.ipAddress
          : null,
        alertPlatformOwner,
      },
    };

    const updatedDetails: Prisma.InputJsonObject = {
      ...(existingDetails as Prisma.InputJsonObject),
      severityOverride: AuditSeverity.CRITICAL,
      escalated: true,
      locked: true,
      escalationInfo,
    };

    await this.prisma.auditLog.update({
      where: { id },
      data: { details: updatedDetails },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "audit.event_escalated",
        targetType: "AuditLog",
        targetId: id,
        ipAddress: log.ipAddress,
        details: {
          eventCode,
          previousSeverity,
          incidentTicketId,
          adminFrozen,
          notifiedSuperAdmins,
          initiateIpInvestigation,
        },
      },
    });

    return {
      message: `Event ${eventCode} escalated to Critical severity`,
      eventId: id,
      eventCode,
      incidentTicketId,
      notifiedSuperAdmins,
      adminFrozen,
      escalationInfo,
    };
  }

  async submitFormalReview(dto: FlagQueueFormalReviewDto, actorId: string) {
    const slaHours =
      dto.slaPriority === FormalReviewSlaPriority.URGENT_4H
        ? 4
        : dto.slaPriority === FormalReviewSlaPriority.HIGH_24H
          ? 24
          : 48;

    const now = new Date();
    const slaDeadline = new Date(now.getTime() + slaHours * 60 * 60 * 1000);

    const scopeWhere: Prisma.AuditLogWhereInput = {};
    if (dto.scope === FormalReviewScope.TODAY) {
      scopeWhere.createdAt = { gte: this.getRangeStart(AuditDateRange.TODAY)! };
    } else if (dto.scope === FormalReviewScope.LAST_7D) {
      scopeWhere.createdAt = {
        gte: this.getRangeStart(AuditDateRange.LAST_7D)!,
      };
    }

    const eventCountInScope = await this.prisma.auditLog.count({
      where: scopeWhere,
    });

    const referenceCode = `REV-${this.shortNumericHash(`${actorId}-${now.getTime()}`)}`;

    const record = await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "audit.formal_review_requested",
        targetType: "AuditQueue",
        targetId: referenceCode,
        details: {
          referenceCode,
          scope: dto.scope,
          concernDescription: dto.concernDescription,
          reviewerId: dto.reviewerId,
          slaPriority: dto.slaPriority,
          slaHours,
          slaDeadline: slaDeadline.toISOString(),
          eventCountInScope,
          status: "PENDING_ACKNOWLEDGEMENT",
        },
      },
    });

    let notifiedCount = 0;
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        dto.reviewerId,
      );

    if (isUuid) {
      const reviewer = await this.prisma.user.findUnique({
        where: { id: dto.reviewerId },
        select: { id: true },
      });
      if (!reviewer) {
        throw new BadRequestException("Assigned reviewer not found");
      }
      await this.safeNotify(
        reviewer.id,
        "AUDIT_FORMAL_REVIEW",
        `Formal Audit Review Assigned (${referenceCode})`,
        `${dto.concernDescription} — SLA: ${slaHours}h`,
        { referenceCode, auditLogId: record.id, scope: dto.scope },
      );
      notifiedCount = 1;
    } else {
      const superAdmins = await this.getSuperAdminRecipients();
      for (const admin of superAdmins) {
        await this.safeNotify(
          admin.id,
          "AUDIT_FORMAL_REVIEW",
          `Formal Audit Review Assigned (${referenceCode})`,
          `Assigned to ${dto.reviewerId}: ${dto.concernDescription} — SLA: ${slaHours}h`,
          { referenceCode, auditLogId: record.id, scope: dto.scope },
        );
        notifiedCount += 1;
      }
    }

    return {
      message: `Formal review request ${referenceCode} submitted`,
      id: record.id,
      referenceCode,
      scope: dto.scope,
      eventCountInScope,
      reviewerId: dto.reviewerId,
      slaPriority: dto.slaPriority,
      slaDeadline: slaDeadline.toISOString(),
      notifiedCount,
    };
  }

  async getFormalReviews() {
    const records = await this.prisma.auditLog.findMany({
      where: { action: "audit.formal_review_requested" },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: ACTOR_INCLUDE,
    });

    return {
      data: records.map((r) => {
        const details = this.asRecord(r.details);
        return {
          id: r.id,
          referenceCode: String(details.referenceCode ?? r.targetId ?? r.id),
          scope: details.scope ?? FormalReviewScope.TODAY,
          concernDescription: details.concernDescription ?? "",
          reviewerId: details.reviewerId ?? "SECURITY_TEAM_LEAD",
          slaPriority:
            details.slaPriority ?? FormalReviewSlaPriority.NORMAL_48H,
          slaDeadline: details.slaDeadline ?? null,
          eventCountInScope: Number(details.eventCountInScope ?? 0),
          status: details.status ?? "PENDING_ACKNOWLEDGEMENT",
          submittedBy: {
            id: r.actor.id,
            name: this.formatProfileName(r.actor.profile, r.actor.email),
            email: r.actor.email,
          },
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  }

  async getAlertRules(): Promise<{
    rules: AuditAlertRuleItem[];
    values: AuditAlertRulesState;
    updatedAt: string | null;
  }> {
    const config = await this.prisma.contentModerationConfig.findUnique({
      where: { id: ALERT_RULES_CONFIG_ID },
    });

    const stored = this.asRecord(config?.autoModerationRules);
    const values: AuditAlertRulesState = {
      multipleFailed2fa: this.boolOrDefault(
        stored.multipleFailed2fa,
        DEFAULT_ALERT_RULES.multipleFailed2fa,
      ),
      permissionEscalation: this.boolOrDefault(
        stored.permissionEscalation,
        DEFAULT_ALERT_RULES.permissionEscalation,
      ),
      bulkContentDeletion: this.boolOrDefault(
        stored.bulkContentDeletion,
        DEFAULT_ALERT_RULES.bulkContentDeletion,
      ),
      largePlatformBroadcast: this.boolOrDefault(
        stored.largePlatformBroadcast,
        DEFAULT_ALERT_RULES.largePlatformBroadcast,
      ),
      firstLoginNewCountry: this.boolOrDefault(
        stored.firstLoginNewCountry,
        DEFAULT_ALERT_RULES.firstLoginNewCountry,
      ),
      permanentUserDeletion: this.boolOrDefault(
        stored.permanentUserDeletion,
        DEFAULT_ALERT_RULES.permanentUserDeletion,
      ),
      accessOutsideWorkingHours: this.boolOrDefault(
        stored.accessOutsideWorkingHours,
        DEFAULT_ALERT_RULES.accessOutsideWorkingHours,
      ),
      rootPermissionModified: this.boolOrDefault(
        stored.rootPermissionModified,
        DEFAULT_ALERT_RULES.rootPermissionModified,
      ),
      bruteForceLoginAttempts: this.boolOrDefault(
        stored.bruteForceLoginAttempts,
        DEFAULT_ALERT_RULES.bruteForceLoginAttempts,
      ),
      adminLoginNewIp: this.boolOrDefault(
        stored.adminLoginNewIp,
        DEFAULT_ALERT_RULES.adminLoginNewIp,
      ),
      massContentDeletion: this.boolOrDefault(
        stored.massContentDeletion,
        DEFAULT_ALERT_RULES.massContentDeletion,
      ),
      apiRateLimitExceeded: this.boolOrDefault(
        stored.apiRateLimitExceeded,
        DEFAULT_ALERT_RULES.apiRateLimitExceeded,
      ),
      feedSyncFailure: this.boolOrDefault(
        stored.feedSyncFailure,
        DEFAULT_ALERT_RULES.feedSyncFailure,
      ),
      newAdminAccountCreated: this.boolOrDefault(
        stored.newAdminAccountCreated,
        DEFAULT_ALERT_RULES.newAdminAccountCreated,
      ),
    };

    return {
      rules: ALERT_RULE_CATALOG.map((item) => ({
        key: item.key,
        title: item.title,
        description: item.description,
        severity: item.severity,
        enabled: values[item.key],
      })),
      values,
      updatedAt: config?.updatedAt.toISOString() ?? null,
    };
  }

  async saveAlertRules(dto: UpdateAuditAlertRulesDto, actorId: string) {
    const current = await this.getAlertRules();
    const nextValues: AuditAlertRulesState = {
      multipleFailed2fa:
        dto.multipleFailed2fa ?? current.values.multipleFailed2fa,
      permissionEscalation:
        dto.permissionEscalation ?? current.values.permissionEscalation,
      bulkContentDeletion:
        dto.bulkContentDeletion ?? current.values.bulkContentDeletion,
      largePlatformBroadcast:
        dto.largePlatformBroadcast ?? current.values.largePlatformBroadcast,
      firstLoginNewCountry:
        dto.firstLoginNewCountry ?? current.values.firstLoginNewCountry,
      permanentUserDeletion:
        dto.permanentUserDeletion ?? current.values.permanentUserDeletion,
      accessOutsideWorkingHours:
        dto.accessOutsideWorkingHours ??
        current.values.accessOutsideWorkingHours,
      rootPermissionModified:
        dto.rootPermissionModified ?? current.values.rootPermissionModified,
      bruteForceLoginAttempts:
        dto.bruteForceLoginAttempts ?? current.values.bruteForceLoginAttempts,
      adminLoginNewIp: dto.adminLoginNewIp ?? current.values.adminLoginNewIp,
      massContentDeletion:
        dto.massContentDeletion ?? current.values.massContentDeletion,
      apiRateLimitExceeded:
        dto.apiRateLimitExceeded ?? current.values.apiRateLimitExceeded,
      feedSyncFailure: dto.feedSyncFailure ?? current.values.feedSyncFailure,
      newAdminAccountCreated:
        dto.newAdminAccountCreated ?? current.values.newAdminAccountCreated,
    };

    const saved = await this.prisma.contentModerationConfig.upsert({
      where: { id: ALERT_RULES_CONFIG_ID },
      create: {
        id: ALERT_RULES_CONFIG_ID,
        autoModerationRules: nextValues as unknown as Prisma.InputJsonObject,
        contentPolicy: {},
        updatedById: actorId,
      },
      update: {
        autoModerationRules: nextValues as unknown as Prisma.InputJsonObject,
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "audit.alert_rules_updated",
        targetType: "AuditAlertRules",
        targetId: ALERT_RULES_CONFIG_ID,
        details: nextValues as unknown as Prisma.InputJsonObject,
      },
    });

    return {
      message: "Audit alert rules saved",
      rules: ALERT_RULE_CATALOG.map((item) => ({
        key: item.key,
        title: item.title,
        description: item.description,
        severity: item.severity,
        enabled: nextValues[item.key],
      })),
      values: nextValues,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  async getRetentionSettings() {
    const [config, eventsStored] = await Promise.all([
      this.prisma.contentModerationConfig.findUnique({
        where: { id: RETENTION_CONFIG_ID },
      }),
      this.prisma.auditLog.count(),
    ]);

    const stored = this.asRecord(config?.autoModerationRules);
    const retentionDays =
      typeof stored.retentionDays === "number" ? stored.retentionDays : 90;

    const estimatedBytes = eventsStored * 2048;
    const storageFormatted =
      estimatedBytes >= 1024 * 1024 * 1024
        ? `${(estimatedBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
        : `${Math.max(0.1, estimatedBytes / (1024 * 1024)).toFixed(1)} MB`;

    return {
      retentionDays,
      availableOptions: [30, 60, 90, 365],
      eventsStored,
      storageFormatted,
      updatedAt: config?.updatedAt.toISOString() ?? null,
    };
  }

  async saveRetentionSettings(dto: UpdateLogRetentionDto, actorId: string) {
    const saved = await this.prisma.contentModerationConfig.upsert({
      where: { id: RETENTION_CONFIG_ID },
      create: {
        id: RETENTION_CONFIG_ID,
        autoModerationRules: { retentionDays: dto.retentionDays },
        contentPolicy: {},
        updatedById: actorId,
      },
      update: {
        autoModerationRules: { retentionDays: dto.retentionDays },
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "audit.retention_updated",
        targetType: "AuditRetention",
        targetId: RETENTION_CONFIG_ID,
        details: { retentionDays: dto.retentionDays },
      },
    });

    const current = await this.getRetentionSettings();
    return {
      message: `Log retention updated to ${dto.retentionDays} days`,
      ...current,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  private async getSuperAdminRecipients() {
    const admins = await this.prisma.user.findMany({
      where: {
        role: Role.ADMIN,
        status: AccountStatus.ACTIVE,
        deletedAt: null,
        id: { not: SYSTEM_USER_ID },
      },
      select: {
        id: true,
        adminAccessProfile: { select: { isSuperAdmin: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const superAdmins = admins.filter(
      (a) => a.adminAccessProfile?.isSuperAdmin,
    );
    return superAdmins.length > 0 ? superAdmins : admins.slice(0, 3);
  }

  private enrichLog(log: RawAuditLogWithActor): EnrichedAuditEvent {
    const details = this.asRecord(log.details);
    const category = this.resolveCategory(log.action);
    const severity = this.resolveSeverity(log.action, details);
    const actorName =
      log.actorId === SYSTEM_USER_ID
        ? "System Auto"
        : this.formatProfileName(log.actor.profile, log.actor.email);

    const targetLabel = this.resolveTargetLabel(log, details);
    const targetCode = this.resolveTargetCode(log, details);

    return {
      id: log.id,
      eventCode: this.buildEventCode(log.id),
      action: log.action,
      title: this.buildTitle(log, details, targetLabel),
      description: this.buildDescription(log, details, actorName, targetLabel),
      category,
      sectionLabel: this.sectionLabelForCategory(category),
      severity,
      actor: {
        id: log.actor.id,
        name: actorName,
        email: log.actor.email,
        initials: this.getInitials(actorName),
        role: log.actor.adminAccessProfile?.isSuperAdmin
          ? "SUPER_ADMIN"
          : (log.actor.adminAccessProfile?.roleTemplate ?? log.actor.role),
        avatarKey: log.actor.profile?.avatarKey ?? null,
        avatarColor: log.actor.profile?.avatarColor ?? null,
      },
      target: {
        type: log.targetType,
        id: log.targetId,
        code: targetCode,
        label: targetLabel,
      },
      ipAddress: log.ipAddress,
      location:
        typeof details.location === "string" ? details.location : "Unknown",
      deviceBrowser:
        typeof details.deviceBrowser === "string"
          ? details.deviceBrowser
          : typeof details.userAgent === "string"
            ? details.userAgent
            : "Admin Web Console",
      flagged: Boolean(details.flagged),
      flagInfo:
        details.flagInfo && typeof details.flagInfo === "object"
          ? (details.flagInfo as Record<string, unknown>)
          : null,
      escalated: Boolean(details.escalated),
      locked: Boolean(details.locked || details.escalated),
      escalationInfo:
        details.escalationInfo && typeof details.escalationInfo === "object"
          ? (details.escalationInfo as Record<string, unknown>)
          : null,
      shareUrl: `/admin/audit-logs/${log.id}`,
      details,
      createdAt: log.createdAt.toISOString(),
      dateGroupKey: this.formatDateGroupKey(log.createdAt),
      relativeTime: this.formatRelativeTime(log.createdAt),
    };
  }

  private formatProfileName(
    profile: {
      firstName?: string | null;
      lastName?: string | null;
      displayName?: string | null;
    } | null,
    fallbackEmail: string,
  ): string {
    if (profile?.displayName?.trim()) return profile.displayName.trim();
    const full = [profile?.firstName, profile?.lastName]
      .filter((p) => Boolean(p && p.trim()))
      .join(" ")
      .trim();
    return full || fallbackEmail;
  }

  private resolveCategory(
    action: string,
  ): Exclude<AuditCategory, AuditCategory.ALL> {
    const a = action.toLowerCase();
    if (
      a.includes("permission") ||
      a.includes("role") ||
      a.startsWith("admin.invite")
    ) {
      return AuditCategory.PERMISSIONS;
    }
    if (
      a.includes("2fa") ||
      a.includes("security") ||
      a.includes("suspend") ||
      a.includes("escalat") ||
      a.includes("flag") ||
      a.startsWith("audit.") ||
      a.includes("login")
    ) {
      return AuditCategory.SECURITY;
    }
    if (a.includes("broadcast") || a.includes("message")) {
      return AuditCategory.MESSAGING;
    }
    if (
      a.includes("article") ||
      a.includes("content") ||
      a.includes("sync") ||
      a.includes("source") ||
      a.includes("report") ||
      a.includes("moderation")
    ) {
      return AuditCategory.CONTENT;
    }
    if (
      a.includes("user") ||
      a.includes("account") ||
      a.includes("badge") ||
      a.includes("verif") ||
      a.includes("recovery")
    ) {
      return AuditCategory.USERS;
    }
    return AuditCategory.SYSTEM;
  }

  private resolveSeverity(
    action: string,
    details: Record<string, unknown>,
  ): Exclude<AuditSeverity, AuditSeverity.ALL> {
    if (
      typeof details.severityOverride === "string" &&
      (details.severityOverride === AuditSeverity.CRITICAL ||
        details.severityOverride === AuditSeverity.HIGH ||
        details.severityOverride === AuditSeverity.NORMAL ||
        details.severityOverride === AuditSeverity.INFO)
    ) {
      return details.severityOverride;
    }

    const a = action.toLowerCase();
    if (
      a.includes("escalat") ||
      a.includes("2fa_failed") ||
      a.includes("root_permission") ||
      a.includes("permissions_updated")
    ) {
      return AuditSeverity.CRITICAL;
    }
    if (
      a.includes("delete") ||
      a.includes("suspend") ||
      a.includes("freeze") ||
      a.includes("revoke") ||
      a.includes("role_changed") ||
      a.includes("formal_review")
    ) {
      return AuditSeverity.HIGH;
    }
    if (
      a.includes("broadcast") ||
      a.includes("export") ||
      a.includes("settings") ||
      a.includes("message")
    ) {
      return AuditSeverity.INFO;
    }
    return AuditSeverity.NORMAL;
  }

  private sectionLabelForCategory(
    category: Exclude<AuditCategory, AuditCategory.ALL>,
  ): string {
    switch (category) {
      case AuditCategory.PERMISSIONS:
        return "Admin Management";
      case AuditCategory.SECURITY:
        return "Security";
      case AuditCategory.CONTENT:
        return "Content Management";
      case AuditCategory.USERS:
        return "User Management";
      case AuditCategory.MESSAGING:
        return "Messaging & Broadcasts";
      default:
        return "System";
    }
  }

  private buildTitle(
    log: RawAuditLogWithActor,
    details: Record<string, unknown>,
    targetLabel: string,
  ): string {
    if (typeof details.summary === "string" && details.summary.trim()) {
      return details.summary.trim();
    }
    const readableAction = log.action
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return targetLabel && targetLabel !== "—"
      ? `${readableAction} — ${targetLabel}`
      : readableAction;
  }

  private buildDescription(
    log: RawAuditLogWithActor,
    details: Record<string, unknown>,
    actorName: string,
    targetLabel: string,
  ): string {
    if (typeof details.reason === "string" && details.reason.trim()) {
      return `${actorName} performed ${log.action} on ${targetLabel}. Reason: ${details.reason}`;
    }
    if (
      typeof details.concernDescription === "string" &&
      details.concernDescription.trim()
    ) {
      return details.concernDescription.trim();
    }
    if (typeof details.justification === "string" && details.justification) {
      return details.justification;
    }
    return `${actorName} executed ${log.action} targeting ${targetLabel}.`;
  }

  private resolveTargetLabel(
    log: RawAuditLogWithActor,
    details: Record<string, unknown>,
  ): string {
    for (const key of [
      "targetName",
      "userName",
      "email",
      "title",
      "sourceName",
      "referenceCode",
    ]) {
      if (typeof details[key] === "string" && details[key]) {
        return details[key] as string;
      }
    }
    if (log.targetType && log.targetId) {
      return `${log.targetType} (${log.targetId.slice(0, 8)})`;
    }
    return log.targetType ?? "—";
  }

  private resolveTargetCode(
    log: RawAuditLogWithActor,
    details: Record<string, unknown>,
  ): string | null {
    if (typeof details.referenceCode === "string") {
      return details.referenceCode;
    }
    if (!log.targetId) return null;
    const prefix =
      log.targetType?.toLowerCase() === "user"
        ? "USR"
        : log.targetType?.toLowerCase() === "article"
          ? "ART"
          : log.targetType?.toLowerCase().includes("admin")
            ? "ADM"
            : "REF";
    return `${prefix}-${this.shortNumericHash(log.targetId)}`;
  }

  private buildEventCode(id: string): string {
    return `EVT-${this.shortNumericHash(id)}`;
  }

  private shortNumericHash(input: string): string {
    const hex = createHash("sha256").update(input).digest("hex").slice(0, 8);
    const num = (parseInt(hex, 16) % 9000) + 1000;
    return String(num);
  }

  private getRangeStart(range: AuditDateRange): Date | null {
    const now = new Date();
    if (range === AuditDateRange.TODAY) {
      const start = new Date(now);
      start.setUTCHours(0, 0, 0, 0);
      return start;
    }
    if (range === AuditDateRange.LAST_24H) {
      return new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }
    if (range === AuditDateRange.LAST_7D) {
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    }
    if (range === AuditDateRange.LAST_30D) {
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }
    if (range === AuditDateRange.LAST_90D) {
      return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    }
    return null;
  }

  private formatDateGroupKey(date: Date): string {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);
    const dateStr = date.toISOString().slice(0, 10);

    const formatted = date.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    if (dateStr === todayStr) return `Today — ${formatted}`;
    if (dateStr === yesterdayStr) return `Yesterday — ${formatted}`;
    return formatted;
  }

  private formatRelativeTime(date: Date): string {
    const diffSec = Math.max(
      0,
      Math.floor((Date.now() - date.getTime()) / 1000),
    );
    if (diffSec < 60) return "Just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} min ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    return `${diffDays}d ago`;
  }

  private formatDuration(seconds: number): string {
    if (seconds <= 0) return "0m 0s";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins < 60) return `${mins}m ${secs}s`;
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }

  private getInitials(name: string): string {
    if (name === "System Auto") return "??";
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "AD";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  private asRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }

  private boolOrDefault(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
  }

  private escapeCsv(value: string): string {
    return escapeCsvCell(value);
  }

  private async safeNotify(
    userId: string,
    type: string,
    title: string,
    body: string,
    data: Record<string, unknown>,
  ) {
    try {
      await this.notifications.create(userId, type, title, body, data);
    } catch {
      // Do not fail audit workflows if notification delivery errors
    }
  }
}
