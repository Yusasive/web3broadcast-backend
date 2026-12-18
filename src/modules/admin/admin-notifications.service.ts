import { createHash } from "crypto";
import { Injectable, NotFoundException } from "@nestjs/common";
import { AccountStatus, Notification, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  AdminNotificationSeverity,
  AdminNotificationSortBy,
  AdminNotificationTab,
  AdminNotificationsQueryDto,
  BulkNotificationIdsDto,
  EscalateNotificationDto,
  ToggleNotificationArchiveDto,
  ToggleNotificationReadDto,
  UpdateAdminNotificationPreferencesDto,
} from "./dto/admin-notifications.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";

const DEFAULT_ADMIN_NOTIF_PREFS = {
  criticalAlerts: {
    bruteForceLogin: { enabled: true, push: true, email: true },
    apiRateLimit: { enabled: true, push: true, email: true },
    systemOutage: { enabled: true, push: true, email: true },
    rootPermissionChange: { enabled: true, push: true, email: true },
  },
  userActivity: {
    newUserRegistration: { enabled: false, push: true, email: false },
    verificationBadgeRequested: { enabled: true, push: true, email: true },
    accountFrozenBySystem: { enabled: true, push: true, email: false },
    accountRecoveryRequest: { enabled: true, push: true, email: true },
    newMessageInAdminInbox: { enabled: true, push: true, email: false },
  },
  contentNotifications: {
    newSubmissionPending: { enabled: true, push: true, email: false },
    contentReported: { enabled: true, push: true, email: true },
    smartSyncBatchReady: { enabled: true, push: true, email: false },
    contentAutoHidden: { enabled: true, push: true, email: true },
  },
  systemPerformance: {
    databaseBackupCompleted: { enabled: false, push: true, email: false },
    scheduledMaintenance: { enabled: true, push: true, email: true },
    feedSyncFailure: { enabled: true, push: true, email: false },
    highErrorRate: { enabled: true, push: true, email: true },
  },
  quietHours: {
    enabled: true,
    preset: "OVERNIGHT_11PM_7AM",
    customStartHour: 23,
    customEndHour: 7,
    criticalBypassesDnd: true,
  },
  deliveryPreferences: {
    inApp: true,
    push: true,
    email: true,
    digestMode: "INSTANT",
    soundEnabled: true,
  },
};

@Injectable()
export class AdminNotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async listNotifications(query: AdminNotificationsQueryDto, adminId: string) {
    const tab = query.tab ?? AdminNotificationTab.ALL;
    const severityFilter = query.severity ?? AdminNotificationSeverity.ALL;
    const sortBy = query.sortBy ?? AdminNotificationSortBy.NEWEST;
    const searchLower = query.search?.trim().toLowerCase() ?? "";

    const raw = await this.prisma.notification.findMany({
      where: { userId: adminId },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });

    const enriched = raw.map((n) => this.enrichNotification(n));
    const nonArchived = enriched.filter((n) => !n.archived);

    const tabCounts: Record<string, number> = {
      ALL: nonArchived.length,
      UNREAD: nonArchived.filter((n) => !n.isRead).length,
      CRITICAL: nonArchived.filter(
        (n) => n.severity === AdminNotificationSeverity.CRITICAL,
      ).length,
      SECURITY: nonArchived.filter((n) => n.categoryKey === "SECURITY").length,
      USERS: nonArchived.filter((n) => n.categoryKey === "USERS").length,
      CONTENT: nonArchived.filter((n) => n.categoryKey === "CONTENT").length,
      SYSTEM: nonArchived.filter((n) => n.categoryKey === "SYSTEM").length,
      ARCHIVED: enriched.filter((n) => n.archived).length,
    };

    const tabScoped = enriched.filter((n) => {
      if (tab === AdminNotificationTab.ARCHIVED) return n.archived;
      if (n.archived) return false;
      if (tab === AdminNotificationTab.UNREAD) return !n.isRead;
      if (tab === AdminNotificationTab.CRITICAL) {
        return n.severity === AdminNotificationSeverity.CRITICAL;
      }
      if (tab === AdminNotificationTab.SECURITY) {
        return n.categoryKey === "SECURITY";
      }
      if (tab === AdminNotificationTab.USERS) return n.categoryKey === "USERS";
      if (tab === AdminNotificationTab.CONTENT) {
        return n.categoryKey === "CONTENT";
      }
      if (tab === AdminNotificationTab.SYSTEM) {
        return n.categoryKey === "SYSTEM";
      }
      return true;
    });

    const filtered = tabScoped.filter((n) => {
      if (
        severityFilter !== AdminNotificationSeverity.ALL &&
        n.severity !== severityFilter
      ) {
        return false;
      }
      if (!searchLower) return true;
      return (
        n.notifCode.toLowerCase().includes(searchLower) ||
        n.title.toLowerCase().includes(searchLower) ||
        (n.body ?? "").toLowerCase().includes(searchLower) ||
        n.categoryLabel.toLowerCase().includes(searchLower)
      );
    });

    filtered.sort((a, b) => {
      if (sortBy === AdminNotificationSortBy.OLDEST) {
        return (
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      }
      if (sortBy === AdminNotificationSortBy.CRITICAL_FIRST) {
        const diff =
          this.severityWeight(b.severity) - this.severityWeight(a.severity);
        if (diff !== 0) return diff;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 15;
    const total = filtered.length;

    return {
      tabCounts,
      data: filtered.slice((page - 1) * limit, page * limit),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getNotificationDetail(id: string, adminId: string) {
    const notif = await this.prisma.notification.findFirst({
      where: { id, userId: adminId },
    });
    if (!notif) {
      throw new NotFoundException("Notification not found");
    }

    const enriched = this.enrichNotification(notif);

    const relatedRaw = await this.prisma.notification.findMany({
      where: {
        userId: adminId,
        id: { not: id },
        createdAt: {
          gte: new Date(notif.createdAt.getTime() - 24 * 60 * 60 * 1000),
        },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    return {
      ...enriched,
      isCriticalWarning:
        enriched.severity === AdminNotificationSeverity.CRITICAL,
      relatedEvents: relatedRaw.map((r) => {
        const er = this.enrichNotification(r);
        return {
          id: er.id,
          title: er.title,
          severity: er.severity,
          relativeTime: er.relativeTime,
          createdAt: er.createdAt,
        };
      }),
    };
  }

  async toggleRead(
    id: string,
    dto: ToggleNotificationReadDto,
    adminId: string,
  ) {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId: adminId },
    });
    if (!existing) {
      throw new NotFoundException("Notification not found");
    }

    const nextRead = dto.isRead ?? true;
    await this.prisma.notification.update({
      where: { id },
      data: {
        isRead: nextRead,
        readAt: nextRead ? new Date() : null,
      },
    });

    return {
      message: nextRead ? "Marked as read" : "Marked as unread",
      id,
      isRead: nextRead,
    };
  }

  async toggleArchive(
    id: string,
    dto: ToggleNotificationArchiveDto,
    adminId: string,
  ) {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId: adminId },
    });
    if (!existing) {
      throw new NotFoundException("Notification not found");
    }

    const nextArchived = dto.archived ?? true;
    const data = this.asRecord(existing.data);
    await this.prisma.notification.update({
      where: { id },
      data: {
        data: {
          ...(data as Prisma.InputJsonObject),
          archived: nextArchived,
          archivedAt: nextArchived ? new Date().toISOString() : null,
        },
      },
    });

    return {
      message: nextArchived
        ? "Notification archived"
        : "Notification unarchived",
      id,
      archived: nextArchived,
    };
  }

  async escalateNotification(
    id: string,
    dto: EscalateNotificationDto,
    adminId: string,
  ) {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId: adminId },
    });
    if (!existing) {
      throw new NotFoundException("Notification not found");
    }

    const data = this.asRecord(existing.data);
    const notifCode = this.buildNotifCode(id);

    await this.prisma.notification.update({
      where: { id },
      data: {
        data: {
          ...(data as Prisma.InputJsonObject),
          escalated: true,
          severityOverride: AdminNotificationSeverity.CRITICAL,
          escalatedAt: new Date().toISOString(),
          escalatedById: adminId,
          escalationNote: dto.note ?? null,
        },
      },
    });

    const superAdmins = await this.prisma.user.findMany({
      where: {
        role: Role.ADMIN,
        status: AccountStatus.ACTIVE,
        deletedAt: null,
        id: { notIn: [SYSTEM_USER_ID, adminId] },
      },
      select: { id: true },
      take: 10,
    });

    for (const admin of superAdmins) {
      try {
        await this.notifications.create(
          admin.id,
          "SECURITY_ESCALATION",
          `Escalated Alert (${notifCode}): ${existing.title}`,
          dto.note ??
            existing.body ??
            "Requires immediate Security Team review",
          {
            sourceNotificationId: id,
            notifCode,
            severityOverride: AdminNotificationSeverity.CRITICAL,
          },
        );
      } catch {
        // Ignore individual notification errors
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_notifications.escalated",
        targetType: "Notification",
        targetId: id,
        details: {
          notifCode,
          title: existing.title,
          notifiedAdminsCount: superAdmins.length,
        },
      },
    });

    return {
      message: `Notification ${notifCode} escalated to Security Team`,
      id,
      notifCode,
      notifiedAdminsCount: superAdmins.length,
    };
  }

  async deleteNotification(id: string, adminId: string) {
    const deleted = await this.prisma.notification.deleteMany({
      where: { id, userId: adminId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException("Notification not found");
    }
    return { message: "Notification deleted", id };
  }

  async markAllRead(dto: BulkNotificationIdsDto, adminId: string) {
    const where: Prisma.NotificationWhereInput = {
      userId: adminId,
      isRead: false,
      ...(dto.ids && dto.ids.length > 0 ? { id: { in: dto.ids } } : {}),
    };
    const result = await this.prisma.notification.updateMany({
      where,
      data: { isRead: true, readAt: new Date() },
    });
    return { message: "Marked as read", updatedCount: result.count };
  }

  async archiveAll(dto: BulkNotificationIdsDto, adminId: string) {
    const targets = await this.prisma.notification.findMany({
      where: {
        userId: adminId,
        ...(dto.ids && dto.ids.length > 0 ? { id: { in: dto.ids } } : {}),
      },
      select: { id: true, data: true },
      take: 500,
    });

    const nowIso = new Date().toISOString();
    await Promise.all(
      targets.map((t) =>
        this.prisma.notification.update({
          where: { id: t.id },
          data: {
            data: {
              ...(this.asRecord(t.data) as Prisma.InputJsonObject),
              archived: true,
              archivedAt: nowIso,
            },
          },
        }),
      ),
    );

    return {
      message: "All notifications archived",
      archivedCount: targets.length,
    };
  }

  async bulkDelete(dto: BulkNotificationIdsDto, adminId: string) {
    if (!dto.ids || dto.ids.length === 0) {
      return { message: "No notifications selected", deletedCount: 0 };
    }
    const result = await this.prisma.notification.deleteMany({
      where: { userId: adminId, id: { in: dto.ids } },
    });
    return { message: "Notifications deleted", deletedCount: result.count };
  }

  async getPreferences(adminId: string) {
    const configId = `admin_notif_prefs_${adminId}`;
    const config = await this.prisma.contentModerationConfig.findUnique({
      where: { id: configId },
    });
    const stored = this.asRecord(config?.autoModerationRules);

    return {
      criticalAlerts: {
        ...DEFAULT_ADMIN_NOTIF_PREFS.criticalAlerts,
        ...this.asRecord(stored.criticalAlerts),
      },
      userActivity: {
        ...DEFAULT_ADMIN_NOTIF_PREFS.userActivity,
        ...this.asRecord(stored.userActivity),
      },
      contentNotifications: {
        ...DEFAULT_ADMIN_NOTIF_PREFS.contentNotifications,
        ...this.asRecord(stored.contentNotifications),
      },
      systemPerformance: {
        ...DEFAULT_ADMIN_NOTIF_PREFS.systemPerformance,
        ...this.asRecord(stored.systemPerformance),
      },
      quietHours: {
        ...DEFAULT_ADMIN_NOTIF_PREFS.quietHours,
        ...this.asRecord(stored.quietHours),
      },
      deliveryPreferences: {
        ...DEFAULT_ADMIN_NOTIF_PREFS.deliveryPreferences,
        ...this.asRecord(stored.deliveryPreferences),
      },
      updatedAt: config?.updatedAt.toISOString() ?? null,
    };
  }

  async updatePreferences(
    dto: UpdateAdminNotificationPreferencesDto,
    adminId: string,
  ) {
    const current = await this.getPreferences(adminId);
    const next = {
      criticalAlerts: {
        ...current.criticalAlerts,
        ...(dto.criticalAlerts ?? {}),
      },
      userActivity: {
        ...current.userActivity,
        ...(dto.userActivity ?? {}),
      },
      contentNotifications: {
        ...current.contentNotifications,
        ...(dto.contentNotifications ?? {}),
      },
      systemPerformance: {
        ...current.systemPerformance,
        ...(dto.systemPerformance ?? {}),
      },
      quietHours: {
        ...current.quietHours,
        ...(dto.quietHours ?? {}),
      },
      deliveryPreferences: {
        ...current.deliveryPreferences,
        ...(dto.deliveryPreferences ?? {}),
      },
    };

    const configId = `admin_notif_prefs_${adminId}`;
    const saved = await this.prisma.contentModerationConfig.upsert({
      where: { id: configId },
      create: {
        id: configId,
        autoModerationRules: next as unknown as Prisma.InputJsonObject,
        contentPolicy: {},
        updatedById: adminId,
      },
      update: {
        autoModerationRules: next as unknown as Prisma.InputJsonObject,
        updatedById: adminId,
      },
    });

    return {
      message: "Notification preferences saved",
      ...next,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  private enrichNotification(n: Notification) {
    const data = this.asRecord(n.data);
    const categoryKey = this.resolveCategoryKey(n.type);
    const severity = this.resolveSeverity(n.type, data);
    return {
      id: n.id,
      notifCode: this.buildNotifCode(n.id),
      type: n.type,
      title: n.title,
      body: n.body,
      categoryKey,
      categoryLabel: this.categoryLabel(categoryKey),
      severity,
      isRead: n.isRead,
      archived: Boolean(data.archived),
      escalated: Boolean(data.escalated),
      data,
      shareUrl: `/admin/notifications/${n.id}`,
      createdAt: n.createdAt.toISOString(),
      relativeTime: this.formatRelativeTime(n.createdAt),
      dateGroupKey: this.formatDateGroupKey(n.createdAt),
    };
  }

  private resolveCategoryKey(
    type: string,
  ): "SECURITY" | "USERS" | "CONTENT" | "SYSTEM" {
    const t = type.toLowerCase();
    if (
      t.includes("security") ||
      t.includes("2fa") ||
      t.includes("escalat") ||
      t.includes("session") ||
      t.includes("audit")
    ) {
      return "SECURITY";
    }
    if (
      t.includes("user") ||
      t.includes("verif") ||
      t.includes("badge") ||
      t.includes("recovery") ||
      t.includes("account")
    ) {
      return "USERS";
    }
    if (
      t.includes("content") ||
      t.includes("article") ||
      t.includes("sync") ||
      t.includes("report")
    ) {
      return "CONTENT";
    }
    return "SYSTEM";
  }

  private categoryLabel(key: "SECURITY" | "USERS" | "CONTENT" | "SYSTEM") {
    switch (key) {
      case "SECURITY":
        return "Security";
      case "USERS":
        return "User Management";
      case "CONTENT":
        return "Content";
      default:
        return "System";
    }
  }

  private resolveSeverity(
    type: string,
    data: Record<string, unknown>,
  ): Exclude<AdminNotificationSeverity, AdminNotificationSeverity.ALL> {
    if (
      typeof data.severityOverride === "string" &&
      Object.values(AdminNotificationSeverity).includes(
        data.severityOverride as AdminNotificationSeverity,
      ) &&
      data.severityOverride !== AdminNotificationSeverity.ALL
    ) {
      return data.severityOverride as Exclude<
        AdminNotificationSeverity,
        AdminNotificationSeverity.ALL
      >;
    }
    const t = type.toLowerCase();
    if (
      t.includes("escalat") ||
      t.includes("brute") ||
      t.includes("critical")
    ) {
      return AdminNotificationSeverity.CRITICAL;
    }
    if (t.includes("warn") || t.includes("flag") || t.includes("frozen")) {
      return AdminNotificationSeverity.WARNING;
    }
    if (
      t.includes("approved") ||
      t.includes("published") ||
      t.includes("backup")
    ) {
      return AdminNotificationSeverity.SUCCESS;
    }
    if (t.includes("admin") || t.includes("broadcast")) {
      return AdminNotificationSeverity.ADMIN;
    }
    return AdminNotificationSeverity.INFO;
  }

  private severityWeight(sev: string): number {
    if (sev === AdminNotificationSeverity.CRITICAL) return 5;
    if (sev === AdminNotificationSeverity.WARNING) return 4;
    if (sev === AdminNotificationSeverity.ADMIN) return 3;
    if (sev === AdminNotificationSeverity.SUCCESS) return 2;
    return 1;
  }

  private buildNotifCode(id: string): string {
    const hex = createHash("sha256").update(id).digest("hex").slice(0, 8);
    const num = (parseInt(hex, 16) % 9000) + 1000;
    return `N-${num}`;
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

    if (dateStr === todayStr) return `Today, ${formatted}`;
    if (dateStr === yesterdayStr) return `Yesterday, ${formatted}`;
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

  private asRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }
}
