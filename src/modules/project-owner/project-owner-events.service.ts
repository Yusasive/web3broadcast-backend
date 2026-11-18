import { BadRequestException, Injectable } from "@nestjs/common";
import {
  Article,
  EventProfile,
  EventTicketTier,
  PostStatus,
  Prisma,
  VenueType,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingService } from "../messaging/messaging.service";
import { EventsService, EventStatus } from "../events/events.service";
import { UpsertEventDto } from "../events/dto/event.dto";
import { generateUniqueSlug } from "../../common/utils";
import {
  CancelEventDto,
  EventAnnouncementDto,
  EventAttendeesQueryDto,
  MessageAttendeesDto,
  MyEventsQueryDto,
} from "./dto/project-owner-events.dto";

const ACTIVE = ["CONFIRMED", "PENDING"] as const;
const STATUS_LABEL = {
  CONFIRMED: "Confirmed",
  PENDING: "Pending",
  WAITLISTED: "Waitlisted",
  CANCELLED: "Cancelled",
} as const;

type FullEvent = Article & {
  eventProfile: EventProfile | null;
  ticketTiers: EventTicketTier[];
};

@Injectable()
export class ProjectOwnerEventsService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private notifications: NotificationsService,
    private messaging: MessagingService,
    private events: EventsService,
  ) {}

  private readonly include = {
    eventProfile: true,
    ticketTiers: { orderBy: { sortOrder: "asc" as const } },
  };

  // ─── helpers ──────────────────────────────────────────────────────────────

  private async counts(ids: string[]) {
    const map = new Map<
      string,
      { confirmed: number; pending: number; waitlisted: number }
    >();
    for (const id of ids)
      map.set(id, { confirmed: 0, pending: 0, waitlisted: 0 });
    if (!ids.length) return map;
    const rows = await this.prisma.eventRegistration.groupBy({
      by: ["articleId", "status"],
      where: { articleId: { in: ids } },
      _count: { _all: true },
    });
    for (const r of rows) {
      const c = map.get(r.articleId)!;
      if (r.status === "CONFIRMED") c.confirmed = r._count._all;
      else if (r.status === "PENDING") c.pending = r._count._all;
      else if (r.status === "WAITLISTED") c.waitlisted = r._count._all;
    }
    return map;
  }

  private card(
    e: FullEvent,
    c: { confirmed: number; pending: number; waitlisted: number },
    preview: any[] = [],
  ) {
    const p = e.eventProfile;
    return {
      id: e.id,
      slug: e.slug,
      title: e.title,
      description: e.summary,
      status: this.events.eventStatus(e, p),
      icon: p?.icon ?? null,
      coverImageKey: e.coverImageKey,
      eventKind: p?.eventKind ?? null,
      format: p?.format ?? null,
      tags: e.tags,
      startAt: e.eventDate,
      endAt: this.events.eventEnd(e, p),
      timezone: p?.timezone ?? null,
      location: p?.platform ?? e.venue ?? p?.venueAddress ?? null,
      attendingCount: c.confirmed,
      pendingCount: c.pending,
      waitlistCount: c.waitlisted,
      capacity: e.capacity,
      fillPct: e.capacity
        ? Math.min(100, Math.round((c.confirmed / e.capacity) * 100))
        : null,
      attendeePreview: preview,
    };
  }

  private async previews(ids: string[]) {
    const out = new Map<string, any[]>();
    await Promise.all(
      ids.map(async (id) => {
        const rows = await this.prisma.eventRegistration.findMany({
          where: { articleId: id, status: "CONFIRMED" },
          orderBy: { createdAt: "asc" },
          take: 4,
          include: {
            user: {
              select: {
                id: true,
                profile: {
                  select: {
                    firstName: true,
                    lastName: true,
                    displayName: true,
                    avatarKey: true,
                  },
                },
              },
            },
          },
        });
        out.set(
          id,
          rows.map((r) => this.attendee(r).user),
        );
      }),
    );
    return out;
  }

  private attendee(r: any) {
    const pr = r.user?.profile;
    const name =
      pr?.displayName ||
      `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
      pr?.username ||
      null;
    return {
      registrationId: r.id,
      status: r.status,
      statusLabel: STATUS_LABEL[r.status as keyof typeof STATUS_LABEL],
      ticketTier: r.tier?.name ?? null,
      walletAddress: r.walletAddress,
      registeredAt: r.createdAt,
      user: {
        id: r.user?.id,
        name,
        username: pr?.username ?? null,
        headline: pr?.tagline ?? pr?.publisherTitle ?? null,
        avatarKey: pr?.avatarKey ?? null,
      },
    };
  }

  private userSelect = {
    id: true,
    profile: {
      select: {
        firstName: true,
        lastName: true,
        displayName: true,
        username: true,
        avatarKey: true,
        tagline: true,
        publisherTitle: true,
      },
    },
  } as const;

  /** Month header (upcoming, live, attendees, events) shared with the Attendees page. */
  async monthHeader(userId: string, month?: string) {
    const events = (await this.prisma.article.findMany({
      where: { authorId: userId, type: "EVENT", deletedAt: null },
      include: this.include,
    })) as FullEvent[];
    const counts = await this.counts(events.map((e) => e.id));
    const now = new Date();
    const [y, m] = month
      ? month.split("-").map(Number)
      : [now.getUTCFullYear(), now.getUTCMonth() + 1];
    const from = new Date(Date.UTC(y, m - 1, 1));
    const to = new Date(Date.UTC(y, m, 1));
    const inMonth = events
      .filter((e) => e.eventDate && e.eventDate >= from && e.eventDate < to)
      .map((e) => ({
        status: this.events.eventStatus(e, e.eventProfile),
        c: counts.get(e.id)!,
      }));
    return {
      month: `${y}-${String(m).padStart(2, "0")}`,
      upcoming: inMonth.filter(
        (r) => r.status === "UPCOMING" || r.status === "SCHEDULED",
      ).length,
      liveNow: inMonth.filter((r) => r.status === "LIVE").length,
      totalAttendees: inMonth.reduce((n, r) => n + r.c.confirmed, 0),
      events: inMonth.length,
    };
  }

  // ─── My Events page ───────────────────────────────────────────────────────

  async list(userId: string, q: MyEventsQueryDto) {
    const { search, status, type, month, page = 1, limit = 12 } = q;

    const events = (await this.prisma.article.findMany({
      where: { authorId: userId, type: "EVENT", deletedAt: null },
      include: this.include,
      orderBy: { createdAt: "desc" },
    })) as FullEvent[];
    const counts = await this.counts(events.map((e) => e.id));
    const rows = events.map((e) => ({
      e,
      status: this.events.eventStatus(e, e.eventProfile),
      c: counts.get(e.id)!,
    }));

    // Month for the header (defaults to the current month).
    const now = new Date();
    const [y, m] = month
      ? month.split("-").map(Number)
      : [now.getUTCFullYear(), now.getUTCMonth() + 1];
    const from = new Date(Date.UTC(y, m - 1, 1));
    const to = new Date(Date.UTC(y, m, 1));
    const inMonth = rows.filter(
      (r) => r.e.eventDate && r.e.eventDate >= from && r.e.eventDate < to,
    );
    const in30 = new Date(now.getTime() + 30 * 86_400_000);

    const header = {
      month: `${y}-${String(m).padStart(2, "0")}`,
      upcoming: inMonth.filter(
        (r) => r.status === "UPCOMING" || r.status === "SCHEDULED",
      ).length,
      liveNow: inMonth.filter((r) => r.status === "LIVE").length,
      totalAttendees: inMonth.reduce((n, r) => n + r.c.confirmed, 0),
      events: inMonth.length,
    };
    const tiles = {
      allEvents: inMonth.length,
      liveNow: rows.filter((r) => r.status === "LIVE").length,
      upcoming: rows.filter(
        (r) =>
          (r.status === "UPCOMING" || r.status === "SCHEDULED") &&
          r.e.eventDate &&
          r.e.eventDate <= in30,
      ).length,
      past: inMonth.filter((r) => r.status === "PAST").length,
      drafts: rows.filter((r) => r.status === "DRAFT").length,
    };

    let filtered = rows;
    if (month) filtered = inMonth;
    if (status && status !== "all") {
      filtered = filtered.filter((r) =>
        status === "upcoming"
          ? r.status === "UPCOMING" || r.status === "SCHEDULED"
          : r.status === status.toUpperCase(),
      );
    }
    if (type)
      filtered = filtered.filter((r) => r.e.eventProfile?.eventKind === type);
    if (search?.trim()) {
      const s = search.trim().toLowerCase();
      filtered = filtered.filter(
        ({ e }) =>
          e.title.toLowerCase().includes(s) ||
          e.tags.some((t) => t.toLowerCase().includes(s)) ||
          (e.venue ?? "").toLowerCase().includes(s) ||
          (e.eventProfile?.platform ?? "").toLowerCase().includes(s),
      );
    }
    // Soonest first; undated drafts last.
    filtered = [...filtered].sort(
      (a, b) =>
        (a.e.eventDate?.getTime() ?? Infinity) -
        (b.e.eventDate?.getTime() ?? Infinity),
    );

    const total = filtered.length;
    const pageRows = filtered.slice((page - 1) * limit, page * limit);
    const previews = await this.previews(pageRows.map((r) => r.e.id));

    return {
      header,
      tiles,
      data: pageRows.map(({ e, c }) => this.card(e, c, previews.get(e.id))),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Details drawer ───────────────────────────────────────────────────────

  async details(id: string, userId: string, role: string) {
    const e = await this.events.requireOrganiser(id, userId, role);
    const c = (await this.counts([id])).get(id)!;
    const p = e.eventProfile;
    const analytics = await this.analyticsFor(e, c);
    return {
      ...this.card(e, c),
      overview: {
        about: e.content || e.summary,
        date: e.eventDate,
        startAt: e.eventDate,
        endAt: this.events.eventEnd(e, p),
        timezone: p?.timezone ?? null,
        location: p?.platform ?? e.venue ?? null,
        venueAddress: p?.venueAddress ?? null,
        streamUrl: p?.streamUrl ?? null,
        registrationUrl: p?.registrationUrl ?? null,
        capacity: e.capacity,
        attending: c.confirmed,
        type: p?.eventKind ?? null,
        format: p?.format ?? null,
        status: this.events.eventStatus(e, p),
        tags: e.tags,
        perks: p?.perks ?? [],
      },
      schedule: p?.agenda ?? [],
      speakers: p?.speakers ?? [],
      analytics,
      notes: p?.internalNotes ?? "",
      tickets: {
        enableWaitlist: p?.enableWaitlist ?? false,
        waitlistLimit: p?.waitlistLimit ?? null,
        requireApproval: p?.requireApproval ?? false,
        minAge: p?.minAge ?? null,
        tiers: e.ticketTiers,
      },
      settings: {
        isPublic: p?.isPublic ?? true,
        showAttendeeCount: p?.showAttendeeCount ?? true,
        enableDirectMessaging: p?.enableDirectMessaging ?? true,
        sendRegistrationConfirmation: p?.sendRegistrationConfirmation ?? true,
        sendReminder24h: p?.sendReminder24h ?? true,
        recordAndShareReplay: p?.recordAndShareReplay ?? false,
        requireWallet: p?.requireWallet ?? false,
      },
      cancelledAt: p?.cancelledAt ?? null,
      cancelReason: p?.cancelReason ?? null,
    };
  }

  private async analyticsFor(
    e: Article,
    c: { confirmed: number; pending: number; waitlisted: number },
  ) {
    const [shares, checkedIn] = await Promise.all([
      this.prisma.articleShare.count({ where: { articleId: e.id } }),
      this.prisma.eventRegistration.count({
        where: { articleId: e.id, checkedInAt: { not: null } },
      }),
    ]);
    const registrations = c.confirmed + c.pending;
    return {
      pageViews: e.viewCount,
      registrations,
      confirmed: c.confirmed,
      pending: c.pending,
      waitlisted: c.waitlisted,
      checkedIn,
      socialShares: shares,
      // Registrations as a share of page views.
      conversionRate: e.viewCount
        ? Math.min(100, Math.round((registrations / e.viewCount) * 100))
        : 0,
    };
  }

  async analytics(id: string, userId: string, role: string) {
    const e = await this.events.requireOrganiser(id, userId, role);
    return this.analyticsFor(e, (await this.counts([id])).get(id)!);
  }

  // ─── Attendees ────────────────────────────────────────────────────────────

  private attendeeWhere(id: string, q: EventAttendeesQueryDto) {
    const where: Prisma.EventRegistrationWhereInput = { articleId: id };
    if (q.status) where.status = q.status;
    if (q.search?.trim()) {
      const s = q.search.trim();
      where.OR = [
        { walletAddress: { contains: s, mode: "insensitive" } },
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

  async attendees(
    id: string,
    userId: string,
    role: string,
    q: EventAttendeesQueryDto,
  ) {
    await this.events.requireOrganiser(id, userId, role);
    const { page = 1, limit = 50 } = q;
    const where = this.attendeeWhere(id, q);
    const [items, total, c] = await Promise.all([
      this.prisma.eventRegistration.findMany({
        where,
        include: {
          user: { select: this.userSelect },
          tier: { select: { name: true } },
        },
        orderBy: { createdAt: "asc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.eventRegistration.count({ where }),
      this.counts([id]),
    ]);
    return {
      counts: c.get(id),
      data: items.map((r) => this.attendee(r)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async setAttendeeStatus(
    id: string,
    userId: string,
    role: string,
    registrationIds: string[],
    status: "CONFIRMED" | "CANCELLED",
  ) {
    const e = await this.events.requireOrganiser(id, userId, role);

    if (status === "CONFIRMED" && e.capacity) {
      const taken = await this.prisma.eventRegistration.count({
        where: { articleId: id, status: { in: [...ACTIVE] } },
      });
      const toConfirm = await this.prisma.eventRegistration.count({
        where: {
          articleId: id,
          id: { in: registrationIds },
          status: { notIn: [...ACTIVE] },
        },
      });
      if (taken + toConfirm > e.capacity) {
        throw new BadRequestException(
          "Confirming these would exceed the event capacity",
        );
      }
    }

    const targets = await this.prisma.eventRegistration.findMany({
      where: { articleId: id, id: { in: registrationIds } },
      select: { id: true, userId: true, status: true },
    });
    const { count } = await this.prisma.eventRegistration.updateMany({
      where: { articleId: id, id: { in: registrationIds } },
      data: { status },
    });

    for (const t of targets.filter((t) => t.status !== status)) {
      this.notifications
        .notify(
          t.userId,
          status === "CONFIRMED"
            ? "EVENT_REGISTRATION_CONFIRMED"
            : "EVENT_REGISTRATION_CANCELLED",
          status === "CONFIRMED"
            ? "Your registration is confirmed"
            : "Your registration was cancelled",
          `"${e.title}"`,
          { articleId: id, link: `/articles/${e.slug}` },
        )
        .catch(() => {});
    }
    if (status === "CANCELLED") await this.events.promoteWaitlist(id);
    return { updated: count, status };
  }

  async exportAttendeesCsv(
    id: string,
    userId: string,
    role: string,
    q: EventAttendeesQueryDto,
  ) {
    await this.events.requireOrganiser(id, userId, role);
    const items = await this.prisma.eventRegistration.findMany({
      where: this.attendeeWhere(id, q),
      include: {
        user: { select: { email: true, ...this.userSelect } },
        tier: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    const header = [
      "Name",
      "Username",
      "Email",
      "Status",
      "Ticket",
      "Wallet",
      "Registered",
    ];
    const rows = items.map((r) => {
      const a = this.attendee(r);
      return [
        a.user.name ?? "",
        a.user.username ?? "",
        (r.user as any).email ?? "",
        a.status,
        a.ticketTier ?? "",
        a.walletAddress ?? "",
        r.createdAt.toISOString(),
      ];
    });
    return [header, ...rows]
      .map((r) => r.map((c) => this.csvCell(c)).join(","))
      .join("\n");
  }

  /** Quotes cells and neutralises spreadsheet formula injection. */
  private csvCell(value: string): string {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }

  // ─── Notes, announcements, messages, cancel, duplicate ────────────────────

  async saveNotes(id: string, userId: string, role: string, notes: string) {
    await this.events.requireOrganiser(id, userId, role);
    await this.prisma.eventProfile.upsert({
      where: { articleId: id },
      update: { internalNotes: notes },
      create: { articleId: id, internalNotes: notes },
    });
    return { saved: true };
  }

  private async registrantIds(id: string, statuses: string[], ids?: string[]) {
    const rows = await this.prisma.eventRegistration.findMany({
      where: {
        articleId: id,
        status: { in: statuses as any },
        ...(ids?.length && { id: { in: ids } }),
      },
      select: { userId: true },
      take: 5000,
    });
    return rows.map((r) => r.userId);
  }

  async announce(
    id: string,
    userId: string,
    role: string,
    dto: EventAnnouncementDto,
  ) {
    const e = await this.events.requireOrganiser(id, userId, role);
    const users = await this.registrantIds(id, [
      "CONFIRMED",
      "PENDING",
      "WAITLISTED",
    ]);
    for (const uid of users) {
      this.notifications
        .notify(uid, "EVENT_ANNOUNCEMENT", `Update: ${e.title}`, dto.message, {
          articleId: id,
          link: `/articles/${e.slug}`,
        })
        .catch(() => {});
    }
    return { sent: users.length };
  }

  async message(
    id: string,
    userId: string,
    role: string,
    dto: MessageAttendeesDto,
  ) {
    const e = await this.events.requireOrganiser(id, userId, role);
    const users = await this.registrantIds(
      id,
      dto.registrationIds?.length ? [...ACTIVE, "WAITLISTED"] : ["CONFIRMED"],
      dto.registrationIds,
    );
    if (!users.length) throw new BadRequestException("No recipients found");
    const subject = `Event: ${e.title}`.slice(0, 120);

    let sent = 0;
    for (const uid of users.slice(0, 200)) {
      let conv = await this.prisma.conversation.findFirst({
        where: {
          subject,
          AND: [
            { participants: { some: { userId } } },
            { participants: { some: { userId: uid } } },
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
              createMany: { data: [{ userId }, { userId: uid }] },
            },
          },
          select: { id: true },
        });
      }
      await this.messaging.sendMessage(conv.id, userId, dto.message);
      sent++;
    }
    return { sent };
  }

  async cancel(id: string, userId: string, role: string, dto: CancelEventDto) {
    const e = await this.events.requireOrganiser(id, userId, role);
    if (e.eventProfile?.cancelledAt) {
      throw new BadRequestException("Event is already cancelled");
    }
    if (this.events.eventStatus(e, e.eventProfile) === "PAST") {
      throw new BadRequestException("Past events cannot be cancelled");
    }
    await this.prisma.eventProfile.upsert({
      where: { articleId: id },
      update: { cancelledAt: new Date(), cancelReason: dto.reason },
      create: {
        articleId: id,
        cancelledAt: new Date(),
        cancelReason: dto.reason,
      },
    });
    const users = await this.registrantIds(id, [
      "CONFIRMED",
      "PENDING",
      "WAITLISTED",
    ]);
    for (const uid of users) {
      this.notifications
        .notify(
          uid,
          "EVENT_CANCELLED",
          `Event cancelled: ${e.title}`,
          dto.reason ?? "The organiser cancelled this event.",
          { articleId: id, link: `/articles/${e.slug}` },
        )
        .catch(() => {});
    }
    await this.redis.delPattern("articles:*");
    return { status: "CANCELLED", notified: users.length };
  }

  async duplicate(id: string, userId: string, role: string) {
    const e = await this.events.requireOrganiser(id, userId, role);
    const p = e.eventProfile;
    const title = `${e.title} (Copy)`.slice(0, 100);
    const slug = await generateUniqueSlug(title, (s) =>
      this.prisma.article.findUnique({ where: { slug: s } }),
    );
    const copy = await this.prisma.article.create({
      data: {
        authorId: e.authorId,
        type: "EVENT",
        title,
        slug,
        summary: e.summary,
        content: e.content,
        excerpt: e.excerpt,
        coverImageKey: e.coverImageKey,
        tags: e.tags,
        visibility: e.visibility,
        status: PostStatus.DRAFT,
        venueType: e.venueType,
        venue: e.venue,
        capacity: e.capacity,
        eventProfile: p
          ? {
              create: {
                eventKind: p.eventKind,
                format: p.format,
                icon: p.icon,
                timezone: p.timezone,
                multiDay: p.multiDay,
                platform: p.platform,
                streamUrl: p.streamUrl,
                registrationUrl: p.registrationUrl,
                venueAddress: p.venueAddress,
                agenda: p.agenda ?? [],
                speakers: p.speakers ?? [],
                waitlistLimit: p.waitlistLimit,
                minAge: p.minAge,
                enableWaitlist: p.enableWaitlist,
                requireApproval: p.requireApproval,
                perks: p.perks,
                isPublic: p.isPublic,
                showAttendeeCount: p.showAttendeeCount,
                enableDirectMessaging: p.enableDirectMessaging,
                sendRegistrationConfirmation: p.sendRegistrationConfirmation,
                sendReminder24h: p.sendReminder24h,
                recordAndShareReplay: p.recordAndShareReplay,
                requireWallet: p.requireWallet,
              },
            }
          : undefined,
        ticketTiers: {
          create: e.ticketTiers.map((t, i) => ({
            type: t.type,
            name: t.name,
            description: t.description,
            quantity: t.quantity,
            price: t.price,
            currency: t.currency,
            gateContract: t.gateContract,
            sortOrder: i,
          })),
        },
      },
    });
    await this.redis.delPattern("articles:*");
    return { id: copy.id, slug: copy.slug, title: copy.title, status: "DRAFT" };
  }

  // ─── Create / update (wizard) ─────────────────────────────────────────────

  private venueTypeOf(format?: string | null): VenueType | undefined {
    if (!format) return undefined;
    return format === "VIRTUAL" || format === "TWITTER_SPACES"
      ? "ONLINE"
      : "OFFLINE";
  }

  /** The eight items on the pre-launch checklist. */
  private assertLaunchReady(d: {
    title?: string | null;
    description?: string | null;
    eventKind?: string | null;
    format?: string | null;
    startAt?: Date | null;
    platform?: string | null;
    venueAddress?: string | null;
    agenda?: unknown[] | null;
    speakers?: unknown[] | null;
  }) {
    const missing: string[] = [];
    if (!d.title) missing.push("event name");
    if (!d.description) missing.push("description");
    if (!d.eventKind) missing.push("event type");
    if (!d.format) missing.push("format");
    if (!d.startAt) missing.push("date & time");
    if (!d.platform && !d.venueAddress) missing.push("location / venue");
    if (!d.agenda?.length) missing.push("agenda items");
    if (!d.speakers?.length) missing.push("speakers");
    if (missing.length) {
      throw new BadRequestException(
        `Event is not ready to launch. Missing: ${missing.join(", ")}`,
      );
    }
  }

  private assertTiers(dto: UpsertEventDto) {
    if (!dto.ticketTiers?.length) return;
    for (const t of dto.ticketTiers) {
      if (t.type === "PAID" && !(t.price && t.price > 0)) {
        throw new BadRequestException(`Paid tier "${t.name}" needs a price`);
      }
    }
    if (dto.maxAttendees) {
      const sum = dto.ticketTiers.reduce((n, t) => n + (t.quantity ?? 0), 0);
      if (sum > dto.maxAttendees) {
        throw new BadRequestException("Ticket quantities exceed max attendees");
      }
    }
  }

  private assertDates(start?: Date, end?: Date) {
    if (start && end && end <= start) {
      throw new BadRequestException("End must be after the start");
    }
  }

  private profileData(d: UpsertEventDto) {
    return {
      eventKind: d.eventKind,
      format: d.format,
      icon: d.icon,
      endAt: d.endAt,
      timezone: d.timezone,
      multiDay: d.multiDay,
      platform: d.platform,
      streamUrl: d.streamUrl,
      registrationUrl: d.registrationUrl,
      venueAddress: d.venueAddress,
      agenda: d.agenda
        ? ([...d.agenda].sort((a, b) => a.time.localeCompare(b.time)) as any)
        : undefined,
      speakers: d.speakers as any,
      waitlistLimit: d.waitlistLimit,
      minAge: d.minAge,
      enableWaitlist: d.enableWaitlist,
      requireApproval: d.requireApproval,
      perks: d.perks,
      isPublic: d.isPublic,
      showAttendeeCount: d.showAttendeeCount,
      enableDirectMessaging: d.enableDirectMessaging,
      sendRegistrationConfirmation: d.sendRegistrationConfirmation,
      sendReminder24h: d.sendReminder24h,
      recordAndShareReplay: d.recordAndShareReplay,
      requireWallet: d.requireWallet,
    };
  }

  async create(userId: string, dto: UpsertEventDto) {
    const status = (dto.status as PostStatus) ?? PostStatus.DRAFT;
    this.assertDates(dto.startAt, dto.endAt);
    this.assertTiers(dto);
    if (status !== PostStatus.DRAFT) this.assertLaunchReady(dto);
    if (
      status === PostStatus.PUBLISHED &&
      dto.startAt &&
      dto.startAt < new Date()
    ) {
      // Allowed: launching an event that has already started is the owner's call.
    }

    const slug = await generateUniqueSlug(dto.title, (s) =>
      this.prisma.article.findUnique({ where: { slug: s } }),
    );
    const article = await this.prisma.article.create({
      data: {
        authorId: userId,
        type: "EVENT",
        title: dto.title,
        slug,
        summary: dto.description,
        excerpt: dto.description?.slice(0, 200),
        content: dto.description ?? "",
        coverImageKey: dto.coverImageKey,
        tags: dto.tags ?? [],
        visibility: dto.isPublic === false ? "UNLISTED" : "PUBLIC",
        status,
        publishedAt: status === PostStatus.PUBLISHED ? new Date() : null,
        scheduledAt:
          status === PostStatus.SCHEDULED
            ? (dto.scheduledAt ?? dto.startAt)
            : null,
        eventDate: dto.startAt,
        venueType: this.venueTypeOf(dto.format),
        venue: dto.platform ?? dto.venueAddress,
        capacity: dto.maxAttendees,
        eventProfile: { create: this.profileData(dto) as any },
        ticketTiers: dto.ticketTiers?.length
          ? {
              create: dto.ticketTiers.map((t, i) => ({
                ...t,
                sortOrder: i,
              })),
            }
          : undefined,
      },
      include: this.include,
    });
    await this.redis.delPattern("articles:list:*");
    return this.details(article.id, userId, "PROJECT_OWNER");
  }

  async update(
    id: string,
    userId: string,
    role: string,
    dto: Partial<UpsertEventDto>,
  ) {
    const e = await this.events.requireOrganiser(id, userId, role);
    const p = e.eventProfile;

    const startAt = dto.startAt ?? e.eventDate ?? undefined;
    this.assertDates(startAt, dto.endAt ?? p?.endAt ?? undefined);
    this.assertTiers({
      ...dto,
      maxAttendees: dto.maxAttendees ?? e.capacity ?? undefined,
    } as UpsertEventDto);

    const target = dto.status as PostStatus | undefined;
    const launching =
      target &&
      target !== e.status &&
      (target === PostStatus.PUBLISHED || target === PostStatus.SCHEDULED);
    if (launching) {
      this.assertLaunchReady({
        title: dto.title ?? e.title,
        description: dto.description ?? e.summary,
        eventKind: dto.eventKind ?? p?.eventKind,
        format: dto.format ?? p?.format,
        startAt,
        platform: dto.platform ?? p?.platform,
        venueAddress: dto.venueAddress ?? p?.venueAddress,
        agenda: dto.agenda ?? (p?.agenda as unknown[] | undefined),
        speakers: dto.speakers ?? (p?.speakers as unknown[] | undefined),
      });
    }

    if (dto.ticketTiers) {
      const regs = await this.prisma.eventRegistration.count({
        where: { articleId: id },
      });
      if (regs > 0) {
        throw new BadRequestException(
          "Ticket tiers can't be changed after people have registered",
        );
      }
    }
    if (dto.maxAttendees && dto.maxAttendees < (await this.activeCount(id))) {
      throw new BadRequestException(
        "Max attendees is below the current registrations",
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.article.update({
        where: { id },
        data: {
          title: dto.title,
          summary: dto.description,
          excerpt: dto.description?.slice(0, 200),
          ...(dto.description !== undefined && { content: dto.description }),
          coverImageKey: dto.coverImageKey,
          tags: dto.tags,
          ...(dto.isPublic !== undefined && {
            visibility: dto.isPublic ? "PUBLIC" : "UNLISTED",
          }),
          ...(target && { status: target }),
          ...(target === PostStatus.PUBLISHED &&
            !e.publishedAt && { publishedAt: new Date() }),
          ...(target === PostStatus.SCHEDULED && {
            scheduledAt: dto.scheduledAt ?? startAt,
          }),
          eventDate: dto.startAt,
          ...(dto.format && { venueType: this.venueTypeOf(dto.format) }),
          ...((dto.platform || dto.venueAddress) && {
            venue: dto.platform ?? dto.venueAddress,
          }),
          capacity: dto.maxAttendees,
        },
      });
      await tx.eventProfile.upsert({
        where: { articleId: id },
        update: this.profileData(dto as UpsertEventDto) as any,
        create: {
          articleId: id,
          ...(this.profileData(dto as UpsertEventDto) as any),
        },
      });
      if (dto.ticketTiers) {
        await tx.eventTicketTier.deleteMany({ where: { articleId: id } });
        await tx.eventTicketTier.createMany({
          data: dto.ticketTiers.map((t, i) => ({
            ...t,
            articleId: id,
            sortOrder: i,
          })),
        });
      }
    });

    await this.redis.del(`articles:detail:${id}`);
    await this.redis.delPattern("articles:list:*");
    return this.details(id, userId, role);
  }

  private activeCount(id: string) {
    return this.prisma.eventRegistration.count({
      where: { articleId: id, status: { in: [...ACTIVE] } },
    });
  }
}

export type { EventStatus };
