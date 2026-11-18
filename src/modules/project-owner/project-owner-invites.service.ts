import { BadRequestException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PostStatus, Prisma } from "@prisma/client";
import * as QRCode from "qrcode";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { EmailService } from "../email/email.service";
import { EventsService } from "../events/events.service";
import { InviteAttendeesDto } from "./dto/project-owner-attendees.dto";
import {
  EmailInvitesDto,
  InviteDirectoryQueryDto,
  UpdateInviteLinkDto,
} from "./dto/project-owner-invites.dto";

const MAX_EMAIL_INVITES_PER_EVENT_PER_DAY = 200;
const MAX_EMAIL_INVITES_PER_ORGANISER_PER_DAY = 500;
const ACCEPTED = ["accepted", "selected"];

const TERMS = {
  developers: [
    "developer",
    "engineer",
    "solidity",
    "smart contract",
    "rust",
    "dev",
  ],
  analysts: ["analyst", "research", "on-chain", "data"],
  community: ["community", "moderator", "discord"],
};

@Injectable()
export class ProjectOwnerInvitesService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private email: EmailService,
    private events: EventsService,
    private config: ConfigService,
  ) {}

  // ─── URLs ─────────────────────────────────────────────────────────────────

  private registerUrl(slug: string, params: Record<string, string> = {}) {
    const q = new URLSearchParams(params).toString();
    return `${this.events.frontendUrl()}/events/${slug}/register${q ? `?${q}` : ""}`;
  }

  /** API URL of the calendar file, or null when API_URL isn't configured. */
  private calendarUrl(eventId: string): string | null {
    const api = this.config.get<string>("API_URL");
    if (!api) return null;
    const prefix = this.config.get<string>("API_PREFIX", "api/v1");
    return `${api.replace(/\/$/, "")}/${prefix}/events/${eventId}/calendar.ics`;
  }

  private assertLive(
    e: Awaited<ReturnType<EventsService["requireOrganiser"]>>,
  ) {
    if (e.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException("Only published events can send invites");
    }
    if (e.eventProfile?.cancelledAt) {
      throw new BadRequestException("This event was cancelled");
    }
    if (this.events.eventStatus(e, e.eventProfile) === "PAST") {
      throw new BadRequestException("This event has already ended");
    }
  }

  // ─── Share link tab ───────────────────────────────────────────────────────

  async linkInfo(eventId: string, userId: string, role: string) {
    const e = await this.events.requireOrganiser(eventId, userId, role);
    const p = e.eventProfile;
    const [viaLink, total] = await Promise.all([
      this.prisma.eventRegistration.count({
        where: {
          articleId: eventId,
          source: "LINK",
          status: { not: "CANCELLED" },
        },
      }),
      this.prisma.eventRegistration.count({
        where: { articleId: eventId, status: { not: "CANCELLED" } },
      }),
    ]);
    return {
      url: this.registerUrl(e.slug),
      enabled: p?.inviteLinkEnabled ?? true,
      expiresAt: p?.inviteLinkExpiresAt ?? null,
      maxUses: p?.inviteLinkMaxUses ?? null,
      stats: {
        views: p?.inviteLinkViews ?? 0,
        registeredViaLink: viaLink,
        totalRegistered: total,
        usesLeft: p?.inviteLinkMaxUses
          ? Math.max(0, p.inviteLinkMaxUses - viaLink)
          : null,
      },
      tierLinks: e.ticketTiers.map((t) => ({
        tierId: t.id,
        name: t.name,
        type: t.type,
        url: this.registerUrl(e.slug, { tier: t.id }),
      })),
      calendarUrl: this.calendarUrl(eventId),
    };
  }

  async updateLink(
    eventId: string,
    userId: string,
    role: string,
    dto: UpdateInviteLinkDto,
  ) {
    await this.events.requireOrganiser(eventId, userId, role);
    if (dto.expiresAt && dto.expiresAt <= new Date()) {
      throw new BadRequestException("Expiry must be in the future");
    }
    const data: Prisma.EventProfileUpdateInput = {
      ...(dto.enabled !== undefined && { inviteLinkEnabled: dto.enabled }),
      ...(dto.expiresAt !== undefined && {
        inviteLinkExpiresAt: dto.expiresAt,
      }),
      ...(dto.maxUses !== undefined && { inviteLinkMaxUses: dto.maxUses }),
    };
    await this.prisma.eventProfile.upsert({
      where: { articleId: eventId },
      update: data,
      create: { article: { connect: { id: eventId } }, ...(data as any) },
    });
    return this.linkInfo(eventId, userId, role);
  }

  async qr(
    eventId: string,
    userId: string,
    role: string,
    tierId: string | undefined,
    size = 512,
  ) {
    const e = await this.events.requireOrganiser(eventId, userId, role);
    if (tierId && !e.ticketTiers.some((t) => t.id === tierId)) {
      throw new BadRequestException("Ticket tier not found for this event");
    }
    const url = this.registerUrl(e.slug, tierId ? { tier: tierId } : {});
    return {
      buffer: await QRCode.toBuffer(url, {
        width: size,
        margin: 2,
        errorCorrectionLevel: "M",
      }),
      filename: `${e.slug}${tierId ? "-tier" : ""}-qr.png`,
    };
  }

  // ─── Email invites tab ────────────────────────────────────────────────────

  async emailInvites(
    eventId: string,
    userId: string,
    role: string,
    dto: EmailInvitesDto,
  ) {
    const e = await this.events.requireOrganiser(eventId, userId, role);
    this.assertLive(e);

    const emails = [...new Set(dto.emails.map((x) => x.trim().toLowerCase()))];

    // Guard against using the platform as a mail relay.
    const since = new Date(Date.now() - 24 * 3_600_000);
    const [perEvent, perOrganiser] = await Promise.all([
      this.prisma.eventInvite.count({
        where: {
          articleId: eventId,
          channel: "EMAIL",
          createdAt: { gte: since },
        },
      }),
      this.prisma.eventInvite.count({
        where: {
          invitedById: userId,
          channel: "EMAIL",
          createdAt: { gte: since },
        },
      }),
    ]);
    if (
      perEvent + emails.length > MAX_EMAIL_INVITES_PER_EVENT_PER_DAY ||
      perOrganiser + emails.length > MAX_EMAIL_INVITES_PER_ORGANISER_PER_DAY
    ) {
      throw new BadRequestException(
        "Daily email invite limit reached. Try again tomorrow.",
      );
    }

    // Skip anyone who is already registered.
    const registered = await this.prisma.eventRegistration.findMany({
      where: {
        articleId: eventId,
        status: { not: "CANCELLED" },
        user: { email: { in: emails, mode: "insensitive" } },
      },
      select: { user: { select: { email: true } } },
    });
    const registeredSet = new Set(
      registered.map((r) => r.user.email.toLowerCase()),
    );

    const calendar = dto.attachCalendar ? this.calendarUrl(eventId) : null;
    const body = calendar
      ? `${dto.message}\n\nAdd to calendar: ${calendar}`
      : dto.message;

    const skipped: { email: string; reason: string }[] = [];
    let queued = 0;
    let firstLink = "";

    for (const to of emails) {
      if (registeredSet.has(to)) {
        skipped.push({ email: to, reason: "ALREADY_REGISTERED" });
        continue;
      }
      const invite = await this.prisma.eventInvite.upsert({
        where: { articleId_email: { articleId: eventId, email: to } },
        update: { remind: dto.sendReminder ?? false, invitedById: userId },
        create: {
          articleId: eventId,
          invitedById: userId,
          email: to,
          channel: "EMAIL",
          remind: dto.sendReminder ?? false,
        },
      });
      const link = dto.includePersonalLink
        ? this.registerUrl(e.slug, { invite: invite.token })
        : this.registerUrl(e.slug);
      firstLink ||= link;
      try {
        await this.email.sendNotificationEmail(
          to,
          "there",
          dto.subject,
          body,
          link,
        );
        queued++;
      } catch {
        skipped.push({ email: to, reason: "QUEUE_FAILED" });
      }
    }

    if (dto.copyMe && queued) {
      const me = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });
      if (me?.email) {
        await this.email
          .sendNotificationEmail(
            me.email,
            "there",
            `[Copy] ${dto.subject}`,
            body,
            firstLink,
          )
          .catch(() => {});
      }
    }

    return {
      queued,
      skipped,
      calendarLinkIncluded: !!calendar,
      calendarSkippedReason:
        dto.attachCalendar && !calendar
          ? "API_URL is not configured"
          : undefined,
    };
  }

  /** Delivery and conversion tracking for invites. */
  async listInvites(eventId: string, userId: string, role: string) {
    await this.events.requireOrganiser(eventId, userId, role);
    const invites = await this.prisma.eventInvite.findMany({
      where: { articleId: eventId },
      orderBy: { createdAt: "desc" },
      take: 500,
      include: {
        user: {
          select: {
            id: true,
            profile: { select: { displayName: true, username: true } },
          },
        },
      },
    });
    return {
      counts: {
        sent: invites.length,
        opened: invites.filter((i) => i.openedAt).length,
        registered: invites.filter((i) => i.registeredAt).length,
      },
      data: invites.map((i) => ({
        id: i.id,
        channel: i.channel,
        email: i.email,
        user: i.user
          ? {
              id: i.user.id,
              name: i.user.profile?.displayName ?? null,
              username: i.user.profile?.username ?? null,
            }
          : null,
        status: i.registeredAt ? "REGISTERED" : i.openedAt ? "OPENED" : "SENT",
        sentAt: i.createdAt,
        openedAt: i.openedAt,
        registeredAt: i.registeredAt,
      })),
    };
  }

  // ─── Directory tab ────────────────────────────────────────────────────────

  private termFilter(terms: string[]): Prisma.UserProfileWhereInput[] {
    return terms.flatMap((t) => [
      { tagline: { contains: t, mode: "insensitive" as const } },
      { publisherTitle: { contains: t, mode: "insensitive" as const } },
      { expertiseFocus: { hasSome: [t, t[0].toUpperCase() + t.slice(1)] } },
    ]);
  }

  async directory(
    eventId: string,
    userId: string,
    role: string,
    q: InviteDirectoryQueryDto,
  ) {
    await this.events.requireOrganiser(eventId, userId, role);
    const { search, filter = "all", page = 1, limit = 20 } = q;

    const and: Prisma.UserWhereInput[] = [
      { deletedAt: null },
      { status: "ACTIVE" },
      { id: { not: userId } },
      // Respect privacy: hide people who made their profile private.
      { NOT: { settings: { is: { publicProfile: false } } } },
      // Not already registered for this event.
      {
        NOT: {
          eventRegistrations: {
            some: { articleId: eventId, status: { not: "CANCELLED" } },
          },
        },
      },
      { profile: { is: { username: { not: null } } } },
    ];

    if (search?.trim()) {
      const s = search.trim();
      and.push({
        profile: {
          is: {
            OR: [
              { firstName: { contains: s, mode: "insensitive" } },
              { lastName: { contains: s, mode: "insensitive" } },
              { displayName: { contains: s, mode: "insensitive" } },
              { username: { contains: s, mode: "insensitive" } },
              { tagline: { contains: s, mode: "insensitive" } },
              {
                expertiseFocus: {
                  hasSome: [
                    s,
                    s.toLowerCase(),
                    s[0].toUpperCase() + s.slice(1),
                  ],
                },
              },
            ],
          },
        },
      });
    }

    switch (filter) {
      case "ambassadors":
        and.push({
          ambassadorApplications: {
            some: {
              status: { in: ACCEPTED },
              removedAt: null,
              withdrawnAt: null,
            },
          },
        });
        break;
      case "developers":
        and.push({
          profile: { is: { OR: this.termFilter(TERMS.developers) } },
        });
        break;
      case "analysts":
        and.push({
          OR: [
            { role: "RESEARCHER" },
            { profile: { is: { OR: this.termFilter(TERMS.analysts) } } },
          ],
        });
        break;
      case "community":
        and.push({ profile: { is: { OR: this.termFilter(TERMS.community) } } });
        break;
      case "influencers": {
        const big = await this.prisma.publisherFollower.groupBy({
          by: ["publisherId"],
          _count: { _all: true },
          having: { publisherId: { _count: { gte: 100 } } },
          orderBy: { publisherId: "asc" },
          take: 1000,
        });
        and.push({ id: { in: big.map((b) => b.publisherId) } });
        break;
      }
    }

    const where: Prisma.UserWhereInput = { AND: and };
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          role: true,
          profile: {
            select: {
              firstName: true,
              lastName: true,
              displayName: true,
              username: true,
              avatarKey: true,
              tagline: true,
              publisherTitle: true,
              expertiseFocus: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    const ids = users.map((u) => u.id);
    const [ambassadors, followers, invited] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where: {
          applicantId: { in: ids },
          status: { in: ACCEPTED },
          removedAt: null,
          withdrawnAt: null,
        },
        select: { applicantId: true },
        distinct: ["applicantId"],
      }),
      this.prisma.publisherFollower.groupBy({
        by: ["publisherId"],
        where: { publisherId: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.eventInvite.findMany({
        where: { articleId: eventId, userId: { in: ids } },
        select: { userId: true },
      }),
    ]);
    const ambSet = new Set(ambassadors.map((a) => a.applicantId));
    const followerMap = new Map(
      followers.map((f) => [f.publisherId, f._count._all]),
    );
    const invitedSet = new Set(invited.map((i) => i.userId));

    const hit = (text: string, terms: string[]) =>
      terms.some((t) => text.includes(t));

    return {
      data: users.map((u) => {
        const pr = u.profile;
        const text = [
          pr?.tagline,
          pr?.publisherTitle,
          ...(pr?.expertiseFocus ?? []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const tags: string[] = [];
        if (ambSet.has(u.id)) tags.push("Ambassador");
        if (hit(text, TERMS.developers)) tags.push("Developer");
        if (u.role === "RESEARCHER" || hit(text, TERMS.analysts))
          tags.push("Analyst");
        if (hit(text, TERMS.community)) tags.push("Community");
        if ((followerMap.get(u.id) ?? 0) >= 100) tags.push("Influencer");
        return {
          id: u.id,
          name:
            pr?.displayName ||
            `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
            pr?.username ||
            null,
          username: pr?.username ?? null,
          avatarKey: pr?.avatarKey ?? null,
          tags: tags.slice(0, 3),
          invited: invitedSet.has(u.id),
        };
      }),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async inviteUsers(
    eventId: string,
    userId: string,
    role: string,
    dto: InviteAttendeesDto,
  ) {
    const e = await this.events.requireOrganiser(eventId, userId, role);
    this.assertLive(e);
    if (!dto.userIds?.length && !dto.usernames?.length) {
      throw new BadRequestException("Provide userIds or usernames");
    }
    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        id: { not: userId },
        eventRegistrations: {
          none: { articleId: eventId, status: { not: "CANCELLED" } },
        },
        OR: [
          ...(dto.userIds?.length ? [{ id: { in: dto.userIds } }] : []),
          ...(dto.usernames?.length
            ? [{ profile: { username: { in: dto.usernames } } }]
            : []),
        ],
      },
      select: { id: true },
    });

    let invited = 0;
    for (const u of users) {
      const invite = await this.prisma.eventInvite.upsert({
        where: { articleId_userId: { articleId: eventId, userId: u.id } },
        update: { invitedById: userId },
        create: {
          articleId: eventId,
          invitedById: userId,
          userId: u.id,
          channel: "DIRECTORY",
        },
      });
      this.notifications
        .notify(
          u.id,
          "EVENT_INVITE",
          `You're invited: ${e.title}`,
          dto.message ?? "You've been invited to this event.",
          {
            articleId: eventId,
            link: `/events/${e.slug}/register?invite=${invite.token}`,
          },
        )
        .catch(() => {});
      invited++;
    }
    const requested = (dto.userIds?.length ?? 0) + (dto.usernames?.length ?? 0);
    return { invited, skipped: Math.max(0, requested - invited) };
  }
}
