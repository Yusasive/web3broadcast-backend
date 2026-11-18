import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Form, FormResponse } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { csvCell } from "../multi-token-sender/sender-csv";
import { FormResponsesService } from "./form-responses.service";
import { LeaderboardQueryDto } from "./dto/forms.dto";

type Obj = Record<string, any>;
type Resp = FormResponse & {
  walletVerified?: boolean;
  user: {
    createdAt: Date;
    profile: {
      displayName: string | null;
      username: string | null;
      firstName: string | null;
      lastName: string | null;
      country: string | null;
    } | null;
    walletConnections: { walletAddress: string }[];
  } | null;
};
const WINDOW_MS = { DAILY: 86_400_000, WEEKLY: 7 * 86_400_000 } as const;
/** Default share of the pool per rank: 30/20/15/10/10 % (85% of the pool, the rest stays unallocated). */
const DEFAULT_SPLIT = [30, 20, 15, 10, 10];
const MAX_ROWS = 5000;
const MEDAL = ["GOLD", "SILVER", "BRONZE"];

const mmss = (s: number | null) =>
  s == null ? null : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const num = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 4 });

/** "500 USDT" → {amount: 500, unit: "USDT"} */
export function parsePool(
  pool: unknown,
): { amount: number; unit: string } | null {
  const m = String(pool ?? "")
    .trim()
    .match(/^([\d,]*\.?\d+)\s*(.*)$/);
  return m
    ? { amount: Number(m[1].replace(/,/g, "")), unit: m[2].trim() }
    : null;
}

@Injectable()
export class QuizLeaderboardService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private responses: FormResponsesService,
  ) {}

  private async quiz(userId: string, id: string) {
    const f = await this.prisma.form.findFirst({
      where: { id, ownerId: userId, deletedAt: null, type: "QUIZ" },
    });
    if (!f) throw new NotFoundException("Quiz not found");
    return f;
  }

  // ─── rewards ─────────────────────────────────────────────────────────────────

  private rewardPlan(f: Form) {
    const r = f.reward as Obj | null;
    if (!r?.enabled) return null;
    const pool = parsePool(r.pool);
    if (!pool) return null;
    const split: number[] =
      Array.isArray(r.split) && r.split.length
        ? r.split.map(Number)
        : DEFAULT_SPLIT;
    return {
      pool,
      split,
      label:
        `${num(pool.amount)} ${pool.unit} reward pool · top ${split.length} by score`.replace(
          "  ",
          " ",
        ),
      amountForRank: (rank: number) =>
        rank >= 1 && rank <= split.length
          ? (pool.amount * split[rank - 1]) / 100
          : 0,
      unit: pool.unit,
    };
  }

  // ─── left list ───────────────────────────────────────────────────────────────

  async list(userId: string) {
    const quizzes = await this.prisma.form.findMany({
      where: { ownerId: userId, deletedAt: null, type: "QUIZ" },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, title: true, status: true, endAt: true },
    });
    const c = await this.prisma.formResponse.groupBy({
      by: ["formId"],
      where: { formId: { in: quizzes.map((q) => q.id) }, score: { not: null } },
      _count: { _all: true },
    });
    const m = new Map(c.map((x) => [x.formId, x._count._all]));
    return {
      items: quizzes.map((q) => {
        const n = m.get(q.id) ?? 0;
        const status =
          q.status === "LIVE" && q.endAt && q.endAt.getTime() <= Date.now()
            ? "ENDED"
            : q.status;
        return {
          id: q.id,
          title: q.title || "Untitled",
          status,
          participants: n,
          subtitle: `${status === "LIVE" ? "Live" : status === "ENDED" ? "Ended" : "Draft"} · ${n} participants`,
        };
      }),
    };
  }

  // ─── ranking ─────────────────────────────────────────────────────────────────

  async load(f: Form, period: "GLOBAL" | "DAILY" | "WEEKLY") {
    const rows = (await this.prisma.formResponse.findMany({
      where: {
        formId: f.id,
        score: { not: null },
        ...(period !== "GLOBAL" && {
          createdAt: { gte: new Date(Date.now() - WINDOW_MS[period]) },
        }),
      },
      include: {
        user: {
          select: {
            createdAt: true,
            profile: {
              select: {
                displayName: true,
                username: true,
                firstName: true,
                lastName: true,
                country: true,
              },
            },
            walletConnections: {
              where: { isPrimary: true },
              take: 1,
              select: { walletAddress: true },
            },
          },
        },
      },
      take: MAX_ROWS,
    })) as Resp[];
    const att = await this.prisma.formAttempt.findMany({
      where: {
        formId: f.id,
        walletAddress: {
          in: rows.map((r) => r.walletAddress).filter((w): w is string => !!w),
        },
      },
      select: { walletAddress: true, walletVerified: true },
    });
    const ver = new Map(att.map((x) => [x.walletAddress, x.walletVerified]));
    for (const r of rows)
      r.walletVerified = r.walletAddress
        ? (ver.get(r.walletAddress) ?? false)
        : false;
    return rows;
  }

  private shape(f: Form, r: Resp) {
    const since = f.publishedAt ?? f.createdAt;
    const p = r.user?.profile;
    const name =
      p?.displayName ||
      [p?.firstName, p?.lastName].filter(Boolean).join(" ") ||
      p?.username ||
      (r.walletAddress
        ? `${r.walletAddress.slice(0, 6)}...${r.walletAddress.slice(-4)}`
        : "Anonymous");
    return {
      r,
      name,
      country: r.country ?? p?.country ?? null,
      membership: r.user && r.user.createdAt < since ? "EXISTING" : "NEW",
    };
  }

  /** Ranks by score (ties → faster time → earlier submission); filters narrow the ranked set. */
  rank(f: Form, rows: Resp[], q: LeaderboardQueryDto) {
    const passing = Number(((f.settings as Obj) ?? {}).passingScore ?? 60);
    const plan = this.rewardPlan(f);
    const needSocial = !!(f.socialTasks as Obj | null)?.enabled;
    const shaped = rows.map((r) => this.shape(f, r));
    const filtered = shaped
      .filter(
        (x) =>
          !q.members ||
          q.members === "ALL" ||
          x.membership === (q.members === "NEW" ? "NEW" : "EXISTING"),
      )
      .filter((x) => !q.country || x.country === q.country)
      .sort(
        (a, b) =>
          (b.r.score ?? 0) - (a.r.score ?? 0) ||
          (a.r.timeSpentSec ?? 1e9) - (b.r.timeSpentSec ?? 1e9) ||
          a.r.createdAt.getTime() - b.r.createdAt.getTime(),
      );
    let paid = 0;
    const ranked = filtered.map((x, i) => {
      const rank = i + 1;
      const passed = (x.r.score ?? 0) >= passing;
      const socialOk = !needSocial || x.r.socialTasksDone === true;
      // A reward slot goes to the next eligible participant: must pass (and finish required social tasks).
      let amount = 0;
      // Duplicate-IP / device-match entries stay ranked but are skipped for rewards unless the owner includes them.
      const flagged = x.r.flags.some(
        (fl) => fl === "DUPLICATE_IP" || fl === "DEVICE_MATCH",
      );
      if (
        plan &&
        passed &&
        socialOk &&
        !(flagged && !q.includeFlagged) &&
        paid < plan.split.length
      )
        amount = plan.amountForRank(++paid);
      return {
        id: x.r.id,
        rank,
        medal: MEDAL[i] ?? null,
        participant: x.name,
        userId: x.r.userId,
        walletAddress:
          x.r.walletAddress ??
          x.r.user?.walletConnections[0]?.walletAddress ??
          null,
        score: x.r.score,
        passed,
        time: mmss(x.r.timeSpentSec),
        timeSpentSec: x.r.timeSpentSec,
        country: x.country,
        socialTasks: needSocial
          ? x.r.socialTasksDone
            ? "COMPLETED"
            : "INCOMPLETE"
          : null,
        membership: x.membership,
        membershipLabel:
          x.membership === "NEW" ? "New user" : "Existing member",
        flags: x.r.flags,
        walletVerified: !!x.r.walletVerified,
        rewardBlocked:
          flagged && !q.includeFlagged && passed ? "FLAGGED" : null,
        rewardAmount: amount || null,
        rewardLabel:
          amount && plan ? `${num(amount)} ${plan.unit}`.trim() : null,
        winnerRank: amount ? paid : null,
        publishedReward: x.r.rewardAmount,
      };
    });
    return { ranked, passing, plan };
  }

  // ─── page ────────────────────────────────────────────────────────────────────

  async board(userId: string, formId: string, q: LeaderboardQueryDto) {
    const f = await this.quiz(userId, formId);
    const period = q.period ?? "GLOBAL";
    const rows = await this.load(f, period);
    const passing = Number(((f.settings as Obj) ?? {}).passingScore ?? 60);
    // Stat cards describe the period, independent of the member/country dropdowns.
    const passed = rows.filter((r) => (r.score ?? 0) >= passing).length;
    const avg = rows.length
      ? Math.round(rows.reduce((s, r) => s + (r.score ?? 0), 0) / rows.length)
      : null;
    const { ranked, plan } = this.rank(f, rows, q);
    const items =
      q.sort === "time"
        ? [...ranked].sort(
            (a, b) =>
              (a.timeSpentSec ?? 1e9) - (b.timeSpentSec ?? 1e9) ||
              b.score! - a.score!,
          )
        : ranked;
    const status =
      f.status === "LIVE" && f.endAt && f.endAt.getTime() <= Date.now()
        ? "ENDED"
        : f.status;
    return {
      id: f.id,
      title: f.title,
      status,
      type: "QUIZ",
      passingScore: passing,
      rewardSummary: plan?.label ?? null,
      empty: rows.length === 0 && status === "DRAFT",
      emptyMessage:
        status === "DRAFT"
          ? "This quiz hasn't been published, so there are no participants to rank."
          : null,
      period,
      stats: {
        participants: rows.length,
        passed,
        failed: rows.length - passed,
        avgScore: avg,
      },
      countries: [
        ...new Set(
          rows
            .map((r) => this.shape(f, r).country)
            .filter((c): c is string => !!c),
        ),
      ].sort(),
      items,
      winnersPublishedAt: f.winnersPublishedAt,
    };
  }

  // ─── drawer ──────────────────────────────────────────────────────────────────

  async detail(userId: string, responseId: string, q: LeaderboardQueryDto) {
    const base = await this.prisma.formResponse.findFirst({
      where: {
        id: responseId,
        form: { ownerId: userId, type: "QUIZ", deletedAt: null },
      },
      include: { form: true },
    });
    if (!base) throw new NotFoundException("Response not found");
    const f = base.form;
    const rows = await this.load(f, q.period ?? "GLOBAL");
    const { ranked, passing } = this.rank(f, rows, q);
    const mine = ranked.find((x) => x.id === responseId);
    const d = await this.responses.detail(userId, responseId);
    return {
      rank: mine?.rank ?? null,
      rankNote: mine
        ? `Rank #${mine.rank} in current view`
        : "Not in the current view",
      participant: d.participant,
      form: d.form,
      result: {
        score: base.score,
        passed: (base.score ?? 0) >= passing,
        scoreLabel: `${base.score}% (${(base.score ?? 0) >= passing ? "Passed" : "Failed"})`,
        time: mmss(base.timeSpentSec),
        country: mine?.country ?? base.country,
        socialTasks: mine?.socialTasks ?? null,
        membership: mine?.membershipLabel ?? null,
      },
      reward: mine?.rewardLabel
        ? {
            label: mine.rewardLabel,
            note: `Awarded for rank #${mine.winnerRank} in this quiz's reward pool`,
          }
        : null,
      flags: d.flags,
      answers: d.responses,
      canNotify: !!base.userId && !!mine?.rewardLabel,
    };
  }

  // ─── actions ─────────────────────────────────────────────────────────────────

  /** Tells one winner about their reward (in-app, respecting their notification settings). */
  async notify(userId: string, responseId: string, q: LeaderboardQueryDto) {
    const base = await this.prisma.formResponse.findFirst({
      where: {
        id: responseId,
        form: { ownerId: userId, type: "QUIZ", deletedAt: null },
      },
      include: { form: true },
    });
    if (!base) throw new NotFoundException("Response not found");
    if (!base.userId)
      throw new BadRequestException(
        "This participant has no account to notify",
      );
    const f = base.form;
    const { ranked } = this.rank(
      f,
      await this.load(f, q.period ?? "GLOBAL"),
      q,
    );
    const mine = ranked.find((x) => x.id === responseId);
    if (!mine?.rewardLabel)
      throw new BadRequestException(
        "This participant is not a winner in the current view",
      );
    await this.notifications.notify(
      base.userId,
      "QUIZ_WINNER",
      `You won ${mine.rewardLabel}!`,
      `You ranked #${mine.winnerRank} in "${f.title}" and earned ${mine.rewardLabel}.`,
      { link: `/${f.slug ?? ""}` },
    );
    return { notified: true };
  }

  /** Snapshots the current view's winners onto the responses and notifies them. */
  async publishWinners(userId: string, formId: string, q: LeaderboardQueryDto) {
    const f = await this.quiz(userId, formId);
    if (f.status === "DRAFT")
      throw new BadRequestException(
        "Publish the quiz before publishing winners",
      );
    const { ranked, plan } = this.rank(
      f,
      await this.load(f, q.period ?? "GLOBAL"),
      q,
    );
    if (!plan)
      throw new BadRequestException("This quiz has no reward pool configured");
    const winners = ranked.filter((x) => x.rewardLabel);
    if (!winners.length)
      throw new BadRequestException(
        "No eligible winners: nobody passed the quiz yet",
      );
    await this.prisma.$transaction([
      this.prisma.formResponse.updateMany({
        where: { formId },
        data: { rewardRank: null, rewardAmount: null },
      }),
      ...winners.map((w) =>
        this.prisma.formResponse.update({
          where: { id: w.id },
          data: { rewardRank: w.winnerRank, rewardAmount: w.rewardLabel },
        }),
      ),
      this.prisma.form.update({
        where: { id: formId },
        data: { winnersPublishedAt: new Date() },
      }),
    ]);
    await Promise.all(
      winners
        .filter((w) => w.userId)
        .map((w) =>
          this.notifications.notify(
            w.userId!,
            "QUIZ_WINNER",
            `You won ${w.rewardLabel}!`,
            `You ranked #${w.winnerRank} in "${f.title}" and earned ${w.rewardLabel}.`,
            { link: `/${f.slug ?? ""}` },
          ),
        ),
    );
    return {
      published: winners.length,
      totalAllocated: num(
        winners.reduce((s, w) => s + (w.rewardAmount ?? 0), 0),
      ),
      unit: plan.unit,
      // Ready to feed Multi Token Sender (wallet + amount per winner).
      winners: winners.map((w) => ({
        rank: w.winnerRank,
        participant: w.participant,
        walletAddress: w.walletAddress,
        walletVerified: w.walletVerified,
        amount: w.rewardAmount,
        label: w.rewardLabel,
      })),
      missingWallets: winners.filter((w) => !w.walletAddress).length,
      // Winners whose wallet is not signature-verified must prove ownership before payout.
      readyToPay: winners.filter((w) => w.walletAddress && w.walletVerified)
        .length,
      awaitingVerification: winners.filter(
        (w) => w.walletAddress && !w.walletVerified,
      ).length,
      skippedFlagged: ranked.filter((x) => x.rewardBlocked).length,
    };
  }

  async exportCsv(userId: string, formId: string, q: LeaderboardQueryDto) {
    const f = await this.quiz(userId, formId);
    const { ranked } = this.rank(
      f,
      await this.load(f, q.period ?? "GLOBAL"),
      q,
    );
    const head = [
      "rank",
      "participant",
      "score_pct",
      "passed",
      "time",
      "country",
      "social_tasks",
      "membership",
      "reward",
      "wallet",
      "flags",
    ];
    const body = ranked.map((x) =>
      [
        x.rank,
        x.participant,
        x.score,
        x.passed ? "yes" : "no",
        x.time,
        x.country,
        x.socialTasks,
        x.membershipLabel,
        x.rewardLabel,
        x.walletAddress,
        x.flags.join("; "),
      ]
        .map(csvCell)
        .join(","),
    );
    return {
      filename: "leaderboard.csv",
      body: [head.join(","), ...body].join("\n") + "\n",
    };
  }

  exportResult(userId: string, responseId: string) {
    return this.responses.exportOne(userId, responseId);
  }
}
