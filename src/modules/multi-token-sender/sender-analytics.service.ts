import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AnalyticsExportDto, CampaignStatsQueryDto } from "./dto/sender.dto";
import { chainByKey } from "./sender-chains";
import { csvCell } from "./sender-csv";
import { STATUS_LABEL } from "./sender-distributions.service";
import { TYPE_LABEL } from "./sender-history.service";

const DAY = 86_400_000;
const FETCH_CAP = 20_000;
const DAYS: Record<string, number> = { "7D": 7, "30D": 30, "90D": 90 };
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Fraction of a campaign's USD value that gas may cost before the gas score hits zero. */
const GAS_BUDGET_SHARE = 0.05;

const n = (v: Prisma.Decimal | number | null | undefined) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (cur: number, prev: number) =>
  prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null;
const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

type D = {
  id: string;
  title: string;
  kind: string;
  source: string;
  chain: string;
  tokenSymbol: string | null;
  status: keyof typeof STATUS_LABEL;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  usdValue: Prisma.Decimal;
  gasSpent: Prisma.Decimal;
  gasSpentUsd: Prisma.Decimal;
  createdAt: Date;
};

const tokenOf = (d: Pick<D, "kind" | "tokenSymbol" | "chain">) =>
  d.kind === "NFT"
    ? "NFT"
    : (d.tokenSymbol ?? chainByKey(d.chain)?.nativeSymbol ?? "—");

/** USD actually distributed: the planned value pro-rated to the wallets that were sent to. */
const sentUsd = (d: D) =>
  d.recipientCount ? (n(d.usdValue) * d.sentCount) / d.recipientCount : 0;

/** Success = sent / (sent + failed); wallets not attempted yet do not count against it. */
const successRate = (sent: number, failed: number) =>
  sent + failed > 0 ? (sent / (sent + failed)) * 100 : null;

/**
 * Efficiency score (0–100) = 70% success rate + 30% gas score.
 * Gas score falls linearly from 100 (free) to 0 (gas costs ≥ 5% of the USD distributed).
 */
export function efficiencyScore(
  success: number | null,
  gasUsd: number,
  amountUsd: number,
) {
  if (success === null) return { score: null, gasScore: null };
  const gasScore =
    amountUsd > 0
      ? 100 * (1 - Math.min(1, gasUsd / amountUsd / GAS_BUDGET_SHARE))
      : gasUsd === 0
        ? 100
        : 50;
  return {
    score: Math.round(0.7 * success + 0.3 * gasScore),
    gasScore: Math.round(gasScore),
  };
}

@Injectable()
export class SenderAnalyticsService {
  constructor(private prisma: PrismaService) {}

  // ─── data loading ────────────────────────────────────────────────────────────

  private async load(userId: string, range: string) {
    const end = new Date();
    const select = {
      id: true,
      title: true,
      kind: true,
      source: true,
      chain: true,
      tokenSymbol: true,
      status: true,
      recipientCount: true,
      sentCount: true,
      failedCount: true,
      usdValue: true,
      gasSpent: true,
      gasSpentUsd: true,
      createdAt: true,
    } as const;
    const base = { ownerId: userId, status: { not: "DRAFT" as const } };
    let start: Date | null = null;
    if (DAYS[range]) start = new Date(end.getTime() - DAYS[range] * DAY);

    const cur = (await this.prisma.distribution.findMany({
      where: { ...base, ...(start && { createdAt: { gte: start } }) },
      select,
      orderBy: { createdAt: "asc" },
      take: FETCH_CAP,
    })) as D[];
    let prev: D[] | null = null;
    if (start) {
      const prevStart = new Date(
        start.getTime() - (end.getTime() - start.getTime()),
      );
      prev = (await this.prisma.distribution.findMany({
        where: { ...base, createdAt: { gte: prevStart, lt: start } },
        select,
        take: FETCH_CAP,
      })) as D[];
    }
    const from = start ?? cur[0]?.createdAt ?? end;
    return { cur, prev, from, end };
  }

  private totals(list: D[]) {
    let usd = 0,
      recipients = 0,
      sent = 0,
      failed = 0,
      gasUsd = 0;
    const gasBySymbol = new Map<string, { amount: number; usd: number }>();
    for (const d of list) {
      usd += sentUsd(d);
      recipients += d.sentCount;
      sent += d.sentCount;
      failed += d.failedCount;
      gasUsd += n(d.gasSpentUsd);
      const sym = chainByKey(d.chain)?.nativeSymbol ?? d.chain;
      const g = gasBySymbol.get(sym) ?? { amount: 0, usd: 0 };
      g.amount += n(d.gasSpent);
      g.usd += n(d.gasSpentUsd);
      gasBySymbol.set(sym, g);
    }
    return {
      usd,
      recipients,
      sent,
      failed,
      gasUsd,
      gasBySymbol,
      success: successRate(sent, failed),
      costPerRecipient: recipients ? gasUsd / recipients : null,
    };
  }

  /** Daily (or weekly for long ranges) buckets, zero-filled so sparklines and the bar chart have no gaps. */
  private series(list: D[], from: Date, end: Date) {
    const span = Math.max(1, Math.ceil((end.getTime() - from.getTime()) / DAY));
    const weekly = span > 120;
    const bucketStart = (t: number) => {
      const d = new Date(Math.floor(t / DAY) * DAY);
      if (weekly) d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      return d;
    };
    const step = weekly ? 7 * DAY : DAY;
    const buckets = new Map<
      string,
      {
        date: string;
        amountUsd: number;
        recipients: number;
        gasUsd: number;
        sent: number;
        failed: number;
        distributions: number;
      }
    >();
    for (
      let t = bucketStart(from.getTime()).getTime();
      t <= end.getTime();
      t += step
    ) {
      const k = new Date(t).toISOString().slice(0, 10);
      buckets.set(k, {
        date: k,
        amountUsd: 0,
        recipients: 0,
        gasUsd: 0,
        sent: 0,
        failed: 0,
        distributions: 0,
      });
    }
    for (const d of list) {
      const b = buckets.get(
        bucketStart(d.createdAt.getTime()).toISOString().slice(0, 10),
      );
      if (!b) continue;
      b.amountUsd += sentUsd(d);
      b.recipients += d.sentCount;
      b.gasUsd += n(d.gasSpentUsd);
      b.sent += d.sentCount;
      b.failed += d.failedCount;
      b.distributions += 1;
    }
    return {
      granularity: weekly ? ("WEEK" as const) : ("DAY" as const),
      points: [...buckets.values()].map((b) => ({
        date: b.date,
        amountUsd: r2(b.amountUsd),
        recipients: b.recipients,
        gasUsd: r2(b.gasUsd),
        successRate: (() => {
          const s = successRate(b.sent, b.failed);
          return s === null ? null : r2(s);
        })(),
        distributions: b.distributions,
      })),
    };
  }

  // ─── page ────────────────────────────────────────────────────────────────────

  async overview(userId: string, range = "30D") {
    const { cur, prev, from, end } = await this.load(userId, range);
    const t = this.totals(cur);
    const p = prev ? this.totals(prev) : null;
    const series = this.series(cur, from, end);

    const headline = [...t.gasBySymbol].sort(
      (a, b) => b[1].usd - a[1].usd || b[1].amount - a[1].amount,
    )[0];
    const gasCpr = t.costPerRecipient;
    const kpis = {
      totalRewards: {
        usd: r2(t.usd),
        changePct: p ? pct(t.usd, p.usd) : null,
        sparkline: series.points.map((x) => x.amountUsd),
      },
      recipients: {
        count: t.recipients,
        changePct: p ? pct(t.recipients, p.recipients) : null,
        sparkline: series.points.map((x) => x.recipients),
      },
      gasUsage: {
        native: headline ? headline[1].amount : 0,
        nativeSymbol: headline?.[0] ?? null,
        usd: r2(t.gasUsd),
        bySymbol: [...t.gasBySymbol].map(([symbol, v]) => ({
          symbol,
          amount: v.amount,
          usd: r2(v.usd),
        })),
        /** Change in total gas spend vs the prior period. */
        changePct: p ? pct(t.gasUsd, p.gasUsd) : null,
        /** Change in gas cost per recipient — negative means more efficient. */
        efficiencyChangePct:
          p && p.costPerRecipient && gasCpr !== null
            ? pct(gasCpr, p.costPerRecipient)
            : null,
        sparkline: series.points.map((x) => x.gasUsd),
      },
      successRate: {
        pct: t.success === null ? null : r2(t.success),
        /** Percentage-point change vs prior period. */
        changePts:
          p && t.success !== null && p.success !== null
            ? r2(t.success - p.success)
            : null,
        /** Relative change in the failure rate (negative = fewer failures). */
        failureChangePct:
          p && t.success !== null && p.success !== null && p.success < 100
            ? pct(100 - t.success, 100 - p.success)
            : null,
        sparkline: series.points.map((x) => x.successRate),
      },
    };

    // Token + chain breakdowns (by USD actually distributed).
    const byToken = new Map<string, number>();
    const byChain = new Map<string, number>();
    for (const d of cur) {
      byToken.set(tokenOf(d), (byToken.get(tokenOf(d)) ?? 0) + sentUsd(d));
      byChain.set(d.chain, (byChain.get(d.chain) ?? 0) + sentUsd(d));
    }
    const total = t.usd;
    const tokens = [...byToken]
      .sort((a, b) => b[1] - a[1])
      .map(([token, usd]) => ({
        token,
        usd: r2(usd),
        sharePct: total ? Math.round((usd / total) * 1000) / 10 : 0,
      }));
    const chains = [...byChain]
      .sort((a, b) => b[1] - a[1])
      .map(([chain, usd]) => ({
        chain,
        name: chainByKey(chain)?.name ?? chain,
        usd: r2(usd),
        sharePct: total ? Math.round((usd / total) * 1000) / 10 : 0,
      }));

    const timing = await this.timing(cur);
    return {
      range,
      period: { from, to: end },
      kpis,
      volume: series,
      tokenBreakdown: { totalUsd: r2(total), items: tokens },
      chainBreakdown: { items: chains },
      heatmap: timing.heatmap,
      insights: this.insights(cur, kpis, timing),
    };
  }

  /** When distributions are actually sent: first transaction of each distribution, in UTC. */
  private async timing(cur: D[]) {
    const ids = cur.map((d) => d.id);
    const first = ids.length
      ? await this.prisma.distributionTransaction.findMany({
          where: { distributionId: { in: ids } },
          orderBy: { createdAt: "asc" },
          distinct: ["distributionId"],
          select: { distributionId: true, createdAt: true },
        })
      : [];
    const at = new Map(first.map((f) => [f.distributionId, f.createdAt]));
    const cells = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    const hourly = Array.from({ length: 24 }, () => ({
      count: 0,
      gas: 0,
      recipients: 0,
    }));
    let peak = { day: 0, hour: 0, count: 0 };
    for (const d of cur) {
      const t = at.get(d.id) ?? d.createdAt;
      const day = (t.getUTCDay() + 6) % 7;
      const hour = t.getUTCHours();
      cells[day][hour] += 1;
      hourly[hour].count += 1;
      hourly[hour].gas += n(d.gasSpentUsd);
      hourly[hour].recipients += d.sentCount;
      if (cells[day][hour] > peak.count)
        peak = { day, hour, count: cells[day][hour] };
    }
    return {
      hourly,
      heatmap: {
        timezone: "UTC",
        days: WEEKDAYS,
        cells,
        max: Math.max(0, ...cells.flat()),
        peak: peak.count
          ? { day: WEEKDAYS[peak.day], hour: peak.hour, count: peak.count }
          : null,
      },
    };
  }

  // ─── insights (rule-based, computed from the data) ───────────────────────────

  private insights(
    cur: D[],
    kpis: {
      recipients: { changePct: number | null };
      totalRewards: { changePct: number | null };
    },
    timing: {
      hourly: Array<{ count: number; gas: number; recipients: number }>;
    },
  ) {
    const out: Array<{
      id: string;
      icon: string;
      title: string;
      body: string;
    }> = [];
    const totalGas = cur.reduce((s, d) => s + n(d.gasSpentUsd), 0);

    // 1. Where the gas money goes.
    if (totalGas > 0) {
      const nftGas = cur
        .filter((d) => d.kind === "NFT")
        .reduce((s, d) => s + n(d.gasSpentUsd), 0);
      const nftShare = Math.round((nftGas / totalGas) * 100);
      if (nftShare >= 50) {
        out.push({
          id: "GAS_NFT",
          icon: "gas",
          title: "Gas cost concentrated in NFT drops",
          body: `NFT distributions account for ${nftShare}% of total gas spend this period. Batching smaller NFT distributions could cut costs.`,
        });
      } else {
        const top = [
          ...cur.reduce(
            (m, d) => m.set(d.chain, (m.get(d.chain) ?? 0) + n(d.gasSpentUsd)),
            new Map<string, number>(),
          ),
        ].sort((a, b) => b[1] - a[1])[0];
        const share = top ? Math.round((top[1] / totalGas) * 100) : 0;
        if (top && share >= 50) {
          out.push({
            id: "GAS_CHAIN",
            icon: "gas",
            title: `Gas cost concentrated on ${chainByKey(top[0])?.name ?? top[0]}`,
            body: `${chainByKey(top[0])?.name ?? top[0]} accounts for ${share}% of total gas spend this period. Consider cheaper networks for small payouts.`,
          });
        }
      }
    }

    // 2. Recipients vs budget.
    const rc = kpis.recipients.changePct;
    const sc = kpis.totalRewards.changePct;
    if (rc !== null && sc !== null) {
      const avg = ((1 + sc / 100) / (1 + rc / 100) - 1) * 100;
      out.push({
        id: "GROWTH",
        icon: "trend",
        title:
          rc > sc
            ? "Recipient growth outpacing budget"
            : "Budget growth outpacing recipients",
        body: `Recipient count is ${rc >= 0 ? "up" : "down"} ${Math.abs(rc)}% while spend ${sc >= 0 ? "rose" : "fell"} ${Math.abs(sc)}% — average reward per wallet is ${avg < -0.5 ? "trending lower" : avg > 0.5 ? "trending higher" : "roughly flat"}${Math.abs(avg) >= 0.5 ? ` (${avg > 0 ? "+" : ""}${r2(avg)}%)` : ""}.`,
      });
    }

    // 3. Peak send time vs cost.
    const h = timing.hourly;
    if (h.some((x) => x.count)) {
      let best = 0,
        bestH = 0;
      for (let i = 0; i < 24; i++) {
        const w = h[i].count + h[(i + 1) % 24].count;
        if (w > best) {
          best = w;
          bestH = i;
        }
      }
      const inWin = (i: number) => i === bestH || i === (bestH + 1) % 24;
      const cpr = (idx: (i: number) => boolean) => {
        let g = 0,
          r = 0;
        h.forEach((x, i) => {
          if (idx(i)) {
            g += x.gas;
            r += x.recipients;
          }
        });
        return r ? g / r : null;
      };
      const peakCpr = cpr(inWin);
      const offCpr = cpr((i) => i < 6 && !inWin(i));
      const saving =
        peakCpr && offCpr && offCpr < peakCpr
          ? Math.round(((peakCpr - offCpr) / peakCpr) * 100)
          : null;
      const pad = (x: number) => String(x % 24).padStart(2, "0");
      out.push({
        id: "PEAK_TIME",
        icon: "clock",
        title: `Most distributions sent ${pad(bestH)}:00–${pad(bestH + 2)}:00 UTC`,
        body: `Peak send times can overlap with higher gas prices. ${saving ? `Distributions sent between 00:00 and 06:00 UTC cost about ${saving}% less gas per recipient in your history.` : "Shifting to early morning UTC may reduce fees when networks are quieter."}`,
      });
    }

    // 4. Most reliable campaign type.
    const types = new Map<
      string,
      { sent: number; failed: number; campaigns: number }
    >();
    for (const d of cur) {
      if (d.sentCount + d.failedCount === 0) continue;
      const k = TYPE_LABEL(d);
      const t = types.get(k) ?? { sent: 0, failed: 0, campaigns: 0 };
      t.sent += d.sentCount;
      t.failed += d.failedCount;
      t.campaigns += 1;
      types.set(k, t);
    }
    const ranked = [...types]
      .filter(([, t]) => t.campaigns >= 2)
      .sort(
        (a, b) =>
          (successRate(b[1].sent, b[1].failed) ?? 0) -
            (successRate(a[1].sent, a[1].failed) ?? 0) ||
          b[1].campaigns - a[1].campaigns,
      );
    const top = ranked[0];
    if (top && types.size > 1) {
      const rate = successRate(top[1].sent, top[1].failed) ?? 0;
      out.push({
        id: "RELIABLE_TYPE",
        icon: "target",
        title: `${top[0]} campaigns have ${r2(rate)}% success`,
        body:
          rate === 100
            ? `${top[1].campaigns} ${top[0].toLowerCase()} campaigns this period completed without a single failed transfer — the most reliable campaign type.`
            : `${top[1].campaigns} ${top[0].toLowerCase()} campaigns this period — the most reliable campaign type.`,
      });
    }
    return out;
  }

  // ─── campaign statistics ─────────────────────────────────────────────────────

  private row(d: D) {
    const amount = sentUsd(d);
    const gas = n(d.gasSpentUsd);
    const success = successRate(d.sentCount, d.failedCount);
    const eff = efficiencyScore(success, gas, amount);
    return {
      id: d.id,
      title: d.title || "Untitled distribution",
      typeLabel: TYPE_LABEL(d),
      status: d.status,
      statusLabel: STATUS_LABEL[d.status],
      chain: d.chain,
      chainName: chainByKey(d.chain)?.name ?? d.chain,
      token: tokenOf(d),
      recipients: d.recipientCount,
      sent: d.sentCount,
      failed: d.failedCount,
      amountUsd: d.usdValue.gt(0) ? r2(amount) : null,
      gasUsd: r2(gas),
      costPerRecipient: d.sentCount
        ? Math.round((gas / d.sentCount) * 1000) / 1000
        : null,
      successRate: success === null ? null : Math.round(success * 10) / 10,
      efficiency: eff.score,
      gasScore: eff.gasScore,
      date: d.createdAt,
    };
  }

  async campaigns(userId: string, q: CampaignStatsQueryDto) {
    const { cur } = await this.load(userId, q.range ?? "30D");
    const search = q.search?.trim().toLowerCase();
    let rows = cur
      .filter((d) => !search || d.title.toLowerCase().includes(search))
      .map((d) => this.row(d));
    const key = {
      amount: "amountUsd",
      recipients: "recipients",
      gas: "gasUsd",
      efficiency: "efficiency",
      success: "successRate",
      date: "date",
    }[q.sort ?? "amount"] as keyof (typeof rows)[number];
    const dir = q.order === "asc" ? 1 : -1;
    rows = rows.sort((a, b) => {
      const x = a[key] as number | Date | null,
        y = b[key] as number | Date | null;
      if (x === null && y === null) return 0;
      if (x === null) return 1; // nulls always last
      if (y === null) return -1;
      return (Number(x) - Number(y)) * dir;
    });
    const page = q.page ?? 1;
    const limit = q.limit ?? 8;
    return {
      items: rows.slice((page - 1) * limit, page * limit),
      meta: {
        page,
        limit,
        total: rows.length,
        totalPages: Math.ceil(rows.length / limit),
      },
    };
  }

  /** Detail modal. Scores use the same formula as the table; `View Transactions` links to the history detail. */
  async campaign(userId: string, id: string) {
    const d = await this.prisma.distribution.findFirst({
      where: { id, ownerId: userId, status: { not: "DRAFT" } },
    });
    if (!d) throw new NotFoundException("Campaign not found");
    return {
      ...this.row(d as unknown as D),
      subtitle: `${TYPE_LABEL(d)} · ${d.recipientCount.toLocaleString("en-US")} recipients`,
      efficiencyFormula:
        "70% success rate + 30% gas score (gas score is 0 when gas ≥ 5% of the USD distributed)",
    };
  }

  // ─── export ──────────────────────────────────────────────────────────────────

  async export(userId: string, q: AnalyticsExportDto) {
    const range = q.range ?? "30D";
    if (q.format === "csv") {
      if (q.dataset === "transactions") {
        const { cur } = await this.load(userId, range);
        const txs = await this.prisma.distributionTransaction.findMany({
          where: { distributionId: { in: cur.map((d) => d.id) } },
          orderBy: { createdAt: "desc" },
          take: 20_000,
        });
        const byId = new Map(cur.map((d) => [d.id, d]));
        const head = [
          "distribution",
          "chain",
          "tx_hash",
          "wallets",
          "amount",
          "gas_used",
          "gas_usd",
          "status",
          "date",
        ];
        const body = txs.map((t) => {
          const d = byId.get(t.distributionId)!;
          return [
            d.title,
            chainByKey(d.chain)?.name ?? d.chain,
            t.txHash,
            t.walletCount,
            t.amount.toString(),
            t.gasUsed.toString(),
            t.gasUsd.toString(),
            t.status,
            t.createdAt.toISOString(),
          ]
            .map(csvCell)
            .join(",");
        });
        return {
          contentType: "text/csv; charset=utf-8",
          filename: "analytics-transactions.csv",
          body: [head.join(","), ...body].join("\n") + "\n",
        };
      }
      const { cur } = await this.load(userId, range);
      const head = [
        "campaign",
        "type",
        "chain",
        "token",
        "recipients",
        "sent",
        "failed",
        "amount_usd",
        "gas_usd",
        "cost_per_recipient",
        "success_rate_pct",
        "efficiency",
        "status",
        "date",
      ];
      const body = cur.map((d) => {
        const r = this.row(d);
        return [
          r.title,
          r.typeLabel,
          r.chainName,
          r.token,
          r.recipients,
          r.sent,
          r.failed,
          r.amountUsd,
          r.gasUsd,
          r.costPerRecipient,
          r.successRate,
          r.efficiency,
          r.statusLabel,
          r.date.toISOString(),
        ]
          .map(csvCell)
          .join(",");
      });
      return {
        contentType: "text/csv; charset=utf-8",
        filename: "analytics-campaigns.csv",
        body: [head.join(","), ...body].join("\n") + "\n",
      };
    }
    return {
      contentType: "text/html; charset=utf-8",
      filename: "analytics-summary.html",
      body: await this.pdfHtml(userId, range),
    };
  }

  /** Printable summary: KPIs, simple bar charts, insights and the campaign table. */
  private async pdfHtml(userId: string, range: string) {
    const o = await this.overview(userId, range);
    const { items } = await this.campaigns(userId, {
      range: range as never,
      limit: 100,
    });
    const k = o.kpis;
    const money = (v: number | null) =>
      v === null
        ? "—"
        : `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    const maxVol = Math.max(1, ...o.volume.points.map((p) => p.amountUsd));
    const bars = o.volume.points
      .map(
        (p) =>
          `<div style="flex:1;background:#3b82f6;height:${Math.max(1, Math.round((p.amountUsd / maxVol) * 100))}%" title="${esc(p.date)}"></div>`,
      )
      .join("");
    const bar = (label: string, share: number, val: string) =>
      `<div style="display:flex;align-items:center;gap:8px;margin:3px 0"><span style="width:90px">${esc(label)}</span><div style="flex:1;background:#e2e8f0"><div style="width:${Math.max(1, share)}%;background:#3b82f6;height:10px"></div></div><span style="width:110px;text-align:right">${esc(val)}</span></div>`;
    const card = (t: string, v: string, s: string) =>
      `<div style="flex:1;border:1px solid #e2e8f0;padding:10px;border-radius:6px"><div style="color:#64748b;font-size:10px">${esc(t)}</div><div style="font-size:18px;font-weight:700">${esc(v)}</div><div style="color:#64748b;font-size:10px">${esc(s)}</div></div>`;
    const sign = (v: number | null) =>
      v === null
        ? "no prior period"
        : `${v >= 0 ? "+" : ""}${v}% vs prior period`;
    const content =
      `<p class="meta">Range: ${esc(range)} · ${o.period.from.toISOString().slice(0, 10)} → ${o.period.to.toISOString().slice(0, 10)} · generated ${new Date().toISOString().slice(0, 10)}</p>` +
      `<div style="display:flex;gap:10px;margin-bottom:14px">${card("Total rewards distributed", money(k.totalRewards.usd), sign(k.totalRewards.changePct))}${card("Recipients", k.recipients.count.toLocaleString("en-US"), sign(k.recipients.changePct))}${card("Gas usage", `${k.gasUsage.native.toFixed(4)} ${k.gasUsage.nativeSymbol ?? ""}`, money(k.gasUsage.usd))}${card("Success rate", k.successRate.pct === null ? "—" : `${k.successRate.pct}%`, k.successRate.changePts === null ? "no prior period" : `${k.successRate.changePts >= 0 ? "+" : ""}${k.successRate.changePts} pts`)}</div>` +
      `<h2>Distribution volume (USD per ${o.volume.granularity.toLowerCase()})</h2><div style="display:flex;align-items:flex-end;gap:2px;height:110px;border-bottom:1px solid #cbd5e1">${bars}</div>` +
      `<h2>Token breakdown</h2>${o.tokenBreakdown.items.map((t) => bar(t.token, t.sharePct, `${money(t.usd)} · ${t.sharePct}%`)).join("")}` +
      `<h2>Volume by chain</h2>${o.chainBreakdown.items.map((c) => bar(c.name, c.sharePct, money(c.usd))).join("")}` +
      `<h2>Insights</h2>${o.insights.map((i) => `<p><b>${esc(i.title)}</b><br>${esc(i.body)}</p>`).join("") || "<p>No insights for this period.</p>"}` +
      `<h2>Campaign statistics</h2><table><tr><th>Campaign</th><th>Recipients</th><th>Amount</th><th>Gas</th><th>Efficiency</th><th>Success</th><th>Cost / recipient</th></tr>${items
        .map(
          (r) =>
            `<tr><td>${esc(r.title)}<br><small>${esc(r.typeLabel)}</small></td><td>${r.recipients}</td><td>${money(r.amountUsd)}</td><td>${money(r.gasUsd)}</td><td>${r.efficiency ?? "—"}</td><td>${r.successRate === null ? "—" : `${r.successRate}%`}</td><td>${r.costPerRecipient === null ? "—" : `$${r.costPerRecipient}`}</td></tr>`,
        )
        .join("")}</table>`;
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Analytics Summary</title><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Roboto, sans-serif; font-size: 11px; color: #1e293b; padding: 32px; }
  h1 { font-size: 18px; color: #2563eb; margin-bottom: 6px; } h2 { font-size: 13px; margin: 16px 0 6px; }
  .meta { font-size: 10px; color: #64748b; margin-bottom: 14px; } small { color: #64748b; } p { margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; } th { background: #2563eb; color: #fff; text-align: left; padding: 6px 8px; font-size: 10px; }
  td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
  footer { margin-top: 20px; font-size: 9px; color: #94a3b8; text-align: right; }
</style></head><body><h1>Multi Token Sender — Analytics Summary</h1>${content}<footer>© ${new Date().getFullYear()} Web3Broadcast — Confidential</footer></body></html>`;
  }
}
