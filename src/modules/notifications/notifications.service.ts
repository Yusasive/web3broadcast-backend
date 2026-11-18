import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { PrismaService } from "../../prisma/prisma.service";
import { EmailService } from "../email/email.service";
import { PushService } from "./push.service";
import { PaginationQueryDto } from "../../common/dto";

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  constructor(
    private prisma: PrismaService,
    private emailService: EmailService,
    private push: PushService,
  ) {}

  async create(
    userId: string,
    type: string,
    title: string,
    body?: string,
    data?: any,
  ) {
    return this.prisma.notification.create({
      data: { userId, type, title, body, data: data || {} },
    });
  }

  // ─── Dispatcher ───────────────────────────────────────────────────────────────
  // The one place that should decide whether a notification actually reaches a
  // user: respects the master switch, the per-type in-app/email preference, and
  // quiet hours for email delivery. Event sources call this instead of
  // create() directly or emailService methods directly.

  async notify(
    userId: string,
    type: string,
    title: string,
    body?: string,
    data?: { link?: string; [key: string]: any },
    channels?: { email?: boolean; inApp?: boolean },
  ) {
    const settings = await this.prisma.userSettings.findUnique({
      where: { userId },
    });
    if (settings && !settings.notificationsEnabled) return null;

    const pref = await this.prisma.notificationPreference.findUnique({
      where: { userId_type: { userId, type } },
    });
    const inAppAllowed = (pref?.inApp ?? true) && channels?.inApp !== false;
    const emailAllowed = (pref?.email ?? true) && channels?.email !== false;

    // Digest mode defers this notification's email to the next daily digest
    // run instead of sending it immediately. This only works when an in-app
    // row is created (inAppAllowed) — that row is what the digest job reads
    // from. If inApp is off for this type, digest deferral falls back to an
    // immediate send so the email isn't silently dropped.
    const useDigest = !!settings?.digestEmailsEnabled && inAppAllowed;

    const notification = inAppAllowed
      ? await this.prisma.notification.create({
          data: {
            userId,
            type,
            title,
            body,
            data: data || {},
            emailPending: useDigest && emailAllowed,
          },
        })
      : null;

    const inQuietHours =
      settings?.quietHoursEnabled && this._isQuietHours(settings.timezone);

    const pushAllowed = (pref?.push ?? true) && !inQuietHours;
    if (pushAllowed) {
      this.push.send(userId, { title, body, link: data?.link }).catch(() => {});
    }

    if (emailAllowed && !useDigest && !inQuietHours) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        include: { profile: true },
      });
      if (user?.email) {
        const name =
          user.profile?.displayName || user.profile?.firstName || "there";
        await this.emailService.sendNotificationEmail(
          user.email,
          name,
          title,
          body ?? "",
          data?.link,
        );
      }
    }

    return notification;
  }

  // ─── Daily digest ─────────────────────────────────────────────────────────────
  // Collects notifications flagged emailPending (set by notify() for users
  // with digestEmailsEnabled) into one summary email per user, then clears
  // the flag so the same items aren't included twice.

  @Cron(CronExpression.EVERY_DAY_AT_8AM, { name: "notification-digest" })
  async handleDailyDigestCron() {
    try {
      const result = await this.runDailyDigest();
      this.logger.log(
        `Daily digest: emailed ${result.usersEmailed} user(s), ${result.itemsSent} item(s)`,
      );
    } catch (err: any) {
      this.logger.error(`Daily digest run failed: ${err?.message ?? err}`);
    }
  }

  async runDailyDigest(): Promise<{ usersEmailed: number; itemsSent: number }> {
    const pending = await this.prisma.notification.findMany({
      where: { emailPending: true },
      orderBy: { createdAt: "asc" },
    });
    if (!pending.length) return { usersEmailed: 0, itemsSent: 0 };

    const byUser = new Map<string, typeof pending>();
    pending.forEach((n) => {
      const list = byUser.get(n.userId) ?? [];
      list.push(n);
      byUser.set(n.userId, list);
    });

    let usersEmailed = 0;
    for (const [userId, items] of byUser) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        include: { profile: true },
      });
      const ids = items.map((i) => i.id);

      if (!user?.email) {
        await this.prisma.notification.updateMany({
          where: { id: { in: ids } },
          data: { emailPending: false },
        });
        continue;
      }

      const name =
        user.profile?.displayName || user.profile?.firstName || "there";
      const summary = items
        .map((i) => `• ${i.title}${i.body ? ` — ${i.body}` : ""}`)
        .join("\n");

      await this.emailService.sendNotificationEmail(
        user.email,
        name,
        `Your daily digest (${items.length} update${items.length === 1 ? "" : "s"})`,
        summary,
      );

      await this.prisma.notification.updateMany({
        where: { id: { in: ids } },
        data: { emailPending: false },
      });
      usersEmailed++;
    }

    return { usersEmailed, itemsSent: pending.length };
  }

  // Quiet hours: 10PM-8AM in the user's stored timezone. Only suppresses
  // email; in-app notifications are still created so nothing is lost.
  private _isQuietHours(timezone: string): boolean {
    if (!timezone) return false;
    try {
      const hour = Number(
        new Intl.DateTimeFormat("en-US", {
          timeZone: timezone,
          hour: "numeric",
          hour12: false,
        }).format(new Date()),
      );
      return hour >= 22 || hour < 8;
    } catch {
      return false;
    }
  }

  async findAll(userId: string, query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.notification.count({ where: { userId } }),
    ]);
    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };
  }

  async markRead(id: string, userId: string) {
    const notif = await this.prisma.notification.findUnique({ where: { id } });
    if (!notif || notif.userId !== userId)
      throw new NotFoundException("Notification not found");
    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { message: "All notifications marked as read" };
  }

  async getUnreadCount(userId: string) {
    const count = await this.prisma.notification.count({
      where: { userId, isRead: false },
    });
    return { unreadCount: count };
  }

  async getPreferences(userId: string) {
    return this.prisma.notificationPreference.findMany({ where: { userId } });
  }

  async updatePreference(
    userId: string,
    type: string,
    inApp: boolean,
    email: boolean,
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { userId_type: { userId, type } },
      update: { inApp, email },
      create: { userId, type, inApp, email },
    });
  }
}
