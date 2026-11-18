import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Form, FormResponse, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { csvCell } from "../multi-token-sender/sender-csv";
import { ResponsesQueryDto, ReviewResponseDto } from "./dto/forms.dto";

type Obj = Record<string, any>;
const FLAG_LABEL: Record<string, string> = {
  DUPLICATE_IP: "Duplicate IP",
  TAB_SWITCH: "Tab-switch detected",
  DEVICE_MATCH: "Device match",
};
const STATUS_LABEL: Record<string, string> = {
  COMPLETED: "Completed",
  FAILED: "Failed",
  PARTIAL: "Partial",
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};
const TYPE_LABEL = {
  GENERAL: "General Form",
  QUIZ: "Quiz",
  GOVERNANCE: "Governance Proposal",
  BOUNTY: "Bounty / Task Submission",
} as const;
const MAX_ROWS = 5000;

const short = (a: string) =>
  a.length > 12 ? `${a.slice(0, 6)}...${a.slice(-4)}` : a;
const dur = (s: number | null) =>
  s == null
    ? null
    : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
const fmt = (d: Prisma.Decimal | null) =>
  d ? Number(d).toLocaleString("en-US", { maximumFractionDigits: 4 }) : null;

export function sameAnswer(given: unknown, correct: unknown): boolean {
  const norm = (v: unknown) =>
    Array.isArray(v)
      ? v.map((x) => String(x).trim().toLowerCase()).sort()
      : [
          String(v ?? "")
            .trim()
            .toLowerCase(),
        ];
  const a = norm(given),
    b = norm(correct);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
export const answered = (v: unknown) =>
  !(
    v === undefined ||
    v === null ||
    v === "" ||
    (Array.isArray(v) && !v.length)
  );

@Injectable()
export class FormResponsesService {
  constructor(private prisma: PrismaService) {}

  private async ownedForm(userId: string, id: string) {
    const f = await this.prisma.form.findFirst({
      where: { id, ownerId: userId, deletedAt: null },
    });
    if (!f) throw new NotFoundException("Form not found");
    return f;
  }

  private async ownedResponse(userId: string, id: string) {
    const r = await this.prisma.formResponse.findFirst({
      where: { id, form: { ownerId: userId, deletedAt: null } },
      include: { form: true },
    });
    if (!r) throw new NotFoundException("Response not found");
    return r;
  }

  async names(ids: (string | null)[]) {
    const u = [...new Set(ids.filter((x): x is string => !!x))];
    if (!u.length) return new Map<string, string>();
    const rows = await this.prisma.userProfile.findMany({
      where: { userId: { in: u } },
      select: {
        userId: true,
        displayName: true,
        username: true,
        firstName: true,
        lastName: true,
      },
    });
    return new Map(
      rows.flatMap((r) => {
        const n =
          r.displayName ||
          [r.firstName, r.lastName].filter(Boolean).join(" ") ||
          r.username;
        return n ? [[r.userId, n] as const] : [];
      }),
    );
  }

  private who(
    r: Pick<FormResponse, "userId" | "walletAddress">,
    names: Map<string, string>,
    type: Form["type"],
  ) {
    // Governance and bounty are wallet-first; quizzes and forms show the person's name.
    const name = r.userId ? names.get(r.userId) : undefined;
    const wallet = r.walletAddress ? short(r.walletAddress) : null;
    return type === "GOVERNANCE" || type === "BOUNTY"
      ? (wallet ?? name ?? "Anonymous")
      : (name ?? wallet ?? "Anonymous");
  }

  // ─── left panel ──────────────────────────────────────────────────────────────

  async forms(userId: string, search?: string) {
    const s = search?.trim();
    const forms = await this.prisma.form.findMany({
      where: {
        ownerId: userId,
        deletedAt: null,
        status: { not: "DRAFT" },
        ...(s && { title: { contains: s, mode: "insensitive" } }),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, title: true, type: true, status: true },
    });
    const c = await this.prisma.formResponse.groupBy({
      by: ["formId"],
      where: { formId: { in: forms.map((f) => f.id) } },
      _count: { _all: true },
    });
    const m = new Map(c.map((x) => [x.formId, x._count._all]));
    return {
      items: forms.map((f) => {
        const n = m.get(f.id) ?? 0;
        return {
          id: f.id,
          title: f.title,
          type: f.type,
          typeLabel: TYPE_LABEL[f.type],
          status: f.status,
          count: n,
          subtitle: `${TYPE_LABEL[f.type]} · ${n.toLocaleString("en-US")} ${f.type === "GOVERNANCE" ? "participants" : "responses"}`,
        };
      }),
    };
  }

  // ─── header + stats ──────────────────────────────────────────────────────────

  async summary(userId: string, formId: string) {
    const f = await this.ownedForm(userId, formId);
    const [total, byStatus, agg, latest, flagged] = await Promise.all([
      this.prisma.formResponse.count({ where: { formId } }),
      this.prisma.formResponse.groupBy({
        by: ["status"],
        where: { formId },
        _count: { _all: true },
      }),
      this.prisma.formResponse.aggregate({
        where: { formId, score: { not: null } },
        _avg: { score: true },
      }),
      this.prisma.formResponse.findFirst({
        where: { formId },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
      this.prisma.formResponse.count({
        where: { formId, NOT: { flags: { isEmpty: true } } },
      }),
    ]);
    const n = (s: string) =>
      byStatus.find((b) => b.status === s)?._count._all ?? 0;
    const pct = (x: number) => (total ? Math.round((x / total) * 100) : 0);
    const cards: Array<{
      key: string;
      label: string;
      value: number | string | null;
      unit?: string;
    }> = [{ key: "total", label: "Total responses", value: total }];
    if (f.type === "BOUNTY")
      cards.push({
        key: "approvedRate",
        label: "Approved / accepted",
        value: pct(n("APPROVED")),
        unit: "%",
      });
    else
      cards.push({
        key: "completionRate",
        label: "Completion rate",
        value: pct(n("COMPLETED")),
        unit: "%",
      });
    if (f.type === "QUIZ")
      cards.push({
        key: "avgScore",
        label: "Avg score",
        value: agg._avg.score == null ? null : Math.round(agg._avg.score),
        unit: "%",
      });
    else
      cards.push({
        key: "latest",
        label: "Latest submission",
        value: latest?.createdAt.toISOString() ?? null,
      });
    cards.push({ key: "flags", label: "Anti-cheat flags", value: flagged });
    return {
      id: f.id,
      title: f.title,
      type: f.type,
      typeLabel: TYPE_LABEL[f.type],
      status: f.status,
      cards: cards.map((c) => ({
        ...c,
        hint:
          c.key === "completionRate"
            ? "Completed responses ÷ all responses"
            : c.key === "approvedRate"
              ? "Approved submissions ÷ all submissions"
              : null,
      })),
      statusOptions: this.statusOptions(f.type),
    };
  }

  private statusOptions(t: Form["type"]) {
    const o =
      t === "BOUNTY"
        ? ["PENDING", "APPROVED", "REJECTED"]
        : t === "GENERAL"
          ? ["COMPLETED", "PARTIAL"]
          : t === "QUIZ"
            ? ["COMPLETED", "FAILED"]
            : ["COMPLETED"];
    return o.map((k) => ({ key: k, label: STATUS_LABEL[k] }));
  }

  // ─── table ───────────────────────────────────────────────────────────────────

  private async where(
    f: Form,
    q: { search?: string; status?: string },
  ): Promise<Prisma.FormResponseWhereInput> {
    const s = q.search?.trim();
    const or: Prisma.FormResponseWhereInput[] = [];
    if (s) {
      or.push({ walletAddress: { contains: s, mode: "insensitive" } });
      const p = await this.prisma.userProfile.findMany({
        where: {
          OR: [
            { displayName: { contains: s, mode: "insensitive" } },
            { username: { contains: s, mode: "insensitive" } },
            { firstName: { contains: s, mode: "insensitive" } },
            { lastName: { contains: s, mode: "insensitive" } },
          ],
        },
        select: { userId: true },
        take: 200,
      });
      if (p.length) or.push({ userId: { in: p.map((x) => x.userId) } });
    }
    return {
      formId: f.id,
      ...(q.status && { status: q.status }),
      ...(or.length && { OR: or }),
    };
  }

  private row(f: Form, r: FormResponse, names: Map<string, string>) {
    const fields = (f.fields as Obj[]) ?? [];
    const settings = (f.settings as Obj) ?? {};
    const answers = (r.answers as Obj) ?? {};
    const base = {
      id: r.id,
      participant: this.who(r, names, f.type),
      userId: r.userId,
      walletAddress: r.walletAddress,
      submittedAt: r.createdAt,
      status: r.status,
      statusLabel: STATUS_LABEL[r.status] ?? r.status,
      flags: r.flags.map((k) => ({ key: k, label: FLAG_LABEL[k] ?? k })),
    };
    switch (f.type) {
      case "QUIZ":
        return {
          ...base,
          score: r.score,
          time: dur(r.timeSpentSec),
          timeSpentSec: r.timeSpentSec,
        };
      case "GENERAL": {
        const rating = fields.find((x) => x.type === "rating");
        const max = Number(rating?.max ?? 5);
        const v = rating ? answers[rating.id] : undefined;
        return {
          ...base,
          satisfaction: v == null ? null : `${v} / ${max}`,
          fieldsAnswered: `${fields.filter((x) => answered(answers[x.id])).length} / ${fields.length}`,
        };
      }
      case "GOVERNANCE": {
        const unit = settings.votingPowerSource === "NFT" ? "NFTs" : "tokens";
        return {
          ...base,
          vote: (answers.vote as string) ?? null,
          votingWeight: fmt(r.votingWeight),
          votingWeightLabel: r.votingWeight
            ? `${fmt(r.votingWeight)} ${unit}`
            : null,
        };
      }
      default:
        return {
          ...base,
          severity: r.severity,
          payoutStatus: r.payoutStatus,
          payoutLabel: this.payoutLabel(r),
        };
    }
  }

  private payoutLabel(r: FormResponse) {
    if (r.payoutStatus === "PAID")
      return `Paid — ${r.payoutAmount ?? ""}`.trim();
    if (r.payoutStatus === "APPROVED")
      return `Approved — ${r.payoutAmount ?? ""}`.trim();
    if (r.payoutStatus === "NOT_ELIGIBLE") return "Not eligible";
    return "Under review";
  }

  async list(userId: string, formId: string, q: ResponsesQueryDto) {
    const f = await this.ownedForm(userId, formId);
    const page = q.page ?? 1,
      limit = q.limit ?? 20;
    const where = await this.where(f, q);
    const total = await this.prisma.formResponse.count({ where });
    let rows: FormResponse[];
    if (q.sort === "name") {
      // Names live on profiles, so sort in memory (capped).
      const all = await this.prisma.formResponse.findMany({
        where,
        take: MAX_ROWS,
      });
      const nm = await this.names(all.map((r) => r.userId));
      rows = all
        .sort((a, b) =>
          this.who(a, nm, f.type).localeCompare(this.who(b, nm, f.type)),
        )
        .slice((page - 1) * limit, page * limit);
    } else {
      rows = await this.prisma.formResponse.findMany({
        where,
        orderBy: { createdAt: q.sort === "oldest" ? "asc" : "desc" },
        skip: (page - 1) * limit,
        take: limit,
      });
    }
    const nm = await this.names(rows.map((r) => r.userId));
    return {
      items: rows.map((r) => this.row(f, r, nm)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── drawer ──────────────────────────────────────────────────────────────────

  async detail(userId: string, id: string) {
    const r = await this.ownedResponse(userId, id);
    const f = r.form;
    const nm = await this.names([r.userId]);
    const fields = (f.fields as Obj[]) ?? [];
    const answers = (r.answers as Obj) ?? {};
    const items =
      f.type === "GOVERNANCE" && !fields.length
        ? [
            {
              label: "Vote",
              answer: answers.vote ?? null,
              result: null as string | null,
            },
          ]
        : fields.map((q) => {
            const a = answers[q.id];
            let result: string | null = null;
            if (
              f.type === "QUIZ" &&
              q.correct !== undefined &&
              q.correct !== null
            )
              result =
                answered(a) && sameAnswer(a, q.correct) ? "CORRECT" : "FAILED";
            return {
              fieldId: q.id,
              label: q.label,
              type: q.type,
              answer: a ?? null,
              result,
            };
          });
    if (f.type === "GOVERNANCE" && fields.length)
      items.unshift({
        label: "Vote",
        answer: answers.vote ?? null,
        result: null,
      } as never);
    const row = this.row(f, r, nm);
    return {
      ...row,
      form: {
        id: f.id,
        title: f.title,
        type: f.type,
        typeLabel: TYPE_LABEL[f.type],
      },
      responses: items,
      canMessage: !!r.userId,
      messageUserId: r.userId,
      canReview: f.type === "BOUNTY",
    };
  }

  // ─── bounty review ───────────────────────────────────────────────────────────

  async review(userId: string, id: string, dto: ReviewResponseDto) {
    const r = await this.ownedResponse(userId, id);
    if (r.form.type !== "BOUNTY")
      throw new BadRequestException("Only bounty submissions are reviewed");
    if (r.payoutStatus === "PAID")
      throw new BadRequestException("This submission has already been paid");
    const tiers =
      ((r.form.settings as Obj)?.severityTiers as Array<{
        severity: string;
        payout: string;
      }>) ?? [];
    let severity = dto.severity ?? r.severity;
    let payout: string | null = null;
    if (dto.status === "APPROVED") {
      if (!severity)
        throw new BadRequestException("Choose a severity before approving");
      const tier = tiers.find(
        (t) => t.severity.toLowerCase() === severity!.toLowerCase(),
      );
      if (!tier) throw new BadRequestException("Unknown severity tier");
      severity = tier.severity;
      payout = tier.payout;
    }
    await this.prisma.formResponse.update({
      where: { id },
      data: {
        status: dto.status,
        severity: severity ?? null,
        payoutAmount: payout,
        payoutStatus:
          dto.status === "APPROVED"
            ? "APPROVED"
            : dto.status === "REJECTED"
              ? "NOT_ELIGIBLE"
              : "UNDER_REVIEW",
        reviewedAt: dto.status === "PENDING" ? null : new Date(),
      },
    });
    return this.detail(userId, id);
  }

  async markPaid(userId: string, id: string) {
    const r = await this.ownedResponse(userId, id);
    if (r.status !== "APPROVED" || r.payoutStatus !== "APPROVED")
      throw new BadRequestException(
        "Only approved submissions can be marked paid",
      );
    await this.prisma.formResponse.update({
      where: { id },
      data: { payoutStatus: "PAID" },
    });
    return this.detail(userId, id);
  }

  // ─── export ──────────────────────────────────────────────────────────────────

  private cell(v: unknown) {
    return Array.isArray(v)
      ? v.join("; ")
      : typeof v === "object" && v
        ? JSON.stringify(v)
        : v;
  }

  /** "Export All" (honours filters and checked ids). */
  async exportAll(
    userId: string,
    formId: string,
    q: { ids?: string; search?: string; status?: string },
  ) {
    const f = await this.ownedForm(userId, formId);
    const ids = q.ids
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const where = {
      ...(await this.where(f, q)),
      ...(ids?.length && { id: { in: ids } }),
    };
    const rows = await this.prisma.formResponse.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    });
    const nm = await this.names(rows.map((r) => r.userId));
    const fields = (f.fields as Obj[]) ?? [];
    const head = [
      "response_id",
      "participant",
      "wallet",
      "submitted_at",
      "status",
      "score",
      "time",
      "flags",
      "vote",
      "voting_weight",
      "severity",
      "payout",
      ...fields.map((x) => x.label ?? x.id),
    ];
    const body = rows.map((r) => {
      const a = (r.answers as Obj) ?? {};
      return [
        r.id,
        this.who(r, nm, f.type),
        r.walletAddress,
        r.createdAt.toISOString(),
        r.status,
        r.score,
        dur(r.timeSpentSec),
        r.flags.join("; "),
        a.vote,
        r.votingWeight?.toString(),
        r.severity,
        f.type === "BOUNTY" ? this.payoutLabel(r) : null,
        ...fields.map((x) => this.cell(a[x.id])),
      ]
        .map(csvCell)
        .join(",");
    });
    return {
      filename: "responses.csv",
      body: [head.map(csvCell).join(","), ...body].join("\n") + "\n",
    };
  }

  /** "Export Response": one participant as question/answer rows. */
  async exportOne(userId: string, id: string) {
    const d = await this.detail(userId, id);
    const lines = [
      ["Participant", d.participant],
      ["Submitted", d.submittedAt.toISOString()],
      ["Status", d.statusLabel],
      ...d.responses.map((x) => [x.label, this.cell(x.answer)]),
    ];
    return {
      filename: "response.csv",
      body:
        ["field,value", ...lines.map((l) => l.map(csvCell).join(","))].join(
          "\n",
        ) + "\n",
    };
  }
}
