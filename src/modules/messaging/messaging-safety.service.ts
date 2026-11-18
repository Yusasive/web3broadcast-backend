import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  ReportUserDto,
  ReportsQueryDto,
  ResolveReportDto,
} from "./dto/inbox.dto";

const MAX_MESSAGES_PER_MINUTE = 30;
const REPORTS_TO_ESCALATE = 3;
const EDIT_RETENTION_DAYS = 180;

/** Blocking, reporting and sending limits for messages. */
@Injectable()
export class MessagingSafetyService {
  private readonly log = new Logger(MessagingSafetyService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  // ─── Blocks ───────────────────────────────────────────────────────────────

  async isBlockedEitherWay(a: string, b: string): Promise<boolean> {
    const row = await this.prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
      select: { id: true },
    });
    return !!row;
  }

  /** Everyone the viewer blocked or who blocked the viewer. */
  async blockedEitherWay(viewerId: string): Promise<Set<string>> {
    const rows = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
      select: { blockerId: true, blockedId: true },
    });
    return new Set(
      rows.map((r) => (r.blockerId === viewerId ? r.blockedId : r.blockerId)),
    );
  }

  async blockedByMe(viewerId: string): Promise<Set<string>> {
    const rows = await this.prisma.userBlock.findMany({
      where: { blockerId: viewerId },
      select: { blockedId: true },
    });
    return new Set(rows.map((r) => r.blockedId));
  }

  async block(blockerId: string, blockedId: string) {
    if (blockerId === blockedId)
      throw new BadRequestException("You can't block yourself");
    const user = await this.prisma.user.findFirst({
      where: { id: blockedId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException("Person not found");
    await this.prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      update: {},
      create: { blockerId, blockedId },
    });
    return { blocked: true };
  }

  async unblock(blockerId: string, blockedId: string) {
    await this.prisma.userBlock.deleteMany({ where: { blockerId, blockedId } });
    return { blocked: false };
  }

  async listBlocked(blockerId: string) {
    const rows = await this.prisma.userBlock.findMany({
      where: { blockerId },
      orderBy: { createdAt: "desc" },
      include: {
        blocked: {
          select: {
            id: true,
            profile: {
              select: {
                displayName: true,
                firstName: true,
                username: true,
                avatarKey: true,
              },
            },
          },
        },
      },
    });
    return rows.map((r) => ({
      id: r.blocked.id,
      name:
        r.blocked.profile?.displayName ?? r.blocked.profile?.firstName ?? null,
      username: r.blocked.profile?.username ?? null,
      avatarKey: r.blocked.profile?.avatarKey ?? null,
      blockedAt: r.createdAt,
    }));
  }

  // ─── Who may be messaged ──────────────────────────────────────────────────

  /** True when the viewer owns something the other person took part in (applicant, attendee, ...). */
  async isMyContact(viewerId: string, targetId: string): Promise<boolean> {
    const [job, amb, air, ev] = await Promise.all([
      this.prisma.jobApplication.findFirst({
        where: { applicantId: targetId, job: { ownerId: viewerId } },
        select: { id: true },
      }),
      this.prisma.ambassadorApplication.findFirst({
        where: { applicantId: targetId, program: { ownerId: viewerId } },
        select: { id: true },
      }),
      this.prisma.airdropParticipant.findFirst({
        where: { userId: targetId, airdrop: { ownerId: viewerId } },
        select: { id: true },
      }),
      this.prisma.eventRegistration.findFirst({
        where: { userId: targetId, article: { authorId: viewerId } },
        select: { id: true },
      }),
    ]);
    return !!(job || amb || air || ev);
  }

  /**
   * Of these people, who the sender may start a conversation with: active accounts with a public profile,
   * people they already talk to, and their own applicants / attendees / participants. Blocks apply both ways.
   */
  async messageable(senderId: string, ids: string[]): Promise<string[]> {
    const blocked = await this.blockedEitherWay(senderId);
    const users = await this.prisma.user.findMany({
      where: {
        id: { in: ids, not: senderId },
        deletedAt: null,
        status: "ACTIVE",
      },
      select: {
        id: true,
        settings: {
          select: { publicProfile: true, allowDirectMessages: true },
        },
      },
    });
    const out: string[] = [];
    for (const u of users) {
      if (blocked.has(u.id)) continue;
      // People who turned off direct messages can still be reached by their own applicants and existing contacts.
      const open =
        u.settings?.publicProfile !== false &&
        u.settings?.allowDirectMessages !== false;
      if (open) {
        out.push(u.id);
        continue;
      }
      const talked = await this.prisma.conversationParticipant.findFirst({
        where: {
          userId: senderId,
          conversation: { participants: { some: { userId: u.id } } },
        },
        select: { id: true },
      });
      if (talked || (await this.isMyContact(senderId, u.id))) out.push(u.id);
    }
    return out;
  }

  // ─── Sending rules ────────────────────────────────────────────────────────

  async assertNotRestricted(userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { messagingRestrictedUntil: true },
    });
    if (
      u?.messagingRestrictedUntil &&
      u.messagingRestrictedUntil > new Date()
    ) {
      throw new ForbiddenException(
        `Your messaging is restricted until ${u.messagingRestrictedUntil.toISOString().slice(0, 10)}`,
      );
    }
  }

  /** Restriction, flood control and (for one-to-one chats) blocks. */
  async assertCanSend(senderId: string, conversationId: string) {
    await this.assertNotRestricted(senderId);

    const recent = await this.prisma.message.count({
      where: { senderId, createdAt: { gte: new Date(Date.now() - 60_000) } },
    });
    if (recent >= MAX_MESSAGES_PER_MINUTE) {
      throw new HttpException(
        "You're sending messages too quickly. Wait a moment.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { isGroup: true, participants: { select: { userId: true } } },
    });
    if (conv && !conv.isGroup) {
      for (const p of conv.participants) {
        if (
          p.userId !== senderId &&
          (await this.isBlockedEitherWay(senderId, p.userId))
        ) {
          // One message for both directions, so a block can't be detected by trying to send.
          throw new ForbiddenException("You can't message this person");
        }
      }
    }
  }

  // ─── Reports ──────────────────────────────────────────────────────────────

  async report(reporterId: string, dto: ReportUserDto) {
    if (dto.userId === reporterId)
      throw new BadRequestException("You can't report yourself");
    const target = await this.prisma.user.findFirst({
      where: { id: dto.userId, deletedAt: null },
      select: { id: true },
    });
    if (!target) throw new NotFoundException("Person not found");

    const dup = await this.prisma.messageReport.findFirst({
      where: {
        reporterId,
        reportedUserId: dto.userId,
        status: "OPEN",
        createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) },
      },
    });
    if (dup)
      throw new ConflictException("You already reported this person recently");

    // Recent messages from the conversation are copied in, so the evidence survives edits and deletions.
    let evidence: unknown[] = [];
    if (dto.conversationId) {
      const member = await this.prisma.conversationParticipant.findFirst({
        where: { conversationId: dto.conversationId, userId: reporterId },
        select: { clearedAt: true },
      });
      if (!member)
        throw new ForbiddenException(
          "You can only report from a conversation you're in",
        );
      const msgs = await this.prisma.message.findMany({
        where: {
          conversationId: dto.conversationId,
          ...(member.clearedAt && { createdAt: { gt: member.clearedAt } }),
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          senderId: true,
          body: true,
          attachments: true,
          createdAt: true,
          deletedAt: true,
        },
      });
      evidence = msgs.reverse().map((m) => ({
        id: m.id,
        senderId: m.senderId,
        body: m.deletedAt ? "[deleted]" : m.body,
        attachments: m.deletedAt ? [] : m.attachments,
        createdAt: m.createdAt,
        flagged: m.id === dto.messageId,
      }));
    }

    const report = await this.prisma.messageReport.create({
      data: {
        reporterId,
        reportedUserId: dto.userId,
        conversationId: dto.conversationId,
        messageId: dto.messageId,
        reason: dto.reason,
        details: dto.details,
        evidence: evidence as any,
      },
    });
    if (dto.alsoBlock) await this.block(reporterId, dto.userId).catch(() => {});

    await this.escalateIfRepeated(dto.userId);
    return { id: report.id, status: report.status, blocked: !!dto.alsoBlock };
  }

  /** Several different people reporting the same account in a week goes straight to the admins. */
  private async escalateIfRepeated(reportedUserId: string) {
    const rows = await this.prisma.messageReport.findMany({
      where: {
        reportedUserId,
        status: "OPEN",
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 3_600_000) },
      },
      select: { reporterId: true },
    });
    const distinct = new Set(rows.map((r) => r.reporterId)).size;
    if (distinct !== REPORTS_TO_ESCALATE) return; // notify once, when the threshold is first reached
    const admins = await this.prisma.user.findMany({
      where: { role: "ADMIN", deletedAt: null },
      select: { id: true },
      take: 20,
    });
    for (const a of admins) {
      this.notifications
        .notify(
          a.id,
          "MESSAGE_REPORT_ESCALATED",
          "Repeated message reports",
          `${distinct} people reported the same account this week.`,
          {
            reportedUserId,
          },
        )
        .catch(() => {});
    }
  }

  async adminList(q: ReportsQueryDto) {
    const { status = "OPEN", page = 1, limit = 20 } = q;
    const where = { status };
    const [rows, total] = await Promise.all([
      this.prisma.messageReport.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          reporter: {
            select: {
              id: true,
              profile: { select: { displayName: true, username: true } },
            },
          },
          reportedUser: {
            select: {
              id: true,
              messagingRestrictedUntil: true,
              profile: { select: { displayName: true, username: true } },
            },
          },
        },
      }),
      this.prisma.messageReport.count({ where }),
    ]);
    const counts = rows.length
      ? await this.prisma.messageReport.groupBy({
          by: ["reportedUserId"],
          where: { reportedUserId: { in: rows.map((r) => r.reportedUserId) } },
          _count: { _all: true },
        })
      : [];
    const byUser = new Map(
      counts.map((c) => [c.reportedUserId, c._count._all]),
    );
    return {
      data: rows.map((r) => ({
        id: r.id,
        status: r.status,
        reason: r.reason,
        details: r.details,
        evidence: r.evidence,
        createdAt: r.createdAt,
        reporter: {
          id: r.reporter.id,
          name: r.reporter.profile?.displayName ?? null,
          username: r.reporter.profile?.username ?? null,
        },
        reportedUser: {
          id: r.reportedUser.id,
          name: r.reportedUser.profile?.displayName ?? null,
          username: r.reportedUser.profile?.username ?? null,
          messagingRestrictedUntil: r.reportedUser.messagingRestrictedUntil,
          totalReports: byUser.get(r.reportedUserId) ?? 1,
        },
        resolution: r.resolution,
        resolutionNote: r.resolutionNote,
        resolvedAt: r.resolvedAt,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async resolve(reportId: string, adminId: string, dto: ResolveReportDto) {
    const report = await this.prisma.messageReport.findUnique({
      where: { id: reportId },
    });
    if (!report) throw new NotFoundException("Report not found");
    if (report.status === "RESOLVED")
      throw new ConflictException("This report was already resolved");

    let restrictedUntil: Date | null = null;
    if (dto.resolution === "RESTRICT_MESSAGING") {
      restrictedUntil = new Date(
        Date.now() + (dto.restrictDays ?? 7) * 24 * 3_600_000,
      );
      await this.prisma.user.update({
        where: { id: report.reportedUserId },
        data: { messagingRestrictedUntil: restrictedUntil },
      });
    }
    await this.prisma.messageReport.update({
      where: { id: reportId },
      data: {
        status: "RESOLVED",
        resolution: dto.resolution,
        resolutionNote: dto.note,
        resolvedById: adminId,
        resolvedAt: new Date(),
      },
    });
    await this.prisma.auditLog
      .create({
        data: {
          actorId: adminId,
          action: `MESSAGE_REPORT_${dto.resolution}`,
          targetType: "USER",
          targetId: report.reportedUserId,
          details: { reportId, note: dto.note ?? null } as any,
        },
      })
      .catch(() => {});

    if (dto.resolution !== "DISMISS") {
      this.notifications
        .notify(
          report.reportedUserId,
          "MESSAGING_WARNING",
          dto.resolution === "RESTRICT_MESSAGING"
            ? "Messaging restricted"
            : "Message conduct warning",
          dto.note ??
            "A report about your messages was reviewed. Please follow the community guidelines.",
          restrictedUntil
            ? { until: restrictedUntil.toISOString() }
            : undefined,
        )
        .catch(() => {});
    }
    this.notifications
      .notify(
        report.reporterId,
        "MESSAGE_REPORT_REVIEWED",
        "Your report was reviewed",
        "Thank you for helping keep the community safe.",
        {
          reportId,
        },
      )
      .catch(() => {});
    return {
      id: reportId,
      status: "RESOLVED",
      resolution: dto.resolution,
      restrictedUntil,
    };
  }

  // ─── Retention ────────────────────────────────────────────────────────────

  /** Old versions of edited or deleted messages are only kept for a limited time. */
  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: "message-edit-retention" })
  async purgeOldEdits() {
    const { count } = await this.prisma.messageEdit.deleteMany({
      where: {
        createdAt: {
          lt: new Date(Date.now() - EDIT_RETENTION_DAYS * 24 * 3_600_000),
        },
      },
    });
    if (count) this.log.log(`Removed ${count} old message edit records`);
  }
}
