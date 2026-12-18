import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AccountStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { revokeAllSessions } from "../../common/auth/session-revocation";
import {
  AccountActionLogType,
  AccountActionTab,
  AdminAccountActionHistoryQueryDto,
  AdminAccountActionsQueryDto,
  BulkAccountActionDto,
} from "./dto/admin-account-actions.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
const ACCOUNT_ACTIONS_SUMMARY_CACHE_KEY = "admin:account-actions:summary";
const ACCOUNT_ACTIONS_SUMMARY_TTL_SECONDS = 60;

const ACCOUNT_AUDIT_ACTIONS = [
  "user.frozen",
  "user.unfrozen",
  "user.hidden",
  "user.unhidden",
  "user.deactivated",
  "user.active",
  "user.delete",
  "user.restored",
  "user.flags_dismissed",
  "user.message",
  "user.bulk_freeze",
  "user.bulk_unfreeze",
  "user.bulk_hide",
  "user.bulk_unhide",
  "user.bulk_delete",
  "user.bulk_restore",
];

const USER_ACTION_INCLUDE = {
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
  _count: {
    select: {
      articles: { where: { deletedAt: null } },
      researchPapers: { where: { deletedAt: null } },
      projects: { where: { deletedAt: null } },
      jobPosts: { where: { deletedAt: null } },
      airdrops: { where: { deletedAt: null } },
      ambassadorPrograms: { where: { deletedAt: null } },
      articleComments: { where: { deletedAt: null } },
      messageReportsAgainst: { where: { status: "OPEN" } },
    },
  },
  messageReportsAgainst: {
    where: { status: "OPEN" },
    select: { id: true, reason: true, details: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 1,
  },
} as const;

type UserActionRow = Prisma.UserGetPayload<{
  include: typeof USER_ACTION_INCLUDE;
}>;

@Injectable()
export class AdminAccountActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.redisService.del(ACCOUNT_ACTIONS_SUMMARY_CACHE_KEY),
      this.redisService.del("admin:users:summary"),
      this.redisService.del("admin:badges:summary"),
      this.redisService.delPattern("admin:dashboard:overview:*"),
      this.redisService.del("admin:dashboard:stats"),
    ]);
  }

  async getSummary() {
    const cached = await this.redisService.getJson<Record<string, unknown>>(
      ACCOUNT_ACTIONS_SUMMARY_CACHE_KEY,
    );
    if (cached) return cached;

    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const weekAgo = new Date(now.getTime() - 7 * dayMs);
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );

    const [
      frozenCount,
      frozenThisWeek,
      hiddenCount,
      hiddenThisWeek,
      deletedCount,
      deletedThisMonth,
      flaggedCount,
    ] = await Promise.all([
      this.prisma.user.count({
        where: {
          deletedAt: null,
          status: AccountStatus.FROZEN,
          id: { not: SYSTEM_USER_ID },
        },
      }),
      this.prisma.auditLog.count({
        where: {
          action: { in: ["user.frozen", "user.bulk_freeze"] },
          createdAt: { gte: weekAgo },
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          status: AccountStatus.DEACTIVATED,
          id: { not: SYSTEM_USER_ID },
        },
      }),
      this.prisma.auditLog.count({
        where: {
          action: {
            in: ["user.hidden", "user.deactivated", "user.bulk_hide"],
          },
          createdAt: { gte: weekAgo },
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: { not: null },
          status: { not: AccountStatus.ARCHIVED },
          id: { not: SYSTEM_USER_ID },
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: { gte: monthStart },
          status: { not: AccountStatus.ARCHIVED },
          id: { not: SYSTEM_USER_ID },
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          id: { not: SYSTEM_USER_ID },
          messageReportsAgainst: { some: { status: "OPEN" } },
        },
      }),
    ]);

    const summary = {
      frozen: { count: frozenCount, newThisWeek: frozenThisWeek },
      hidden: { count: hiddenCount, newThisWeek: hiddenThisWeek },
      deleted: { count: deletedCount, newThisMonth: deletedThisMonth },
      flagged: { count: flaggedCount },
    };

    await this.redisService.setJson(
      ACCOUNT_ACTIONS_SUMMARY_CACHE_KEY,
      summary,
      ACCOUNT_ACTIONS_SUMMARY_TTL_SECONDS,
    );
    return summary;
  }

  async listAccounts(query: AdminAccountActionsQueryDto) {
    const tab: AccountActionTab = query.tab ?? "FROZEN";
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const sort = query.sort ?? "newest";

    const where = this._buildTabWhere(tab, query);
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ updatedAt: "asc" }]
        : sort === "name_asc"
          ? [
              { profile: { displayName: "asc" } },
              { profile: { firstName: "asc" } },
              { email: "asc" },
            ]
          : tab === "DELETED"
            ? [{ deletedAt: "desc" }]
            : [{ updatedAt: "desc" }];

    const [users, total, summary] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: USER_ACTION_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
      this.getSummary(),
    ]);

    const userIds = users.map((u) => u.id);
    const latestLogs = await this._getLatestActionLogsByUser(userIds);

    const data = users.map((u) =>
      this._formatAccountItem(u, tab, latestLogs.get(u.id) ?? null),
    );

    return {
      tab,
      summary,
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getAccountDetail(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: USER_ACTION_INCLUDE,
    });
    if (!user) throw new NotFoundException("User not found");

    const [auditLogs, reports] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { targetType: "user", targetId: userId },
        include: {
          actor: {
            select: {
              id: true,
              email: true,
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
        take: 20,
      }),
      this.prisma.messageReport.findMany({
        where: { reportedUserId: userId },
        select: {
          id: true,
          reason: true,
          details: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    const tab = this._inferTab(user);
    const latestLog = auditLogs[0]
      ? {
          action: auditLogs[0].action,
          reason: this._extractReason(auditLogs[0].details),
          createdAt: auditLogs[0].createdAt,
          actorName: this._resolveName(auditLogs[0].actor),
        }
      : null;

    const base = this._formatAccountItem(user, tab, latestLog);

    const actionHistory = [
      ...auditLogs.map((log) => ({
        id: `audit:${log.id}`,
        action: log.action,
        title: this._formatAuditLabel(
          log.action,
          this._extractReason(log.details),
        ),
        actorName: this._resolveName(log.actor),
        occurredAt: log.createdAt,
      })),
      ...reports.map((rep) => ({
        id: `report:${rep.id}`,
        action: "user.flagged",
        title: `Account flagged — ${rep.reason}`,
        actorName: "System",
        occurredAt: rep.createdAt,
      })),
    ]
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .slice(0, 15);

    return {
      ...base,
      actionHistory,
    };
  }

  async getActionHistory(query: AdminAccountActionHistoryQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const allItems = await this._fetchActionHistoryEntries(query);
    const total = allItems.length;
    const start = (page - 1) * limit;

    return {
      data: allItems.slice(start, start + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async exportActionHistoryCsv(
    query: AdminAccountActionHistoryQueryDto,
  ): Promise<string> {
    const items = await this._fetchActionHistoryEntries(query, 5000);
    const header = [
      "ID",
      "Action",
      "Headline",
      "Target Name",
      "Target Handle",
      "Target Email",
      "Reason",
      "Acted By",
      "Timestamp",
    ];
    const lines = [
      header.join(","),
      ...items.map((item) =>
        [
          item.id,
          item.actionLabel,
          item.headline,
          item.target?.name ?? "",
          item.target?.username ? `@${item.target.username}` : "",
          item.target?.email ?? "",
          item.reason ?? "",
          item.actedBy.name,
          item.createdAt.toISOString(),
        ]
          .map((v) => this._csvEscape(v))
          .join(","),
      ),
    ];
    return lines.join("\n");
  }

  private async _fetchActionHistoryEntries(
    query: AdminAccountActionHistoryQueryDto,
    maxRows = 500,
  ) {
    const actionType: AccountActionLogType = query.actionType ?? "ALL";
    const dateFilter = this._parseDateRange(query.from, query.to);
    const includeAudit = actionType !== "FLAG";
    const includeFlags = actionType === "ALL" || actionType === "FLAG";

    const auditActions = this._auditActionsForType(actionType);

    const logsPromise = includeAudit
      ? this.prisma.auditLog.findMany({
          where: {
            action: { in: auditActions },
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
          include: {
            actor: {
              select: {
                id: true,
                email: true,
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
          take: maxRows,
        })
      : null;

    const reportsPromise = includeFlags
      ? this.prisma.messageReport.findMany({
          where: dateFilter ? { createdAt: dateFilter } : undefined,
          include: {
            reportedUser: {
              select: {
                id: true,
                email: true,
                originalEmail: true,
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
          },
          orderBy: { createdAt: "desc" },
          take: maxRows,
        })
      : null;

    const [logsRaw, reportsRaw] = await Promise.all([
      logsPromise,
      reportsPromise,
    ]);
    const logs = logsRaw ?? [];
    const reports = reportsRaw ?? [];

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const targetUserIds = [
      ...new Set(
        logs
          .filter((l) => l.targetType === "user" && uuidRegex.test(l.targetId))
          .map((l) => l.targetId),
      ),
    ];

    const targetUsers = targetUserIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: targetUserIds } },
          select: {
            id: true,
            email: true,
            originalEmail: true,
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
        })
      : [];

    const userMap = new Map(targetUsers.map((u) => [u.id, u]));

    const auditEntries = logs.map((log) => {
      const targetUser = userMap.get(log.targetId);
      const reason = this._extractReason(log.details);
      const mapped = this._classifyAuditAction(log.action);
      const actorName = this._resolveName(log.actor);
      const targetName = targetUser
        ? this._resolveName({
            email: targetUser.originalEmail ?? targetUser.email,
            profile: targetUser.profile,
          })
        : null;
      const targetHandle = targetUser?.profile?.username ?? null;
      const targetSuffix = targetName
        ? ` — ${targetName}${targetHandle ? ` (@${targetHandle})` : ""}`
        : "";

      return {
        id: `audit:${log.id}`,
        action: log.action,
        actionType: mapped.type,
        actionLabel: mapped.label,
        headline: `${mapped.pastTense}${targetSuffix}`,
        reason,
        actedBy: {
          id: log.actor.id,
          name: actorName,
          initials: this._computeInitials(actorName),
        },
        target: targetUser
          ? {
              id: targetUser.id,
              name: targetName!,
              username: targetHandle,
              email: targetUser.originalEmail ?? targetUser.email,
              role: targetUser.role,
              avatarKey: targetUser.profile?.avatarKey ?? null,
              avatarColor: targetUser.profile?.avatarColor ?? null,
            }
          : null,
        createdAt: log.createdAt,
      };
    });

    const flagEntries = reports.map((rep) => {
      const u = rep.reportedUser;
      const targetEmail = u.originalEmail ?? u.email;
      const targetName = this._resolveName({
        email: targetEmail,
        profile: u.profile,
      });
      const targetHandle = u.profile?.username ?? null;
      return {
        id: `flag:${rep.id}`,
        action: "user.flagged",
        actionType: "FLAG" as const,
        actionLabel: "Flag",
        headline: `Account Flagged — ${targetName}${targetHandle ? ` (@${targetHandle})` : ""}`,
        reason: rep.details || rep.reason,
        actedBy: {
          id: null,
          name: "System",
          initials: "SY",
        },
        target: {
          id: u.id,
          name: targetName,
          username: targetHandle,
          email: targetEmail,
          role: u.role,
          avatarKey: u.profile?.avatarKey ?? null,
          avatarColor: u.profile?.avatarColor ?? null,
        },
        createdAt: rep.createdAt,
      };
    });

    const term = query.search?.trim().toLowerCase();
    return [...auditEntries, ...flagEntries]
      .filter((item) => {
        if (!term) return true;
        return (
          item.headline.toLowerCase().includes(term) ||
          (item.reason?.toLowerCase().includes(term) ?? false) ||
          item.actedBy.name.toLowerCase().includes(term) ||
          (item.target?.email.toLowerCase().includes(term) ?? false) ||
          (item.target?.username?.toLowerCase().includes(term) ?? false)
        );
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, maxRows);
  }

  private _auditActionsForType(type: AccountActionLogType): string[] {
    switch (type) {
      case "FREEZE":
        return ["user.frozen", "user.bulk_freeze"];
      case "UNFREEZE":
        return ["user.unfrozen", "user.active", "user.bulk_unfreeze"];
      case "HIDE":
        return ["user.hidden", "user.deactivated", "user.bulk_hide"];
      case "UNHIDE":
        return ["user.unhidden", "user.bulk_unhide"];
      case "DELETE":
        return ["user.delete", "user.bulk_delete"];
      case "RESTORE":
        return ["user.restored", "user.bulk_restore"];
      default:
        return ACCOUNT_AUDIT_ACTIONS;
    }
  }

  private _classifyAuditAction(action: string): {
    type: AccountActionLogType;
    label: string;
    pastTense: string;
  } {
    if (action === "user.frozen" || action === "user.bulk_freeze") {
      return { type: "FREEZE", label: "Freeze", pastTense: "Account Frozen" };
    }
    if (
      action === "user.unfrozen" ||
      action === "user.active" ||
      action === "user.bulk_unfreeze"
    ) {
      return {
        type: "UNFREEZE",
        label: "Unfreeze",
        pastTense: "Account Unfrozen",
      };
    }
    if (
      action === "user.hidden" ||
      action === "user.deactivated" ||
      action === "user.bulk_hide"
    ) {
      return { type: "HIDE", label: "Hide", pastTense: "Account Hidden" };
    }
    if (action === "user.unhidden" || action === "user.bulk_unhide") {
      return {
        type: "UNHIDE",
        label: "Unhide",
        pastTense: "Account Unhidden",
      };
    }
    if (action === "user.delete" || action === "user.bulk_delete") {
      return { type: "DELETE", label: "Delete", pastTense: "Account Deleted" };
    }
    if (action === "user.restored" || action === "user.bulk_restore") {
      return {
        type: "RESTORE",
        label: "Restore",
        pastTense: "Account Restored",
      };
    }
    return {
      type: "ALL",
      label: "Action",
      pastTense: this._formatAuditLabel(action, null),
    };
  }

  private _parseDateRange(
    from?: string,
    to?: string,
  ): Prisma.DateTimeFilter | null {
    const filter: Prisma.DateTimeFilter = {};
    if (from?.trim()) {
      const start = new Date(from.trim());
      if (!Number.isNaN(start.getTime())) {
        filter.gte = start;
      }
    }
    if (to?.trim()) {
      const raw = to.trim();
      const end = new Date(raw);
      if (!Number.isNaN(end.getTime())) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
          end.setUTCHours(23, 59, 59, 999);
        }
        filter.lte = end;
      }
    }
    return Object.keys(filter).length > 0 ? filter : null;
  }

  private _csvEscape(value: string): string {
    return escapeCsvCell(value);
  }

  async freezeAccount(userId: string, actorId: string, reason?: string) {
    this._guardTarget(userId, actorId);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const trimmedReason = reason?.trim() || null;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: AccountStatus.FROZEN },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "user.frozen",
          targetType: "user",
          targetId: userId,
          details: { reason: trimmedReason },
        },
      }),
    ]);

    await revokeAllSessions(this.prisma, this.redisService, userId);
    await this.notificationsService.notify(
      userId,
      "ACCOUNT_STATUS_UPDATE",
      "Account frozen",
      trimmedReason
        ? `Your account has been frozen. Reason: ${trimmedReason}`
        : "Your account has been frozen by an administrator.",
      { status: AccountStatus.FROZEN },
    );

    await this.invalidateCaches();
    return { userId, status: AccountStatus.FROZEN, reason: trimmedReason };
  }

  async unfreezeAccount(userId: string, actorId: string, reason?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const trimmedReason = reason?.trim() || null;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: AccountStatus.ACTIVE },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "user.unfrozen",
          targetType: "user",
          targetId: userId,
          details: { reason: trimmedReason },
        },
      }),
    ]);

    await this.notificationsService.notify(
      userId,
      "ACCOUNT_STATUS_UPDATE",
      "Account reactivated",
      "Your account has been unfrozen and full platform access has been restored.",
      { status: AccountStatus.ACTIVE },
    );

    await this.invalidateCaches();
    return { userId, status: AccountStatus.ACTIVE };
  }

  async hideAccount(userId: string, actorId: string, reason?: string) {
    this._guardTarget(userId, actorId);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const trimmedReason = reason?.trim() || null;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: AccountStatus.DEACTIVATED },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "user.hidden",
          targetType: "user",
          targetId: userId,
          details: { reason: trimmedReason },
        },
      }),
    ]);

    await revokeAllSessions(this.prisma, this.redisService, userId);
    await this.invalidateCaches();
    return { userId, status: AccountStatus.DEACTIVATED, reason: trimmedReason };
  }

  async unhideAccount(userId: string, actorId: string, reason?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const trimmedReason = reason?.trim() || null;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: AccountStatus.ACTIVE },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "user.unhidden",
          targetType: "user",
          targetId: userId,
          details: { reason: trimmedReason },
        },
      }),
    ]);

    await this.notificationsService.notify(
      userId,
      "ACCOUNT_STATUS_UPDATE",
      "Account visibility restored",
      "Your account is now active and visible on Web3Broadcast again.",
      { status: AccountStatus.ACTIVE },
    );

    await this.invalidateCaches();
    return { userId, status: AccountStatus.ACTIVE };
  }

  async deleteAccount(userId: string, actorId: string, reason?: string) {
    this._guardTarget(userId, actorId);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, email: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const trimmedReason = reason?.trim() || null;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          deletedAt: new Date(),
          status: AccountStatus.DEACTIVATED,
          email: `deleted_${userId}@deleted.invalid`,
          originalEmail: user.email,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "user.delete",
          targetType: "user",
          targetId: userId,
          details: { reason: trimmedReason },
        },
      }),
    ]);

    await revokeAllSessions(this.prisma, this.redisService, userId);
    await this.invalidateCaches();
    return { userId, deleted: true, reason: trimmedReason };
  }

  async restoreAccount(userId: string, actorId: string, reason?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, originalEmail: true, deletedAt: true },
    });
    if (!user || !user.deletedAt) {
      throw new NotFoundException("Deleted user not found");
    }

    const emailToRestore = user.originalEmail || user.email;
    const conflict = await this.prisma.user.findFirst({
      where: { email: emailToRestore, id: { not: userId } },
      select: { id: true },
    });
    if (conflict) {
      throw new ConflictException(
        "Cannot restore account because the original email address is already in use by another account",
      );
    }

    const trimmedReason = reason?.trim() || null;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          email: emailToRestore,
          originalEmail: null,
          deletedAt: null,
          status: AccountStatus.ACTIVE,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "user.restored",
          targetType: "user",
          targetId: userId,
          details: { reason: trimmedReason },
        },
      }),
    ]);

    await this.notificationsService.notify(
      userId,
      "ACCOUNT_STATUS_UPDATE",
      "Account restored",
      "Your Web3Broadcast account has been restored and reactivated.",
      { status: AccountStatus.ACTIVE },
    );

    await this.invalidateCaches();
    return { userId, status: AccountStatus.ACTIVE, restored: true };
  }

  async dismissFlags(userId: string, actorId: string, reason?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const trimmedReason = reason?.trim() || null;
    const now = new Date();
    const updated = await this.prisma.messageReport.updateMany({
      where: { reportedUserId: userId, status: "OPEN" },
      data: {
        status: "RESOLVED",
        resolution: "DISMISSED",
        resolutionNote: trimmedReason,
        resolvedById: actorId,
        resolvedAt: now,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "user.flags_dismissed",
        targetType: "user",
        targetId: userId,
        details: { dismissedCount: updated.count, reason: trimmedReason },
      },
    });

    await this.invalidateCaches();
    return { userId, dismissedCount: updated.count };
  }

  async bulkAccountAction(dto: BulkAccountActionDto, actorId: string) {
    let targetIds: string[] = [];

    if (dto.applyToAllInTab) {
      const tab = dto.tab ?? this._defaultTabForBulkAction(dto.action);
      const usersInTab = await this.prisma.user.findMany({
        where: this._buildTabWhere(tab, {}),
        select: { id: true },
        take: 500,
      });
      targetIds = usersInTab.map((u) => u.id);
    } else if (dto.userIds?.length) {
      targetIds = dto.userIds;
    } else {
      throw new BadRequestException(
        "Provide either userIds or set applyToAllInTab to true",
      );
    }

    const skippedIds: string[] = [];
    const eligibleIds = targetIds.filter((id) => {
      if (id === actorId || id === SYSTEM_USER_ID) {
        skippedIds.push(id);
        return false;
      }
      return true;
    });

    if (eligibleIds.length === 0) {
      return { action: dto.action, affectedCount: 0, skippedIds };
    }

    const trimmedReason = dto.reason?.trim() || null;
    let affectedCount = 0;

    if (dto.action === "FREEZE" || dto.action === "HIDE") {
      const nextStatus =
        dto.action === "FREEZE"
          ? AccountStatus.FROZEN
          : AccountStatus.DEACTIVATED;
      const res = await this.prisma.user.updateMany({
        where: { id: { in: eligibleIds }, deletedAt: null },
        data: { status: nextStatus },
      });
      affectedCount = res.count;
      await Promise.allSettled(
        eligibleIds.map((id) =>
          revokeAllSessions(this.prisma, this.redisService, id),
        ),
      );
    } else if (dto.action === "UNFREEZE" || dto.action === "UNHIDE") {
      const res = await this.prisma.user.updateMany({
        where: { id: { in: eligibleIds }, deletedAt: null },
        data: { status: AccountStatus.ACTIVE },
      });
      affectedCount = res.count;
      await Promise.allSettled(
        eligibleIds.map((id) =>
          this.notificationsService.notify(
            id,
            "ACCOUNT_STATUS_UPDATE",
            "Account reactivated",
            "Your account has been reactivated and full platform access has been restored.",
            { status: AccountStatus.ACTIVE },
          ),
        ),
      );
    } else if (dto.action === "DELETE") {
      const users = await this.prisma.user.findMany({
        where: { id: { in: eligibleIds }, deletedAt: null },
        select: { id: true, email: true },
      });
      const now = new Date();
      for (const u of users) {
        await this.prisma.user.update({
          where: { id: u.id },
          data: {
            deletedAt: now,
            status: AccountStatus.DEACTIVATED,
            email: `deleted_${u.id}@deleted.invalid`,
            originalEmail: u.email,
          },
        });
        await revokeAllSessions(this.prisma, this.redisService, u.id);
        affectedCount++;
      }
    } else if (dto.action === "RESTORE") {
      const users = await this.prisma.user.findMany({
        where: { id: { in: eligibleIds }, deletedAt: { not: null } },
        select: { id: true, email: true, originalEmail: true },
      });
      for (const u of users) {
        const emailToRestore = u.originalEmail || u.email;
        const conflict = await this.prisma.user.findFirst({
          where: { email: emailToRestore, id: { not: u.id } },
          select: { id: true },
        });
        if (conflict) {
          skippedIds.push(u.id);
          continue;
        }
        await this.prisma.user.update({
          where: { id: u.id },
          data: {
            email: emailToRestore,
            originalEmail: null,
            deletedAt: null,
            status: AccountStatus.ACTIVE,
          },
        });
        await this.notificationsService
          .notify(
            u.id,
            "ACCOUNT_STATUS_UPDATE",
            "Account restored",
            "Your Web3Broadcast account has been restored and reactivated.",
            { status: AccountStatus.ACTIVE },
          )
          .catch(() => {});
        affectedCount++;
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: `user.bulk_${dto.action.toLowerCase()}`,
        targetType: "user",
        targetId: "bulk",
        details: {
          action: dto.action,
          affectedCount,
          reason: trimmedReason,
          applyToAllInTab: Boolean(dto.applyToAllInTab),
        },
      },
    });

    await this.invalidateCaches();
    return { action: dto.action, affectedCount, skippedIds };
  }

  private _guardTarget(userId: string, actorId: string) {
    if (userId === actorId || userId === SYSTEM_USER_ID) {
      throw new BadRequestException(
        "Cannot perform this destructive action on your own or system account",
      );
    }
  }

  private _defaultTabForBulkAction(
    action: BulkAccountActionDto["action"],
  ): AccountActionTab {
    switch (action) {
      case "UNFREEZE":
        return "FROZEN";
      case "UNHIDE":
        return "HIDDEN";
      case "RESTORE":
        return "DELETED";
      default:
        return "FROZEN";
    }
  }

  private _buildTabWhere(
    tab: AccountActionTab,
    query: { role?: Prisma.UserWhereInput["role"]; search?: string },
  ): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = {
      id: { not: SYSTEM_USER_ID },
      ...(query.role ? { role: query.role } : {}),
    };

    if (tab === "FROZEN") {
      where.deletedAt = null;
      where.status = AccountStatus.FROZEN;
    } else if (tab === "HIDDEN") {
      where.deletedAt = null;
      where.status = AccountStatus.DEACTIVATED;
    } else if (tab === "DELETED") {
      where.deletedAt = { not: null };
      where.status = { not: AccountStatus.ARCHIVED };
    } else if (tab === "FLAGGED") {
      where.deletedAt = null;
      where.messageReportsAgainst = { some: { status: "OPEN" } };
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      const handle = term.startsWith("@") ? term.slice(1) : term;
      where.OR = [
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
      ];
    }

    return where;
  }

  private async _getLatestActionLogsByUser(userIds: string[]) {
    const map = new Map<
      string,
      {
        action: string;
        reason: string | null;
        createdAt: Date;
        actorName: string;
      }
    >();
    if (userIds.length === 0) return map;

    const logs = await this.prisma.auditLog.findMany({
      where: {
        targetType: "user",
        targetId: { in: userIds },
        action: { in: ACCOUNT_AUDIT_ACTIONS },
      },
      include: {
        actor: {
          select: {
            email: true,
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

    for (const log of logs) {
      if (!map.has(log.targetId)) {
        map.set(log.targetId, {
          action: log.action,
          reason: this._extractReason(log.details),
          createdAt: log.createdAt,
          actorName: this._resolveName(log.actor),
        });
      }
    }

    return map;
  }

  private _formatAccountItem(
    user: UserActionRow,
    tab: AccountActionTab,
    latestLog: {
      action: string;
      reason: string | null;
      createdAt: Date;
      actorName: string;
    } | null,
  ) {
    const displayEmail = user.originalEmail ?? user.email;
    const name = this._resolveName({
      email: displayEmail,
      profile: user.profile,
    });
    const contentCount =
      user._count.articles +
      user._count.researchPapers +
      user._count.projects +
      user._count.jobPosts +
      user._count.airdrops +
      user._count.ambassadorPrograms;
    const activityScore = this._computeActivityScore(
      user.lastSeenAt,
      contentCount,
      user._count.articleComments,
      user.isVerified,
    );

    const latestReport = user.messageReportsAgainst[0] ?? null;
    const reason =
      tab === "FLAGGED"
        ? latestReport?.details ||
          latestReport?.reason ||
          latestLog?.reason ||
          null
        : (latestLog?.reason ?? null);

    const actionDate =
      tab === "DELETED"
        ? (user.deletedAt ?? latestLog?.createdAt ?? user.updatedAt)
        : tab === "FLAGGED"
          ? (latestReport?.createdAt ?? user.updatedAt)
          : (latestLog?.createdAt ?? user.updatedAt);

    return {
      id: user.id,
      tab,
      name,
      initials: this._computeInitials(name),
      username: user.profile?.username ?? null,
      email: displayEmail,
      role: user.role,
      status: user.status,
      isVerified: user.isVerified,
      country: user.profile?.country ?? user.profile?.location ?? null,
      avatarKey: user.profile?.avatarKey ?? null,
      avatarColor: user.profile?.avatarColor ?? null,
      joinedAt: user.createdAt,
      actionDate,
      actedBy: latestLog?.actorName ?? (tab === "FLAGGED" ? "System" : "Admin"),
      reason,
      contentCount,
      activityScore,
      openReportsCount: user._count.messageReportsAgainst,
    };
  }

  private _inferTab(user: UserActionRow): AccountActionTab {
    if (user.deletedAt) return "DELETED";
    if (user.status === AccountStatus.FROZEN) return "FROZEN";
    if (user.status === AccountStatus.DEACTIVATED) return "HIDDEN";
    return "FLAGGED";
  }

  private _extractReason(details: Prisma.JsonValue): string | null {
    if (details && typeof details === "object" && !Array.isArray(details)) {
      const reason = (details as Record<string, unknown>).reason;
      if (typeof reason === "string" && reason.trim()) return reason.trim();
    }
    return null;
  }

  private _formatAuditLabel(action: string, reason: string | null): string {
    const base: Record<string, string> = {
      "user.frozen": "Account frozen",
      "user.unfrozen": "Account unfrozen",
      "user.hidden": "Account hidden",
      "user.unhidden": "Account unhidden",
      "user.deactivated": "Account hidden",
      "user.active": "Account reactivated",
      "user.delete": "Account deleted",
      "user.restored": "Account restored",
      "user.flags_dismissed": "Account flags dismissed",
      "user.message": "Warning message sent",
      "user.bulk_freeze": "Bulk freeze applied",
      "user.bulk_unfreeze": "Bulk unfreeze applied",
      "user.bulk_hide": "Bulk hide applied",
      "user.bulk_unhide": "Bulk unhide applied",
      "user.bulk_delete": "Bulk delete applied",
      "user.bulk_restore": "Bulk restore applied",
    };
    const label = base[action] ?? action;
    return reason ? `${label} — ${reason}` : label;
  }

  private _computeActivityScore(
    lastSeenAt: Date | null,
    contentCount: number,
    commentsCount: number,
    isVerified: boolean,
  ): number {
    let score = 0;
    if (lastSeenAt) {
      const daysAgo =
        (Date.now() - lastSeenAt.getTime()) / (24 * 60 * 60 * 1000);
      if (daysAgo <= 1) score += 45;
      else if (daysAgo <= 7) score += 35;
      else if (daysAgo <= 30) score += 20;
      else score += 10;
    }
    score += Math.min(35, contentCount * 3);
    score += Math.min(15, commentsCount * 2);
    if (isVerified) score += 5;
    return Math.min(100, Math.max(0, Math.round(score)));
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
