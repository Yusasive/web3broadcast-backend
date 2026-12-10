import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import {
  Article,
  EventProfile,
  EventRegistrationStatus,
  EventTicketTier,
  PostStatus,
  Prisma,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { ConfigService } from "@nestjs/config";
import { NotificationsService } from "../notifications/notifications.service";
import { EmailService } from "../email/email.service";
import { paginate } from "../../common/utils/pagination.util";
import { EventTimeframe, PublicEventListQueryDto } from "./dto/event.dto";

export const DEFAULT_EVENT_HOURS = 3;

export type EventStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "UPCOMING"
  | "LIVE"
  | "PAST"
  | "CANCELLED";

type ArticleWithEvent = Article & {
  eventProfile: EventProfile | null;
  ticketTiers: EventTicketTier[];
};

/** Registration rules and background jobs shared by the public and owner sides. */
@Injectable()
export class EventsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private email: EmailService,
    private config: ConfigService,
  ) {}

  // ─── Status ───────────────────────────────────────────────────────────────

  eventEnd(article: Article, profile: EventProfile | null): Date | null {
    if (!article.eventDate) return null;
    return (
      profile?.endAt ??
      new Date(article.eventDate.getTime() + DEFAULT_EVENT_HOURS * 3_600_000)
    );
  }

  eventStatus(article: Article, profile: EventProfile | null): EventStatus {
    if (profile?.cancelledAt) return "CANCELLED";
    if (
      article.status === PostStatus.DRAFT ||
      article.status === PostStatus.PENDING_REVIEW
    ) {
      return "DRAFT";
    }
    if (article.status === PostStatus.SCHEDULED) return "SCHEDULED";
    const start = article.eventDate;
    if (!start) return "UPCOMING";
    const now = new Date();
    if (start > now) return "UPCOMING";
    const end = this.eventEnd(article, profile)!;
    return end >= now ? "LIVE" : "PAST";
  }

  // ─── Public listing ───────────────────────────────────────────────────────

  /**
   * Published, public events for the events page. Unlisted and private events
   * are left out: they are reachable only by their link.
   */
  async listPublic(query: PublicEventListQueryDto) {
    const now = new Date();
    // An event without an explicit end runs DEFAULT_EVENT_HOURS from its start.
    const defaultEndCutoff = new Date(
      now.getTime() - DEFAULT_EVENT_HOURS * 3_600_000,
    );
    const notEnded: Prisma.ArticleWhereInput = {
      OR: [
        { eventProfile: { is: { endAt: { gte: now } } } },
        {
          eventDate: { gte: defaultEndCutoff },
          NOT: { eventProfile: { is: { endAt: { not: null } } } },
        },
      ],
    };
    const ended: Prisma.ArticleWhereInput = {
      eventDate: { not: null },
      NOT: notEnded,
    };

    const when = query.when ?? EventTimeframe.UPCOMING;
    const and: Prisma.ArticleWhereInput[] = [];
    if (when === EventTimeframe.UPCOMING) and.push(notEnded);
    if (when === EventTimeframe.PAST) and.push(ended);
    if (query.search) {
      and.push({
        OR: [
          { title: { contains: query.search, mode: "insensitive" } },
          { summary: { contains: query.search, mode: "insensitive" } },
          { tags: { has: query.search } },
        ],
      });
    }
    if (query.kind)
      and.push({ eventProfile: { is: { eventKind: query.kind } } });
    if (query.format)
      and.push({ eventProfile: { is: { format: query.format } } });

    const where: Prisma.ArticleWhereInput = {
      type: "EVENT",
      deletedAt: null,
      status: PostStatus.PUBLISHED,
      visibility: "PUBLIC",
      ...(query.authorId ? { authorId: query.authorId } : {}),
      AND: and,
    };
    const orderBy: Prisma.ArticleOrderByWithRelationInput[] =
      when === EventTimeframe.UPCOMING
        ? [{ eventDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }]
        : [
            { eventDate: { sort: "desc", nulls: "last" } },
            { createdAt: "desc" },
          ];

    const [items, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        include: { eventProfile: true },
        orderBy,
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.article.count({ where }),
    ]);

    const confirmed = items.length
      ? await this.prisma.eventRegistration.groupBy({
          by: ["articleId"],
          where: {
            articleId: { in: items.map((a) => a.id) },
            status: "CONFIRMED",
          },
          _count: { _all: true },
        })
      : [];
    const counts = new Map(confirmed.map((r) => [r.articleId, r._count._all]));

    const data = items.map((a) => {
      const p = a.eventProfile;
      const going = counts.get(a.id) ?? 0;
      return {
        id: a.id,
        slug: a.slug,
        title: a.title,
        summary: a.summary,
        coverImageKey: a.coverImageKey,
        tags: a.tags,
        status: this.eventStatus(a, p),
        cancelled: !!p?.cancelledAt,
        startAt: a.eventDate,
        endAt: this.eventEnd(a, p),
        timezone: p?.timezone ?? null,
        kind: p?.eventKind ?? null,
        format: p?.format ?? null,
        icon: p?.icon ?? null,
        venueType: a.venueType,
        venue: a.venue,
        platform: p?.platform ?? null,
        capacity: a.capacity ?? null,
        spotsLeft: a.capacity == null ? null : Math.max(0, a.capacity - going),
        attendeeCount: p?.showAttendeeCount === false ? null : going,
        authorId: a.authorId,
      };
    });

    return paginate(data, total, query);
  }

  // ─── Registration ─────────────────────────────────────────────────────────

  async register(
    articleId: string,
    userId: string,
    input: {
      tierId?: string;
      walletAddress?: string;
      inviteToken?: string;
      source?: "LINK";
    } = {},
  ) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, deletedAt: null },
      include: {
        eventProfile: true,
        ticketTiers: { orderBy: { sortOrder: "asc" } },
      },
    });
    if (!article) throw new NotFoundException("Article not found");
    if (article.type !== "EVENT") {
      throw new BadRequestException("This article is not an event");
    }

    const existing = await this.prisma.eventRegistration.findUnique({
      where: { articleId_userId: { articleId, userId } },
    });
    if (existing) {
      await this.prisma.eventRegistration.delete({
        where: { id: existing.id },
      });
      if (existing.status === "CONFIRMED" || existing.status === "PENDING") {
        await this.promoteWaitlist(articleId);
      }
      return { registered: false };
    }

    const profile = article.eventProfile;
    const now = new Date();
    if (article.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException("This event is not open for registration");
    }
    if (profile?.cancelledAt) {
      throw new BadRequestException("This event has been cancelled");
    }
    if (article.authorId === userId) {
      throw new BadRequestException(
        "Organisers cannot register for their own event",
      );
    }
    if (article.registrationDeadline && article.registrationDeadline < now) {
      throw new BadRequestException("Registration has closed");
    }
    const end = this.eventEnd(article, profile);
    if (end && end < now) throw new BadRequestException("This event has ended");

    // Invite token (personal link) or the public registration link.
    let invite: { id: string } | null = null;
    let source = "DIRECT";
    if (input.inviteToken) {
      invite = await this.prisma.eventInvite.findFirst({
        where: { token: input.inviteToken, articleId },
        select: { id: true },
      });
      if (!invite)
        throw new BadRequestException("This invite link is not valid");
      source = "INVITE";
    } else if (input.source === "LINK") {
      if (profile && !profile.inviteLinkEnabled) {
        throw new BadRequestException(
          "This registration link has been disabled",
        );
      }
      if (profile?.inviteLinkExpiresAt && profile.inviteLinkExpiresAt < now) {
        throw new BadRequestException("This registration link has expired");
      }
      source = "LINK";
    }

    // Wallet: explicit address, else the user's primary connected wallet.
    let wallet = input.walletAddress?.trim() || undefined;
    if (!wallet && profile?.requireWallet) {
      const primary = await this.prisma.walletConnection.findFirst({
        where: { userId },
        orderBy: [{ isPrimary: "desc" }, { connectedAt: "desc" }],
        select: { walletAddress: true },
      });
      wallet = primary?.walletAddress;
    }
    if (profile?.requireWallet && !wallet) {
      throw new BadRequestException(
        "Connect a wallet to register for this event",
      );
    }

    let tier: EventTicketTier | undefined;
    if (article.ticketTiers.length) {
      tier = input.tierId
        ? article.ticketTiers.find((t) => t.id === input.tierId)
        : article.ticketTiers.length === 1
          ? article.ticketTiers[0]
          : undefined;
      if (!tier) throw new BadRequestException("Choose a ticket type");
      if (tier.type !== "FREE") {
        throw new BadRequestException(
          "Paid and token/NFT-gated tickets are not available for registration yet",
        );
      }
    }

    const registration = await this.prisma.$transaction(async (tx) => {
      // Serialise registrations per event so capacity can't be overshot.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${articleId}))`;

      if (tier?.quantity) {
        const sold = await tx.eventRegistration.count({
          where: {
            articleId,
            tierId: tier.id,
            status: { in: ["CONFIRMED", "PENDING"] },
          },
        });
        if (sold >= tier.quantity) {
          throw new BadRequestException("This ticket type is sold out");
        }
      }

      if (source === "LINK" && profile?.inviteLinkMaxUses) {
        const used = await tx.eventRegistration.count({
          where: { articleId, source: "LINK" },
        });
        if (used >= profile.inviteLinkMaxUses) {
          throw new BadRequestException(
            "This registration link has reached its maximum uses",
          );
        }
      }

      let status: EventRegistrationStatus = profile?.requireApproval
        ? "PENDING"
        : "CONFIRMED";

      if (article.capacity) {
        const taken = await tx.eventRegistration.count({
          where: { articleId, status: { in: ["CONFIRMED", "PENDING"] } },
        });
        if (taken >= article.capacity) {
          if (!profile?.enableWaitlist) {
            throw new BadRequestException("This event is full");
          }
          if (profile.waitlistLimit) {
            const waiting = await tx.eventRegistration.count({
              where: { articleId, status: "WAITLISTED" },
            });
            if (waiting >= profile.waitlistLimit) {
              throw new BadRequestException(
                "This event and its waitlist are full",
              );
            }
          }
          status = "WAITLISTED";
        }
      }

      return tx.eventRegistration.create({
        data: {
          articleId,
          userId,
          status,
          tierId: tier?.id,
          walletAddress: wallet,
        },
      });
    });

    if (
      registration.status === "CONFIRMED" &&
      profile?.sendRegistrationConfirmation
    ) {
      this.notifications
        .notify(
          userId,
          "EVENT_REGISTRATION_CONFIRMED",
          "You're registered",
          `You're registered for "${article.title}"`,
          { articleId, link: `/articles/${article.slug}` },
        )
        .catch(() => {});
    }
    this.notifications
      .notify(
        article.authorId,
        "NEW_EVENT_REGISTRATION",
        "New event registration",
        `Someone registered for "${article.title}"`,
        { articleId, registrationId: registration.id },
      )
      .catch(() => {});

    return { registered: true, status: registration.status };
  }

  /** Moves waitlisted people into freed-up spots, oldest first. */
  async promoteWaitlist(articleId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: { eventProfile: true },
    });
    if (!article?.capacity) return;

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${articleId}))`;
      const taken = await tx.eventRegistration.count({
        where: { articleId, status: { in: ["CONFIRMED", "PENDING"] } },
      });
      const free = article.capacity! - taken;
      if (free <= 0) return;

      const next = await tx.eventRegistration.findMany({
        where: { articleId, status: "WAITLISTED" },
        orderBy: { createdAt: "asc" },
        take: free,
      });
      const status: EventRegistrationStatus = article.eventProfile
        ?.requireApproval
        ? "PENDING"
        : "CONFIRMED";
      for (const r of next) {
        await tx.eventRegistration.update({
          where: { id: r.id },
          data: { status },
        });
        this.notifications
          .notify(
            r.userId,
            "EVENT_WAITLIST_PROMOTED",
            "A spot opened up",
            `A spot opened up for "${article.title}"`,
            { articleId, link: `/articles/${article.slug}` },
          )
          .catch(() => {});
      }
    });
  }

  // ─── Background jobs ──────────────────────────────────────────────────────

  /** Reminds confirmed attendees about 24 hours before the event starts. */
  @Cron(CronExpression.EVERY_10_MINUTES, { name: "event-reminders" })
  async sendReminders() {
    const now = new Date();
    const horizon = new Date(now.getTime() + 24 * 3_600_000);
    const events = await this.prisma.article.findMany({
      where: {
        type: "EVENT",
        status: PostStatus.PUBLISHED,
        deletedAt: null,
        eventDate: { gt: now, lte: horizon },
        eventProfile: {
          is: {
            sendReminder24h: true,
            reminderSentAt: null,
            cancelledAt: null,
          },
        },
      },
      select: { id: true, title: true, slug: true },
    });

    for (const ev of events) {
      const { count } = await this.prisma.eventProfile.updateMany({
        where: { articleId: ev.id, reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (!count) continue; // another instance already handled it

      const regs = await this.prisma.eventRegistration.findMany({
        where: { articleId: ev.id, status: "CONFIRMED" },
        select: { userId: true },
      });
      for (const r of regs) {
        this.notifications
          .notify(
            r.userId,
            "EVENT_REMINDER",
            "Event starts soon",
            `"${ev.title}" starts within 24 hours`,
            { articleId: ev.id, link: `/articles/${ev.slug}` },
          )
          .catch(() => {});
      }
    }
  }

  /** Tells the organiser when their event is about to start (15 minutes before). */
  @Cron(CronExpression.EVERY_MINUTE, { name: "event-going-live" })
  async notifyGoingLive() {
    const now = new Date();
    const soon = new Date(now.getTime() + 15 * 60_000);
    const events = await this.prisma.article.findMany({
      where: {
        type: "EVENT",
        status: PostStatus.PUBLISHED,
        deletedAt: null,
        eventDate: { gt: now, lte: soon },
        eventProfile: { is: { cancelledAt: null, goingLiveNotifiedAt: null } },
      },
      select: { id: true, title: true, slug: true, authorId: true },
      take: 100,
    });
    for (const ev of events) {
      const { count } = await this.prisma.eventProfile.updateMany({
        where: { articleId: ev.id, goingLiveNotifiedAt: null },
        data: { goingLiveNotifiedAt: now },
      });
      if (!count) continue;
      this.notifications
        .notify(
          ev.authorId,
          "EVENT_GOING_LIVE",
          "Your event starts soon",
          `"${ev.title}" starts in 15 minutes`,
          { articleId: ev.id, link: `/events/${ev.slug}` },
        )
        .catch(() => {});
    }
  }

  /** Follow-up reminder for email invitees who have not registered yet. */
  @Cron(CronExpression.EVERY_10_MINUTES, { name: "event-invite-reminders" })
  async sendInviteReminders() {
    const now = new Date();
    const horizon = new Date(now.getTime() + 24 * 3_600_000);
    const invites = await this.prisma.eventInvite.findMany({
      where: {
        remind: true,
        reminderSentAt: null,
        registeredAt: null,
        article: {
          status: PostStatus.PUBLISHED,
          deletedAt: null,
          eventDate: { gt: now, lte: horizon },
          eventProfile: { is: { cancelledAt: null } },
        },
      },
      include: { article: { select: { title: true, slug: true } } },
      take: 500,
    });
    for (const inv of invites) {
      const { count } = await this.prisma.eventInvite.updateMany({
        where: { id: inv.id, reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (!count) continue;
      if (inv.userId) {
        this.notifications
          .notify(
            inv.userId,
            "EVENT_INVITE_REMINDER",
            "Reminder: you're invited",
            `"${inv.article.title}" starts within 24 hours`,
            {
              articleId: inv.articleId,
              link: `/events/${inv.article.slug}/register?invite=${inv.token}`,
            },
          )
          .catch(() => {});
      } else if (inv.email) {
        const base = this.frontendUrl();
        await this.email
          .sendNotificationEmail(
            inv.email,
            "there",
            `Reminder: ${inv.article.title}`,
            `"${inv.article.title}" starts within 24 hours. Reserve your spot.`,
            `${base}/events/${inv.article.slug}/register?invite=${inv.token}`,
          )
          .catch(() => {});
      }
    }
  }

  frontendUrl() {
    return this.config
      .get<string>("FRONTEND_URL", "http://localhost:5173")
      .replace(/\/$/, "");
  }

  /** Throws unless the user organises the event (or is an admin). */
  async requireOrganiser(articleId: string, userId: string, role: string) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, type: "EVENT", deletedAt: null },
      include: {
        eventProfile: true,
        ticketTiers: { orderBy: { sortOrder: "asc" } },
      },
    });
    if (!article) throw new NotFoundException("Event not found");
    if (article.authorId !== userId && role !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }
    return article as ArticleWithEvent;
  }
}

export type { Prisma };
