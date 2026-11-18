import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";

/**
 * The browser wallet signs every transfer, so nothing can be sent server-side. For scheduled
 * distributions and scheduled retries the server instead reminds the owner when the time arrives.
 */
@Injectable()
export class SenderRemindersService {
  private readonly logger = new Logger(SenderRemindersService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES, { name: "sender-reminders" })
  async run() {
    try {
      await this.remindRetries();
      await this.remindDistributions();
    } catch (e) {
      this.logger.error(`Sender reminders failed: ${(e as Error).message}`);
    }
  }

  async remindRetries() {
    const due = await this.prisma.distributionRecipient.findMany({
      where: {
        retryState: "QUEUED",
        retryScheduledAt: { lte: new Date() },
        retryReminderSentAt: null,
      },
      select: { id: true, distribution: { select: { ownerId: true } } },
      take: 10_000,
    });
    const byOwner = new Map<string, string[]>();
    for (const r of due) {
      const list = byOwner.get(r.distribution.ownerId) ?? [];
      list.push(r.id);
      byOwner.set(r.distribution.ownerId, list);
    }
    for (const [ownerId, ids] of byOwner) {
      await this.notifications.notify(
        ownerId,
        "SENDER_RETRY_DUE",
        "Scheduled retry is ready",
        `${ids.length} failed wallet${ids.length === 1 ? "" : "s"} ${ids.length === 1 ? "is" : "are"} ready to retry. Open Failed Transactions and run the queue.`,
        { link: "/multi-token-sender/failed" },
      );
      await this.prisma.distributionRecipient.updateMany({
        where: { id: { in: ids } },
        data: { retryReminderSentAt: new Date() },
      });
    }
  }

  async remindDistributions() {
    const due = await this.prisma.distribution.findMany({
      where: {
        status: "SCHEDULED",
        scheduledAt: { lte: new Date() },
        reminderSentAt: null,
      },
      select: { id: true, ownerId: true, title: true },
      take: 500,
    });
    for (const d of due) {
      await this.notifications.notify(
        d.ownerId,
        "SENDER_DISTRIBUTION_DUE",
        "Scheduled distribution is ready to send",
        `"${d.title || "Untitled distribution"}" is scheduled for now. Open it and approve the transfer in your wallet.`,
        { link: `/multi-token-sender/history/${d.id}` },
      );
      await this.prisma.distribution.update({
        where: { id: d.id },
        data: { reminderSentAt: new Date() },
      });
    }
  }
}
