import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { AirdropParticipantStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { OnchainService } from "./onchain.service";

const AUTO_FLAG_AT = 70;
const AUTO_RELEASE_BELOW = 40;
const ONCHAIN_FRESH_MS = 60 * 60 * 1000;
const AUTO_FLAG_PREFIX = "Auto-flagged";

/** Derives a participant's status from their verified tasks (unless the owner set it by hand). */
@Injectable()
export class AirdropEligibilityService {
  private readonly logger = new Logger(AirdropEligibilityService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private onchain: OnchainService,
  ) {}

  async log(
    participantId: string,
    action: string,
    data: {
      actorId?: string | null;
      fromStatus?: string | null;
      toStatus?: string | null;
      note?: string | null;
    } = {},
  ) {
    await this.prisma.airdropParticipantActivity
      .create({ data: { participantId, action, ...data } })
      .catch(() => {});
  }

  /** Points earned / points available, 0-100. A campaign with no tasks scores 100. */
  scoreOf(
    tasks: { id: string; points: number }[],
    verifiedTaskIds: Set<string>,
  ): { score: number; done: number; total: number } {
    const total = tasks.length;
    const done = tasks.filter((t) => verifiedTaskIds.has(t.id)).length;
    const available = tasks.reduce((n, t) => n + t.points, 0);
    const earned = tasks
      .filter((t) => verifiedTaskIds.has(t.id))
      .reduce((n, t) => n + t.points, 0);
    const score =
      total === 0
        ? 100
        : available
          ? Math.round((earned / available) * 100)
          : 0;
    return { score, done, total };
  }

  /** Referrals that count: the referred person completed the campaign requirements. */
  async qualifiedReferrals(participantId: string): Promise<number> {
    return this.prisma.airdropParticipant.count({
      where: {
        referredById: participantId,
        status: { in: ["ELIGIBLE", "VERIFIED", "CLAIMED"] },
      },
    });
  }

  // ─── Automatic task checks ────────────────────────────────────────────────

  /**
   * Tasks the platform can check by itself: holding a minimum balance (from on-chain data) and
   * referring N qualified people. Automatic completions are also withdrawn if the condition stops holding.
   */
  async evaluateAutoTasks(participantId: string) {
    const p = await this.prisma.airdropParticipant.findUnique({
      where: { id: participantId },
      include: {
        airdrop: { include: { tasks: true } },
        completions: true,
      },
    });
    if (!p) return;
    const balance = Number(
      (p.onchain as { tokenBalance?: number } | null)?.tokenBalance ?? NaN,
    );
    const referrals = await this.qualifiedReferrals(p.id);

    for (const task of p.airdrop.tasks) {
      let met: boolean | null = null;
      if (task.minBalance != null)
        met = !Number.isNaN(balance) && balance >= Number(task.minBalance);
      else if (task.minReferrals != null) met = referrals >= task.minReferrals;
      if (met === null) continue;

      const existing = p.completions.find((c) => c.taskId === task.id);
      if (met && !existing?.verified) {
        await this.prisma.airdropTaskCompletion.upsert({
          where: {
            participantId_taskId: { participantId: p.id, taskId: task.id },
          },
          update: { verified: true, source: "AUTO", verifiedAt: new Date() },
          create: {
            participantId: p.id,
            taskId: task.id,
            verified: true,
            source: "AUTO",
            verifiedAt: new Date(),
          },
        });
        await this.log(p.id, "TASK_VERIFIED", {
          note: `${task.title} (automatic)`,
        });
      } else if (!met && existing?.verified && existing.source === "AUTO") {
        await this.prisma.airdropTaskCompletion.delete({
          where: { id: existing.id },
        });
        await this.log(p.id, "TASK_UNVERIFIED", {
          note: `${task.title} (no longer met)`,
        });
      }
    }
  }

  // ─── Status rules ─────────────────────────────────────────────────────────

  /**
   * Re-evaluates a participant. Eligible once every required task is verified
   * (and identity is verified when the campaign asks for it). Manual overrides are kept.
   */
  async recompute(
    participantId: string,
  ): Promise<AirdropParticipantStatus | null> {
    await this.evaluateAutoTasks(participantId);
    const p = await this.prisma.airdropParticipant.findUnique({
      where: { id: participantId },
      include: {
        user: { select: { isVerified: true } },
        airdrop: {
          select: {
            requireKyc: true,
            title: true,
            tasks: { select: { id: true, isRequired: true } },
          },
        },
        completions: { where: { verified: true }, select: { taskId: true } },
      },
    });
    if (!p || p.statusLocked) return p?.status ?? null;
    if (
      p.status === "CLAIMED" ||
      p.status === "DISQUALIFIED" ||
      p.status === "UNDER_REVIEW"
    ) {
      return p.status;
    }

    const verified = new Set(p.completions.map((c) => c.taskId));
    const tasksDone = p.airdrop.tasks
      .filter((t) => t.isRequired)
      .every((t) => verified.has(t.id));
    // Identity counts when the organiser marked it, or the account is verified on the platform.
    const kycOk =
      !p.airdrop.requireKyc || !!p.kycVerifiedAt || p.user.isVerified;
    const next: AirdropParticipantStatus =
      tasksDone && kycOk ? "ELIGIBLE" : "PENDING";

    if (next !== p.status) {
      await this.prisma.airdropParticipant.update({
        where: { id: p.id },
        data: {
          status: next,
          verifiedAt: next === "ELIGIBLE" ? new Date() : null,
          ...(p.user.isVerified &&
            !p.kycVerifiedAt &&
            p.airdrop.requireKyc && { kycVerifiedAt: new Date() }),
        },
      });
      await this.log(p.id, "STATUS_CHANGE", {
        fromStatus: p.status,
        toStatus: next,
        note:
          next === "ELIGIBLE"
            ? "All required tasks completed"
            : "Requirements no longer met",
      });
      await this.onStatusChanged(p.id);
    }
    return next;
  }

  /** A referral may have just qualified (or stopped qualifying): update the person who referred them. */
  async onStatusChanged(participantId: string) {
    const p = await this.prisma.airdropParticipant.findUnique({
      where: { id: participantId },
      select: {
        referredById: true,
        status: true,
        airdrop: { select: { title: true } },
      },
    });
    if (!p?.referredById) return;
    await this.recompute(p.referredById);
    if (p.status === "ELIGIBLE") {
      const referrer = await this.prisma.airdropParticipant.findUnique({
        where: { id: p.referredById },
        select: { userId: true, airdropId: true },
      });
      if (referrer) {
        this.notifications
          .notify(
            referrer.userId,
            "AIRDROP_REFERRAL_QUALIFIED",
            "A referral qualified",
            `Someone you referred completed "${p.airdrop.title}".`,
            {
              airdropId: referrer.airdropId,
            },
          )
          .catch(() => {});
      }
    }
  }

  // ─── Sybil risk ───────────────────────────────────────────────────────────

  /**
   * Scores how likely an entry is to be a duplicate or throwaway account, from signals the
   * platform already has. High scores move the entry to Under Review for the organiser to decide.
   */
  async assessRisk(participantId: string) {
    const p = await this.prisma.airdropParticipant.findUnique({
      where: { id: participantId },
      include: {
        user: { select: { createdAt: true } },
        referredBy: { select: { ipHash: true } },
      },
    });
    if (!p) return;

    const signals: { code: string; points: number }[] = [];
    if (p.ipHash) {
      const sameNetwork = await this.prisma.airdropParticipant.count({
        where: { airdropId: p.airdropId, ipHash: p.ipHash, id: { not: p.id } },
      });
      if (sameNetwork >= 4)
        signals.push({ code: "SHARED_NETWORK_MANY", points: 50 });
      else if (sameNetwork >= 2)
        signals.push({ code: "SHARED_NETWORK", points: 30 });
      if (p.referredBy?.ipHash && p.referredBy.ipHash === p.ipHash) {
        signals.push({ code: "REFERRER_SAME_NETWORK", points: 40 });
      }
    }
    if (p.createdAt.getTime() - p.user.createdAt.getTime() < 24 * 3_600_000) {
      signals.push({ code: "NEW_ACCOUNT", points: 20 });
    }
    const oc = (p.onchain ?? {}) as {
      walletAgeDays?: number | null;
      txCount?: number | null;
    };
    if (typeof oc.walletAgeDays === "number" && oc.walletAgeDays < 7)
      signals.push({ code: "NEW_WALLET", points: 25 });
    if (typeof oc.txCount === "number" && oc.txCount <= 2)
      signals.push({ code: "LOW_ACTIVITY_WALLET", points: 15 });

    const score = Math.min(
      100,
      signals.reduce((n, s) => n + s.points, 0),
    );
    const codes = signals.map((s) => s.code);
    const changed =
      score !== p.riskScore || codes.join() !== p.riskSignals.join();
    if (changed) {
      await this.prisma.airdropParticipant.update({
        where: { id: p.id },
        data: { riskScore: score, riskSignals: codes },
      });
    }

    // Never override a decision the organiser made by hand.
    if (p.statusLocked) return;
    const autoFlagged =
      p.status === "UNDER_REVIEW" &&
      (p.reviewReason ?? "").startsWith(AUTO_FLAG_PREFIX);
    if (
      score >= AUTO_FLAG_AT &&
      (p.status === "PENDING" || p.status === "ELIGIBLE")
    ) {
      await this.prisma.airdropParticipant.update({
        where: { id: p.id },
        data: {
          status: "UNDER_REVIEW",
          reviewReason: `${AUTO_FLAG_PREFIX}: ${codes.join(", ")}`,
          verifiedAt: null,
        },
      });
      await this.log(p.id, "STATUS_CHANGE", {
        fromStatus: p.status,
        toStatus: "UNDER_REVIEW",
        note: `${AUTO_FLAG_PREFIX} (risk ${score}): ${codes.join(", ")}`,
      });
      await this.onStatusChanged(p.id);
    } else if (autoFlagged && score < AUTO_RELEASE_BELOW) {
      await this.prisma.airdropParticipant.update({
        where: { id: p.id },
        data: { status: "PENDING", reviewReason: null },
      });
      await this.log(p.id, "STATUS_CHANGE", {
        fromStatus: "UNDER_REVIEW",
        toStatus: "PENDING",
        note: "Risk cleared",
      });
      await this.recompute(p.id);
    }
  }

  // ─── On-chain refresh ─────────────────────────────────────────────────────

  async refreshOnchain(participantId: string, force = false) {
    const p = await this.prisma.airdropParticipant.findUnique({
      where: { id: participantId },
      include: { airdrop: true },
    });
    if (!p) return { skipped: "NOT_FOUND" as const };
    if (!this.onchain.enabled) return { skipped: "NOT_CONFIGURED" as const };
    if (!p.walletAddress) return { skipped: "NO_WALLET" as const };
    if (
      !force &&
      p.onchainUpdatedAt &&
      Date.now() - p.onchainUpdatedAt.getTime() < ONCHAIN_FRESH_MS
    ) {
      return { skipped: "FRESH" as const };
    }

    const { data, errors } = await this.onchain.wallet(
      p.airdrop,
      p.walletAddress,
    );
    const had = (p.onchain ?? {}) as Record<string, unknown>;
    const merged = { ...had };
    for (const [k, v] of Object.entries(data)) if (v !== null) merged[k] = v;
    const gotAny = Object.values(data).some((v) => v !== null);
    if (gotAny) {
      await this.prisma.airdropParticipant.update({
        where: { id: p.id },
        data: {
          onchain: { ...merged, source: "ETHERSCAN" } as Prisma.InputJsonValue,
          onchainUpdatedAt: new Date(),
        },
      });
      await this.log(p.id, "ONCHAIN_UPDATED", {
        note: "Fetched from the chain",
      });
      await this.assessRisk(p.id);
      await this.recompute(p.id);
    }
    return { updated: gotAny, errors };
  }

  // ─── Scheduled jobs ───────────────────────────────────────────────────────

  /** Accounts verified on the platform after joining become eligible without any action. */
  @Cron(CronExpression.EVERY_HOUR, { name: "airdrop-kyc-sync" })
  async syncPlatformVerification() {
    const rows = await this.prisma.airdropParticipant.findMany({
      where: {
        status: "PENDING",
        statusLocked: false,
        user: { isVerified: true },
        airdrop: { requireKyc: true },
      },
      select: { id: true },
      take: 500,
    });
    for (const r of rows) await this.recompute(r.id).catch(() => {});
  }

  /** Keeps on-chain figures fresh for live campaigns, slowly enough to respect the provider's limits. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: "airdrop-onchain-refresh" })
  async refreshLiveCampaigns() {
    if (!this.onchain.enabled) return;
    const staleBefore = new Date(Date.now() - 7 * 24 * 3_600_000);
    const now = new Date();
    const rows = await this.prisma.airdropParticipant.findMany({
      where: {
        walletAddress: { not: null },
        status: { in: ["PENDING", "ELIGIBLE", "UNDER_REVIEW"] },
        OR: [
          { onchainUpdatedAt: null },
          { onchainUpdatedAt: { lt: staleBefore } },
        ],
        airdrop: {
          status: "PUBLISHED",
          deletedAt: null,
          startDate: { lte: now },
          OR: [{ endDate: null }, { endDate: { gte: now } }],
        },
      },
      select: { id: true },
      orderBy: { onchainUpdatedAt: { sort: "asc", nulls: "first" } },
      take: 150,
    });
    for (const r of rows) {
      try {
        await this.refreshOnchain(r.id, true);
      } catch (e) {
        this.logger.warn(
          `On-chain refresh failed for ${r.id}: ${(e as Error).message}`,
        );
      }
    }
  }
}
