import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Airdrop, PostStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { assertOwner, requireActive } from "../../common/utils";
import {
  AirdropParticipantsQueryDto,
  MyAirdropsQueryDto,
} from "./dto/project-owner-airdrops.dto";

export type AirdropDisplayStatus =
  | "DRAFT"
  | "PAUSED"
  | "UPCOMING"
  | "LIVE"
  | "ENDED";

type AirdropWithCount = Airdrop & { _count: { participants: number } };

@Injectable()
export class ProjectOwnerAirdropsService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private notifications: NotificationsService,
  ) {}

  // ─── Status helpers ───────────────────────────────────────────────────────

  private displayStatus(a: AirdropWithCount): AirdropDisplayStatus {
    if (
      a.status === PostStatus.DRAFT ||
      a.status === PostStatus.PENDING_REVIEW
    ) {
      return "DRAFT";
    }
    if (a.status === PostStatus.SCHEDULED) return "UPCOMING";
    const now = new Date();
    if (a.pausedAt) return "PAUSED";
    if (a.startDate > now) return "UPCOMING";
    if (a.endDate && a.endDate < now) return "ENDED";
    if (
      a.autoCloseWhenFull &&
      a.maxParticipants &&
      a._count.participants >= a.maxParticipants
    ) {
      return "ENDED";
    }
    return "LIVE";
  }

  private categoryLabel(a: Airdrop): string {
    if (a.type === "TESTNET") return "TESTNET REWARD";
    if (a.type === "BOUNTY") return "BOUNTY";
    const rt = (a.rewardType ?? "").toUpperCase();
    if (rt === "NFT") return "NFT AIRDROP";
    if (rt === "POINT" || rt === "POINTS") return "POINTS AIRDROP";
    return "TOKEN AIRDROP";
  }

  private fillRate(participants: number, max: number | null): number | null {
    if (!max) return null;
    return Math.min(100, Math.round((participants / max) * 100));
  }

  private campaignCode(n: number) {
    return `DROP-${String(n).padStart(4, "0")}`;
  }

  private formatCard(a: AirdropWithCount) {
    const participants = a._count.participants;
    return {
      id: a.id,
      slug: a.slug,
      campaignCode: this.campaignCode(a.campaignNumber),
      title: a.title,
      status: this.displayStatus(a),
      type: a.type,
      typeLabel: this.categoryLabel(a),
      category: a.category,
      icon: a.icon,
      coverImageKey: a.coverImageKey,
      rewardType: a.rewardType,
      tokenName: a.tokenName,
      totalSupply: a.totalSupply?.toString() ?? null,
      blockchain: a.blockchain,
      participantsCount: participants,
      maxParticipants: a.maxParticipants,
      fillRate: this.fillRate(participants, a.maxParticipants),
      startDate: a.startDate,
      endDate: a.endDate,
      createdAt: a.createdAt,
    };
  }

  private async getOwned(id: string, userId: string, role: string) {
    const airdrop = requireActive(
      await this.prisma.airdrop.findUnique({
        where: { id },
        include: { _count: { select: { participants: true } }, tasks: true },
      }),
      "Airdrop",
    );
    assertOwner(airdrop.ownerId, userId, role);
    return airdrop;
  }

  // ─── My Airdrops (list page) ──────────────────────────────────────────────

  async list(userId: string, query: MyAirdropsQueryDto) {
    const { search, status, sort = "newest", page = 1, limit = 12 } = query;

    // An owner has a bounded number of campaigns, so statuses (which depend on
    // dates, pause state and capacity) are computed in memory for consistent
    // filters, counts and stats.
    const all = await this.prisma.airdrop.findMany({
      where: { ownerId: userId, deletedAt: null },
      include: { _count: { select: { participants: true } } },
      orderBy: { createdAt: "desc" },
    });
    const withStatus = all.map((a) => ({ a, status: this.displayStatus(a) }));

    const counts = {
      all: withStatus.length,
      live: 0,
      upcoming: 0,
      ended: 0,
      draft: 0,
      paused: 0,
    };
    for (const { status: st } of withStatus) {
      counts[st.toLowerCase() as keyof typeof counts]++;
    }

    // Stats strip
    const launched = withStatus.filter((x) => x.status !== "DRAFT");
    const participants = all.reduce((n, a) => n + a._count.participants, 0);
    const tokensAllocated = launched.reduce(
      (n, x) => n + Number(x.a.totalSupply ?? 0),
      0,
    );
    const rates = launched
      .map((x) => this.fillRate(x.a._count.participants, x.a.maxParticipants))
      .filter((r): r is number => r !== null);
    const stats = {
      totalAirdrops: all.length,
      participants,
      tokensAllocated,
      avgFillRate: rates.length
        ? Math.round(rates.reduce((n, r) => n + r, 0) / rates.length)
        : 0,
    };

    // Featured "Active Campaign": the live campaign ending soonest.
    const live = withStatus
      .filter((x) => x.status === "LIVE")
      .sort(
        (x, y) =>
          (x.a.endDate?.getTime() ?? Infinity) -
          (y.a.endDate?.getTime() ?? Infinity),
      )[0];
    const featured = live
      ? {
          ...this.formatCard(live.a),
          countdown: this.countdown(live.a.endDate),
        }
      : null;

    // Filter, search, sort, paginate
    let rows = withStatus;
    if (status && status !== "all") {
      rows = rows.filter((x) => x.status === status.toUpperCase());
    }
    if (search?.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        ({ a }) =>
          a.title.toLowerCase().includes(q) ||
          (a.category ?? "").toLowerCase().includes(q) ||
          (a.tokenName ?? "").toLowerCase().includes(q) ||
          (a.blockchain ?? "").toLowerCase().includes(q),
      );
    }
    const sorters: Record<string, (x: any, y: any) => number> = {
      newest: (x, y) => y.a.createdAt - x.a.createdAt,
      oldest: (x, y) => x.a.createdAt - y.a.createdAt,
      participants: (x, y) => y.a._count.participants - x.a._count.participants,
      ending_soon: (x, y) =>
        (x.a.endDate?.getTime() ?? Infinity) -
        (y.a.endDate?.getTime() ?? Infinity),
    };
    rows = [...rows].sort(sorters[sort] ?? sorters.newest);

    const total = rows.length;
    const data = rows
      .slice((page - 1) * limit, page * limit)
      .map(({ a }) => this.formatCard(a));

    return {
      stats,
      featured,
      counts,
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  private countdown(endDate: Date | null) {
    if (!endDate) return null;
    const ms = Math.max(0, endDate.getTime() - Date.now());
    return {
      endsAt: endDate,
      days: Math.floor(ms / 86_400_000),
      hours: Math.floor((ms % 86_400_000) / 3_600_000),
      minutes: Math.floor((ms % 3_600_000) / 60_000),
      seconds: Math.floor((ms % 60_000) / 1000),
    };
  }

  // ─── Details drawer (Overview + Settings) ─────────────────────────────────

  async details(id: string, userId: string, role: string) {
    const a = await this.getOwned(id, userId, role);
    const participants = a._count.participants;
    const verified = await this.prisma.airdropParticipant.count({
      where: { airdropId: id, status: { in: ["ELIGIBLE", "CLAIMED"] } },
    });

    return {
      ...this.formatCard(a),
      description: a.description,
      websiteUrl: a.websiteUrl,
      overview: {
        participants,
        verifiedParticipants: verified,
        fillRate: this.fillRate(participants, a.maxParticipants),
        totalReward: a.totalSupply?.toString() ?? null,
        maxCapacity: a.maxParticipants,
        rewardType: a.rewardType,
        tokenName: a.tokenName,
        perParticipantCap: a.perParticipantCap?.toString() ?? null,
        network: a.blockchain,
        createdAt: a.createdAt,
        startDate: a.startDate,
        endDate: a.endDate,
        requirements: a.tasks
          .sort((x, y) => x.sortOrder - y.sortOrder)
          .map((t) => ({
            id: t.id,
            type: t.type,
            title: t.title,
            description: t.description,
            url: t.url,
            isRequired: t.isRequired,
          })),
      },
      settings: {
        campaignCode: this.campaignCode(a.campaignNumber),
        walletRequirement: a.requireWalletAddress ? "REQUIRED" : "OPTIONAL",
        kycVerification: a.requireKyc ? "REQUIRED" : "OPTIONAL",
        duplicatePrevention: a.oneEntryPerWallet,
        distributionMethod: a.distributionMethod,
        minEntries: a.minEntries,
        geoRestricted: a.geoRestricted,
        restrictedRegions: a.restrictedRegions,
        showParticipantCount: a.showParticipantCount,
        allowParticipantMessaging: a.allowParticipantMessaging,
        sendLaunchNotification: a.sendLaunchNotification,
        autoCloseWhenFull: a.autoCloseWhenFull,
        featuredRequested: a.featuredRequested,
        pausedAt: a.pausedAt,
      },
    };
  }

  // ─── Participants tab ─────────────────────────────────────────────────────

  private participantWhere(id: string, q: AirdropParticipantsQueryDto) {
    const where: any = { airdropId: id };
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

  async participants(
    id: string,
    userId: string,
    role: string,
    query: AirdropParticipantsQueryDto,
  ) {
    await this.getOwned(id, userId, role);
    const { page = 1, limit = 20 } = query;
    const where = this.participantWhere(id, query);

    const [items, total, grouped] = await Promise.all([
      this.prisma.airdropParticipant.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  username: true,
                  displayName: true,
                  avatarKey: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.airdropParticipant.count({ where }),
      this.prisma.airdropParticipant.groupBy({
        by: ["status"],
        where: { airdropId: id },
        _count: { _all: true },
      }),
    ]);

    const counts: Record<string, number> = {
      PENDING: 0,
      ELIGIBLE: 0,
      UNDER_REVIEW: 0,
      CLAIMED: 0,
      DISQUALIFIED: 0,
    };
    for (const g of grouped) {
      // Legacy values from before the status rework.
      const key =
        g.status === "VERIFIED"
          ? "ELIGIBLE"
          : g.status === "REJECTED"
            ? "DISQUALIFIED"
            : g.status;
      counts[key] = (counts[key] ?? 0) + g._count._all;
    }

    return {
      counts: {
        ...counts,
        all: Object.values(counts).reduce((n, v) => n + v, 0),
      },
      data: items.map((p) => this.formatParticipant(p)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  private formatParticipant(p: any) {
    const pr = p.user?.profile;
    const name =
      pr?.displayName ||
      `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
      pr?.username ||
      null;
    return {
      id: p.id,
      user: {
        id: p.user?.id,
        name,
        username: pr?.username ?? null,
        avatarKey: pr?.avatarKey ?? null,
      },
      walletAddress: p.walletAddress,
      status: p.status,
      verifiedAt: p.verifiedAt,
      joinedAt: p.createdAt,
    };
  }

  async exportParticipantsCsv(
    id: string,
    userId: string,
    role: string,
    query: AirdropParticipantsQueryDto,
  ) {
    await this.getOwned(id, userId, role);
    const items = await this.prisma.airdropParticipant.findMany({
      where: this.participantWhere(id, query),
      include: {
        user: {
          select: {
            email: true,
            profile: {
              select: {
                firstName: true,
                lastName: true,
                username: true,
                displayName: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const header = ["Name", "Username", "Email", "Wallet", "Status", "Joined"];
    const rows = items.map((p) => {
      const pr = p.user.profile;
      const name =
        pr?.displayName ||
        `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
        "";
      return [
        name,
        pr?.username ?? "",
        p.user.email,
        p.walletAddress ?? "",
        p.status,
        p.createdAt.toISOString(),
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

  // ─── Quick actions ────────────────────────────────────────────────────────

  async pause(id: string, userId: string, role: string) {
    const a = await this.getOwned(id, userId, role);
    if (a.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException("Only live campaigns can be paused");
    }
    if (a.pausedAt) throw new BadRequestException("Campaign is already paused");
    await this.prisma.airdrop.update({
      where: { id },
      data: { pausedAt: new Date() },
    });
    await this.redis.delPattern("airdrops:*");
    return { status: "PAUSED" };
  }

  async resume(id: string, userId: string, role: string) {
    const a = await this.getOwned(id, userId, role);
    if (!a.pausedAt) throw new BadRequestException("Campaign is not paused");
    await this.prisma.airdrop.update({
      where: { id },
      data: { pausedAt: null },
    });
    await this.redis.delPattern("airdrops:*");
    return { status: this.displayStatus({ ...a, pausedAt: null }) };
  }

  async extendDeadline(
    id: string,
    userId: string,
    role: string,
    endDate: Date,
  ) {
    const a = await this.getOwned(id, userId, role);
    if (a.status === PostStatus.DRAFT) {
      throw new BadRequestException("Edit the draft instead of extending it");
    }
    if (endDate <= new Date()) {
      throw new BadRequestException("New end date must be in the future");
    }
    if (a.endDate && endDate <= a.endDate) {
      throw new BadRequestException(
        "New end date must be later than the current end date",
      );
    }
    await this.prisma.airdrop.update({ where: { id }, data: { endDate } });
    await this.redis.delPattern("airdrops:*");
    return { endDate };
  }

  async sendReminder(
    id: string,
    userId: string,
    role: string,
    message: string,
  ) {
    const a = await this.getOwned(id, userId, role);
    if (!a.allowParticipantMessaging) {
      throw new ForbiddenException(
        "Participant messaging is disabled for this campaign",
      );
    }
    const participants = await this.prisma.airdropParticipant.findMany({
      where: { airdropId: id, status: { notIn: ["DISQUALIFIED", "REJECTED"] } },
      select: { userId: true },
      take: 5000,
    });
    for (const p of participants) {
      this.notifications
        .notify(p.userId, "AIRDROP_REMINDER", `Reminder: ${a.title}`, message, {
          airdropId: id,
          link: `/airdrops/${a.slug}`,
        })
        .catch(() => {});
    }
    return { sent: participants.length };
  }
}
