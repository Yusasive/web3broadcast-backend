import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PostStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingService } from "../messaging/messaging.service";
import { EmailService } from "../email/email.service";
import { EventsService } from "../events/events.service";
import { ProjectOwnerEventsService } from "./project-owner-events.service";
import {
  AttendeesQueryDto,
  EmailAttendeesDto,
} from "./dto/project-owner-attendees.dto";

const ACTIVE = ["CONFIRMED", "PENDING"] as const;

export const QUICK_TEMPLATES = [
  "Your event starts tomorrow — see you there!",
  "Thank you for attending our event!",
  "Your waitlist spot is now available — confirm your spot.",
  "The event replay recording is now live.",
];

@Injectable()
export class ProjectOwnerAttendeesService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private messaging: MessagingService,
    private email: EmailService,
    private events: EventsService,
    private eventsOwner: ProjectOwnerEventsService,
  ) {}

  // ─── helpers ──────────────────────────────────────────────────────────────

  /** Display status: a confirmed registration that has checked in is "CHECKED_IN". */
  private displayStatus(r: { status: string; checkedInAt: Date | null }) {
    return r.status === "CONFIRMED" && r.checkedInAt ? "CHECKED_IN" : r.status;
  }

  private label(s: string) {
    return (
      {
        CHECKED_IN: "Checked In",
        CONFIRMED: "Confirmed",
        PENDING: "Pending",
        WAITLISTED: "Waitlisted",
        CANCELLED: "Cancelled",
      } as Record<string, string>
    )[s];
  }

  private userSelect = {
    id: true,
    email: true,
    profile: {
      select: {
        firstName: true,
        lastName: true,
        displayName: true,
        username: true,
        avatarKey: true,
        location: true,
        country: true,
      },
    },
  } as const;

  private row(r: any) {
    const pr = r.user?.profile;
    const status = this.displayStatus(r);
    const p = r.article?.eventProfile;
    return {
      registrationId: r.id,
      status,
      statusLabel: this.label(status),
      checkedIn: !!r.checkedInAt,
      checkedInAt: r.checkedInAt,
      registeredAt: r.createdAt,
      ticketTier: r.tier?.name ?? null,
      ticketCode: r.ticketCode,
      walletAddress: r.walletAddress,
      location: pr?.location ?? pr?.country ?? null,
      user: {
        id: r.user?.id,
        name:
          pr?.displayName ||
          `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
          pr?.username ||
          null,
        username: pr?.username ?? null,
        email: r.user?.email ?? null,
        avatarKey: pr?.avatarKey ?? null,
      },
      event: r.article
        ? {
            id: r.article.id,
            title: r.article.title,
            icon: p?.icon ?? null,
            eventKind: p?.eventKind ?? null,
            startAt: r.article.eventDate,
          }
        : null,
    };
  }

  private include = {
    user: { select: this.userSelect },
    tier: { select: { name: true } },
    article: {
      select: {
        id: true,
        title: true,
        eventDate: true,
        eventProfile: { select: { icon: true, eventKind: true } },
      },
    },
  } satisfies Prisma.EventRegistrationInclude;

  private where(userId: string, q: Partial<AttendeesQueryDto>) {
    const articleWhere: Prisma.ArticleWhereInput = {
      authorId: userId,
      type: "EVENT",
      deletedAt: null,
    };
    if (q.eventId) articleWhere.id = q.eventId;
    if (q.type) articleWhere.eventProfile = { is: { eventKind: q.type } };
    if (q.month) {
      const [y, m] = q.month.split("-").map(Number);
      articleWhere.eventDate = {
        gte: new Date(Date.UTC(y, m - 1, 1)),
        lt: new Date(Date.UTC(y, m, 1)),
      };
    }

    const where: Prisma.EventRegistrationWhereInput = { article: articleWhere };
    switch (q.status) {
      case "confirmed":
        where.status = "CONFIRMED";
        where.checkedInAt = null;
        break;
      case "checked_in":
        where.status = "CONFIRMED";
        where.checkedInAt = { not: null };
        break;
      case "pending":
        where.status = "PENDING";
        break;
      case "waitlisted":
        where.status = "WAITLISTED";
        break;
      case "cancelled":
        where.status = "CANCELLED";
        break;
      default:
        where.status = { not: "CANCELLED" };
    }
    if (q.search?.trim()) {
      const s = q.search.trim();
      where.OR = [
        { walletAddress: { contains: s, mode: "insensitive" } },
        { user: { email: { contains: s, mode: "insensitive" } } },
        {
          user: {
            profile: {
              OR: [
                { firstName: { contains: s, mode: "insensitive" } },
                { lastName: { contains: s, mode: "insensitive" } },
                { username: { contains: s, mode: "insensitive" } },
                { displayName: { contains: s, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }
    return where;
  }

  /** Loads registrations and verifies every one belongs to the organiser's events. */
  private async ownedRegistrations(
    ids: string[],
    userId: string,
    role: string,
  ) {
    const regs = await this.prisma.eventRegistration.findMany({
      where: { id: { in: ids } },
      include: {
        article: {
          select: {
            id: true,
            authorId: true,
            title: true,
            slug: true,
            status: true,
            capacity: true,
            eventProfile: true,
          },
        },
      },
    });
    if (regs.length !== new Set(ids).size) {
      throw new NotFoundException("One or more registrations were not found");
    }
    if (role !== "ADMIN" && regs.some((r) => r.article.authorId !== userId)) {
      throw new ForbiddenException("Insufficient permissions");
    }
    return regs;
  }

  // ─── Attendees page ───────────────────────────────────────────────────────

  async overview(userId: string, q: AttendeesQueryDto) {
    const { page = 1, limit = 25 } = q;
    const where = this.where(userId, q);

    // Strip + stats ignore the status filter so the numbers stay stable.
    const base = this.where(userId, { ...q, status: undefined });
    const [items, total, header, strip, grouped, checkedIn] = await Promise.all(
      [
        this.prisma.eventRegistration.findMany({
          where,
          include: this.include,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.eventRegistration.count({ where }),
        this.eventsOwner.monthHeader(userId, q.month),
        this.eventStrip(userId),
        this.prisma.eventRegistration.groupBy({
          by: ["status"],
          where: { ...base, status: { not: "CANCELLED" } },
          _count: { _all: true },
        }),
        this.prisma.eventRegistration.count({
          where: { ...base, status: "CONFIRMED", checkedInAt: { not: null } },
        }),
      ],
    );

    const by = { CONFIRMED: 0, PENDING: 0, WAITLISTED: 0 } as Record<
      string,
      number
    >;
    for (const g of grouped) by[g.status] = g._count._all;

    return {
      header,
      strip,
      stats: {
        totalRegistered: by.CONFIRMED + by.PENDING + by.WAITLISTED,
        confirmed: by.CONFIRMED,
        pending: by.PENDING,
        waitlisted: by.WAITLISTED,
        checkedIn,
      },
      data: items.map((r) => this.row(r)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** "All events" tile plus one tile per event (live first, then upcoming, then recent). */
  private async eventStrip(userId: string) {
    const events = await this.prisma.article.findMany({
      where: {
        authorId: userId,
        type: "EVENT",
        deletedAt: null,
        status: { in: [PostStatus.PUBLISHED, PostStatus.SCHEDULED] },
      },
      include: { eventProfile: true },
    });
    const counts = await this.prisma.eventRegistration.groupBy({
      by: ["articleId"],
      where: {
        articleId: { in: events.map((e) => e.id) },
        status: "CONFIRMED",
      },
      _count: { _all: true },
    });
    const confirmed = new Map(counts.map((c) => [c.articleId, c._count._all]));

    const rank = {
      LIVE: 0,
      UPCOMING: 1,
      SCHEDULED: 1,
      PAST: 2,
      CANCELLED: 3,
      DRAFT: 4,
    } as Record<string, number>;
    const tiles = events
      .map((e) => ({ e, status: this.events.eventStatus(e, e.eventProfile) }))
      .sort(
        (a, b) =>
          rank[a.status] - rank[b.status] ||
          (a.e.eventDate?.getTime() ?? 0) - (b.e.eventDate?.getTime() ?? 0),
      )
      .slice(0, 8)
      .map(({ e, status }) => {
        const c = confirmed.get(e.id) ?? 0;
        return {
          id: e.id,
          title: e.title,
          icon: e.eventProfile?.icon ?? null,
          status,
          startAt: e.eventDate,
          attending: c,
          capacity: e.capacity,
          fillPct: e.capacity
            ? Math.min(100, Math.round((c / e.capacity) * 100))
            : null,
        };
      });

    const total = [...confirmed.values()].reduce((n, v) => n + v, 0);
    return {
      all: { events: events.length, totalAttendees: total },
      events: tiles,
    };
  }

  // ─── Row drawer ───────────────────────────────────────────────────────────

  async detail(registrationId: string, userId: string, role: string) {
    const [reg] = await this.ownedRegistrations([registrationId], userId, role);
    const full = await this.prisma.eventRegistration.findUniqueOrThrow({
      where: { id: registrationId },
      include: this.include,
    });
    const history = await this.prisma.eventRegistration.findMany({
      where: {
        userId: full.userId,
        article: {
          authorId: reg.article.authorId,
          type: "EVENT",
          deletedAt: null,
        },
      },
      include: this.include,
      orderBy: { article: { eventDate: "asc" } },
    });
    const now = new Date();
    return {
      ...this.row(full),
      overview: {
        fullName: this.row(full).user.name,
        handle: full.user.profile?.username
          ? `@${full.user.profile.username}`
          : null,
        email: full.user.email,
        event: this.row(full).event,
        ticketType: full.tier?.name ?? null,
        status: this.label(this.displayStatus(full)),
        registeredOn: full.createdAt,
        location: this.row(full).location,
        checkInStatus: full.checkedInAt ? "Checked in" : "Not yet checked in",
        checkedInAt: full.checkedInAt,
      },
      eventHistory: history.map((h) => ({
        registrationId: h.id,
        event: this.row(h).event,
        status: h.checkedInAt
          ? "ATTENDED"
          : h.article.eventDate &&
              h.article.eventDate < now &&
              h.status === "CONFIRMED"
            ? "NO_SHOW"
            : h.status,
        registeredAt: h.createdAt,
      })),
      quickTemplates: QUICK_TEMPLATES,
    };
  }

  async ticket(registrationId: string, userId: string, role: string) {
    await this.ownedRegistrations([registrationId], userId, role);
    const r = await this.prisma.eventRegistration.findUniqueOrThrow({
      where: { id: registrationId },
      include: {
        ...this.include,
        tier: true,
        article: { include: { eventProfile: true } },
      },
    });
    const p = r.article.eventProfile;
    return {
      ticketCode: r.ticketCode,
      attendee: this.row(r).user,
      tier: r.tier ? { name: r.tier.name, type: r.tier.type } : null,
      status: this.label(this.displayStatus(r)),
      event: {
        id: r.article.id,
        title: r.article.title,
        startAt: r.article.eventDate,
        endAt: this.events.eventEnd(r.article, p),
        timezone: p?.timezone ?? null,
        location: p?.platform ?? r.article.venue ?? null,
      },
    };
  }

  // ─── Check-in ─────────────────────────────────────────────────────────────

  private assertCheckInOpen(a: {
    status: PostStatus;
    eventProfile: { cancelledAt: Date | null } | null;
  }) {
    if (a.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException(
        "Check-in is only available for published events",
      );
    }
    if (a.eventProfile?.cancelledAt) {
      throw new BadRequestException("This event was cancelled");
    }
  }

  async checkIn(ids: string[], userId: string, role: string, undo = false) {
    const regs = await this.ownedRegistrations(ids, userId, role);
    for (const r of regs) this.assertCheckInOpen(r.article);
    if (!undo) {
      const notConfirmed = regs.filter((r) => r.status !== "CONFIRMED");
      if (notConfirmed.length) {
        throw new BadRequestException(
          "Only confirmed registrations can be checked in",
        );
      }
    }
    const { count } = await this.prisma.eventRegistration.updateMany({
      where: { id: { in: ids } },
      data: { checkedInAt: undo ? null : new Date() },
    });
    return { updated: count, checkedIn: !undo };
  }

  async scan(
    eventId: string,
    ticketCode: string,
    userId: string,
    role: string,
  ) {
    await this.events.requireOrganiser(eventId, userId, role);
    const reg = await this.prisma.eventRegistration.findFirst({
      where: {
        articleId: eventId,
        ticketCode: ticketCode.trim().toUpperCase(),
      },
      include: {
        ...this.include,
        article: {
          select: {
            id: true,
            title: true,
            eventDate: true,
            status: true,
            eventProfile: true,
          },
        },
      },
    });
    if (!reg) throw new NotFoundException("Ticket not found for this event");
    this.assertCheckInOpen(reg.article);
    if (reg.status !== "CONFIRMED") {
      throw new BadRequestException(
        `Ticket is ${reg.status.toLowerCase()}, not confirmed`,
      );
    }
    const already = !!reg.checkedInAt;
    if (!already) {
      await this.prisma.eventRegistration.update({
        where: { id: reg.id },
        data: { checkedInAt: new Date() },
      });
    }
    return { alreadyCheckedIn: already, attendee: this.row(reg) };
  }

  // ─── Status changes ───────────────────────────────────────────────────────

  async setStatus(
    ids: string[],
    userId: string,
    role: string,
    status: "CONFIRMED" | "PENDING" | "WAITLISTED" | "CANCELLED",
  ) {
    const regs = await this.ownedRegistrations(ids, userId, role);

    // Confirming/pending must fit within each event's capacity.
    if (status === "CONFIRMED" || status === "PENDING") {
      const byEvent = new Map<string, typeof regs>();
      for (const r of regs)
        byEvent.set(r.articleId, [...(byEvent.get(r.articleId) ?? []), r]);
      for (const [articleId, group] of byEvent) {
        const cap = group[0].article.capacity;
        if (!cap) continue;
        const taken = await this.prisma.eventRegistration.count({
          where: { articleId, status: { in: [...ACTIVE] } },
        });
        const adding = group.filter(
          (r) => !ACTIVE.includes(r.status as any),
        ).length;
        if (taken + adding > cap) {
          throw new BadRequestException(
            `Not enough room in "${group[0].article.title}" (capacity ${cap})`,
          );
        }
      }
    }

    await this.prisma.eventRegistration.updateMany({
      where: { id: { in: ids } },
      data: {
        status,
        ...(status !== "CONFIRMED" && { checkedInAt: null }),
      },
    });

    for (const r of regs.filter((r) => r.status !== status)) {
      this.notifications
        .notify(
          r.userId,
          status === "CONFIRMED"
            ? "EVENT_REGISTRATION_CONFIRMED"
            : status === "CANCELLED"
              ? "EVENT_REGISTRATION_CANCELLED"
              : "EVENT_REGISTRATION_UPDATED",
          status === "CONFIRMED"
            ? "Your registration is confirmed"
            : status === "CANCELLED"
              ? "Your registration was cancelled"
              : `You are now ${status.toLowerCase()}`,
          `"${r.article.title}"`,
          { articleId: r.articleId, link: `/articles/${r.article.slug}` },
        )
        .catch(() => {});
    }

    // Freed spots go to the waitlist.
    if (status === "CANCELLED" || status === "WAITLISTED") {
      for (const articleId of new Set(regs.map((r) => r.articleId))) {
        await this.events.promoteWaitlist(articleId);
      }
    }
    return { updated: regs.length, status };
  }

  // ─── Email, message, notes, invites, export ───────────────────────────────

  async emailAll(userId: string, dto: EmailAttendeesDto) {
    const where: Prisma.EventRegistrationWhereInput = dto.registrationIds
      ?.length
      ? {
          id: { in: dto.registrationIds },
          article: { authorId: userId, type: "EVENT", deletedAt: null },
        }
      : this.where(userId, {
          eventId: dto.eventId,
          status: dto.status ?? "confirmed",
        });

    const regs = await this.prisma.eventRegistration.findMany({
      where,
      include: {
        user: { select: this.userSelect },
        article: { select: { slug: true } },
      },
      take: 500,
    });
    if (!regs.length) throw new BadRequestException("No recipients found");

    // Deduplicate by address; the email service queues each send.
    const seen = new Set<string>();
    let sent = 0;
    for (const r of regs) {
      const to = r.user.email;
      if (!to || seen.has(to)) continue;
      seen.add(to);
      const name =
        r.user.profile?.displayName || r.user.profile?.firstName || "there";
      await this.email
        .sendNotificationEmail(
          to,
          name,
          dto.subject,
          dto.message,
          `/articles/${r.article.slug}`,
        )
        .catch(() => {});
      sent++;
    }
    return { queued: sent };
  }

  async message(
    registrationId: string,
    userId: string,
    role: string,
    message: string,
  ) {
    const [reg] = await this.ownedRegistrations([registrationId], userId, role);
    const subject = `Event: ${reg.article.title}`.slice(0, 120);
    let conv = await this.prisma.conversation.findFirst({
      where: {
        subject,
        AND: [
          { participants: { some: { userId: reg.article.authorId } } },
          { participants: { some: { userId: reg.userId } } },
        ],
      },
      select: { id: true },
    });
    if (!conv) {
      conv = await this.prisma.conversation.create({
        data: {
          subject,
          category: "EVENT",
          participants: {
            createMany: {
              data: [{ userId: reg.article.authorId }, { userId: reg.userId }],
            },
          },
        },
        select: { id: true },
      });
    }
    await this.messaging.sendMessage(conv.id, userId, message);
    return { sent: true, conversationId: conv.id };
  }

  async notes(registrationId: string, userId: string, role: string) {
    const [reg] = await this.ownedRegistrations([registrationId], userId, role);
    const notes = await this.prisma.attendeeNote.findMany({
      where: { organiserId: reg.article.authorId, userId: reg.userId },
      orderBy: { createdAt: "desc" },
      include: {
        organiser: {
          select: {
            profile: { select: { displayName: true, firstName: true } },
          },
        },
      },
    });
    return notes.map((n) => ({
      id: n.id,
      body: n.body,
      createdAt: n.createdAt,
      author:
        n.organiser.profile?.displayName ||
        n.organiser.profile?.firstName ||
        null,
    }));
  }

  async addNote(
    registrationId: string,
    userId: string,
    role: string,
    body: string,
  ) {
    const [reg] = await this.ownedRegistrations([registrationId], userId, role);
    const note = await this.prisma.attendeeNote.create({
      data: { organiserId: reg.article.authorId, userId: reg.userId, body },
    });
    return { id: note.id, body: note.body, createdAt: note.createdAt };
  }

  async exportCsv(userId: string, q: AttendeesQueryDto) {
    const items = await this.prisma.eventRegistration.findMany({
      where: this.where(userId, q),
      include: this.include,
      orderBy: { createdAt: "desc" },
      take: 20000,
    });
    const header = [
      "Name",
      "Username",
      "Email",
      "Event",
      "Ticket",
      "Status",
      "Registered",
      "Location",
      "Wallet",
      "Checked in",
    ];
    const rows = items.map((r) => {
      const x = this.row(r);
      return [
        x.user.name ?? "",
        x.user.username ?? "",
        x.user.email ?? "",
        x.event?.title ?? "",
        x.ticketTier ?? "",
        x.statusLabel,
        r.createdAt.toISOString(),
        x.location ?? "",
        x.walletAddress ?? "",
        r.checkedInAt ? r.checkedInAt.toISOString() : "",
      ];
    });
    return [header, ...rows]
      .map((r) => r.map((c) => this.csvCell(c)).join(","))
      .join("\n");
  }

  private csvCell(value: string): string {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }
}
