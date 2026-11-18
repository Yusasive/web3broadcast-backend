import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, WalletEntrySource, WalletEntryStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  AddWalletsDto,
  ImportCampaignDto,
  MAX_RECIPIENTS,
  RemoveWalletsDto,
  UpdateWalletEntryDto,
  UseUploadDto,
  WalletEntriesQueryDto,
} from "./dto/sender.dto";
import { validateAddress } from "./sender-addresses";
import { parseCsv, Row, SenderDraftService } from "./sender-draft.service";

const Dec = Prisma.Decimal;
const MAX_AMOUNT = new Dec("1000000000000000000");
const SOURCE_LABEL: Record<WalletEntrySource, string> = {
  CSV: "CSV",
  PASTE: "Paste",
  MANUAL: "Manual",
  AMBASSADOR: "Ambassador",
  AIRDROP: "Airdrop",
};

/** Staging lists are chain-agnostic: an address is fine if it is valid on any supported chain. */
const anyAddress = (a: string) =>
  validateAddress("ETH", a) ??
  validateAddress("SOLANA", a) ??
  validateAddress("TRON", a);

interface Classified {
  address: string | null;
  amount: Prisma.Decimal | null;
  status: WalletEntryStatus;
  error: string | null;
}

/** Classifies one row; `seen` holds addresses already accepted earlier in the list. */
export function classify(
  rawAddress: string,
  rawAmount: string | null | undefined,
  seen: Set<string>,
): Classified {
  const address = anyAddress(rawAddress.trim());
  let amount: Prisma.Decimal | null = null;
  let badAmount = false;
  if (rawAmount?.trim()) {
    try {
      amount = new Dec(rawAmount.trim());
      if (!amount.isFinite() || amount.lt(0) || amount.gte(MAX_AMOUNT)) {
        badAmount = true;
      }
    } catch {
      badAmount = true;
    }
    if (badAmount) amount = null;
  }
  if (!address)
    return { address, amount, status: "INVALID", error: "Invalid format" };
  if (badAmount)
    return { address, amount, status: "INVALID", error: "Invalid amount" };
  if (seen.has(address)) {
    return { address, amount, status: "DUPLICATE", error: "Duplicate address" };
  }
  seen.add(address);
  return { address, amount, status: "VALID", error: null };
}

@Injectable()
export class WalletUploadsService {
  constructor(
    private prisma: PrismaService,
    private drafts: SenderDraftService,
  ) {}

  private async owned(userId: string, id: string) {
    const u = await this.prisma.walletUpload.findFirst({
      where: { id, ownerId: userId },
    });
    if (!u) throw new NotFoundException("Upload not found");
    return u;
  }

  // ─── lists ───────────────────────────────────────────────────────────────────

  create(userId: string, name?: string) {
    return this.prisma.walletUpload.create({
      data: { ownerId: userId, name: name?.trim() ?? "" },
      select: { id: true, name: true, createdAt: true },
    });
  }

  /** "Recent Uploads" card. */
  async recent(userId: string, limit = 10) {
    const uploads = await this.prisma.walletUpload.findMany({
      where: { ownerId: userId },
      orderBy: { updatedAt: "desc" },
      take: limit * 2,
    });
    const counts = await this.prisma.walletUploadEntry.groupBy({
      by: ["uploadId"],
      where: { uploadId: { in: uploads.map((u) => u.id) } },
      _count: { _all: true },
    });
    const cm = new Map(counts.map((c) => [c.uploadId, c._count._all]));
    return {
      items: uploads
        .filter((u) => (cm.get(u.id) ?? 0) > 0)
        .slice(0, limit)
        .map((u) => ({
          id: u.id,
          name: u.name || "Untitled upload",
          wallets: cm.get(u.id) ?? 0,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
        })),
    };
  }

  async deleteList(userId: string, id: string) {
    await this.owned(userId, id);
    await this.prisma.walletUpload.delete({ where: { id } });
    return { deleted: true };
  }

  /** "Upload Summary", "Issues Found" and "Ready to distribute" cards. */
  async summary(userId: string, id: string) {
    const u = await this.owned(userId, id);
    const [byStatus, valid, bySource] = await Promise.all([
      this.prisma.walletUploadEntry.groupBy({
        by: ["status"],
        where: { uploadId: id },
        _count: { _all: true },
      }),
      this.prisma.walletUploadEntry.aggregate({
        where: { uploadId: id, status: "VALID" },
        _sum: { amount: true },
        _count: { amount: true },
      }),
      this.prisma.walletUploadEntry.groupBy({
        by: ["source"],
        where: { uploadId: id },
        _count: { _all: true },
      }),
    ]);
    const n = (s: WalletEntryStatus) =>
      byStatus.find((b) => b.status === s)?._count._all ?? 0;
    const total = byStatus.reduce((s, b) => s + b._count._all, 0);
    const sum = valid._sum.amount ?? new Dec(0);
    const withAmount = valid._count.amount;
    const sources = bySource.map((b) => b.source);
    return {
      id: u.id,
      name: u.name || null,
      fileSize: u.fileSize,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      summary: {
        total,
        valid: n("VALID"),
        duplicates: n("DUPLICATE"),
        invalid: n("INVALID"),
        avgAmount: withAmount ? sum.div(withAmount).toFixed(1) : null,
        sources,
        sourceLabel: sources.map((s) => SOURCE_LABEL[s]).join(" / ") || null,
        totalToDistribute: sum.toString(),
      },
      ready: n("VALID") > 0,
    };
  }

  // ─── adding wallets ──────────────────────────────────────────────────────────

  private async ingest(
    userId: string,
    id: string,
    rows: Array<{
      walletAddress: string;
      amount?: string;
      userId?: string;
      weight?: string;
    }>,
    source: WalletEntrySource,
    meta?: { name?: string; fileSize?: number },
  ) {
    const u = await this.owned(userId, id);
    if (!rows.length) throw new BadRequestException("No wallets provided");
    const existing = await this.prisma.walletUploadEntry.count({
      where: { uploadId: id },
    });
    if (existing + rows.length > MAX_RECIPIENTS) {
      throw new BadRequestException(
        `A list holds at most ${MAX_RECIPIENTS} wallets (${existing} already added)`,
      );
    }
    const seen = new Set(
      (
        await this.prisma.walletUploadEntry.findMany({
          where: { uploadId: id, status: "VALID" },
          select: { address: true },
        })
      ).flatMap((e) => (e.address ? [e.address] : [])),
    );
    const data = rows.map((r) => {
      const c = classify(r.walletAddress ?? "", r.amount, seen);
      let weight: Prisma.Decimal | undefined;
      try {
        if (r.weight) weight = new Dec(r.weight);
      } catch {
        /* ignore malformed weight */
      }
      return {
        uploadId: id,
        rawAddress: (r.walletAddress ?? "").trim().slice(0, 300),
        address: c.address,
        rawAmount: r.amount?.trim() || null,
        amount: c.amount,
        weight,
        userId: r.userId,
        status: c.status,
        error: c.error,
        source,
      };
    });
    for (let i = 0; i < data.length; i += 1000) {
      await this.prisma.walletUploadEntry.createMany({
        data: data.slice(i, i + 1000),
      });
    }
    await this.prisma.walletUpload.update({
      where: { id },
      data: {
        ...(!u.name && meta?.name && { name: meta.name }),
        ...(meta?.fileSize != null && { fileSize: meta.fileSize }),
      },
    });
    return { added: data.length, ...(await this.summary(userId, id)) };
  }

  /** Upload CSV, Paste → Parse & Validate, and Add Wallet. Bad rows are kept and flagged, never dropped. */
  async add(userId: string, id: string, dto: AddWalletsDto) {
    const rows: Row[] = [...(dto.wallets ?? [])].map((w) => ({
      walletAddress: w.walletAddress,
      amount: w.amount,
    }));
    if (dto.csv) rows.push(...parseCsv(dto.csv));
    const name =
      dto.source === "CSV"
        ? dto.fileName
        : dto.source === "PASTE"
          ? "Pasted wallets"
          : undefined;
    return this.ingest(userId, id, rows as never, dto.source, {
      name,
      fileSize: dto.fileSize,
    });
  }

  /** Import from Campaign. */
  async importCampaign(userId: string, id: string, dto: ImportCampaignDto) {
    await this.owned(userId, id);
    const { rows } = await this.drafts.campaignRows(userId, dto);
    return this.ingest(userId, id, rows as never, dto.source, {
      name: `${SOURCE_LABEL[dto.source]} import`,
    });
  }

  // ─── table ───────────────────────────────────────────────────────────────────

  async listEntries(userId: string, id: string, q: WalletEntriesQueryDto) {
    await this.owned(userId, id);
    const page = q.page ?? 1;
    const limit = q.limit ?? 8;
    const search = q.search?.trim();
    const where: Prisma.WalletUploadEntryWhereInput = {
      uploadId: id,
      ...(q.status && { status: q.status }),
      ...(search && {
        OR: [
          { rawAddress: { contains: search, mode: "insensitive" } },
          { rawAmount: { contains: search } },
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.walletUploadEntry.findMany({
        where,
        orderBy: { seq: "asc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.walletUploadEntry.count({ where }),
    ]);
    // Row numbers are positions in the full list, so they stay stable under filters.
    const ranks = new Map<string, number>();
    if (rows.length) {
      const res = await this.prisma.$queryRaw<
        { id: string; rn: number }[]
      >(Prisma.sql`
        SELECT e.id, (
          SELECT count(*)::int FROM wallet_upload_entries x
          WHERE x.upload_id = e.upload_id AND x.seq <= e.seq
        ) AS rn
        FROM wallet_upload_entries e
        WHERE e.id IN (${Prisma.join(rows.map((r) => Prisma.sql`${r.id}::uuid`))})`);
      for (const r of res) ranks.set(r.id, r.rn);
    }
    return {
      items: rows.map((r) => ({
        id: r.id,
        row: ranks.get(r.id) ?? null,
        walletAddress: r.rawAddress,
        address: r.address,
        amount: r.amount?.toString() ?? r.rawAmount,
        status: r.status,
        error: r.error,
        source: r.source,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── edit / remove / revalidate ──────────────────────────────────────────────

  /** Re-runs duplicate/invalid detection over the whole list; only changed rows are written. */
  async revalidate(userId: string, id: string) {
    await this.owned(userId, id);
    const rows = await this.prisma.walletUploadEntry.findMany({
      where: { uploadId: id },
      orderBy: { seq: "asc" },
      select: {
        id: true,
        rawAddress: true,
        rawAmount: true,
        address: true,
        amount: true,
        status: true,
        error: true,
      },
    });
    const seen = new Set<string>();
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    for (const r of rows) {
      const c = classify(r.rawAddress, r.rawAmount, seen);
      const sameAmount =
        (c.amount === null && r.amount === null) ||
        (c.amount !== null && r.amount !== null && c.amount.eq(r.amount));
      if (
        c.status !== r.status ||
        c.error !== r.error ||
        c.address !== r.address ||
        !sameAmount
      ) {
        updates.push(
          this.prisma.walletUploadEntry.update({
            where: { id: r.id },
            data: {
              status: c.status,
              error: c.error,
              address: c.address,
              amount: c.amount,
            },
          }),
        );
      }
    }
    for (let i = 0; i < updates.length; i += 500) {
      await this.prisma.$transaction(updates.slice(i, i + 500));
    }
    return this.summary(userId, id);
  }

  async updateEntry(
    userId: string,
    id: string,
    entryId: string,
    dto: UpdateWalletEntryDto,
  ) {
    await this.owned(userId, id);
    const entry = await this.prisma.walletUploadEntry.findFirst({
      where: { id: entryId, uploadId: id },
    });
    if (!entry) throw new NotFoundException("Wallet not found");
    await this.prisma.walletUploadEntry.update({
      where: { id: entryId },
      data: {
        ...(dto.walletAddress !== undefined && {
          rawAddress: dto.walletAddress.trim(),
        }),
        ...(dto.amount !== undefined && {
          rawAmount: dto.amount.trim() || null,
        }),
      },
    });
    return this.revalidate(userId, id);
  }

  async removeEntry(userId: string, id: string, entryId: string) {
    await this.owned(userId, id);
    const { count } = await this.prisma.walletUploadEntry.deleteMany({
      where: { id: entryId, uploadId: id },
    });
    if (!count) throw new NotFoundException("Wallet not found");
    return this.revalidate(userId, id);
  }

  /** Checked rows, or "Remove All Invalid" / "Remove Duplicates". */
  async bulkRemove(userId: string, id: string, dto: RemoveWalletsDto) {
    await this.owned(userId, id);
    if (!dto.ids?.length && !dto.filter) {
      throw new BadRequestException("Provide ids or a filter");
    }
    const { count } = await this.prisma.walletUploadEntry.deleteMany({
      where: {
        uploadId: id,
        ...(dto.ids?.length && { id: { in: dto.ids } }),
        ...(dto.filter && { status: dto.filter }),
      },
    });
    return { removed: count, ...(await this.revalidate(userId, id)) };
  }

  /** Clear All, or remove just one source's wallets (the uploaded file's Remove button). */
  async clear(userId: string, id: string, source?: WalletEntrySource) {
    await this.owned(userId, id);
    const { count } = await this.prisma.walletUploadEntry.deleteMany({
      where: { uploadId: id, ...(source && { source }) },
    });
    if (!source) {
      await this.prisma.walletUpload.update({
        where: { id },
        data: { name: "", fileSize: null },
      });
      return { removed: count, ...(await this.summary(userId, id)) };
    }
    return { removed: count, ...(await this.revalidate(userId, id)) };
  }

  // ─── export / use ────────────────────────────────────────────────────────────

  async exportCsv(
    userId: string,
    id: string,
    status: WalletEntryStatus = "VALID",
  ) {
    await this.owned(userId, id);
    const rows = await this.prisma.walletUploadEntry.findMany({
      where: { uploadId: id, status },
      orderBy: { seq: "asc" },
      select: { rawAddress: true, rawAmount: true },
    });
    const cell = (v: string) =>
      /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    return (
      "wallet_address,amount\n" +
      rows
        .map((r) => `${cell(r.rawAddress)},${cell(r.rawAmount ?? "")}`)
        .join("\n") +
      (rows.length ? "\n" : "")
    );
  }

  /**
   * "Use in Distribution": valid wallets go into a draft (new, or an existing one).
   * Duplicates and invalid rows are excluded; wallets invalid on the draft's network are reported as skipped.
   */
  async use(userId: string, id: string, dto: UseUploadDto) {
    await this.owned(userId, id);
    if (!dto.distributionId && !dto.chain) {
      throw new BadRequestException(
        "Choose a network (chain) for the new distribution",
      );
    }
    const entries = await this.prisma.walletUploadEntry.findMany({
      where: { uploadId: id, status: "VALID" },
      orderBy: { seq: "asc" },
      take: MAX_RECIPIENTS,
    });
    if (!entries.length)
      throw new BadRequestException("No valid wallets to use");
    const rows: Row[] = entries.map((e) => ({
      walletAddress: e.rawAddress,
      amount: e.amount?.gt(0) ? e.amount.toString() : undefined,
      userId: e.userId ?? undefined,
      weight: e.weight?.toString(),
    }));

    let distributionId = dto.distributionId;
    const created = !distributionId;
    if (!distributionId) {
      const d = await this.drafts.create(userId, {
        title: dto.title,
        chain: dto.chain,
        kind: dto.kind,
        tokenAddress: dto.tokenAddress,
        tokenSymbol: dto.tokenSymbol,
      });
      distributionId = d.id;
    }
    const result = await this.drafts.importRows(userId, distributionId, rows);
    if (created && result.added === 0) {
      await this.drafts.discard(userId, distributionId);
      throw new BadRequestException({
        message: "None of the valid wallets are valid on the selected network",
        skipped: result.skipped,
      });
    }
    return { distributionId, ...result };
  }
}
