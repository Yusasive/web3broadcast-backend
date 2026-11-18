import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Distribution, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  AddRecipientsDto,
  CreateDistributionDto,
  ImportCampaignDto,
  MAX_RECIPIENTS,
  RecipientInputDto,
  UpdateAmountsDto,
  UpdateDistributionDto,
} from "./dto/sender.dto";
import { validateAddress } from "./sender-addresses";
import { chainByKey } from "./sender-chains";
import {
  APPROVED,
  ELIGIBLE,
  presentDistribution,
} from "./sender-distributions.service";
import { SenderWalletService } from "./sender-wallet.service";

export type Row = RecipientInputDto & { userId?: string; weight?: string };

const Dec = Prisma.Decimal;
const ZERO = new Dec(0);
const METHOD_LABEL = {
  EQUAL: "Equal Share",
  CUSTOM: "Custom Amounts",
  WEIGHTED: "Weighted",
} as const;

export function parseCsv(csv: string): Row[] {
  const rows: Row[] = [];
  for (const raw of csv.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const [walletAddress, amount, tokenId] = line
      .split(/[,;\t]/)
      .map((s) => s.trim().replace(/^"|"$/g, ""));
    // Skip a header row such as "wallet_address,amount".
    if (rows.length === 0 && amount && Number.isNaN(Number(amount))) continue;
    if (
      rows.length === 0 &&
      !amount &&
      /^(wallet|address)/i.test(walletAddress)
    )
      continue;
    rows.push({
      walletAddress,
      amount: amount || undefined,
      tokenId: tokenId || undefined,
    });
  }
  return rows;
}

@Injectable()
export class SenderDraftService {
  constructor(
    private prisma: PrismaService,
    private wallet: SenderWalletService,
  ) {}

  // ─── helpers ─────────────────────────────────────────────────────────────────

  private async owned(userId: string, id: string) {
    const d = await this.prisma.distribution.findFirst({
      where: { id, ownerId: userId },
    });
    if (!d) throw new NotFoundException("Distribution not found");
    return d;
  }

  private async draft(userId: string, id: string) {
    const d = await this.owned(userId, id);
    if (d.status !== "DRAFT") {
      throw new ConflictException("Only drafts can be edited");
    }
    return d;
  }

  private async recount(id: string) {
    const agg = await this.prisma.distributionRecipient.aggregate({
      where: { distributionId: id },
      _count: { _all: true },
      _sum: { amount: true },
    });
    return this.prisma.distribution.update({
      where: { id },
      data: {
        recipientCount: agg._count._all,
        totalAmount: agg._sum.amount ?? 0,
      },
    });
  }

  private cleanRows(chain: string, rows: Row[], existing: Set<string>) {
    const seen = new Set(existing);
    const valid: Array<{
      walletAddress: string;
      amount: Prisma.Decimal;
      tokenId?: string;
      userId?: string;
      weight?: Prisma.Decimal;
    }> = [];
    const skipped: Array<{
      row: number;
      walletAddress: string;
      reason: string;
    }> = [];
    rows.forEach((r, i) => {
      const fail = (reason: string) =>
        skipped.push({
          row: i + 1,
          walletAddress: r.walletAddress ?? "",
          reason,
        });
      const addr = validateAddress(chain, r.walletAddress ?? "");
      if (!addr) return fail("Invalid wallet address for this network");
      let amount = ZERO;
      let weight: Prisma.Decimal | undefined;
      try {
        if (r.amount) amount = new Dec(r.amount);
        if (r.weight) weight = new Dec(r.weight);
      } catch {
        return fail("Invalid amount");
      }
      if (amount.lt(0) || (weight && weight.lt(0)))
        return fail("Amount must not be negative");
      if (seen.has(addr)) return fail("Duplicate wallet");
      seen.add(addr);
      valid.push({
        walletAddress: addr,
        amount,
        tokenId: r.tokenId,
        userId: r.userId,
        weight,
      });
    });
    return { valid, skipped };
  }

  private async insertRows(
    d: Distribution,
    rows: Row[],
    source?: {
      source: "CSV" | "AMBASSADOR" | "AIRDROP" | "QUIZ";
      refId?: string;
    },
  ) {
    const existingRows = await this.prisma.distributionRecipient.findMany({
      where: { distributionId: d.id },
      select: { walletAddress: true },
    });
    if (existingRows.length + rows.length > MAX_RECIPIENTS * 2) {
      throw new BadRequestException(
        `At most ${MAX_RECIPIENTS} recipients per distribution`,
      );
    }
    const { valid, skipped } = this.cleanRows(
      d.chain,
      rows,
      new Set(existingRows.map((r) => r.walletAddress)),
    );
    if (existingRows.length + valid.length > MAX_RECIPIENTS) {
      throw new BadRequestException(
        `At most ${MAX_RECIPIENTS} recipients per distribution`,
      );
    }
    if (valid.length) {
      await this.prisma.distributionRecipient.createMany({
        data: valid.map((r) => ({ distributionId: d.id, ...r })),
      });
    }
    const updated = await this.recount(d.id);
    if (source) {
      await this.prisma.distribution.update({
        where: { id: d.id },
        data: { source: source.source, sourceRefId: source.refId ?? null },
      });
    }
    return {
      added: valid.length,
      skipped: skipped.slice(0, 100),
      skippedCount: skipped.length,
      recipientCount: updated.recipientCount,
    };
  }

  // ─── Step 1: Distribution info ───────────────────────────────────────────────

  async create(userId: string, dto: CreateDistributionDto) {
    const d = await this.prisma.distribution.create({
      data: {
        ownerId: userId,
        title: dto.title?.trim() ?? "",
        description: dto.description?.trim() || null,
        kind: dto.kind ?? "TOKEN",
        chain: dto.chain ?? "ETH",
        tokenAddress: dto.tokenAddress?.trim() || null,
        tokenSymbol: dto.tokenSymbol ?? null,
        tokenStandard: dto.tokenStandard ?? null,
        tokenIds: dto.tokenIds ?? [],
        status: "DRAFT",
      },
    });
    return presentDistribution(d);
  }

  async updateInfo(userId: string, id: string, dto: UpdateDistributionDto) {
    const d = await this.draft(userId, id);
    const kind = dto.kind ?? d.kind;
    const updated = await this.prisma.distribution.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title.trim() }),
        ...(dto.description !== undefined && {
          description: dto.description.trim() || null,
        }),
        ...(dto.kind && { kind: dto.kind }),
        ...(dto.chain && { chain: dto.chain }),
        ...(dto.tokenAddress !== undefined && {
          tokenAddress: dto.tokenAddress.trim() || null,
        }),
        ...(dto.tokenSymbol !== undefined && { tokenSymbol: dto.tokenSymbol }),
        ...(dto.tokenIds && { tokenIds: dto.tokenIds }),
        // Standard only applies to NFTs; symbol only to fungible tokens.
        tokenStandard:
          kind === "NFT" ? (dto.tokenStandard ?? d.tokenStandard) : null,
        ...(kind === "NFT" && { tokenSymbol: null }),
      },
    });
    const invalidRecipients =
      dto.chain && dto.chain !== d.chain ? await this.countInvalid(updated) : 0;
    return { ...presentDistribution(updated), invalidRecipients };
  }

  // ─── Step 2: Recipients ──────────────────────────────────────────────────────

  async listRecipients(userId: string, id: string) {
    const d = await this.owned(userId, id);
    const rows = await this.prisma.distributionRecipient.findMany({
      where: { distributionId: id },
      orderBy: { createdAt: "asc" },
      take: MAX_RECIPIENTS,
    });
    return {
      total: rows.length,
      items: rows.map((r, i) => ({
        index: i + 1,
        id: r.id,
        walletAddress: r.walletAddress,
        amount: r.amount.toString(),
        weight: r.weight?.toString() ?? null,
        tokenId: r.tokenId,
        status: r.status,
        valid: validateAddress(d.chain, r.walletAddress) !== null,
      })),
    };
  }

  /** Manual entries and CSV uploads (client-parsed rows or raw text). */
  async addRecipients(userId: string, id: string, dto: AddRecipientsDto) {
    const d = await this.draft(userId, id);
    const rows: Row[] = [...(dto.recipients ?? [])];
    if (dto.csv) rows.push(...parseCsv(dto.csv));
    if (!rows.length)
      throw new BadRequestException("Provide recipients or csv");
    if (rows.length > MAX_RECIPIENTS) {
      throw new BadRequestException(
        `At most ${MAX_RECIPIENTS} rows per upload`,
      );
    }
    return this.insertRows(d, rows, dto.csv ? { source: "CSV" } : undefined);
  }

  /** Eligible wallets of a campaign (or its failed wallets for a retry), with a suggested token symbol. */
  async campaignRows(userId: string, dto: ImportCampaignDto) {
    const res = dto.onlyFailed
      ? await this.failedRows(userId, dto)
      : dto.source === "AMBASSADOR"
        ? await this.ambassadorRows(userId, dto.sourceRefId)
        : await this.airdropRows(userId, dto.sourceRefId);
    if (!res.rows.length) {
      throw new BadRequestException(
        dto.onlyFailed
          ? "No failed wallets to retry"
          : "No eligible wallets with a wallet address",
      );
    }
    return res;
  }

  /** Adds already-parsed rows to a draft (used by "Use in Distribution"). */
  async importRows(
    userId: string,
    id: string,
    rows: Row[],
    source: { source: "CSV" | "QUIZ"; refId?: string } = { source: "CSV" },
  ) {
    const d = await this.draft(userId, id);
    return this.insertRows(d, rows, source);
  }

  async importCampaign(userId: string, id: string, dto: ImportCampaignDto) {
    const d = await this.draft(userId, id);
    const { rows, tokenSymbol } = await this.campaignRows(userId, dto);
    if (tokenSymbol && !d.tokenSymbol && d.kind === "TOKEN") {
      await this.prisma.distribution.update({
        where: { id },
        data: { tokenSymbol },
      });
    }
    return this.insertRows(d, rows, {
      source: dto.source,
      refId: dto.sourceRefId,
    });
  }

  private async ambassadorRows(userId: string, programId: string) {
    const program = await this.prisma.ambassadorProgram.findFirst({
      where: { id: programId, ownerId: userId, deletedAt: null },
      select: { rewardAmount: true, rewardToken: true },
    });
    if (!program) throw new NotFoundException("Ambassador program not found");
    const apps = await this.prisma.ambassadorApplication.findMany({
      where: {
        programId,
        status: { in: APPROVED },
        removedAt: null,
        withdrawnAt: null,
      },
      select: {
        applicantId: true,
        score: true,
        points: true,
        applicant: {
          select: {
            walletConnections: {
              orderBy: [{ isPrimary: "desc" }, { connectedAt: "desc" }],
              take: 1,
              select: { walletAddress: true },
            },
          },
        },
      },
      take: MAX_RECIPIENTS,
    });
    const rows: Row[] = apps.flatMap((a) => {
      const w = a.applicant.walletConnections[0]?.walletAddress;
      if (!w) return [];
      return [
        {
          walletAddress: w,
          amount: program.rewardAmount?.toString(),
          userId: a.applicantId,
          // Weighted method defaults to the applicant's score, then points.
          weight: String(a.score ?? a.points ?? 0),
        },
      ];
    });
    return { rows, tokenSymbol: program.rewardToken?.toUpperCase() };
  }

  private async airdropRows(userId: string, airdropId: string) {
    const airdrop = await this.prisma.airdrop.findFirst({
      where: { id: airdropId, ownerId: userId, deletedAt: null },
      select: { tokenName: true, perParticipantCap: true },
    });
    if (!airdrop) throw new NotFoundException("Airdrop not found");
    const parts = await this.prisma.airdropParticipant.findMany({
      where: {
        airdropId,
        walletAddress: { not: null },
        status: { in: [...ELIGIBLE] },
      },
      select: {
        userId: true,
        walletAddress: true,
        claimAmount: true,
        bonusAmount: true,
        penaltyAmount: true,
      },
      take: MAX_RECIPIENTS,
    });
    const rows: Row[] = parts.map((p) => {
      const base = p.claimAmount ?? airdrop.perParticipantCap;
      return {
        walletAddress: p.walletAddress!,
        amount: base
          ? new Dec(base).add(p.bonusAmount).sub(p.penaltyAmount).toString()
          : undefined,
        userId: p.userId,
      };
    });
    return { rows, tokenSymbol: airdrop.tokenName?.toUpperCase() };
  }

  /** "Retry Eligible": wallets that failed in earlier distributions from this campaign and were never sent. */
  private async failedRows(userId: string, dto: ImportCampaignDto) {
    const where = {
      distribution: {
        ownerId: userId,
        source: dto.source,
        sourceRefId: dto.sourceRefId,
      },
    };
    const [failed, sent] = await Promise.all([
      this.prisma.distributionRecipient.findMany({
        where: { ...where, status: "FAILED" },
        select: {
          walletAddress: true,
          amount: true,
          userId: true,
          weight: true,
          tokenId: true,
        },
        take: MAX_RECIPIENTS,
      }),
      this.prisma.distributionRecipient.findMany({
        where: { ...where, status: "SENT" },
        select: { walletAddress: true },
      }),
    ]);
    const done = new Set(sent.map((s) => s.walletAddress));
    const rows: Row[] = failed
      .filter((f) => !done.has(f.walletAddress))
      .map((f) => ({
        walletAddress: f.walletAddress,
        amount: f.amount.gt(0) ? f.amount.toString() : undefined,
        userId: f.userId ?? undefined,
        weight: f.weight?.toString(),
        tokenId: f.tokenId ?? undefined,
      }));
    return { rows, tokenSymbol: undefined };
  }

  async removeRecipient(userId: string, id: string, recipientId: string) {
    await this.draft(userId, id);
    const { count } = await this.prisma.distributionRecipient.deleteMany({
      where: { id: recipientId, distributionId: id },
    });
    if (!count) throw new NotFoundException("Recipient not found");
    const d = await this.recount(id);
    return { recipientCount: d.recipientCount };
  }

  async clearRecipients(userId: string, id: string) {
    await this.draft(userId, id);
    await this.prisma.distributionRecipient.deleteMany({
      where: { distributionId: id },
    });
    await this.recount(id);
    return { recipientCount: 0 };
  }

  // ─── Step 3: Amounts & schedule ──────────────────────────────────────────────

  async updateAmounts(userId: string, id: string, dto: UpdateAmountsDto) {
    const d = await this.draft(userId, id);
    const recipients = await this.prisma.distributionRecipient.findMany({
      where: { distributionId: id },
      select: { id: true, walletAddress: true, amount: true, weight: true },
    });
    if (!recipients.length)
      throw new BadRequestException("Add recipients first");

    const dec = (v: string, what: string) => {
      try {
        return new Dec(v);
      } catch {
        throw new BadRequestException(`Invalid ${what}`);
      }
    };
    const byAddr = new Map(recipients.map((r) => [r.walletAddress, r]));
    const items = new Map<
      string,
      { amount?: Prisma.Decimal; weight?: Prisma.Decimal }
    >();
    for (const it of dto.items ?? []) {
      const addr = validateAddress(d.chain, it.walletAddress);
      const r = addr && byAddr.get(addr);
      if (!r)
        throw new BadRequestException(`${it.walletAddress} is not a recipient`);
      items.set(r.id, {
        amount: it.amount ? dec(it.amount, "amount") : undefined,
        weight: it.weight ? dec(it.weight, "weight") : undefined,
      });
    }

    const data = new Map<string, Prisma.DistributionRecipientUpdateInput>();
    const set = (rid: string, v: Prisma.DistributionRecipientUpdateInput) =>
      data.set(rid, { ...(data.get(rid) ?? {}), ...v });
    let amountPerRecipient: Prisma.Decimal | null = null;
    let totalBudget: Prisma.Decimal | null = null;

    if (d.kind === "NFT") {
      // One NFT per wallet; method only decides nothing else.
      recipients.forEach((r) => set(r.id, { amount: 1 }));
      amountPerRecipient = new Dec(1);
    } else if (dto.method === "EQUAL") {
      const apr = dec(dto.amountPerRecipient ?? "", "amountPerRecipient");
      if (apr.lte(0))
        throw new BadRequestException(
          "Amount per recipient must be greater than 0",
        );
      recipients.forEach((r) => set(r.id, { amount: apr }));
      amountPerRecipient = apr;
    } else if (dto.method === "CUSTOM") {
      for (const [rid, v] of items)
        if (v.amount) set(rid, { amount: v.amount });
    } else {
      if (!dto.totalBudget)
        throw new BadRequestException(
          "totalBudget is required for the weighted method",
        );
      totalBudget = dec(dto.totalBudget, "totalBudget");
      if (totalBudget.lte(0))
        throw new BadRequestException("Total budget must be greater than 0");
      const weights = recipients.map(
        (r) => items.get(r.id)?.weight ?? r.weight ?? new Dec(1),
      );
      const sum = weights.reduce((s, w) => s.add(w), ZERO);
      if (sum.lte(0))
        throw new BadRequestException("Weights must add up to more than 0");
      recipients.forEach((r, i) =>
        set(r.id, {
          weight: weights[i],
          amount: totalBudget!
            .mul(weights[i])
            .div(sum)
            .toDecimalPlaces(8, Dec.ROUND_DOWN),
        }),
      );
    }
    // Weights supplied outside the weighted method are still remembered.
    for (const [rid, v] of items)
      if (v.weight && !data.get(rid)?.weight) set(rid, { weight: v.weight });

    if (dto.scheduleMode === "LATER") {
      const at = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
      if (!at || at.getTime() <= Date.now()) {
        throw new BadRequestException("scheduledAt must be a future date");
      }
    }

    const entries = [...data];
    for (let i = 0; i < entries.length; i += 500) {
      await this.prisma.$transaction(
        entries.slice(i, i + 500).map(([rid, v]) =>
          this.prisma.distributionRecipient.update({
            where: { id: rid },
            data: v,
          }),
        ),
      );
    }
    const agg = await this.prisma.distributionRecipient.aggregate({
      where: { distributionId: id },
      _sum: { amount: true },
    });
    await this.prisma.distribution.update({
      where: { id },
      data: {
        method: dto.method,
        amountPerRecipient,
        totalBudget:
          totalBudget ??
          (amountPerRecipient
            ? amountPerRecipient.mul(recipients.length)
            : null),
        totalAmount: agg._sum.amount ?? 0,
        scheduledAt:
          dto.scheduleMode === "LATER" ? new Date(dto.scheduledAt!) : null,
        ...(dto.usdValue !== undefined && { usdValue: dto.usdValue }),
      },
    });
    return this.preview(userId, id);
  }

  // ─── Live preview / validation ───────────────────────────────────────────────

  private async countInvalid(d: Distribution) {
    const rows = await this.prisma.distributionRecipient.findMany({
      where: { distributionId: d.id },
      select: { walletAddress: true },
    });
    return rows.filter(
      (r) => validateAddress(d.chain, r.walletAddress) === null,
    ).length;
  }

  /** Everything that would block confirming this distribution. */
  private async issues(d: Distribution): Promise<string[]> {
    const out: string[] = [];
    if (!d.title.trim()) out.push("Distribution name is required");
    const recipients = await this.prisma.distributionRecipient.findMany({
      where: { distributionId: d.id },
      select: { walletAddress: true, amount: true },
    });
    if (!recipients.length) out.push("Add at least one recipient");
    const invalid = recipients.filter(
      (r) => validateAddress(d.chain, r.walletAddress) === null,
    ).length;
    if (invalid)
      out.push(
        `${invalid} recipient wallet(s) are not valid ${chainByKey(d.chain)?.name} addresses`,
      );

    if (d.kind === "NFT") {
      if (!d.tokenAddress || !validateAddress(d.chain, d.tokenAddress))
        out.push("A valid NFT contract address is required");
      if (!d.tokenStandard) out.push("Select a token standard");
      if (d.tokenIds.length !== recipients.length) {
        out.push(
          `Token IDs (${d.tokenIds.length}) must match the recipient count (${recipients.length})`,
        );
      } else if (new Set(d.tokenIds).size !== d.tokenIds.length) {
        out.push("Token IDs must be unique");
      }
    } else {
      if (d.tokenAddress && !validateAddress(d.chain, d.tokenAddress))
        out.push("Token contract address is not valid for this network");
      if (d.tokenAddress && !d.tokenSymbol)
        out.push("Token symbol is required for a contract token");
      const unset = recipients.filter((r) => r.amount.lte(0)).length;
      if (unset)
        out.push(
          `${unset} recipient(s) have no amount — set amounts in step 3`,
        );
    }
    if (d.scheduledAt && d.scheduledAt.getTime() <= Date.now())
      out.push("Scheduled time is in the past");
    return out;
  }

  async preview(userId: string, id: string) {
    const d = await this.owned(userId, id);
    const chain = chainByKey(d.chain);
    const [gas, issues, balance] = await Promise.all([
      this.wallet.estimateGas(d.chain, d.recipientCount - d.sentCount),
      d.status === "DRAFT" ? this.issues(d) : Promise.resolve([] as string[]),
      this.wallet.getHealth(userId, d.chain, d.recipientCount - d.sentCount),
    ]);
    const unit =
      d.kind === "NFT"
        ? "NFTs"
        : (d.tokenSymbol ?? chain?.nativeSymbol ?? null);
    return {
      id: d.id,
      status: d.status,
      name: d.title || null,
      tokenType: d.kind === "NFT" ? "NFT" : "Fungible Token",
      tokenSymbol:
        d.kind === "NFT"
          ? null
          : (d.tokenSymbol ??
            (d.tokenAddress ? null : (chain?.nativeSymbol ?? null))),
      tokenStandard: d.tokenStandard,
      network: chain?.name ?? d.chain,
      chain: d.chain,
      recipients: d.recipientCount,
      method: METHOD_LABEL[d.method],
      perWallet:
        d.method === "EQUAL" && d.amountPerRecipient
          ? d.amountPerRecipient.toString()
          : null,
      estGasFee: gas,
      gasSymbol: chain?.nativeSymbol ?? null,
      schedule: d.scheduledAt ? d.scheduledAt.toISOString() : "Immediately",
      total: d.totalAmount.toString(),
      totalUnit: unit,
      totalReady: d.recipientCount > 0 && d.totalAmount.gt(0),
      walletBalance: {
        amount: balance.balance,
        symbol: chain?.nativeSymbol ?? null,
        estGasNextBatch: gas,
      },
      canConfirm: d.status === "DRAFT" && issues.length === 0,
      issues,
    };
  }

  // ─── Step 4: Confirm / discard ───────────────────────────────────────────────

  async confirm(userId: string, id: string) {
    await this.wallet.requireSession(userId);
    const d = await this.draft(userId, id);
    const issues = await this.issues(d);
    if (issues.length)
      throw new BadRequestException({
        message: "Distribution is not ready",
        issues,
      });

    if (d.kind === "NFT") {
      const rows = await this.prisma.distributionRecipient.findMany({
        where: { distributionId: id },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      for (let i = 0; i < rows.length; i += 500) {
        await this.prisma.$transaction(
          rows.slice(i, i + 500).map((r, j) =>
            this.prisma.distributionRecipient.update({
              where: { id: r.id },
              data: { tokenId: d.tokenIds[i + j], amount: 1 },
            }),
          ),
        );
      }
    }
    const updated = await this.prisma.distribution.update({
      where: { id },
      data: {
        status: d.scheduledAt ? "SCHEDULED" : "PENDING",
        // Native-coin distributions are labelled with the chain's coin (ETH, BNB, ...).
        ...(d.kind === "TOKEN" &&
          !d.tokenSymbol && { tokenSymbol: chainByKey(d.chain)?.nativeSymbol }),
      },
    });
    return presentDistribution(updated);
  }

  async discard(userId: string, id: string) {
    await this.draft(userId, id);
    await this.prisma.distribution.delete({ where: { id } });
    return { discarded: true };
  }

  csvTemplate(kind: "TOKEN" | "NFT" = "TOKEN") {
    const sample = "0x742d35cc6634c0532925a3b844bc454e4438f44e";
    return kind === "NFT"
      ? `wallet_address\n${sample}\n`
      : `wallet_address,amount\n${sample},100\n`;
  }
}
