import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  Airdrop,
  AirdropParticipantStatus,
  AirdropTask,
  Prisma,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingService } from "../messaging/messaging.service";
import { EmailService } from "../email/email.service";
import { AirdropEligibilityService } from "../airdrops/airdrop-eligibility.service";
import { OnchainService } from "../airdrops/onchain.service";
import {
  AirdropParticipantsPageQueryDto,
  AllocationAdjustmentDto,
  EmailParticipantsDto,
  OnchainDataDto,
} from "./dto/project-owner-airdrop-participants.dto";

const DAY = 86_400_000;
const REMIND_COOLDOWN_MS = DAY;

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending",
  ELIGIBLE: "Eligible",
  UNDER_REVIEW: "Under Review",
  CLAIMED: "Claimed",
  DISQUALIFIED: "Disqualified",
};
const ACTION_LABEL: Record<string, string> = {
  JOINED: "Joined campaign",
  TASK_SUBMITTED: "Reported a task",
  TASK_VERIFIED: "Task verified",
  TASK_UNVERIFIED: "Task unverified",
  KYC_VERIFIED: "Identity verified",
  KYC_REMOVED: "Identity verification removed",
  ADJUSTED: "Allocation adjusted",
  REMINDER_SENT: "Reminder sent",
  ONCHAIN_UPDATED: "On-chain data updated",
  CLAIM_RECORDED: "Claim recorded",
  CLAIM_VERIFIED: "Claim confirmed on-chain",
};

type Participant = Prisma.AirdropParticipantGetPayload<{
  include: {
    user: {
      select: { id: true; email: true; isVerified: true; profile: true };
    };
    airdrop: { include: { tasks: true } };
    completions: true;
  };
}>;

@Injectable()
export class ProjectOwnerAirdropParticipantsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private messaging: MessagingService,
    private email: EmailService,
    private eligibility: AirdropEligibilityService,
    private onchainSvc: OnchainService,
  ) {}

  // ─── helpers ──────────────────────────────────────────────────────────────

  private include = {
    user: {
      select: { id: true, email: true, isVerified: true, profile: true },
    },
    airdrop: { include: { tasks: { orderBy: { sortOrder: "asc" as const } } } },
    completions: true,
  } satisfies Prisma.AirdropParticipantInclude;

  private name(p: Participant) {
    const pr = p.user.profile;
    return (
      pr?.displayName ||
      `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
      pr?.username ||
      null
    );
  }

  private short(wallet: string | null) {
    return wallet && wallet.length > 12
      ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}`
      : wallet;
  }

  private ownedAirdropWhere(userId: string): Prisma.AirdropWhereInput {
    return { ownerId: userId, deletedAt: null };
  }

  private statusFilter(status?: string): Prisma.AirdropParticipantWhereInput {
    if (!status) return {};
    if (status === "ELIGIBLE")
      return { status: { in: ["ELIGIBLE", "VERIFIED"] } };
    if (status === "DISQUALIFIED")
      return { status: { in: ["DISQUALIFIED", "REJECTED"] } };
    return { status: status as AirdropParticipantStatus };
  }

  private where(
    userId: string,
    q: { airdropId?: string; status?: string; search?: string },
    ignoreStatus = false,
  ): Prisma.AirdropParticipantWhereInput {
    const and: Prisma.AirdropParticipantWhereInput[] = [
      {
        airdrop: {
          ...this.ownedAirdropWhere(userId),
          ...(q.airdropId && { id: q.airdropId }),
        },
      },
    ];
    if (!ignoreStatus) and.push(this.statusFilter(q.status));
    if (q.search?.trim()) {
      const s = q.search.trim();
      and.push({
        OR: [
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
        ],
      });
    }
    return { AND: and };
  }

  /** Normalised status (legacy VERIFIED / REJECTED map to the new ones). */
  private norm(status: AirdropParticipantStatus) {
    return status === "VERIFIED"
      ? "ELIGIBLE"
      : status === "REJECTED"
        ? "DISQUALIFIED"
        : status;
  }

  /** Per-person base allocation for a campaign (equal split, capped). */
  private baseAllocation(a: Airdrop, activeCount: number): number | null {
    if (a.totalSupply == null)
      return a.perParticipantCap != null ? Number(a.perParticipantCap) : null;
    const denominator = a.maxParticipants ?? Math.max(activeCount, 1);
    const equal = Number(a.totalSupply) / denominator;
    return a.perParticipantCap != null
      ? Math.min(equal, Number(a.perParticipantCap))
      : equal;
  }

  /** Referral tokens: bonus per qualified referral, capped. */
  private referralBonusOf(
    a: {
      referralBonus: Prisma.Decimal | null;
      referralBonusCap: Prisma.Decimal | null;
    },
    qualified: number,
  ) {
    if (a.referralBonus == null || !qualified) return 0;
    const raw = qualified * Number(a.referralBonus);
    return a.referralBonusCap != null
      ? Math.min(raw, Number(a.referralBonusCap))
      : raw;
  }

  private allocationOf(
    p: {
      status: AirdropParticipantStatus;
      bonusAmount: Prisma.Decimal;
      penaltyAmount: Prisma.Decimal;
    },
    base: number | null,
    referralBonus = 0,
  ) {
    const status = this.norm(p.status);
    const manualBonus = Number(p.bonusAmount);
    const bonus = manualBonus + referralBonus;
    const penalty = Number(p.penaltyAmount);
    if (status === "DISQUALIFIED" || base == null) {
      return { base: 0, bonus, referralBonus, manualBonus, penalty, total: 0 };
    }
    return {
      base,
      bonus,
      referralBonus,
      manualBonus,
      penalty,
      total: Math.max(0, base + bonus - penalty),
    };
  }

  /** Qualified referrals (referred people who became eligible) per participant. */
  private async referralCounts(ids: string[]) {
    const rows = ids.length
      ? await this.prisma.airdropParticipant.groupBy({
          by: ["referredById"],
          where: {
            referredById: { in: ids },
            status: { in: ["ELIGIBLE", "VERIFIED", "CLAIMED"] },
          },
          _count: { _all: true },
        })
      : [];
    return new Map(rows.map((r) => [r.referredById as string, r._count._all]));
  }

  private async activeCounts(airdropIds: string[]) {
    const rows = await this.prisma.airdropParticipant.groupBy({
      by: ["airdropId"],
      where: {
        airdropId: { in: airdropIds },
        status: { notIn: ["DISQUALIFIED", "REJECTED"] },
      },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.airdropId, r._count._all]));
  }

  private taskState(p: Participant) {
    const verified = new Set(
      p.completions.filter((c) => c.verified).map((c) => c.taskId),
    );
    const submitted = new Set(
      p.completions.filter((c) => !c.verified).map((c) => c.taskId),
    );
    const { score, done, total } = this.eligibility.scoreOf(
      p.airdrop.tasks,
      verified,
    );
    return {
      verified,
      submitted,
      score,
      done,
      total,
      flags: p.airdrop.tasks.map((t) => verified.has(t.id)),
    };
  }

  private async owned(id: string, userId: string): Promise<Participant> {
    const p = await this.prisma.airdropParticipant.findFirst({
      where: { id, airdrop: this.ownedAirdropWhere(userId) },
      include: this.include,
    });
    if (!p) throw new NotFoundException("Participant not found");
    return p;
  }

  private row(
    p: Participant,
    base: number | null,
    refs: Map<string, number> = new Map(),
  ) {
    const t = this.taskState(p);
    const status = this.norm(p.status);
    return {
      participantId: p.id,
      participant: {
        id: p.user.id,
        name: this.name(p),
        username: p.user.profile?.username ?? null,
        email: p.user.email,
        avatarKey: p.user.profile?.avatarKey ?? null,
      },
      campaign: { id: p.airdrop.id, title: p.airdrop.title },
      status,
      statusLabel: STATUS_LABEL[status],
      reviewReason: p.reviewReason,
      tasks: { done: t.done, total: t.total, flags: t.flags },
      score: t.score,
      allocation: this.allocationOf(
        p,
        base,
        this.referralBonusOf(p.airdrop, refs.get(p.id) ?? 0),
      ).total,
      joinedAt: p.createdAt,
      // Verified by the organiser, or verified on the platform.
      verified: !!p.kycVerifiedAt || p.user.isVerified,
      riskScore: p.riskScore,
      riskSignals: p.riskSignals,
      wallet: p.walletAddress,
      walletShort: this.short(p.walletAddress),
    };
  }

  // ─── Page ─────────────────────────────────────────────────────────────────

  private campaignStatus(a: Airdrop) {
    const now = new Date();
    if (a.status !== "PUBLISHED") return "DRAFT";
    if (a.pausedAt) return "PAUSED";
    if (a.startDate > now) return "UPCOMING";
    if (a.endDate && a.endDate < now) return "ENDED";
    return "LIVE";
  }

  async overview(userId: string, q: AirdropParticipantsPageQueryDto) {
    const airdrops = await this.prisma.airdrop.findMany({
      where: {
        ...this.ownedAirdropWhere(userId),
        status: { in: ["PUBLISHED", "SCHEDULED"] },
      },
      include: {
        tasks: { orderBy: { sortOrder: "asc" } },
        _count: { select: { participants: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    const strip = airdrops.map((a) => ({
      id: a.id,
      title: a.title,
      status: this.campaignStatus(a),
      participants: a._count.participants,
      maxParticipants: a.maxParticipants,
      fillPct: a.maxParticipants
        ? Math.min(
            100,
            Math.round((a._count.participants / a.maxParticipants) * 100),
          )
        : null,
    }));

    const scope = { airdropId: q.airdropId, search: q.search };
    const base = this.where(userId, scope, true);
    const weekAgo = new Date(Date.now() - 7 * DAY);
    const [grouped, thisWeek] = await Promise.all([
      this.prisma.airdropParticipant.groupBy({
        by: ["status"],
        where: base,
        _count: { _all: true },
      }),
      this.prisma.airdropParticipant.count({
        where: { AND: [base, { createdAt: { gte: weekAgo } }] },
      }),
    ]);
    const c: Record<string, number> = {
      PENDING: 0,
      ELIGIBLE: 0,
      UNDER_REVIEW: 0,
      CLAIMED: 0,
      DISQUALIFIED: 0,
    };
    for (const g of grouped)
      c[this.norm(g.status)] = (c[this.norm(g.status)] ?? 0) + g._count._all;
    const total = Object.values(c).reduce((n, v) => n + v, 0);
    const claimsVerified = await this.prisma.airdropParticipant.count({
      where: {
        AND: [base, { status: "CLAIMED", claimVerifiedAt: { not: null } }],
      },
    });
    const flagged = await this.prisma.airdropParticipant.count({
      where: { AND: [base, { riskScore: { gte: 40 } }] },
    });

    // Task completion + allocation breakdown are for one campaign: the selected one, else the busiest live one.
    const focus =
      airdrops.find((a) => a.id === q.airdropId) ??
      airdrops.find((a) => this.campaignStatus(a) === "LIVE") ??
      airdrops[0];

    let taskCompletion: unknown = null;
    let allocation: unknown = null;
    if (focus) {
      const [participants, completions, counts] = await Promise.all([
        this.prisma.airdropParticipant.count({
          where: { airdropId: focus.id },
        }),
        this.prisma.airdropTaskCompletion.groupBy({
          by: ["taskId"],
          where: { verified: true, participant: { airdropId: focus.id } },
          _count: { _all: true },
        }),
        this.prisma.airdropParticipant.groupBy({
          by: ["status"],
          where: { airdropId: focus.id },
          _count: { _all: true },
        }),
      ]);
      const done = new Map(completions.map((r) => [r.taskId, r._count._all]));
      taskCompletion = {
        campaign: { id: focus.id, title: focus.title },
        participants,
        tasks: focus.tasks.map((t) => ({
          id: t.id,
          title: t.title,
          type: t.type,
          points: t.points,
          completed: done.get(t.id) ?? 0,
          total: participants,
        })),
      };

      const active = await this.activeCounts([focus.id]);
      const per = this.baseAllocation(focus, active.get(focus.id) ?? 0);
      const n: Record<string, number> = {};
      for (const g of counts)
        n[this.norm(g.status)] = (n[this.norm(g.status)] ?? 0) + g._count._all;
      const eligible = n.ELIGIBLE ?? 0;
      const claimed = n.CLAIMED ?? 0;
      allocation = {
        campaign: { id: focus.id, title: focus.title },
        tokenName: focus.tokenName,
        totalSupply: focus.totalSupply?.toString() ?? null,
        perParticipant: per,
        committed: per != null ? per * (eligible + claimed) : null,
        rows: [
          { status: "ELIGIBLE", count: eligible, amountEach: per, note: null },
          {
            status: "PENDING",
            count: n.PENDING ?? 0,
            amountEach: null,
            note: "Partial",
          },
          {
            status: "CLAIMED",
            count: claimed,
            amountEach: null,
            note: "On-chain",
          },
          {
            status: "DISQUALIFIED",
            count: n.DISQUALIFIED ?? 0,
            amountEach: 0,
            note: null,
          },
        ],
        snapshotAt: focus.snapshotAt ?? focus.endDate,
      };
    }

    return {
      strip,
      stats: {
        totalParticipants: total,
        newThisWeek: thisWeek,
        fullyEligible: c.ELIGIBLE,
        tasksPending: c.PENDING,
        tokensClaimed: c.CLAIMED,
        // Claims whose transaction was confirmed on-chain.
        claimsVerified,
        // Entries with elevated sybil risk (score 40+).
        riskFlagged: flagged,
        underReview: c.UNDER_REVIEW,
        disqualified: c.DISQUALIFIED,
      },
      taskCompletion,
      allocation,
    };
  }

  async list(userId: string, q: AirdropParticipantsPageQueryDto) {
    const { sort = "joined", page = 1, limit = 25 } = q;
    const where = this.where(userId, q);

    // Score and allocation are derived, so those two sorts are done in memory over the filtered set.
    const derived = sort === "score" || sort === "allocation";
    const orderBy: Prisma.AirdropParticipantOrderByWithRelationInput[] =
      sort === "name"
        ? [{ user: { profile: { firstName: "asc" } } }]
        : [{ createdAt: "desc" }];
    const [items, total] = await Promise.all([
      this.prisma.airdropParticipant.findMany({
        where,
        include: this.include,
        orderBy,
        skip: derived ? 0 : (page - 1) * limit,
        take: derived ? 2000 : limit,
      }),
      this.prisma.airdropParticipant.count({ where }),
    ]);

    const counts = await this.activeCounts([
      ...new Set(items.map((i) => i.airdropId)),
    ]);
    const refs = await this.referralCounts(items.map((i) => i.id));
    let rows = items.map((p) =>
      this.row(
        p,
        this.baseAllocation(p.airdrop, counts.get(p.airdropId) ?? 0),
        refs,
      ),
    );
    if (derived) {
      rows.sort((a, b) =>
        sort === "score" ? b.score - a.score : b.allocation - a.allocation,
      );
      rows = rows.slice((page - 1) * limit, page * limit);
    }
    return {
      data: rows,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Drawer ───────────────────────────────────────────────────────────────

  async detail(id: string, userId: string) {
    const p = await this.owned(id, userId);
    const counts = await this.activeCounts([p.airdropId]);
    const base = this.baseAllocation(p.airdrop, counts.get(p.airdropId) ?? 0);
    const t = this.taskState(p);
    const refs = await this.referralCounts([p.id]);
    const qualified = refs.get(p.id) ?? 0;
    const referred = await this.prisma.airdropParticipant.count({
      where: { referredById: p.id },
    });
    const alloc = this.allocationOf(
      p,
      base,
      this.referralBonusOf(p.airdrop, qualified),
    );
    const row = this.row(p, base, refs);
    const oc = (p.onchain ?? {}) as Record<string, any>;
    const byTask = new Map(p.completions.map((c) => [c.taskId, c]));

    return {
      ...row,
      header: {
        wallet: p.walletAddress,
        walletShort: this.short(p.walletAddress),
        campaign: p.airdrop.title,
        status: row.status,
        statusLabel: row.statusLabel,
        network: p.airdrop.blockchain,
        tiles: {
          scorePct: t.score,
          tasks: `${t.done}/${t.total}`,
          allocation: alloc.total,
          joined: p.createdAt,
        },
      },
      tasksTab: {
        tasks: p.airdrop.tasks.map((task: AirdropTask) => {
          const c = byTask.get(task.id);
          return {
            id: task.id,
            title: task.title,
            description: task.description,
            type: task.type,
            points: task.points,
            isRequired: task.isRequired,
            state: c
              ? c.verified
                ? "VERIFIED"
                : "PENDING_VERIFICATION"
              : "TODO",
            proof: c?.proof ?? null,
            source: c?.source ?? null,
            earned: c?.verified ? task.points : 0,
          };
        }),
        statusStepper: [
          "ELIGIBLE",
          "PENDING",
          "UNDER_REVIEW",
          "CLAIMED",
          "DISQUALIFIED",
        ].map((s) => ({
          key: s,
          label: STATUS_LABEL[s],
          current: s === row.status,
        })),
      },
      allocationTab: {
        scorePct: t.score,
        tokenName: p.airdrop.tokenName,
        base: alloc.base,
        bonus: alloc.bonus,
        referralBonus: alloc.referralBonus,
        manualBonus: alloc.manualBonus,
        qualifiedReferrals: qualified,
        referralsTotal: referred,
        penalty: alloc.penalty,
        total: alloc.total,
      },
      risk: {
        score: p.riskScore,
        signals: p.riskSignals,
        autoFlagged: (p.reviewReason ?? "").startsWith("Auto-flagged"),
      },
      onchainTab: {
        walletAgeDays: (p.onchain as any)?.walletAgeDays ?? null,
        txCount: (p.onchain as any)?.txCount ?? null,
        tokenBalance: (p.onchain as any)?.tokenBalance ?? null,
        staked: (p.onchain as any)?.staked ?? null,
        tokenName: p.airdrop.tokenName,
        updatedAt: p.onchainUpdatedAt,
        // ETHERSCAN = fetched from the chain, MANUAL = entered by the organiser.
        source: oc.source ?? (p.onchain ? "MANUAL" : null),
        liveLookupAvailable:
          this.onchainSvc.enabled &&
          !!this.onchainSvc.chainIdOf(p.airdrop) &&
          this.onchainSvc.isEvmAddress(p.walletAddress),
        claimTxHash: p.claimTxHash,
        claimedAt: p.claimedAt,
        claimVerified: !!p.claimVerifiedAt,
        claimVerifiedAt: p.claimVerifiedAt,
        claimAmount: p.claimAmount ? Number(p.claimAmount) : null,
      },
      kycRequired: p.airdrop.requireKyc,
    };
  }

  async history(id: string, userId: string) {
    await this.owned(id, userId);
    const rows = await this.prisma.airdropParticipantActivity.findMany({
      where: { participantId: id },
      orderBy: { createdAt: "asc" },
      include: {
        actor: {
          select: {
            profile: { select: { displayName: true, firstName: true } },
          },
        },
      },
    });
    return rows.map((r) => {
      const to = r.toStatus
        ? STATUS_LABEL[this.norm(r.toStatus as AirdropParticipantStatus)]
        : null;
      return {
        id: r.id,
        action: r.action,
        label:
          r.action === "STATUS_CHANGE"
            ? r.toStatus === "ELIGIBLE"
              ? "Marked eligible"
              : (to ?? "Status updated")
            : (ACTION_LABEL[r.action] ?? r.action),
        note: r.note,
        fromStatus: r.fromStatus,
        toStatus: r.toStatus,
        actor: r.actor
          ? (r.actor.profile?.displayName ??
            r.actor.profile?.firstName ??
            "Unknown")
          : "System",
        createdAt: r.createdAt,
      };
    });
  }

  // ─── Actions ──────────────────────────────────────────────────────────────

  async setStatus(
    ids: string[],
    userId: string,
    status: AirdropParticipantStatus,
    opts: { reason?: string; txHash?: string } = {},
  ) {
    if (
      (status === "UNDER_REVIEW" || status === "DISQUALIFIED") &&
      !opts.reason?.trim()
    ) {
      throw new BadRequestException("A reason is required");
    }
    const found = await this.prisma.airdropParticipant.findMany({
      where: { id: { in: ids }, airdrop: this.ownedAirdropWhere(userId) },
      include: { airdrop: { select: { title: true, slug: true } } },
    });
    if (found.length !== new Set(ids).size)
      throw new NotFoundException("One or more participants were not found");

    for (const p of found) {
      if (
        status === "CLAIMED" &&
        this.norm(p.status) !== "ELIGIBLE" &&
        p.status !== "CLAIMED"
      ) {
        throw new BadRequestException(
          "Only eligible participants can be marked as claimed",
        );
      }
    }

    // PENDING hands control back to the automatic rules; every other status is a manual override.
    const manual = status !== "PENDING";
    if (status === "CLAIMED") {
      await this.markClaimed(found, userId, opts.txHash);
    } else {
      await this.prisma.airdropParticipant.updateMany({
        where: { id: { in: ids } },
        data: {
          status,
          statusLocked: manual,
          verifiedAt: status === "ELIGIBLE" ? new Date() : null,
          reviewReason:
            status === "UNDER_REVIEW" || status === "DISQUALIFIED"
              ? opts.reason
              : null,
        },
      });
    }
    for (const p of found) {
      if (this.norm(p.status) === status) continue;
      await this.eligibility.log(p.id, "STATUS_CHANGE", {
        actorId: userId,
        fromStatus: p.status,
        toStatus: status,
        note: opts.reason ?? opts.txHash ?? null,
      });
      if (status === "PENDING") await this.eligibility.recompute(p.id);
      else await this.eligibility.onStatusChanged(p.id);

      const type =
        status === "ELIGIBLE"
          ? "AIRDROP_ELIGIBLE"
          : status === "DISQUALIFIED"
            ? "AIRDROP_DISQUALIFIED"
            : status === "CLAIMED"
              ? "AIRDROP_CLAIMED"
              : null;
      if (type) {
        this.notifications
          .notify(
            p.userId,
            type,
            status === "ELIGIBLE"
              ? "You're eligible"
              : status === "CLAIMED"
                ? "Tokens claimed"
                : "Entry disqualified",
            status === "DISQUALIFIED"
              ? `${p.airdrop.title}: ${opts.reason}`
              : p.airdrop.title,
            { airdropId: p.airdropId, link: `/airdrops/${p.airdrop.slug}` },
          )
          .catch(() => {});
      }
    }
    return { updated: found.length, status };
  }

  async verifyTask(
    id: string,
    taskId: string,
    userId: string,
    verified: boolean,
  ) {
    const p = await this.owned(id, userId);
    const task = p.airdrop.tasks.find((t) => t.id === taskId);
    if (!task) throw new NotFoundException("Task not found");
    if (p.status === "DISQUALIFIED" || p.status === "CLAIMED") {
      throw new BadRequestException("This entry can no longer be changed");
    }

    if (verified) {
      await this.prisma.airdropTaskCompletion.upsert({
        where: { participantId_taskId: { participantId: id, taskId } },
        update: {
          verified: true,
          verifiedAt: new Date(),
          verifiedById: userId,
        },
        create: {
          participantId: id,
          taskId,
          verified: true,
          source: "OWNER",
          verifiedAt: new Date(),
          verifiedById: userId,
        },
      });
    } else {
      await this.prisma.airdropTaskCompletion.deleteMany({
        where: { participantId: id, taskId },
      });
    }
    await this.eligibility.log(
      id,
      verified ? "TASK_VERIFIED" : "TASK_UNVERIFIED",
      { actorId: userId, note: task.title },
    );
    await this.eligibility.recompute(id);
    return this.detail(id, userId);
  }

  /**
   * Marks participants as claimed. With a chain provider configured the transaction is checked
   * (succeeded and paid the token to the participant's wallet); without one it is accepted as given.
   */
  private async markClaimed(
    found: { id: string; airdropId: string; walletAddress: string | null }[],
    userId: string,
    txHash?: string,
  ) {
    if (txHash && found.length > 1) {
      throw new BadRequestException(
        "A transaction hash belongs to one participant. Mark them one at a time",
      );
    }
    const airdrops = new Map(
      (
        await this.prisma.airdrop.findMany({
          where: { id: { in: [...new Set(found.map((f) => f.airdropId))] } },
        })
      ).map((a) => [a.id, a]),
    );

    for (const p of found) {
      const a = airdrops.get(p.airdropId)!;
      const canVerify =
        this.onchainSvc.enabled &&
        !!this.onchainSvc.chainIdOf(a) &&
        this.onchainSvc.isEvmAddress(p.walletAddress);
      let verifiedAt: Date | null = null;
      let amount: number | null = null;
      if (canVerify) {
        if (!txHash) {
          throw new BadRequestException(
            "Provide the claim transaction hash so it can be confirmed on-chain",
          );
        }
        const check = await this.onchainSvc.verifyClaim(
          a,
          p.walletAddress!,
          txHash,
        );
        if (!check.ok) {
          throw new BadRequestException(
            `The claim transaction could not be confirmed (${check.reason})`,
          );
        }
        verifiedAt = new Date();
        amount = check.amount || null;
      }
      try {
        await this.prisma.airdropParticipant.update({
          where: { id: p.id },
          data: {
            status: "CLAIMED",
            statusLocked: true,
            verifiedAt: new Date(),
            reviewReason: null,
            claimedAt: new Date(),
            claimTxHash: txHash ?? null,
            claimVerifiedAt: verifiedAt,
            claimAmount: amount,
          },
        });
      } catch (e) {
        if ((e as { code?: string }).code === "P2002") {
          throw new BadRequestException(
            "That transaction hash was already used for another participant",
          );
        }
        throw e;
      }
      await this.eligibility.log(p.id, "CLAIM_RECORDED", {
        actorId: userId,
        note: verifiedAt
          ? `Confirmed on-chain${amount ? ` (${amount})` : ""}`
          : "Recorded without on-chain confirmation",
      });
    }
  }

  /** Re-checks a recorded claim transaction on-chain (for claims saved before a provider was set up). */
  async verifyClaim(id: string, userId: string) {
    const p = await this.owned(id, userId);
    if (p.status !== "CLAIMED" || !p.claimTxHash) {
      throw new BadRequestException(
        "This participant has no recorded claim transaction",
      );
    }
    if (!p.walletAddress) throw new BadRequestException("No wallet on record");
    const check = await this.onchainSvc.verifyClaim(
      p.airdrop,
      p.walletAddress,
      p.claimTxHash,
    );
    if (!check.ok)
      throw new BadRequestException(
        `The claim transaction could not be confirmed (${check.reason})`,
      );
    await this.prisma.airdropParticipant.update({
      where: { id },
      data: { claimVerifiedAt: new Date(), claimAmount: check.amount || null },
    });
    await this.eligibility.log(id, "CLAIM_VERIFIED", { actorId: userId });
    return this.detail(id, userId);
  }

  /** Fetches wallet age, activity and balances from the chain. At most 50 per call. */
  async refreshOnchain(ids: string[], userId: string, force = true) {
    if (!this.onchainSvc.enabled) {
      throw new BadRequestException(
        "Live on-chain lookups aren't set up on this server",
      );
    }
    const found = await this.prisma.airdropParticipant.findMany({
      where: {
        id: { in: ids.slice(0, 50) },
        airdrop: this.ownedAirdropWhere(userId),
      },
      select: { id: true },
    });
    const results: { participantId: string; result: unknown }[] = [];
    for (const f of found) {
      results.push({
        participantId: f.id,
        result: await this.eligibility.refreshOnchain(f.id, force),
      });
    }
    return { refreshed: results.length, results };
  }

  async setKyc(id: string, userId: string, verified: boolean) {
    await this.owned(id, userId);
    await this.prisma.airdropParticipant.update({
      where: { id },
      data: { kycVerifiedAt: verified ? new Date() : null },
    });
    await this.eligibility.log(id, verified ? "KYC_VERIFIED" : "KYC_REMOVED", {
      actorId: userId,
    });
    await this.eligibility.recompute(id);
    return this.detail(id, userId);
  }

  async adjust(id: string, userId: string, dto: AllocationAdjustmentDto) {
    const p = await this.owned(id, userId);
    if (p.status === "CLAIMED")
      throw new BadRequestException(
        "Allocation is final once tokens are claimed",
      );
    await this.prisma.airdropParticipant.update({
      where: { id },
      data: {
        ...(dto.bonus !== undefined && { bonusAmount: dto.bonus }),
        ...(dto.penalty !== undefined && { penaltyAmount: dto.penalty }),
      },
    });
    await this.eligibility.log(id, "ADJUSTED", {
      actorId: userId,
      note: `bonus ${dto.bonus ?? p.bonusAmount}, penalty ${dto.penalty ?? p.penaltyAmount}`,
    });
    return this.detail(id, userId);
  }

  async setOnchain(id: string, userId: string, dto: OnchainDataDto) {
    await this.owned(id, userId);
    await this.prisma.airdropParticipant.update({
      where: { id },
      data: {
        onchain: { ...dto, source: "MANUAL" } as Prisma.InputJsonValue,
        onchainUpdatedAt: new Date(),
      },
    });
    await this.eligibility.log(id, "ONCHAIN_UPDATED", {
      actorId: userId,
      note: "Entered by hand",
    });
    await this.eligibility.assessRisk(id);
    await this.eligibility.recompute(id);
    return this.detail(id, userId);
  }

  /** Nudges a participant to finish their remaining tasks (once a day at most). */
  async remind(id: string, userId: string) {
    const p = await this.owned(id, userId);
    if (!p.airdrop.allowParticipantMessaging) {
      throw new BadRequestException(
        "Participant messaging is disabled for this campaign",
      );
    }
    if (this.norm(p.status) !== "PENDING") {
      throw new BadRequestException(
        "Only participants with tasks pending can be reminded",
      );
    }
    const last = await this.prisma.airdropParticipantActivity.findFirst({
      where: { participantId: id, action: "REMINDER_SENT" },
      orderBy: { createdAt: "desc" },
    });
    if (last && Date.now() - last.createdAt.getTime() < REMIND_COOLDOWN_MS) {
      throw new BadRequestException(
        "A reminder was already sent in the last 24 hours",
      );
    }
    const t = this.taskState(p);
    const remaining = p.airdrop.tasks
      .filter((x) => !t.verified.has(x.id) && x.isRequired)
      .map((x) => x.title);
    await this.notifications.notify(
      p.userId,
      "AIRDROP_REMINDER",
      `Finish your tasks: ${p.airdrop.title}`,
      remaining.length
        ? `Still to do: ${remaining.slice(0, 5).join(", ")}`
        : "Your tasks are awaiting verification.",
      { airdropId: p.airdropId, link: `/airdrops/${p.airdrop.slug}` },
    );
    await this.eligibility.log(id, "REMINDER_SENT", { actorId: userId });
    return { sent: true, remaining: remaining.length };
  }

  async message(userId: string, participantIds: string[], message: string) {
    const ps = await this.prisma.airdropParticipant.findMany({
      where: {
        id: { in: participantIds },
        airdrop: this.ownedAirdropWhere(userId),
      },
      include: {
        airdrop: { select: { title: true, allowParticipantMessaging: true } },
      },
    });
    if (!ps.length) throw new BadRequestException("No recipients found");
    let sent = 0;
    const skipped: { participantId: string; reason: string }[] = [];
    for (const p of ps) {
      if (!p.airdrop.allowParticipantMessaging) {
        skipped.push({ participantId: p.id, reason: "MESSAGING_DISABLED" });
        continue;
      }
      const subject = `Airdrop: ${p.airdrop.title}`.slice(0, 120);
      let conv = await this.prisma.conversation.findFirst({
        where: {
          subject,
          AND: [
            { participants: { some: { userId } } },
            { participants: { some: { userId: p.userId } } },
          ],
        },
        select: { id: true },
      });
      if (!conv) {
        conv = await this.prisma.conversation.create({
          data: {
            subject,
            category: "AIRDROP",
            participants: {
              createMany: { data: [{ userId }, { userId: p.userId }] },
            },
          },
          select: { id: true },
        });
      }
      await this.messaging.sendMessage(conv.id, userId, message);
      sent++;
    }
    return { sent, skipped };
  }

  async emailAll(userId: string, dto: EmailParticipantsDto) {
    const where: Prisma.AirdropParticipantWhereInput = dto.participantIds
      ?.length
      ? {
          id: { in: dto.participantIds },
          airdrop: this.ownedAirdropWhere(userId),
        }
      : this.where(userId, { airdropId: dto.airdropId, status: dto.status });
    const rows = await this.prisma.airdropParticipant.findMany({
      where,
      include: {
        user: {
          select: {
            email: true,
            profile: { select: { displayName: true, firstName: true } },
          },
        },
      },
      take: 500,
    });
    if (!rows.length) throw new BadRequestException("No recipients found");
    const seen = new Set<string>();
    let queued = 0;
    for (const r of rows) {
      const to = r.user.email;
      if (!to || seen.has(to)) continue;
      seen.add(to);
      await this.email
        .sendNotificationEmail(
          to,
          r.user.profile?.displayName ?? r.user.profile?.firstName ?? "there",
          dto.subject,
          dto.message,
        )
        .catch(() => {});
      queued++;
    }
    return { queued };
  }

  async exportCsv(userId: string, q: AirdropParticipantsPageQueryDto) {
    const items = await this.prisma.airdropParticipant.findMany({
      where: this.where(userId, q),
      include: this.include,
      orderBy: { createdAt: "desc" },
      take: 20000,
    });
    const counts = await this.activeCounts([
      ...new Set(items.map((i) => i.airdropId)),
    ]);
    const header = [
      "Name",
      "Username",
      "Email",
      "Campaign",
      "Status",
      "Tasks done",
      "Tasks total",
      "Score",
      "Allocation",
      "Wallet",
      "KYC verified",
      "Joined",
    ];
    const refs = await this.referralCounts(items.map((i) => i.id));
    const rows = items.map((p) => {
      const r = this.row(
        p,
        this.baseAllocation(p.airdrop, counts.get(p.airdropId) ?? 0),
        refs,
      );
      return [
        r.participant.name ?? "",
        r.participant.username ?? "",
        r.participant.email,
        r.campaign.title,
        r.statusLabel,
        String(r.tasks.done),
        String(r.tasks.total),
        String(r.score),
        String(r.allocation),
        r.wallet ?? "",
        r.verified ? "Yes" : "No",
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
}
