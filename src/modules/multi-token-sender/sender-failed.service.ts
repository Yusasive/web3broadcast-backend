import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  DistributionStatus,
  FailureCategory,
  Prisma,
  RetryState,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  FailedFilterDto,
  FailedQueryDto,
  FailedScopeDto,
  MAX_RECIPIENTS,
} from "./dto/sender.dto";
import { chainByKey } from "./sender-chains";
import { csvCell } from "./sender-csv";
import { FAILURE_CATEGORIES, FAILURE_META } from "./sender-failures";
import { SenderWalletService } from "./sender-wallet.service";

const UNRESOLVED: RetryState[] = ["NONE", "QUEUED", "RETRYING"];
const ELIGIBLE_FOR_RETRY: Prisma.DistributionRecipientWhereInput = {
  status: "FAILED",
  retryState: { in: ["NONE", "QUEUED"] },
};
const STATUS_TO_STATE: Record<string, RetryState> = {
  NOT_RETRIED: "NONE",
  QUEUED: "QUEUED",
  RETRYING: "RETRYING",
  RESOLVED: "RESOLVED",
  DISMISSED: "DISMISSED",
};
const STATE_TO_STATUS: Record<RetryState, string> = {
  NONE: "NOT_RETRIED",
  QUEUED: "QUEUED",
  RETRYING: "RETRYING",
  RESOLVED: "RESOLVED",
  DISMISSED: "DISMISSED",
};
const STATE_LABEL: Record<RetryState, string> = {
  NONE: "Not retried",
  QUEUED: "In retry queue",
  RETRYING: "Retrying",
  RESOLVED: "Resolved",
  DISMISSED: "Dismissed",
};
const EXPORT_CAP = 5000;

/** Next 01:00 UTC (the middle of the 00:00–04:00 off-peak window) that is at least 30 minutes away. */
export function nextOffPeak(now = new Date()): Date {
  const t = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    1,
    0,
    0,
  );
  return new Date(t > now.getTime() + 30 * 60_000 ? t : t + 86_400_000);
}

const unitOf = (d: {
  kind: string;
  tokenSymbol: string | null;
  chain: string;
}) =>
  d.kind === "NFT"
    ? "NFT"
    : (d.tokenSymbol ?? chainByKey(d.chain)?.nativeSymbol ?? null);

@Injectable()
export class SenderFailedService {
  constructor(
    private prisma: PrismaService,
    private wallet: SenderWalletService,
  ) {}

  // ─── filtering ───────────────────────────────────────────────────────────────

  private async where(
    userId: string,
    f: FailedFilterDto = {},
    excludeInvalid = false,
  ): Promise<Prisma.DistributionRecipientWhereInput> {
    const and: Prisma.DistributionRecipientWhereInput[] = [
      f.category
        ? { failureCategory: f.category }
        : { failureCategory: { not: null } },
    ];
    if (excludeInvalid)
      and.push({ failureCategory: { not: "INVALID_ADDRESS" } });
    const search = f.search?.trim();
    if (search) {
      const profiles = await this.prisma.userProfile.findMany({
        where: {
          OR: [
            { username: { contains: search, mode: "insensitive" } },
            { displayName: { contains: search, mode: "insensitive" } },
          ],
        },
        select: { userId: true },
        take: 200,
      });
      and.push({
        OR: [
          { walletAddress: { contains: search, mode: "insensitive" } },
          {
            distribution: { title: { contains: search, mode: "insensitive" } },
          },
          {
            transaction: { txHash: { contains: search, mode: "insensitive" } },
          },
          {
            attempts: {
              some: { txHash: { contains: search, mode: "insensitive" } },
            },
          },
          ...(profiles.length
            ? [{ userId: { in: profiles.map((p) => p.userId) } }]
            : []),
        ],
      });
    }
    return {
      distribution: {
        ownerId: userId,
        ...(f.chain && { chain: f.chain }),
        ...(f.distributionId && { id: f.distributionId }),
      },
      // Dismissed wallets are hidden unless asked for explicitly.
      retryState: f.status ? STATUS_TO_STATE[f.status] : { not: "DISMISSED" },
      AND: and,
    };
  }

  /** Resolves a scope (checked ids, or "all matching the filters") to concrete wallets. */
  private async scopeRows(
    userId: string,
    scope: FailedScopeDto,
    extra: Prisma.DistributionRecipientWhereInput = {},
  ) {
    if (!scope.ids?.length && !scope.all) {
      throw new BadRequestException(
        "Provide ids, or all=true with optional filters",
      );
    }
    const base: Prisma.DistributionRecipientWhereInput = scope.ids?.length
      ? {
          id: { in: scope.ids },
          failureCategory: scope.excludeInvalid
            ? { notIn: ["INVALID_ADDRESS"] }
            : { not: null },
          distribution: { ownerId: userId },
        }
      : await this.where(userId, scope.filters, scope.excludeInvalid);
    return this.prisma.distributionRecipient.findMany({
      where: { AND: [base, extra] },
      orderBy: { lastFailedAt: "desc" },
      take: MAX_RECIPIENTS,
      select: {
        id: true,
        distributionId: true,
        walletAddress: true,
        amount: true,
        tokenId: true,
        status: true,
        retryState: true,
        failureCategory: true,
        distribution: { select: { chain: true, title: true } },
      },
    });
  }

  private async labels(userIds: (string | null)[]) {
    const ids = [...new Set(userIds.filter((x): x is string => !!x))];
    if (!ids.length) return new Map<string, string>();
    const rows = await this.prisma.userProfile.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, displayName: true, username: true },
    });
    return new Map(
      rows.flatMap((r) =>
        (r.displayName ?? r.username)
          ? [[r.userId, (r.displayName ?? r.username)!] as const]
          : [],
      ),
    );
  }

  // ─── page header ─────────────────────────────────────────────────────────────

  /** Banner, stat cards and Failure Reason Breakdown in one call. */
  async summary(userId: string) {
    const base: Prisma.DistributionRecipientWhereInput = {
      failureCategory: { not: null },
      distribution: { ownerId: userId },
    };
    const unresolved = { ...base, retryState: { in: UNRESOLVED } };
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [total, byCat, dists, resolvedToday] = await Promise.all([
      this.prisma.distributionRecipient.count({ where: unresolved }),
      this.prisma.distributionRecipient.groupBy({
        by: ["failureCategory"],
        where: unresolved,
        _count: { _all: true },
      }),
      this.prisma.distributionRecipient.groupBy({
        by: ["distributionId"],
        where: unresolved,
      }),
      this.prisma.distributionRecipient.count({
        where: {
          ...base,
          retryState: "RESOLVED",
          resolvedAt: { gte: startOfDay },
        },
      }),
    ]);
    const n = (c: FailureCategory) =>
      byCat.find((b) => b.failureCategory === c)?._count._all ?? 0;
    return {
      banner: { wallets: total, distributions: dists.length, show: total > 0 },
      stats: {
        failedWallets: { count: total, distributions: dists.length },
        gasErrors: { count: n("GAS_LIMIT") },
        invalidAddresses: { count: n("INVALID_ADDRESS") },
        resolvedToday: { count: resolvedToday },
      },
      breakdown: {
        total,
        categories: FAILURE_CATEGORIES.filter(
          (c) => c !== "OTHER" || n("OTHER") > 0,
        ).map((c) => ({
          category: c,
          label: FAILURE_META[c].label,
          description: FAILURE_META[c].description,
          count: n(c),
          percent: total ? Math.round((n(c) / total) * 100) : 0,
          retryable: FAILURE_META[c].retryable,
        })),
      },
    };
  }

  async filters(userId: string) {
    const dists = await this.prisma.distribution.findMany({
      where: {
        ownerId: userId,
        recipients: { some: { failureCategory: { not: null } } },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, chain: true },
    });
    return {
      distributions: dists.map((d) => ({
        id: d.id,
        title: d.title || "Untitled distribution",
      })),
      chains: [...new Set(dists.map((d) => d.chain))].map((k) => ({
        key: k,
        name: chainByKey(k)?.name ?? k,
      })),
      statuses: [
        { key: "NOT_RETRIED", label: "Not Yet Retried" },
        { key: "QUEUED", label: "In Retry Queue" },
        { key: "RESOLVED", label: "Resolved" },
      ],
      categories: FAILURE_CATEGORIES.map((c) => ({
        key: c,
        label: FAILURE_META[c].label,
      })),
    };
  }

  // ─── table ───────────────────────────────────────────────────────────────────

  private async present(
    rows: Array<
      Prisma.DistributionRecipientGetPayload<{
        include: {
          distribution: {
            select: {
              id: true;
              title: true;
              chain: true;
              kind: true;
              tokenSymbol: true;
            };
          };
        };
      }>
    >,
  ) {
    const labels = await this.labels(rows.map((r) => r.userId));
    return rows.map((r) => {
      const d = r.distribution;
      const unit = unitOf(d);
      const chainName = chainByKey(d.chain)?.name ?? d.chain;
      const cat = r.failureCategory ?? "OTHER";
      return {
        id: r.id,
        walletAddress: r.walletAddress,
        label: r.userId ? (labels.get(r.userId) ?? null) : null,
        distribution: {
          id: d.id,
          title: d.title || "Untitled distribution",
          subtitle:
            `${chainName} · ${r.amount.toString()} ${unit ?? ""}`.trim(),
        },
        chain: d.chain,
        chainName,
        amount: r.amount.toString(),
        unit,
        tokenId: r.tokenId,
        category: cat,
        categoryLabel: FAILURE_META[cat].label,
        attempts: r.failedAttempts,
        failedAt: r.lastFailedAt,
        retryState: r.retryState,
        retryStatus: STATE_TO_STATUS[r.retryState],
        retryStatusLabel: STATE_LABEL[r.retryState],
        scheduledAt: r.retryScheduledAt,
        resolvedAt: r.resolvedAt,
        /** Row action: QUEUE (+ Queue), REMOVE (Remove from queue) or DETAIL. */
        rowAction:
          r.retryState === "QUEUED"
            ? "REMOVE"
            : r.retryState === "NONE" && r.status === "FAILED"
              ? "QUEUE"
              : "DETAIL",
      };
    });
  }

  private static readonly INCLUDE = {
    distribution: {
      select: {
        id: true,
        title: true,
        chain: true,
        kind: true,
        tokenSymbol: true,
      },
    },
  } as const;

  async list(userId: string, q: FailedQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 8;
    const where = await this.where(userId, q);
    const [rows, total] = await Promise.all([
      this.prisma.distributionRecipient.findMany({
        where,
        orderBy: [{ lastFailedAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
        include: SenderFailedService.INCLUDE,
      }),
      this.prisma.distributionRecipient.count({ where }),
    ]);
    return {
      items: await this.present(rows),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Detail drawer: raw error, explanation, retry history and recommendation. */
  async detail(userId: string, id: string) {
    const r = await this.prisma.distributionRecipient.findFirst({
      where: {
        id,
        failureCategory: { not: null },
        distribution: { ownerId: userId },
      },
      include: {
        ...SenderFailedService.INCLUDE,
        attempts: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!r) throw new NotFoundException("Failed wallet not found");
    const [item] = await this.present([r]);
    const cat = r.failureCategory!;
    const meta = FAILURE_META[cat];
    const lastFail = [...r.attempts]
      .reverse()
      .find((a) => a.status === "FAILED");
    const history = r.attempts.map((a) => ({
      at: a.createdAt,
      kind: a.status === "SUCCESS" ? "RESOLVED" : "FAILED",
      label:
        a.status === "SUCCESS"
          ? "Resolved successfully"
          : `Failed — ${FAILURE_META[a.category ?? "OTHER"].label}`,
      txHash: a.txHash,
      error: a.error,
    }));
    if (r.resolution === "MANUAL" || r.resolution === "DISMISSED") {
      history.push({
        at: r.resolvedAt!,
        kind: "RESOLVED",
        label: r.resolution === "MANUAL" ? "Marked as resolved" : "Dismissed",
        txHash: null,
        error: null,
      });
    }
    const active = r.retryState === "NONE" || r.retryState === "QUEUED";
    return {
      ...item,
      title: r.walletAddress,
      subtitle: `${item.distribution.title} · ${item.chainName} · Failed ${(r.lastFailedAt ?? r.createdAt).toISOString().slice(0, 10)}`,
      errorMessage: lastFail?.error ?? r.error,
      explanation: meta.explanation,
      firstFailedAt: r.firstFailedAt,
      resolution: r.resolution,
      history,
      recommendation: meta.recommendation,
      actions: {
        canQueue: r.status === "FAILED" && r.retryState === "NONE",
        canRetry: r.status === "FAILED" && active,
        canResolve: active,
        canDismiss: active,
      },
    };
  }

  // ─── queue & manual states ───────────────────────────────────────────────────

  /** "Retry Queue" panel, in the order wallets were added. */
  async queueList(userId: string) {
    const rows = await this.prisma.distributionRecipient.findMany({
      where: {
        failureCategory: { not: null },
        retryState: "QUEUED",
        distribution: { ownerId: userId },
      },
      orderBy: [{ queuedAt: "asc" }, { id: "asc" }],
      take: MAX_RECIPIENTS,
      include: SenderFailedService.INCLUDE,
    });
    const items = (await this.present(rows)).map((it, i) => ({
      ...it,
      position: i + 1,
    }));
    return { total: items.length, items };
  }

  /** "+ Queue" / "Retry Selected": only wallets that are still FAILED and not already handled can be queued. */
  async queueAdd(userId: string, scope: FailedScopeDto) {
    const rows = await this.scopeRows(userId, scope);
    const eligible = rows.filter(
      (r) => r.status === "FAILED" && r.retryState === "NONE",
    );
    if (eligible.length) {
      await this.prisma.distributionRecipient.updateMany({
        where: { id: { in: eligible.map((r) => r.id) } },
        data: { retryState: "QUEUED", queuedAt: new Date() },
      });
    }
    return { queued: eligible.length, skipped: rows.length - eligible.length };
  }

  async queueRemove(userId: string, scope: FailedScopeDto) {
    const rows = await this.scopeRows(userId, scope, { retryState: "QUEUED" });
    if (rows.length) {
      await this.prisma.distributionRecipient.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { retryState: "NONE", queuedAt: null, retryScheduledAt: null },
      });
    }
    return { removed: rows.length };
  }

  /** "Clear" on the Retry Queue panel. */
  async queueClear(userId: string) {
    const { count } = await this.prisma.distributionRecipient.updateMany({
      where: { retryState: "QUEUED", distribution: { ownerId: userId } },
      data: { retryState: "NONE", queuedAt: null, retryScheduledAt: null },
    });
    return { removed: count };
  }

  private async close(
    userId: string,
    scope: FailedScopeDto,
    resolution: "MANUAL" | "DISMISSED",
  ) {
    const rows = await this.scopeRows(userId, scope, {
      retryState: { in: ["NONE", "QUEUED"] },
    });
    if (rows.length) {
      await this.prisma.distributionRecipient.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: {
          retryState: resolution === "MANUAL" ? "RESOLVED" : "DISMISSED",
          resolution,
          resolvedAt: new Date(),
          queuedAt: null,
          retryScheduledAt: null,
        },
      });
    }
    return { updated: rows.length };
  }

  /** "Resolved" button: the owner fixed it outside the app. The wallet keeps its FAILED send status. */
  resolve(userId: string, scope: FailedScopeDto) {
    return this.close(userId, scope, "MANUAL");
  }

  /** "Mark N as dismissed": give up on these wallets (hidden from the list and the counts). */
  dismiss(userId: string, scope: FailedScopeDto) {
    return this.close(userId, scope, "DISMISSED");
  }

  // ─── retry ───────────────────────────────────────────────────────────────────

  private async recompute(distributionId: string) {
    const [sent, failed, d] = await Promise.all([
      this.prisma.distributionRecipient.count({
        where: { distributionId, status: "SENT" },
      }),
      this.prisma.distributionRecipient.count({
        where: { distributionId, status: "FAILED" },
      }),
      this.prisma.distribution.findUniqueOrThrow({
        where: { id: distributionId },
      }),
    ]);
    const pending = d.recipientCount - sent - failed;
    const status: DistributionStatus =
      sent === d.recipientCount
        ? "COMPLETED"
        : pending > 0
          ? "PROCESSING"
          : sent > 0
            ? "PARTIAL_FAIL"
            : "FAILED";
    await this.prisma.distribution.update({
      where: { id: distributionId },
      data: { sentCount: sent, failedCount: failed, status },
    });
  }

  /** Content of both confirmation modals ("Run retry queue", "Retry all failed wallets"). */
  async retryPreview(userId: string, scope: FailedScopeDto) {
    const rows = await this.scopeRows(userId, scope);
    const eligible = rows.filter(
      (r) =>
        r.status === "FAILED" &&
        (r.retryState === "NONE" || r.retryState === "QUEUED"),
    );
    const byCat = new Map<FailureCategory, number>();
    const byChain = new Map<string, number>();
    for (const r of eligible) {
      const c = r.failureCategory ?? "OTHER";
      byCat.set(c, (byCat.get(c) ?? 0) + 1);
      byChain.set(
        r.distribution.chain,
        (byChain.get(r.distribution.chain) ?? 0) + 1,
      );
    }
    const chains = [...byChain].sort((a, b) => b[1] - a[1]);
    const gas = await Promise.all(
      chains.map(([chain, n]) => this.wallet.getGasInfo(userId, chain, n)),
    );
    const primary = gas[0];
    return {
      total: eligible.length,
      ineligible: rows.length - eligible.length,
      byCategory: FAILURE_CATEGORIES.filter((c) => byCat.has(c)).map((c) => ({
        category: c,
        label: FAILURE_META[c].label,
        count: byCat.get(c)!,
      })),
      /** Wallets in the retry that will probably fail again (bad addresses). */
      likelyToFail: byCat.get("INVALID_ADDRESS") ?? 0,
      estGas: gas.map((g) => ({
        chain: g.chain,
        symbol: g.nativeSymbol,
        wallets: g.wallets,
        amount: g.estCost,
      })),
      estGasCost: primary?.estCost ?? null,
      gasSymbol: primary?.nativeSymbol ?? null,
      sufficientGas: primary?.sufficient ?? null,
      network: primary?.network ?? null,
    };
  }

  /**
   * "Start Retry" / "Retry Now". Marks the wallets RETRYING and returns them grouped by distribution so the
   * browser wallet can sign the batches; each batch is then reported via POST /distributions/:id/transactions
   * (success resolves the wallet, failure adds a new failed attempt).
   */
  async startRetry(
    userId: string,
    scope: FailedScopeDto,
    confirm: boolean,
    gasMultiplier = 1,
  ) {
    if (!confirm) {
      throw new BadRequestException(
        "Confirm that the wallets are eligible for retry and gas is sufficient",
      );
    }
    await this.wallet.requireSession(userId);
    const rows = await this.scopeRows(userId, scope, ELIGIBLE_FOR_RETRY);
    if (!rows.length)
      throw new BadRequestException("No failed wallets eligible for retry");

    await this.prisma.distributionRecipient.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: {
        status: "PENDING",
        retryState: "RETRYING",
        queuedAt: null,
        retryScheduledAt: null,
        transactionId: null,
      },
    });
    const distIds = [...new Set(rows.map((r) => r.distributionId))];
    for (const id of distIds) await this.recompute(id);

    const dists = await this.prisma.distribution.findMany({
      where: { id: { in: distIds } },
    });
    return {
      retrying: rows.length,
      gasMultiplier,
      batches: dists.map((d) => ({
        distributionId: d.id,
        title: d.title,
        chain: d.chain,
        kind: d.kind,
        tokenAddress: d.tokenAddress,
        tokenSymbol: d.tokenSymbol,
        tokenStandard: d.tokenStandard,
        recipients: rows
          .filter((r) => r.distributionId === d.id)
          .map((r) => ({
            id: r.id,
            walletAddress: r.walletAddress,
            amount: r.amount.toString(),
            tokenId: r.tokenId,
          })),
      })),
    };
  }

  /** Retry Failed on a single distribution (history drawer). */
  retryDistribution(userId: string, distributionId: string) {
    return this.startRetry(
      userId,
      { all: true, filters: { distributionId, status: undefined } },
      true,
    );
  }

  /** Abandon a retry that was started but never signed/reported, putting the wallets back to FAILED. */
  async cancelRetry(userId: string, scope: FailedScopeDto) {
    const rows = await this.scopeRows(userId, scope, {
      retryState: "RETRYING",
      status: "PENDING",
    });
    if (rows.length) {
      await this.prisma.distributionRecipient.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { status: "FAILED", retryState: "NONE" },
      });
      for (const id of new Set(rows.map((r) => r.distributionId)))
        await this.recompute(id);
    }
    return { cancelled: rows.length };
  }

  /** "Schedule for off-peak": queue the wallets with a due time; the owner is reminded then (the wallet still has to sign). */
  async scheduleRetry(
    userId: string,
    scope: FailedScopeDto,
    scheduledAt?: string,
  ) {
    const at = scheduledAt ? new Date(scheduledAt) : nextOffPeak();
    if (at.getTime() <= Date.now())
      throw new BadRequestException("scheduledAt must be in the future");
    const rows = await this.scopeRows(userId, scope, {
      status: "FAILED",
      retryState: { in: ["NONE", "QUEUED"] },
    });
    if (rows.length) {
      await this.prisma.distributionRecipient.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: {
          retryState: "QUEUED",
          queuedAt: new Date(),
          retryScheduledAt: at,
          retryReminderSentAt: null,
        },
      });
    }
    return { scheduled: rows.length, scheduledAt: at };
  }

  // ─── side panels ─────────────────────────────────────────────────────────────

  /** "Gas Health" card: balance, gas price, estimated retry cost and congestion. */
  async gasHealth(userId: string, chain?: string) {
    const unresolved: Prisma.DistributionRecipientWhereInput = {
      failureCategory: { not: null },
      retryState: { in: UNRESOLVED },
      status: "FAILED",
    };
    let key = chain;
    if (!key) {
      const groups = await this.prisma.distributionRecipient.groupBy({
        by: ["distributionId"],
        where: { ...unresolved, distribution: { ownerId: userId } },
        _count: { _all: true },
      });
      const dists = await this.prisma.distribution.findMany({
        where: { id: { in: groups.map((g) => g.distributionId) } },
        select: { id: true, chain: true },
      });
      const tally = new Map<string, number>();
      for (const g of groups) {
        const c = dists.find((d) => d.id === g.distributionId)?.chain;
        if (c) tally.set(c, (tally.get(c) ?? 0) + g._count._all);
      }
      key = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "ETH";
    }
    const n = await this.prisma.distributionRecipient.count({
      where: { ...unresolved, distribution: { ownerId: userId, chain: key } },
    });
    return this.wallet.getGasInfo(userId, key, n);
  }

  /** "Suggested Fixes" cards, built from what is actually failing. */
  async suggestions(userId: string) {
    const { breakdown } = await this.summary(userId);
    const n = (c: FailureCategory) =>
      breakdown.categories.find((b) => b.category === c)?.count ?? 0;
    const out: Array<Record<string, unknown>> = [];
    if (n("GAS_LIMIT")) {
      out.push({
        type: "APPLY_GAS_MULTIPLIER",
        title: "Gas Limit Exceeded",
        description: `${n("GAS_LIMIT")} failures were caused by the gas limit being too low. Retrying with 1.5× the original limit resolves most gas errors.`,
        action: {
          label: "Apply 1.5× gas limit",
          gasMultiplier: 1.5,
          scope: { all: true, filters: { category: "GAS_LIMIT" } },
        },
      });
    }
    if (n("INVALID_ADDRESS")) {
      out.push({
        type: "DISMISS_INVALID",
        title: "Remove invalid addresses",
        description: `${n("INVALID_ADDRESS")} wallets have unrecoverable address errors. Removing them from the queue prevents wasted gas on hopeless retries.`,
        action: {
          label: `Mark ${n("INVALID_ADDRESS")} as dismissed`,
          scope: { all: true, filters: { category: "INVALID_ADDRESS" } },
        },
      });
    }
    if (n("GAS_LIMIT") + n("NETWORK_TIMEOUT")) {
      out.push({
        type: "SCHEDULE_OFF_PEAK",
        title: "Schedule retry during off-peak",
        description:
          "Network timeouts and high gas spikes happen less during 00:00–04:00 UTC. Schedule to reduce failure recurrence.",
        action: { label: "Schedule for off-peak", scheduledAt: nextOffPeak() },
      });
    }
    return { items: out };
  }

  // ─── export ──────────────────────────────────────────────────────────────────

  /** "Export Failed" / "Export CSV" (honours the filters). */
  async exportCsv(userId: string, f: FailedFilterDto) {
    const rows = await this.prisma.distributionRecipient.findMany({
      where: await this.where(userId, f),
      orderBy: [{ lastFailedAt: "desc" }, { id: "asc" }],
      take: EXPORT_CAP,
      include: {
        ...SenderFailedService.INCLUDE,
        transaction: { select: { txHash: true } },
      },
    });
    const labels = await this.labels(rows.map((r) => r.userId));
    const head = [
      "wallet_address",
      "label",
      "distribution",
      "chain",
      "token",
      "amount",
      "token_id",
      "failure_reason",
      "error",
      "attempts",
      "first_failed",
      "last_failed",
      "retry_status",
      "tx_hash",
    ];
    const body = rows.map((r) =>
      [
        r.walletAddress,
        r.userId ? labels.get(r.userId) : "",
        r.distribution.title,
        chainByKey(r.distribution.chain)?.name ?? r.distribution.chain,
        unitOf(r.distribution),
        r.amount.toString(),
        r.tokenId,
        FAILURE_META[r.failureCategory ?? "OTHER"].label,
        r.error,
        r.failedAttempts,
        r.firstFailedAt?.toISOString(),
        r.lastFailedAt?.toISOString(),
        STATE_LABEL[r.retryState],
        r.transaction?.txHash,
      ]
        .map(csvCell)
        .join(","),
    );
    return [head.join(","), ...body].join("\n") + "\n";
  }
}
