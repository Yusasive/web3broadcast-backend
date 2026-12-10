import {
  Body,
  Controller,
  Get,
  GoneException,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Response } from "express";
import { PostStatus } from "@prisma/client";
import { Public } from "../../common/decorators";
import { PrismaService } from "../../prisma/prisma.service";
import { EventsService } from "./events.service";
import { LinkVisitDto, PublicEventListQueryDto } from "./dto/event.dto";

@ApiTags("Events")
@Controller("events")
export class EventsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  @Post(":slug/link-visit")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Open a registration / invite link",
    description:
      "Called by the registration page. Counts a view of the public link (or marks a personal invite as opened) " +
      "and returns the event plus whether the link can still be used. Registering through the link is " +
      "POST /articles/:id/register with source=LINK or inviteToken.",
  })
  @ApiOkResponse({ description: "Link status returned" })
  async linkVisit(@Param("slug") slug: string, @Body() dto: LinkVisitDto) {
    const article = await this.prisma.article.findFirst({
      where: {
        slug,
        type: "EVENT",
        deletedAt: null,
        status: PostStatus.PUBLISHED,
        visibility: { not: "PRIVATE" },
      },
      include: {
        eventProfile: true,
        ticketTiers: { orderBy: { sortOrder: "asc" } },
      },
    });
    if (!article) throw new NotFoundException("Event not found");
    const p = article.eventProfile;

    let linkValid = true;
    let reason: string | null = null;

    if (dto.inviteToken) {
      await this.prisma.eventInvite.updateMany({
        where: {
          token: dto.inviteToken,
          articleId: article.id,
          openedAt: null,
        },
        data: { openedAt: new Date() },
      });
    } else {
      if (p && !p.inviteLinkEnabled) {
        linkValid = false;
        reason = "DISABLED";
      } else if (p?.inviteLinkExpiresAt && p.inviteLinkExpiresAt < new Date()) {
        linkValid = false;
        reason = "EXPIRED";
      } else if (p?.inviteLinkMaxUses) {
        const used = await this.prisma.eventRegistration.count({
          where: { articleId: article.id, source: "LINK" },
        });
        if (used >= p.inviteLinkMaxUses) {
          linkValid = false;
          reason = "MAX_USES_REACHED";
        }
      }
      if (linkValid) {
        await this.prisma.eventProfile.updateMany({
          where: { articleId: article.id },
          data: { inviteLinkViews: { increment: 1 } },
        });
      }
    }

    return {
      linkValid,
      reason,
      cancelled: !!p?.cancelledAt,
      event: {
        id: article.id,
        slug: article.slug,
        title: article.title,
        startAt: article.eventDate,
        endAt: this.events.eventEnd(article, p),
        timezone: p?.timezone ?? null,
        location: p?.platform ?? article.venue ?? null,
        tiers: article.ticketTiers.map((t) => ({
          id: t.id,
          name: t.name,
          type: t.type,
          description: t.description,
        })),
      },
    };
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: "List published events (public)",
    description:
      "Events page listing. Returns published, PUBLIC events only (unlisted and private events are " +
      "left out). `when` defaults to `upcoming`, which includes events that are live now. " +
      "Use GET /events/{slugOrId} for the full event. `attendeeCount` is null when the host hides the count.",
  })
  @ApiOkResponse({ description: "Paginated events: { data, meta }" })
  list(@Query() query: PublicEventListQueryDto) {
    return this.events.listPublic(query);
  }

  @Get(":slugOrId")
  @Public()
  @ApiOperation({
    summary: "Get a published event (public)",
    description:
      "Public event page data, looked up by slug or id. Only published, non-private events are returned. " +
      "Private fields (internal notes, invite-link settings, stream URL) are never included. " +
      "`attendeeCount` is null when the host hides the count.",
  })
  @ApiOkResponse({ description: "Event details" })
  async findPublic(@Param("slugOrId") slugOrId: string) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        slugOrId,
      );
    const article = await this.prisma.article.findFirst({
      where: {
        ...(isUuid
          ? { OR: [{ id: slugOrId }, { slug: slugOrId }] }
          : { slug: slugOrId }),
        type: "EVENT",
        deletedAt: null,
        status: PostStatus.PUBLISHED,
        visibility: { not: "PRIVATE" },
      },
      include: {
        eventProfile: true,
        ticketTiers: { orderBy: { sortOrder: "asc" } },
      },
    });
    if (!article) throw new NotFoundException("Event not found");
    const p = article.eventProfile;

    const [confirmed, perTier] = await Promise.all([
      this.prisma.eventRegistration.count({
        where: { articleId: article.id, status: "CONFIRMED" },
      }),
      this.prisma.eventRegistration.groupBy({
        by: ["tierId"],
        where: { articleId: article.id, status: "CONFIRMED" },
        _count: { _all: true },
      }),
    ]);
    const taken = new Map(perTier.map((r) => [r.tierId, r._count._all]));
    const capacity = article.capacity ?? null;

    return {
      id: article.id,
      slug: article.slug,
      title: article.title,
      summary: article.summary,
      description: article.content,
      coverImageKey: article.coverImageKey,
      tags: article.tags,
      status: this.events.eventStatus(article, p),
      cancelled: !!p?.cancelledAt,
      cancelReason: p?.cancelledAt ? p.cancelReason : null,
      startAt: article.eventDate,
      endAt: this.events.eventEnd(article, p),
      timezone: p?.timezone ?? null,
      multiDay: p?.multiDay ?? false,
      kind: p?.eventKind ?? null,
      format: p?.format ?? null,
      icon: p?.icon ?? null,
      venueType: article.venueType,
      venue: article.venue,
      venueAddress: p?.venueAddress ?? null,
      platform: p?.platform ?? null,
      registrationUrl: p?.registrationUrl ?? null,
      agenda: p?.agenda ?? [],
      speakers: p?.speakers ?? [],
      perks: p?.perks ?? [],
      registration: {
        capacity,
        spotsLeft: capacity === null ? null : Math.max(0, capacity - confirmed),
        requireApproval: p?.requireApproval ?? false,
        enableWaitlist: p?.enableWaitlist ?? false,
        requireWallet: p?.requireWallet ?? false,
        minAge: p?.minAge ?? null,
        registerPath: `/articles/${article.id}/register`,
      },
      attendeeCount: p?.showAttendeeCount === false ? null : confirmed,
      tiers: article.ticketTiers.map((t) => ({
        id: t.id,
        name: t.name,
        type: t.type,
        description: t.description,
        price: t.price?.toString() ?? null,
        currency: t.currency,
        quantity: t.quantity,
        remaining:
          t.quantity === null
            ? null
            : Math.max(0, t.quantity - (taken.get(t.id) ?? 0)),
      })),
      calendarUrl: `/events/${article.id}/calendar.ics`,
    };
  }

  @Get(":id/calendar.ics")
  @Public()
  @ApiOperation({ summary: "Add-to-calendar file for a published event" })
  @ApiOkResponse({ description: "iCalendar file" })
  async calendar(@Param("id") id: string, @Res() res: Response) {
    const article = await this.prisma.article.findFirst({
      where: {
        id,
        type: "EVENT",
        deletedAt: null,
        status: PostStatus.PUBLISHED,
        visibility: { not: "PRIVATE" },
      },
      include: { eventProfile: true },
    });
    if (!article || !article.eventDate)
      throw new NotFoundException("Event not found");
    if (article.eventProfile?.cancelledAt)
      throw new GoneException("Event cancelled");

    const end = this.events.eventEnd(article, article.eventProfile)!;
    const fmt = (d: Date) =>
      d
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, "");
    const esc = (v: string) =>
      v
        .replace(/\\/g, "\\\\")
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/\r?\n/g, "\\n");
    const base = this.events.frontendUrl();
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Web3Broadcast//Events//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${article.id}@web3broadcast`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(article.eventDate)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${esc(article.title)}`,
      `DESCRIPTION:${esc(`${article.summary ?? ""}\n${base}/events/${article.slug}`.trim())}`,
      `LOCATION:${esc(article.eventProfile?.platform ?? article.venue ?? "")}`,
      `URL:${base}/events/${article.slug}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${article.slug}.ics"`,
    );
    return res.send(ics);
  }
}
