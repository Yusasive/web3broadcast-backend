import { Injectable, NotFoundException } from "@nestjs/common";
import { DistributionStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  HistoryFilterDto,
  HistoryQueryDto,
  HistoryRecipientsQueryDto,
} from "./dto/sender.dto";
import { chainByKey, SENDER_CHAINS } from "./sender-chains";
import { csvCell } from "./sender-csv";
import { STATUS_LABEL } from "./sender-distributions.service";

const Dec = Prisma.Decimal;
const TAB_STATUSES: Record<string, DistributionStatus[] | undefined> = {
  ALL: undefined,
  COMPLETED: ["COMPLETED"],
  PENDING: ["PENDING", "PROCESSING", "SCHEDULED"],
  FAILED: ["PARTIAL_FAIL", "FAILED"],
};
const RANGE_DAYS: Record<string, number> = { "7D": 7, "30D": 30, "90D": 90 };
const EXPORT_CAP = 5000;

type StepState = "DONE" | "ACTIVE" | "FAILED" | "WAITING";

export const TYPE_LABEL = (d: { kind: string; source: string }) =>
  d.kind === "NFT"
    ? "NFT Distribution"
    : d.source === "AMBASSADOR"
      ? "Ambassador Program"
      : d.source === "QUIZ"
        ? "Quiz Reward"
        : d.source === "AIRDROP"
          ? "Airdrop Campaign"
          : "Manual Distribution";

const STATUS_DETAIL: Record<DistributionStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  PENDING: "Pending",
  PROCESSING: "Processing",
  COMPLETED: "Completed",
  PARTIAL_FAIL: "Partial Fail",
  FAILED: "Failed",
};

const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
type DistRow = Prisma.DistributionGetPayload<object>;

@Injectable()
export class SenderHistoryService {
  constructor(private prisma: PrismaService) {}

  private tokenLabel(d: Pick<DistRow, "kind" | "tokenSymbol" | "chain">) {
    return d.kind === "NFT"
      ? "NFT"
      : (d.tokenSymbol ?? chainByKey(d.chain)?.nativeSymbol ?? null);
  }

  private where(
    userId: string,
    f: HistoryFilterDto,
  ): Prisma.DistributionWhereInput {
    const statuses = TAB_STATUSES[f.tab ?? "ALL"];
    const days = f.range ? RANGE_DAYS[f.range] : undefined;
    const search = f.search?.trim();
    const and: Prisma.DistributionWhereInput[] = [];
    if (f.token) {
      and.push(
        f.token === "NFT"
          ? { kind: "NFT" }
          : {
              kind: "TOKEN",
              tokenSymbol: { equals: f.token, mode: "insensitive" },
            },
      );
    }
    if (search) {
      and.push({
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
          { tokenSymbol: { contains: search, mode: "insensitive" } },
          {
            transactions: {
              some: { txHash: { contains: search, mode: "insensitive" } },
            },
          },
        ],
      });
    }
    return {
      ownerId: userId,
      // Drafts are not history.
      status: statuses ? { in: statuses } : { not: "DRAFT" },
      ...(f.chain && { chain: f.chain }),
      ...(days && {
        createdAt: { gte: new Date(Date.now() - days * 86_400_000) },
      }),
      ...(and.length && { AND: and }),
    };
  }

  // ─── cards & filters ─────────────────────────────────────────────────────────

  async stats(userId: string) {
    const base = { ownerId: userId, status: { not: "DRAFT" as const } };
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [byStatus, thisMonth, failedWallets, gas] = await Promise.all([
      this.prisma.distribution.groupBy({
        by: ["status"],
        where: base,
        _count: { _all: true },
      }),
      this.prisma.distribution.count({
        where: { ...base, createdAt: { gte: monthStart } },
      }),
      this.prisma.distributionRecipient.count({
        where: {
          status: "FAILED",
          retryState: { notIn: ["RESOLVED", "DISMISSED"] },
          distribution: { ownerId: userId },
        },
      }),
      this.prisma.distribution.groupBy({
        by: ["chain"],
        where: base,
        _sum: { gasSpent: true, gasSpentUsd: true },
      }),
    ]);
    const n = (...s: DistributionStatus[]) =>
      byStatus
        .filter((b) => s.includes(b.status))
        .reduce((t, b) => t + b._count._all, 0);
    const total = byStatus.reduce((t, b) => t + b._count._all, 0);
    const completed = n("COMPLETED");

    // Native coins differ per chain, so gas is summed per coin; the headline is the coin with the most USD spend.
    const bySymbol = new Map<
      string,
      { amount: Prisma.Decimal; usd: Prisma.Decimal }
    >();
    let usd = new Dec(0);
    for (const g of gas) {
      const sym = chainByKey(g.chain)?.nativeSymbol ?? g.chain;
      const cur = bySymbol.get(sym) ?? { amount: new Dec(0), usd: new Dec(0) };
      cur.amount = cur.amount.add(g._sum.gasSpent ?? 0);
      cur.usd = cur.usd.add(g._sum.gasSpentUsd ?? 0);
      bySymbol.set(sym, cur);
      usd = usd.add(g._sum.gasSpentUsd ?? 0);
    }
    const ranked = [...bySymbol].sort(
      (a, b) => b[1].usd.cmp(a[1].usd) || b[1].amount.cmp(a[1].amount),
    );
    return {
      totalDistributions: { count: total, thisMonth },
      completed: {
        count: completed,
        successRate: total ? Math.round((completed / total) * 100) : 0,
      },
      pending: { count: n("PENDING", "PROCESSING", "SCHEDULED") },
      failedPartial: {
        count: n("PARTIAL_FAIL", "FAILED"),
        walletsNeedRetry: failedWallets,
      },
      gasSpent: {
        usd: usd.toFixed(2),
        native: ranked[0]?.[1].amount.toString() ?? "0",
        nativeSymbol: ranked[0]?.[0] ?? null,
        bySymbol: ranked.map(([symbol, v]) => ({
          symbol,
          amount: v.amount.toString(),
          usd: v.usd.toFixed(2),
        })),
      },
    };
  }

  /** Dropdown options: all chains, and the tokens the user has actually distributed. */
  async filters(userId: string) {
    const rows = await this.prisma.distribution.findMany({
      where: { ownerId: userId, status: { not: "DRAFT" } },
      distinct: ["kind", "tokenSymbol", "chain"],
      select: { kind: true, tokenSymbol: true, chain: true },
    });
    const tokens = new Set<string>();
    for (const r of rows) {
      const t = this.tokenLabel(r);
      if (t) tokens.add(t);
    }
    return {
      chains: SENDER_CHAINS.map((c) => ({ key: c.key, name: c.name })),
      ranges: [
        { key: "ALL", label: "All Time" },
        { key: "7D", label: "Last 7 days" },
        { key: "30D", label: "Last 30 days" },
        { key: "90D", label: "Last 90 days" },
      ],
      tokens: [...tokens].sort(),
    };
  }

  // ─── table ───────────────────────────────────────────────────────────────────

  private async present(rows: DistRow[]) {
    const ids = rows.map((r) => r.id);
    const [sent, txs] = await Promise.all([
      this.prisma.distributionRecipient.groupBy({
        by: ["distributionId"],
        where: { distributionId: { in: ids }, status: "SENT" },
        _sum: { amount: true },
      }),
      this.prisma.distributionTransaction.findMany({
        where: { distributionId: { in: ids } },
        orderBy: { createdAt: "desc" },
        select: { distributionId: true, txHash: true },
      }),
    ]);
    const sentMap = new Map(
      sent.map((s) => [s.distributionId, s._sum.amount ?? new Dec(0)]),
    );
    const latest = new Map<string, string>();
    const counts = new Map<string, number>();
    for (const t of txs) {
      if (!latest.has(t.distributionId)) latest.set(t.distributionId, t.txHash);
      counts.set(t.distributionId, (counts.get(t.distributionId) ?? 0) + 1);
    }
    return rows.map((d) => {
      const chain = chainByKey(d.chain);
      return {
        id: d.id,
        title: d.title || "Untitled distribution",
        typeLabel: TYPE_LABEL(d),
        chain: d.chain,
        chainName: chain?.name ?? d.chain,
        token: this.tokenLabel(d),
        wallets: d.recipientCount,
        failed: d.failedCount,
        /** Planned total; `amountSent` is what has actually gone out. */
        amount: d.totalAmount.toString(),
        amountSent: (sentMap.get(d.id) ?? new Dec(0)).toString(),
        unit: d.kind === "NFT" ? "NFT" : this.tokenLabel(d),
        usdValue: d.usdValue.gt(0) ? d.usdValue.toString() : null,
        gasUsed: d.gasSpent.toString(),
        gasSymbol: chain?.nativeSymbol ?? null,
        gasUsd: d.gasSpentUsd.gt(0) ? d.gasSpentUsd.toString() : null,
        txHash: latest.get(d.id) ?? null,
        txCount: counts.get(d.id) ?? 0,
        date: d.createdAt,
        status: d.status,
        statusLabel: STATUS_LABEL[d.status],
      };
    });
  }

  async list(userId: string, q: HistoryQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 8;
    const where = this.where(userId, q);
    const [rows, total] = await Promise.all([
      this.prisma.distribution.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.distribution.count({ where }),
    ]);
    return {
      items: await this.present(rows),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── detail drawer ───────────────────────────────────────────────────────────

  private steps(d: DistRow, txCount: number, pendingTx: number) {
    const s = (a: StepState, b: StepState, c: StepState, e: StepState) =>
      [
        { key: "SUBMITTED", label: "Submitted", state: a },
        { key: "SIGNING", label: "Signing", state: b },
        { key: "ON_CHAIN", label: "On-chain", state: c },
        { key: "CONFIRMED", label: "Confirmed", state: e },
      ] as const;
    switch (d.status) {
      case "COMPLETED":
        return s("DONE", "DONE", "DONE", "DONE");
      case "PARTIAL_FAIL":
      case "FAILED":
        return s("DONE", "DONE", "FAILED", "FAILED");
      case "SCHEDULED":
        return s("DONE", "WAITING", "WAITING", "WAITING");
      default:
        if (!txCount) return s("DONE", "ACTIVE", "WAITING", "WAITING");
        return pendingTx > 0
          ? s("DONE", "DONE", "ACTIVE", "WAITING")
          : s("DONE", "ACTIVE", "WAITING", "WAITING");
    }
  }

  private async owned(userId: string, id: string) {
    const d = await this.prisma.distribution.findFirst({
      where: { id, ownerId: userId, status: { not: "DRAFT" } },
    });
    if (!d) throw new NotFoundException("Distribution not found");
    return d;
  }

  async detail(userId: string, id: string) {
    const d = await this.owned(userId, id);
    const chain = chainByKey(d.chain);
    const [row] = await this.present([d]);
    const [txs, sample, failures] = await Promise.all([
      this.prisma.distributionTransaction.findMany({
        where: { distributionId: id },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.distributionRecipient.findMany({
        where: { distributionId: id },
        orderBy: { createdAt: "asc" },
        take: 5,
        select: {
          walletAddress: true,
          amount: true,
          tokenId: true,
          status: true,
          error: true,
        },
      }),
      this.prisma.distributionRecipient.groupBy({
        by: ["error"],
        where: { distributionId: id, status: "FAILED" },
        _count: { _all: true },
      }),
    ]);
    const pendingTx = txs.filter((t) => t.status === "PENDING").length;
    const explorer = (hash: string) =>
      chain?.explorerTx.replace("{hash}", hash) ?? null;
    const canRetry =
      (d.status === "PARTIAL_FAIL" || d.status === "FAILED") &&
      d.failedCount > 0;
    return {
      ...row,
      statusLabel: STATUS_DETAIL[d.status],
      subtitle: `${row.typeLabel} · ${d.createdAt.toISOString().slice(0, 10)} · ${row.chainName}`,
      description: d.description,
      progress: this.steps(d, txs.length, pendingTx),
      info: {
        chain: row.chainName,
        token: row.token,
        totalWallets: d.recipientCount,
        failedWallets: d.failedCount,
        amountSent: row.amountSent,
        gasUsed: row.gasUsed,
        gasUsd: row.gasUsd,
        type: row.typeLabel,
        date: d.createdAt,
      },
      failureSummary: failures
        .map((f) => ({ reason: f.error ?? "Unknown", count: f._count._all }))
        .sort((a, b) => b.count - a.count),
      sampleRecipients: sample.map((r) => ({
        walletAddress: r.walletAddress,
        amount: r.amount.toString(),
        unit: row.unit,
        tokenId: r.tokenId,
        status: r.status,
        error: r.error,
      })),
      sampleShown: sample.length,
      verification: {
        txHash: row.txHash,
        explorerUrl: row.txHash ? explorer(row.txHash) : null,
      },
      transactions: txs.map((t) => ({
        id: t.id,
        txHash: t.txHash,
        wallets: t.walletCount,
        amount: t.amount.toString(),
        gasUsed: t.gasUsed.toString(),
        status: t.status,
        error: t.error,
        createdAt: t.createdAt,
        explorerUrl: explorer(t.txHash),
      })),
      /** Footer button: Retry N Failed / Check Status / New Distribution. */
      primaryAction: canRetry
        ? { type: "RETRY_FAILED", label: `Retry ${d.failedCount} Failed` }
        : pendingTx > 0
          ? { type: "CHECK_STATUS", label: "Check Status" }
          : d.status === "COMPLETED"
            ? { type: "NEW_DISTRIBUTION", label: "New Distribution" }
            : null,
    };
  }

  async recipients(userId: string, id: string, q: HistoryRecipientsQueryDto) {
    const d = await this.owned(userId, id);
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where = { distributionId: id, ...(q.status && { status: q.status }) };
    const [rows, total] = await Promise.all([
      this.prisma.distributionRecipient.findMany({
        where,
        orderBy: { createdAt: "asc" },
        skip: (page - 1) * limit,
        take: limit,
        include: { transaction: { select: { txHash: true } } },
      }),
      this.prisma.distributionRecipient.count({ where }),
    ]);
    const unit = this.tokenLabel(d);
    return {
      items: rows.map((r) => ({
        id: r.id,
        walletAddress: r.walletAddress,
        amount: r.amount.toString(),
        unit,
        tokenId: r.tokenId,
        status: r.status,
        error: r.error,
        txHash: r.transaction?.txHash ?? null,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** "Download full list". */
  async recipientsCsv(userId: string, id: string) {
    await this.owned(userId, id);
    const rows = await this.prisma.distributionRecipient.findMany({
      where: { distributionId: id },
      orderBy: { createdAt: "asc" },
      include: { transaction: { select: { txHash: true } } },
    });
    return (
      "wallet_address,amount,token_id,status,error,tx_hash\n" +
      rows
        .map((r) =>
          [
            r.walletAddress,
            r.amount.toString(),
            r.tokenId,
            r.status,
            r.error,
            r.transaction?.txHash,
          ]
            .map(csvCell)
            .join(","),
        )
        .join("\n") +
      (rows.length ? "\n" : "")
    );
  }

  // ─── exports ─────────────────────────────────────────────────────────────────

  private async exportRows(userId: string, f: HistoryFilterDto) {
    const rows = await this.prisma.distribution.findMany({
      where: this.where(userId, f),
      orderBy: { createdAt: "desc" },
      take: EXPORT_CAP,
    });
    return this.present(rows);
  }

  /** "Export Transaction History" modal: CSV, JSON or a printable PDF-ready HTML report. */
  async exportHistory(
    userId: string,
    f: HistoryFilterDto,
    format: "csv" | "json" | "pdf",
  ) {
    const [items, stats] = await Promise.all([
      this.exportRows(userId, f),
      this.stats(userId),
    ]);
    const generatedAt = new Date().toISOString();
    if (format === "json") {
      return {
        contentType: "application/json",
        filename: "transaction-history.json",
        body: JSON.stringify(
          { generatedAt, filters: f, stats, distributions: items },
          null,
          2,
        ),
      };
    }
    if (format === "csv") {
      const head = [
        "id",
        "name",
        "type",
        "chain",
        "token",
        "wallets",
        "failed_wallets",
        "amount",
        "amount_sent",
        "usd_value",
        "gas_used",
        "gas_symbol",
        "gas_usd",
        "latest_tx_hash",
        "tx_count",
        "date",
        "status",
      ];
      const body = items.map((i) =>
        [
          i.id,
          i.title,
          i.typeLabel,
          i.chainName,
          i.token,
          i.wallets,
          i.failed,
          i.amount,
          i.amountSent,
          i.usdValue,
          i.gasUsed,
          i.gasSymbol,
          i.gasUsd,
          i.txHash,
          i.txCount,
          i.date.toISOString(),
          i.statusLabel,
        ]
          .map(csvCell)
          .join(","),
      );
      return {
        contentType: "text/csv; charset=utf-8",
        filename: "transaction-history.csv",
        body: [head.join(","), ...body].join("\n") + "\n",
      };
    }
    const tr = items
      .map(
        (i) =>
          `<tr><td>${esc(i.title)}<br><small>${esc(i.typeLabel)}</small></td><td>${esc(i.chainName)}</td><td>${esc(i.token)}</td>` +
          `<td>${i.wallets}${i.failed ? ` (${i.failed} failed)` : ""}</td><td>${esc(i.amount)} ${esc(i.unit)}</td>` +
          `<td>${esc(i.gasUsed)} ${esc(i.gasSymbol)}</td><td>${esc(i.txHash ?? "—")}</td>` +
          `<td>${i.date.toISOString().slice(0, 10)}</td><td>${esc(i.statusLabel)}</td></tr>`,
      )
      .join("");
    const summary =
      `<p class="meta">Generated ${generatedAt.slice(0, 10)} · ${items.length} distributions · ` +
      `${stats.completed.count} completed · ${stats.failedPartial.count} failed/partial · gas ≈ $${esc(stats.gasSpent.usd)}</p>`;
    return {
      contentType: "text/html; charset=utf-8",
      filename: "transaction-history.html",
      body: this.html(
        "Transaction History",
        summary +
          `<table><thead><tr><th>Distribution</th><th>Chain</th><th>Token</th><th>Wallets</th><th>Amount</th><th>Gas</th><th>Tx hash</th><th>Date</th><th>Status</th></tr></thead><tbody>${tr}</tbody></table>`,
      ),
    };
  }

  /** Drawer "Export Report" for one distribution. */
  async exportReport(
    userId: string,
    id: string,
    format: "csv" | "json" | "pdf" = "pdf",
  ) {
    if (format === "csv") {
      return {
        contentType: "text/csv; charset=utf-8",
        filename: "distribution-report.csv",
        body: await this.recipientsCsv(userId, id),
      };
    }
    const d = await this.detail(userId, id);
    const rcp = await this.recipients(userId, id, { limit: 200 });
    if (format === "json") {
      return {
        contentType: "application/json",
        filename: "distribution-report.json",
        body: JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            distribution: d,
            recipients: rcp.items,
            recipientsTotal: rcp.meta.total,
          },
          null,
          2,
        ),
      };
    }
    const kv = (k: string, v: unknown) =>
      `<tr><th>${esc(k)}</th><td>${esc(v ?? "—")}</td></tr>`;
    const info =
      `<table>${kv("Status", d.statusLabel)}${kv("Chain", d.chainName)}${kv("Token", d.token)}${kv("Type", d.typeLabel)}` +
      `${kv("Total wallets", d.wallets)}${kv("Failed wallets", d.failed)}${kv("Amount sent", `${d.amountSent} ${d.unit ?? ""}`)}` +
      `${kv("Gas used", `${d.gasUsed} ${d.gasSymbol ?? ""}`)}${kv("Date", d.date.toISOString())}${kv("Description", d.description)}</table>`;
    const txs = `<h2>Transactions</h2><table><tr><th>Hash</th><th>Wallets</th><th>Status</th><th>Gas</th></tr>${d.transactions
      .map(
        (t) =>
          `<tr><td>${esc(t.txHash)}</td><td>${t.wallets}</td><td>${esc(t.status)}</td><td>${esc(t.gasUsed)}</td></tr>`,
      )
      .join("")}</table>`;
    const rec = `<h2>Recipients (first ${rcp.items.length} of ${rcp.meta.total})</h2><table><tr><th>Wallet</th><th>Amount</th><th>Status</th></tr>${rcp.items
      .map(
        (r) =>
          `<tr><td>${esc(r.walletAddress)}</td><td>${esc(r.amount)} ${esc(r.unit)}</td><td>${esc(r.status)}</td></tr>`,
      )
      .join("")}</table>`;
    return {
      contentType: "text/html; charset=utf-8",
      filename: "distribution-report.html",
      body: this.html(d.title, info + txs + rec),
    };
  }

  private html(title: string, content: string) {
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(title)}</title><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Roboto, sans-serif; font-size: 11px; color: #1e293b; padding: 32px; }
  h1 { font-size: 18px; color: #2563eb; margin-bottom: 6px; } h2 { font-size: 13px; margin: 18px 0 6px; }
  .meta { font-size: 10px; color: #64748b; margin-bottom: 18px; } small { color: #64748b; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  th { background: #2563eb; color: #fff; text-align: left; padding: 6px 8px; font-size: 10px; }
  td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; word-break: break-all; }
  footer { margin-top: 20px; font-size: 9px; color: #94a3b8; text-align: right; }
</style></head><body><h1>${esc(title)}</h1>${content}<footer>© ${new Date().getFullYear()} Web3Broadcast — Confidential</footer></body></html>`;
  }
}
