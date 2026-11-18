import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Form, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { csvCell } from "../multi-token-sender/sender-csv";
import { NotificationsService } from "../notifications/notifications.service";
import { SenderDraftService } from "../multi-token-sender/sender-draft.service";
import { WinnersConfigDto, WinnersPayoutDto } from "./dto/winners.dto";
import { parsePool } from "./quiz-leaderboard.service";
import { QuizLeaderboardService } from "./quiz-leaderboard.service";

type Obj = Record<string, any>;
type Row = ReturnType<QuizLeaderboardService["rank"]>["ranked"][number];

const DEFAULT_INTRO =
  "Congratulations to everyone who topped the leaderboard — rewards are on their way.";
const MEDAL = ["GOLD", "SILVER", "BRONZE"];
const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** "Priya Nair" → "Priya N."; single names → "Pr***". */
export function maskName(n: string): string {
  const p = n.trim().split(/\s+/);
  if (/^0x/i.test(n) || /^.{6}\.\.\..{4}$/.test(n)) return n;
  return p.length > 1
    ? `${p[0]} ${p[p.length - 1][0]}.`
    : `${n.slice(0, 2)}***`;
}

@Injectable()
export class WinnersService {
  constructor(
    private prisma: PrismaService,
    private board: QuizLeaderboardService,
    private notifications: NotificationsService,
    private sender: SenderDraftService,
  ) {}

  private async quiz(userId: string, id: string) {
    const f = await this.prisma.form.findFirst({
      where: { id, ownerId: userId, deletedAt: null, type: "QUIZ" },
    });
    if (!f) throw new NotFoundException("Quiz not found");
    return f;
  }

  private defaults(f: Form): Required<Omit<WinnersConfigDto, "selectedIds">> & {
    selectedIds: string[];
  } {
    const split = (f.reward as Obj | null)?.split;
    const short = f.title.includes("—")
      ? f.title.split("—").pop()!.trim()
      : f.title;
    return {
      mode: "AUTO",
      count: Array.isArray(split) && split.length ? split.length : 5,
      selectedIds: [],
      title: `${short} Winners`.slice(0, 80),
      intro: DEFAULT_INTRO,
      display: {
        maskNames: false,
        showCountry: true,
        showScore: true,
        showReward: true,
      },
      channels: { page: false, email: false, social: false, feed: false },
    };
  }

  private config(f: Form, patch?: WinnersConfigDto) {
    const d = this.defaults(f);
    const saved = (f.winnersConfig as Obj | null) ?? {};
    return {
      ...d,
      ...saved,
      ...(patch ?? {}),
      display: { ...d.display, ...saved.display, ...patch?.display },
      channels: { ...d.channels, ...saved.channels, ...patch?.channels },
    } as typeof d;
  }

  private publicUrl(f: Form) {
    return f.slug ? `web3bc.com/${f.slug}/winners` : null;
  }

  /** Who is a winner under this config, in rank order. */
  private pick(ranked: Row[], c: ReturnType<WinnersService["config"]>) {
    if (c.mode === "MANUAL") {
      const s = new Set(c.selectedIds);
      return ranked.filter((r) => s.has(r.id));
    }
    return ranked.filter((r) => r.passed && !r.rewardBlocked).slice(0, c.count);
  }

  private view(
    title: string,
    intro: string,
    rows: Array<{
      rank: number;
      name: string;
      score: number | null;
      country: string | null;
      reward: string | null;
    }>,
    d: {
      maskNames: boolean;
      showCountry: boolean;
      showScore: boolean;
      showReward: boolean;
    },
  ) {
    return {
      headline: "WINNERS ANNOUNCED",
      title,
      intro,
      footer: "Powered by Web3Broadcast",
      empty: rows.length
        ? null
        : "No winners selected yet — check at least one participant to preview the page.",
      winners: rows.map((r) => ({
        rank: r.rank,
        medal: MEDAL[r.rank - 1] ?? null,
        name: d.maskNames ? maskName(r.name) : r.name,
        subtitle: [
          d.showScore && r.score != null ? `${r.score}%` : null,
          d.showCountry ? r.country : null,
        ]
          .filter(Boolean)
          .join(" · "),
        reward: d.showReward ? r.reward : null,
      })),
    };
  }

  // ─── left list ───────────────────────────────────────────────────────────────

  async list(userId: string) {
    const qs = await this.prisma.form.findMany({
      where: { ownerId: userId, type: "QUIZ", deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        title: true,
        status: true,
        winnersPublishedAt: true,
        winnersConfig: true,
      },
    });
    const c = await this.prisma.formResponse.groupBy({
      by: ["formId"],
      where: { formId: { in: qs.map((q) => q.id) }, score: { not: null } },
      _count: { _all: true },
    });
    const m = new Map(c.map((x) => [x.formId, x._count._all]));
    return {
      items: qs.map((q) => {
        const n = m.get(q.id) ?? 0;
        return {
          id: q.id,
          title: q.title || "Untitled",
          status: q.status,
          participants: n,
          subtitle:
            q.status === "DRAFT"
              ? `Draft · ${n} participants`
              : `${n} participants`,
          published: !!q.winnersPublishedAt,
          publishLabel: q.winnersPublishedAt ? "Published" : "Not published",
        };
      }),
    };
  }

  // ─── editor ──────────────────────────────────────────────────────────────────

  async state(userId: string, id: string, patch?: WinnersConfigDto) {
    const f = await this.quiz(userId, id);
    if (f.status === "DRAFT")
      return {
        id: f.id,
        title: f.title,
        status: f.status,
        empty: true,
        emptyMessage:
          "This quiz hasn't been published, so there are no participants to rank.",
      };
    const c = this.config(f, patch);
    const { ranked } = this.board.rank(
      f,
      await this.board.load(f, "GLOBAL"),
      {},
    );
    const winners = this.pick(ranked, c);
    const sel = new Set(winners.map((w) => w.id));
    const published = !!f.winnersPublishedAt;
    return {
      id: f.id,
      title: f.title,
      status: f.status,
      empty: false,
      published,
      publishedAt: f.winnersPublishedAt,
      banner: published
        ? {
            title: "Winners published",
            text: `Published ${f.winnersPublishedAt!.toISOString().slice(0, 10)}. Changes apply when you publish again.`,
          }
        : {
            title: "Not published yet",
            text: "Configure who's shown and how, then publish when you're ready.",
          },
      config: c,
      publicUrl: this.publicUrl(f),
      candidates: ranked.map((r) => ({
        id: r.id,
        rank: r.rank,
        medal: r.medal,
        participant: r.participant,
        score: r.score,
        country: r.country,
        rewardLabel: r.rewardLabel,
        selected: sel.has(r.id),
        flagged: !!r.rewardBlocked,
        passed: r.passed,
      })),
      preview: this.view(
        c.title,
        c.intro,
        winners.map((w) => ({
          rank: w.rank,
          name: w.participant,
          score: w.score,
          country: w.country,
          reward: w.rewardLabel,
        })),
        c.display,
      ),
      unavailableChannels: [
        { key: "social", reason: "No social channel is connected" },
        { key: "feed", reason: "Community feed is not available yet" },
      ],
    };
  }

  /** Saves the configuration without publishing. */
  async saveConfig(userId: string, id: string, dto: WinnersConfigDto) {
    const f = await this.quiz(userId, id);
    await this.prisma.form.update({
      where: { id },
      data: {
        winnersConfig: this.config(f, dto) as unknown as Prisma.InputJsonValue,
      },
    });
    return this.state(userId, id);
  }

  // ─── publish ─────────────────────────────────────────────────────────────────

  async publish(userId: string, id: string, dto?: WinnersConfigDto) {
    const f = await this.quiz(userId, id);
    if (f.status === "DRAFT")
      throw new BadRequestException(
        "Publish the quiz before publishing winners",
      );
    const c = this.config(f, dto);
    const { ranked } = this.board.rank(
      f,
      await this.board.load(f, "GLOBAL"),
      {},
    );
    const winners = this.pick(ranked, c);
    if (!winners.length)
      throw new BadRequestException("Select at least one winner");
    if (c.channels.page && !f.slug)
      throw new BadRequestException(
        "The quiz needs a slug for a public winners page",
      );

    const snapshot = winners.map((w) => ({
      id: w.id,
      rank: w.rank,
      name: w.participant,
      score: w.score,
      country: w.country,
      reward: w.rewardLabel,
      rewardAmount: w.rewardAmount,
      userId: w.userId,
      walletAddress: w.walletAddress,
      walletVerified: w.walletVerified,
    }));
    await this.prisma.$transaction([
      this.prisma.formResponse.updateMany({
        where: { formId: id },
        data: { rewardRank: null, rewardAmount: null },
      }),
      ...winners.map((w) =>
        this.prisma.formResponse.update({
          where: { id: w.id },
          data: { rewardRank: w.rank, rewardAmount: w.rewardLabel },
        }),
      ),
      this.prisma.form.update({
        where: { id },
        data: {
          winnersConfig: c as unknown as Prisma.InputJsonValue,
          winnersSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          winnersPublishedAt: new Date(),
        },
      }),
    ]);

    // In-app notice for every winner with an account; email only when the channel is on.
    const link = c.channels.page ? `/${f.slug}/winners` : `/${f.slug ?? ""}`;
    await Promise.all(
      winners
        .filter((w) => w.userId)
        .map((w) =>
          this.notifications.notify(
            w.userId!,
            "QUIZ_WINNER",
            `You're a winner in "${f.title}"!`,
            `You ranked #${w.rank}${w.rewardLabel ? ` and earned ${w.rewardLabel}` : ""}.${w.rewardLabel && !w.walletVerified ? " Verify your wallet with a signature to receive it." : ""}`,
            { link },
            { email: c.channels.email },
          ),
        ),
    );
    const skipped: Array<{ channel: string; reason: string }> = [];
    if (c.channels.social)
      skipped.push({
        channel: "social",
        reason: "No social channel is connected",
      });
    if (c.channels.feed)
      skipped.push({
        channel: "feed",
        reason: "Community feed is not available yet",
      });
    return {
      published: winners.length,
      title: f.title,
      channels: {
        page: c.channels.page ? this.publicUrl(f) : null,
        emailed: c.channels.email ? winners.filter((w) => w.userId).length : 0,
        skipped,
      },
      // For the Multi Token Sender hand-off.
      payout: {
        readyToPay: winners.filter(
          (w) => w.rewardLabel && w.walletAddress && w.walletVerified,
        ).length,
        awaitingVerification: winners.filter(
          (w) => w.rewardLabel && w.walletAddress && !w.walletVerified,
        ).length,
        noWallet: winners.filter((w) => w.rewardLabel && !w.walletAddress)
          .length,
      },
    };
  }

  /**
   * One click from published winners to a Multi Token Sender draft (wallet + amount per winner).
   * When that distribution is sent, the winners' payout status flips to Paid automatically.
   */
  async createPayout(userId: string, id: string, dto: WinnersPayoutDto) {
    const f = await this.quiz(userId, id);
    if (!f.winnersPublishedAt)
      throw new BadRequestException("Publish the winners first");
    const unit = parsePool((f.reward as Obj | null)?.pool)?.unit;
    const rows = await this.prisma.formResponse.findMany({
      where: {
        formId: id,
        rewardAmount: { not: null },
        payoutStatus: { not: "PAID" },
      },
      select: {
        id: true,
        userId: true,
        walletAddress: true,
        rewardAmount: true,
      },
    });
    const attempts = await this.prisma.formAttempt.findMany({
      where: {
        formId: id,
        walletAddress: {
          in: rows.map((r) => r.walletAddress).filter((w): w is string => !!w),
        },
      },
      select: { walletAddress: true, walletVerified: true },
    });
    const verified = new Map(
      attempts.map((a) => [a.walletAddress, a.walletVerified]),
    );
    const usable = rows.filter(
      (r) =>
        r.walletAddress &&
        (dto.includeUnverified || verified.get(r.walletAddress)),
    );
    const skipped = {
      noWallet: rows.filter((r) => !r.walletAddress).length,
      unverified: rows.filter(
        (r) => r.walletAddress && !verified.get(r.walletAddress),
      ).length,
    };
    const data = usable.flatMap((r) => {
      const p = parsePool(r.rewardAmount);
      return p
        ? [
            {
              walletAddress: r.walletAddress!,
              amount: String(p.amount),
              userId: r.userId ?? undefined,
            },
          ]
        : [];
    });
    if (!data.length)
      throw new BadRequestException({ message: "No payable winners", skipped });
    const draft = await this.sender.create(userId, {
      title: `${f.title} — rewards`,
      chain: dto.chain.toUpperCase(),
      kind: "TOKEN",
      tokenAddress: dto.tokenAddress,
      tokenSymbol: (dto.tokenSymbol ?? unit)?.toUpperCase(),
    });
    const res = await this.sender.importRows(userId, draft.id, data, {
      source: "QUIZ",
      refId: id,
    });
    return {
      distributionId: draft.id,
      added: res.added,
      skippedRows: res.skipped,
      skipped,
      next: "Set amounts (already filled), review and confirm in Multi Token Sender",
    };
  }

  async unpublish(userId: string, id: string) {
    await this.quiz(userId, id);
    await this.prisma.form.update({
      where: { id },
      data: { winnersPublishedAt: null },
    });
    return { published: false };
  }

  // ─── public page ─────────────────────────────────────────────────────────────

  /** Public winners page; names/country/score/reward follow the display settings. */
  async publicPage(slug: string) {
    const f = await this.prisma.form.findFirst({
      where: { slug, type: "QUIZ", deletedAt: null },
    });
    const c = f ? this.config(f) : null;
    if (!f || !f.winnersPublishedAt || !c?.channels.page || !f.winnersSnapshot)
      throw new NotFoundException("Winners have not been published");
    const rows = (f.winnersSnapshot as Obj[]).map((w) => ({
      rank: w.rank,
      name: w.name,
      score: w.score,
      country: w.country,
      reward: w.reward,
    }));
    return {
      quiz: f.title,
      publishedAt: f.winnersPublishedAt,
      ...this.view(c.title, c.intro, rows, c.display),
    };
  }

  // ─── export ──────────────────────────────────────────────────────────────────

  async export(userId: string, id: string, format: "csv" | "json" | "pdf") {
    const s = await this.state(userId, id);
    if (s.empty) throw new BadRequestException("Nothing to export yet");
    const rows = (s.candidates ?? []).filter((c) => c.selected);
    if (!rows.length)
      throw new BadRequestException("Select at least one winner");
    if (format === "json")
      return {
        contentType: "application/json",
        filename: "winners.json",
        body: JSON.stringify(
          {
            quiz: s.title,
            generatedAt: new Date().toISOString(),
            winners: rows.map((r) => ({
              rank: r.rank,
              participant: r.participant,
              score: r.score,
              country: r.country,
              reward: r.rewardLabel,
            })),
          },
          null,
          2,
        ),
      };
    if (format === "csv")
      return {
        contentType: "text/csv; charset=utf-8",
        filename: "winners.csv",
        body:
          [
            "rank,participant,score_pct,country,reward",
            ...rows.map((r) =>
              [r.rank, r.participant, r.score, r.country, r.rewardLabel]
                .map(csvCell)
                .join(","),
            ),
          ].join("\n") + "\n",
      };
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(s.config?.title)}</title><style>body{font-family:'Segoe UI',sans-serif;font-size:12px;padding:32px;color:#1e293b}h1{font-size:20px;color:#2563eb}p{color:#64748b;margin:6px 0 16px}table{width:100%;border-collapse:collapse}th{background:#2563eb;color:#fff;text-align:left;padding:8px}td{padding:8px;border-bottom:1px solid #e2e8f0}</style></head><body><h1>${esc(s.config?.title)}</h1><p>${esc(s.config?.intro)}</p><table><tr><th>Rank</th><th>Participant</th><th>Score</th><th>Country</th><th>Reward</th></tr>${rows.map((r) => `<tr><td>#${r.rank}</td><td>${esc(r.participant)}</td><td>${r.score}%</td><td>${esc(r.country ?? "—")}</td><td>${esc(r.rewardLabel ?? "—")}</td></tr>`).join("")}</table></body></html>`;
    return {
      contentType: "text/html; charset=utf-8",
      filename: "winners.html",
      body: html,
    };
  }
}
