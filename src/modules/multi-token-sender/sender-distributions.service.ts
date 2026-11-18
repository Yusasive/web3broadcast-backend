import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DistributionStatus, FailureCategory, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  ImportSourcesQueryDto,
  ListDistributionsQueryDto,
  MAX_RECIPIENTS,
  ReportTransactionDto,
  TransactionsQueryDto,
} from "./dto/sender.dto";
import { chainByKey, resolveChainKey } from "./sender-chains";
import { validateAddress } from "./sender-addresses";
import { classifyFailure } from "./sender-failures";
import { SenderWalletService } from "./sender-wallet.service";

export const STATUS_LABEL: Record<DistributionStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  PENDING: "Pending",
  PROCESSING: "Pending",
  COMPLETED: "Completed",
  PARTIAL_FAIL: "Partial Fail",
  FAILED: "Failed",
};

export const SOURCE_LABEL = {
  CSV: "MANUAL / CSV",
  AMBASSADOR: "AMBASSADOR PROGRAM",
  AIRDROP: "AIRDROP CAMPAIGN",
  QUIZ: "QUIZ REWARDS",
} as const;

export const APPROVED = ["accepted", "selected"];
export const ELIGIBLE = ["ELIGIBLE", "CLAIMED"] as const;

export function presentDistribution(d: {
  id: string;
  title: string;
  kind: string;
  source: keyof typeof SOURCE_LABEL;
  chain: string;
  tokenSymbol: string | null;
  status: DistributionStatus;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  totalAmount: Prisma.Decimal;
  usdValue: Prisma.Decimal;
  createdAt: Date;
}) {
  return {
    id: d.id,
    title: d.title || "Untitled distribution",
    kind: d.kind,
    source: d.source,
    sourceLabel: SOURCE_LABEL[d.source],
    chain: d.chain,
    chainName: chainByKey(d.chain)?.name ?? d.chain,
    status: d.status,
    statusLabel: STATUS_LABEL[d.status],
    recipients: d.recipientCount,
    sent: d.sentCount,
    failed: d.failedCount,
    progress: d.recipientCount
      ? Math.round((d.sentCount / d.recipientCount) * 100)
      : 0,
    amount: d.totalAmount.toString(),
    unit: d.kind === "NFT" ? "NFTs" : (d.tokenSymbol ?? null),
    usdValue: d.usdValue.toString(),
    createdAt: d.createdAt,
  };
}

@Injectable()
export class SenderDistributionsService {
  constructor(
    private prisma: PrismaService,
    private wallet: SenderWalletService,
  ) {}

  // ─── Import sources ("Import Recipients" modal) ──────────────────────────────

  async listImportSources(userId: string, q: ImportSourcesQueryDto) {
    type Item = {
      source: "AMBASSADOR" | "AIRDROP";
      id: string;
      title: string;
      recipients: number;
      chain: string | null;
      chainName: string | null;
      /** Campaign state: Active / Closed / Draft (ambassador) */
      campaignStatus: string | null;
      countries: number | null;
      /** Wallets whose previous send from this campaign failed */
      failed: number;
      retryEligible: boolean;
      /** Status of the latest distribution created from this campaign */
      status: DistributionStatus;
      statusLabel: string;
    };
    const out: Item[] = [];

    const history = async (source: "AMBASSADOR" | "AIRDROP", ids: string[]) => {
      const [rows, failedRows] = await Promise.all([
        this.prisma.distribution.findMany({
          where: { ownerId: userId, source, sourceRefId: { in: ids } },
          orderBy: { createdAt: "desc" },
          select: { sourceRefId: true, status: true },
        }),
        this.prisma.distribution.groupBy({
          by: ["sourceRefId"],
          where: { ownerId: userId, source, sourceRefId: { in: ids } },
          _sum: { failedCount: true },
        }),
      ]);
      const latest = new Map<string, DistributionStatus>();
      for (const r of rows)
        if (r.sourceRefId && !latest.has(r.sourceRefId))
          latest.set(r.sourceRefId, r.status);
      const failed = new Map(
        failedRows.map((f) => [f.sourceRefId, f._sum.failedCount ?? 0]),
      );
      return { latest, failed };
    };
    const push = (
      i: Omit<
        Item,
        "chainName" | "failed" | "retryEligible" | "status" | "statusLabel"
      >,
      h: Awaited<ReturnType<typeof history>>,
    ) => {
      const failed = h.failed.get(i.id) ?? 0;
      const status = h.latest.get(i.id) ?? "DRAFT";
      out.push({
        ...i,
        chainName: i.chain ? (chainByKey(i.chain)?.name ?? null) : null,
        failed,
        retryEligible: failed > 0,
        status,
        statusLabel: STATUS_LABEL[status],
      });
    };

    if (!q.source || q.source === "AMBASSADOR") {
      const programs = await this.prisma.ambassadorProgram.findMany({
        where: { ownerId: userId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, status: true, closedAt: true },
        take: 100,
      });
      const ids = programs.map((p) => p.id);
      const approved = {
        programId: { in: ids },
        status: { in: APPROVED },
        removedAt: null,
        withdrawnAt: null,
      };
      const [counts, countryRows, h] = await Promise.all([
        this.prisma.ambassadorApplication.groupBy({
          by: ["programId"],
          where: {
            ...approved,
            applicant: { walletConnections: { some: {} } },
          },
          _count: { _all: true },
        }),
        this.prisma.ambassadorApplication.groupBy({
          by: ["programId", "country"],
          where: { ...approved, country: { not: null } },
        }),
        history("AMBASSADOR", ids),
      ]);
      const cm = new Map(counts.map((c) => [c.programId, c._count._all]));
      const countries = new Map<string, number>();
      for (const r of countryRows)
        countries.set(r.programId, (countries.get(r.programId) ?? 0) + 1);
      for (const p of programs) {
        push(
          {
            source: "AMBASSADOR",
            id: p.id,
            title: p.title,
            recipients: cm.get(p.id) ?? 0,
            chain: null,
            campaignStatus:
              p.status !== "PUBLISHED"
                ? "Draft"
                : p.closedAt
                  ? "Closed"
                  : "Active",
            countries: countries.get(p.id) ?? 0,
          },
          h,
        );
      }
    }

    if (!q.source || q.source === "AIRDROP") {
      const airdrops = await this.prisma.airdrop.findMany({
        where: { ownerId: userId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, blockchain: true },
        take: 100,
      });
      const ids = airdrops.map((a) => a.id);
      const [counts, h] = await Promise.all([
        this.prisma.airdropParticipant.groupBy({
          by: ["airdropId"],
          where: {
            airdropId: { in: ids },
            walletAddress: { not: null },
            status: { in: [...ELIGIBLE] },
          },
          _count: { _all: true },
        }),
        history("AIRDROP", ids),
      ]);
      const cm = new Map(counts.map((c) => [c.airdropId, c._count._all]));
      for (const a of airdrops) {
        push(
          {
            source: "AIRDROP",
            id: a.id,
            title: a.title,
            recipients: cm.get(a.id) ?? 0,
            chain: resolveChainKey(a.blockchain),
            campaignStatus: null,
            countries: null,
          },
          h,
        );
      }
    }
    return { items: out };
  }

  // ─── Read ────────────────────────────────────────────────────────────────────

  async list(userId: string, q: ListDistributionsQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.DistributionWhereInput = {
      ownerId: userId,
      ...(q.status && { status: q.status }),
      ...(q.chain && { chain: q.chain }),
    };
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
      items: rows.map(presentDistribution),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  private async owned(userId: string, id: string) {
    const d = await this.prisma.distribution.findFirst({
      where: { id, ownerId: userId },
    });
    if (!d) throw new NotFoundException("Distribution not found");
    return d;
  }

  async get(userId: string, id: string) {
    const d = await this.owned(userId, id);
    const [recipients, txs] = await Promise.all([
      this.prisma.distributionRecipient.findMany({
        where: { distributionId: id },
        orderBy: { createdAt: "asc" },
        take: MAX_RECIPIENTS,
        select: {
          id: true,
          walletAddress: true,
          amount: true,
          tokenId: true,
          status: true,
          error: true,
          transactionId: true,
        },
      }),
      this.prisma.distributionTransaction.findMany({
        where: { distributionId: id },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    return {
      ...presentDistribution(d),
      tokenAddress: d.tokenAddress,
      recipientList: recipients,
      transactions: txs,
    };
  }

  /** Wallets with failed sends across all distributions, or one distribution ("Retry Failed"). */
  async failedRecipients(userId: string, distributionId?: string) {
    if (distributionId) await this.owned(userId, distributionId);
    const rows = await this.prisma.distributionRecipient.findMany({
      where: {
        status: "FAILED",
        retryState: { notIn: ["RESOLVED", "DISMISSED"] },
        distribution: { ownerId: userId },
        ...(distributionId && { distributionId }),
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: {
        id: true,
        distributionId: true,
        walletAddress: true,
        amount: true,
        tokenId: true,
        error: true,
        distribution: {
          select: { title: true, chain: true, tokenSymbol: true },
        },
      },
    });
    return { total: rows.length, items: rows };
  }

  async listTransactions(userId: string, q: TransactionsQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 10;
    const where: Prisma.DistributionTransactionWhereInput = {
      distribution: { ownerId: userId, ...(q.chain && { chain: q.chain }) },
      ...(q.txStatus && { status: q.txStatus }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.distributionTransaction.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          distribution: {
            select: {
              id: true,
              title: true,
              chain: true,
              kind: true,
              tokenSymbol: true,
            },
          },
        },
      }),
      this.prisma.distributionTransaction.count({ where }),
    ]);
    return {
      items: rows.map(presentTransaction),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Record on-chain results ─────────────────────────────────────────────────

  /**
   * The browser wallet signs and broadcasts; the client then reports each batch here.
   * Recipients already SENT are rejected (duplicate protection); FAILED ones may be retried.
   */
  async reportTransaction(
    userId: string,
    id: string,
    dto: ReportTransactionDto,
  ) {
    await this.wallet.requireSession(userId);
    const dist = await this.owned(userId, id);
    if (dist.status === "DRAFT") {
      throw new BadRequestException("Confirm the distribution before sending");
    }
    const addrs = [
      ...new Set(
        dto.walletAddresses.map((a) => validateAddress(dist.chain, a)),
      ),
    ];
    if (addrs.includes(null))
      throw new BadRequestException(
        "walletAddresses contains an invalid address",
      );
    return this.applyReport(dist, addrs as string[], dto);
  }

  private applyReport(
    dist: {
      id: string;
      chain: string;
      source?: string;
      sourceRefId?: string | null;
    },
    wallets: string[],
    dto: ReportTransactionDto,
  ) {
    const id = dist.id;
    return this.prisma.$transaction(async (tx) => {
      const recipients = await tx.distributionRecipient.findMany({
        where: { distributionId: id, walletAddress: { in: wallets } },
      });
      if (recipients.length !== wallets.length) {
        throw new BadRequestException(
          "Some wallets are not recipients of this distribution",
        );
      }
      const sent = recipients.filter((r) => r.status === "SENT");
      if (sent.length && dto.status !== "FAILED") {
        throw new BadRequestException(
          `${sent.length} wallet(s) were already sent to`,
        );
      }
      const targets = recipients.filter((r) => r.status !== "SENT");
      const amount = targets.reduce(
        (s, r) => s.add(r.amount),
        new Prisma.Decimal(0),
      );

      const record = await tx.distributionTransaction.upsert({
        where: {
          distributionId_txHash: { distributionId: id, txHash: dto.txHash },
        },
        create: {
          distributionId: id,
          txHash: dto.txHash,
          walletCount: targets.length,
          amount,
          gasUsed: dto.gasUsed ?? 0,
          gasUsd: dto.gasUsd ?? 0,
          status: dto.status,
          error: dto.status === "FAILED" ? dto.error : null,
        },
        update: {
          status: dto.status,
          gasUsed: dto.gasUsed ?? 0,
          gasUsd: dto.gasUsd ?? 0,
          error: dto.status === "FAILED" ? dto.error : null,
        },
      });

      const now = new Date();
      const ids = targets.map((r) => r.id);
      if (dto.status === "SUCCESS") {
        await tx.distributionRecipient.updateMany({
          where: { id: { in: ids } },
          data: { status: "SENT", transactionId: record.id, error: null },
        });
        // Quiz reward distributions settle the winners' payout status.
        if (dist.source === "QUIZ" && dist.sourceRefId) {
          const paid = await tx.formResponse.findMany({
            where: {
              formId: dist.sourceRefId,
              walletAddress: { in: targets.map((r) => r.walletAddress) },
              rewardAmount: { not: null },
            },
            select: { id: true, rewardAmount: true },
          });
          for (const r of paid) {
            await tx.formResponse.update({
              where: { id: r.id },
              data: { payoutStatus: "PAID", payoutAmount: r.rewardAmount },
            });
          }
        }
        // Wallets that had failed before are now resolved by this retry; log it in their history.
        const healed = targets.filter((r) => r.failureCategory !== null);
        if (healed.length) {
          await tx.distributionRecipient.updateMany({
            where: { id: { in: healed.map((r) => r.id) } },
            data: {
              retryState: "RESOLVED",
              resolvedAt: now,
              resolution: "RETRY",
              retryScheduledAt: null,
            },
          });
          await tx.distributionRecipientAttempt.createMany({
            data: healed.map((r) => ({
              recipientId: r.id,
              status: "SUCCESS" as const,
              txHash: dto.txHash,
            })),
          });
        }
      } else if (dto.status === "FAILED") {
        // Per-wallet errors win over the batch error; group wallets sharing an error to keep writes small.
        const perWallet = new Map<string, string>();
        for (const f of dto.failures ?? []) {
          const a = validateAddress(dist.chain, f.walletAddress);
          if (a) perWallet.set(a, f.error);
        }
        const groups = new Map<
          string,
          { error: string; category: FailureCategory; ids: string[] }
        >();
        for (const r of targets) {
          const error =
            perWallet.get(r.walletAddress) ?? dto.error ?? "Transaction failed";
          const category = classifyFailure(error);
          const key = `${category}|${error}`;
          const g = groups.get(key) ?? { error, category, ids: [] };
          g.ids.push(r.id);
          groups.set(key, g);
        }
        for (const g of groups.values()) {
          await tx.distributionRecipient.updateMany({
            where: { id: { in: g.ids } },
            data: {
              status: "FAILED",
              transactionId: record.id,
              error: g.error,
              failureCategory: g.category,
              retryState: "NONE",
              retryScheduledAt: null,
              resolvedAt: null,
              resolution: null,
              lastFailedAt: now,
              failedAttempts: { increment: 1 },
            },
          });
          await tx.distributionRecipientAttempt.createMany({
            data: g.ids.map((rid) => ({
              recipientId: rid,
              status: "FAILED" as const,
              category: g.category,
              error: g.error,
              txHash: dto.txHash,
            })),
          });
        }
        // First-ever failure timestamp.
        await tx.distributionRecipient.updateMany({
          where: { id: { in: ids }, firstFailedAt: null },
          data: { firstFailedAt: now },
        });
      } else {
        // PENDING: link the batch's wallets to the tx so a later status check knows which wallets it covers.
        await tx.distributionRecipient.updateMany({
          where: { id: { in: ids } },
          data: { transactionId: record.id },
        });
      }

      const [sentCount, failedCount, gas] = await Promise.all([
        tx.distributionRecipient.count({
          where: { distributionId: id, status: "SENT" },
        }),
        tx.distributionRecipient.count({
          where: { distributionId: id, status: "FAILED" },
        }),
        // Reverted transactions still burn gas, so both outcomes count.
        tx.distributionTransaction.aggregate({
          where: { distributionId: id, status: { in: ["SUCCESS", "FAILED"] } },
          _sum: { gasUsed: true, gasUsd: true },
        }),
      ]);
      const d = await tx.distribution.findUniqueOrThrow({ where: { id } });
      const pending = d.recipientCount - sentCount - failedCount;
      const status: DistributionStatus =
        sentCount === d.recipientCount
          ? "COMPLETED"
          : pending > 0
            ? "PROCESSING"
            : sentCount > 0
              ? "PARTIAL_FAIL"
              : "FAILED";
      const updated = await tx.distribution.update({
        where: { id },
        data: {
          sentCount,
          failedCount,
          status,
          gasSpent: gas._sum.gasUsed ?? 0,
          gasSpentUsd: gas._sum.gasUsd ?? 0,
        },
      });
      return {
        transaction: record,
        distribution: presentDistribution(updated),
      };
    });
  }

  /**
   * "Check Status": asks the chain RPC about every pending transaction and settles the ones that
   * have mined. Needs SENDER_RPC_<CHAIN> (EVM only); otherwise nothing is changed.
   */
  async checkStatus(userId: string, id: string) {
    const dist = await this.owned(userId, id);
    const pending = await this.prisma.distributionTransaction.findMany({
      where: { distributionId: id, status: "PENDING" },
      include: { recipients: { select: { walletAddress: true } } },
    });
    let confirmed = 0;
    let failed = 0;
    let stillPending = 0;
    let unchecked = 0;
    for (const t of pending) {
      const receipt = await this.wallet.getReceipt(dist.chain, t.txHash);
      const wallets = t.recipients.map((r) => r.walletAddress);
      if (!receipt || !wallets.length) {
        unchecked++;
        continue;
      }
      if (receipt.status === "PENDING") {
        stillPending++;
        continue;
      }
      await this.applyReport(dist, wallets, {
        txHash: t.txHash,
        status: receipt.status,
        walletAddresses: wallets,
        gasUsed: receipt.gasUsed,
        error: receipt.status === "FAILED" ? "Transaction reverted" : undefined,
      });
      if (receipt.status === "SUCCESS") confirmed++;
      else failed++;
    }
    const fresh = await this.owned(userId, id);
    return {
      checked: pending.length,
      confirmed,
      failed,
      stillPending,
      unchecked,
      distribution: presentDistribution(fresh),
    };
  }
}

export function presentTransaction(t: {
  id: string;
  txHash: string;
  walletCount: number;
  amount: Prisma.Decimal;
  status: string;
  createdAt: Date;
  distribution: {
    id: string;
    title: string;
    chain: string;
    kind: string;
    tokenSymbol: string | null;
  };
}) {
  return {
    id: t.id,
    distributionId: t.distribution.id,
    distribution: t.distribution.title,
    chain: t.distribution.chain,
    chainName: chainByKey(t.distribution.chain)?.name ?? t.distribution.chain,
    wallets: t.walletCount,
    amount: t.amount.toString(),
    unit: t.distribution.kind === "NFT" ? "NFTs" : t.distribution.tokenSymbol,
    txHash: t.txHash,
    status: t.status,
    createdAt: t.createdAt,
  };
}
