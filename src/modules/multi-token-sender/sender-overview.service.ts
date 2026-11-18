import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { chainByKey, SENDER_CHAINS } from "./sender-chains";
import {
  presentDistribution,
  presentTransaction,
} from "./sender-distributions.service";
import { SenderWalletService } from "./sender-wallet.service";

const D = (n: Prisma.Decimal | number | null | undefined) =>
  new Prisma.Decimal(n ?? 0);

@Injectable()
export class SenderOverviewService {
  constructor(
    private prisma: PrismaService,
    private wallet: SenderWalletService,
  ) {}

  async getOverview(userId: string, chainParam?: string) {
    const chain = chainParam && chainParam !== "ALL" ? chainParam : undefined;
    const base: Prisma.DistributionWhereInput = {
      ownerId: userId,
      status: { not: "DRAFT" },
      ...(chain && { chain }),
    };
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const [all, failedWallets, weekRecipients, recent, recentTx, walletStatus] =
      await Promise.all([
        this.prisma.distribution.findMany({
          where: base,
          select: {
            chain: true,
            usdValue: true,
            recipientCount: true,
            sentCount: true,
            gasSpent: true,
            gasSpentUsd: true,
            createdAt: true,
          },
        }),
        this.prisma.distributionRecipient.count({
          where: {
            status: "FAILED",
            retryState: { notIn: ["RESOLVED", "DISMISSED"] },
            distribution: { ownerId: userId, ...(chain && { chain }) },
          },
        }),
        this.prisma.distributionTransaction.aggregate({
          where: {
            status: "SUCCESS",
            createdAt: { gte: weekAgo },
            distribution: { ownerId: userId, ...(chain && { chain }) },
          },
          _sum: { walletCount: true },
        }),
        this.prisma.distribution.findMany({
          where: base,
          orderBy: { createdAt: "desc" },
          take: 3,
        }),
        this.prisma.distributionTransaction.findMany({
          where: { distribution: { ownerId: userId, ...(chain && { chain }) } },
          orderBy: { createdAt: "desc" },
          take: 5,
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
        this.wallet.getStatus(userId),
      ]);

    // Money is counted pro-rata to what actually went out.
    const sentUsd = (d: (typeof all)[number]) =>
      d.recipientCount
        ? D(d.usdValue).mul(d.sentCount).div(d.recipientCount)
        : D(0);

    let totalUsd = D(0);
    let thisMonth = D(0);
    let lastMonth = D(0);
    let totalRecipients = 0;
    let gasUsd = D(0);
    const gasByChain = new Map<string, Prisma.Decimal>();
    const byChain = new Map<string, { usd: Prisma.Decimal; count: number }>();

    for (const d of all) {
      const usd = sentUsd(d);
      totalUsd = totalUsd.add(usd);
      totalRecipients += d.sentCount;
      gasUsd = gasUsd.add(d.gasSpentUsd);
      gasByChain.set(
        d.chain,
        (gasByChain.get(d.chain) ?? D(0)).add(d.gasSpent),
      );
      if (d.createdAt >= monthStart) thisMonth = thisMonth.add(usd);
      else if (d.createdAt >= prevMonthStart) lastMonth = lastMonth.add(usd);
      const c = byChain.get(d.chain) ?? { usd: D(0), count: 0 };
      c.usd = c.usd.add(usd);
      c.count += 1;
      byChain.set(d.chain, c);
    }

    const monthChangePct = lastMonth.gt(0)
      ? Number(thisMonth.sub(lastMonth).div(lastMonth).mul(100).toFixed(1))
      : thisMonth.gt(0)
        ? 100
        : 0;

    // Native gas is only meaningful per coin; with one chain selected show that coin.
    const gasChain = chain ? chainByKey(chain) : undefined;
    const gasNative = chain ? (gasByChain.get(chain) ?? D(0)) : null;

    return {
      wallet: walletStatus,
      chains: ["ALL", ...SENDER_CHAINS.map((c) => c.key)],
      selectedChain: chain ?? "ALL",
      stats: {
        totalDistributed: { usd: totalUsd.toFixed(2), monthChangePct },
        totalRecipients: {
          count: totalRecipients,
          thisWeek: weekRecipients._sum.walletCount ?? 0,
        },
        failedTxns: { count: failedWallets, pendingRetry: failedWallets > 0 },
        gasSpent: {
          usd: gasUsd.toFixed(2),
          native: gasNative?.toString() ?? null,
          nativeSymbol: gasChain?.nativeSymbol ?? null,
          byChain: [...gasByChain].map(([k, v]) => ({
            chain: k,
            nativeSymbol: chainByKey(k)?.nativeSymbol ?? null,
            amount: v.toString(),
          })),
        },
      },
      quickActions: {
        failedWallets,
        canRetryFailed: failedWallets > 0,
      },
      recentCampaigns: recent.map(presentDistribution),
      recentTransactions: recentTx.map(presentTransaction),
      chainBreakdown: [...byChain]
        .map(([k, v]) => ({
          chain: k,
          name: chainByKey(k)?.name ?? k,
          nativeSymbol: chainByKey(k)?.nativeSymbol ?? null,
          usd: v.usd.toFixed(2),
          distributions: v.count,
        }))
        .sort((a, b) => Number(b.usd) - Number(a.usd)),
    };
  }
}
