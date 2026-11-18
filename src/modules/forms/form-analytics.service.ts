import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Form, FormResponse } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { csvCell } from "../multi-token-sender/sender-csv";
import {
  answered,
  FormResponsesService,
  sameAnswer,
} from "./form-responses.service";

type Obj = Record<string, any>;
const DAY = 86_400_000;
const CAP = 20_000;
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thur", "Fri", "Sat"];
const TYPE_LABEL = {
  GENERAL: "General Form",
  QUIZ: "Quiz",
  GOVERNANCE: "Governance Proposal",
  BOUNTY: "Bounty / Task Submission",
} as const;
const BUCKETS = [
  { label: "0–20", min: 0, max: 20, tone: "RED" },
  { label: "21–40", min: 21, max: 40, tone: "RED" },
  { label: "41–60", min: 41, max: 60, tone: "AMBER" },
  { label: "61–80", min: 61, max: 80, tone: "BLUE" },
  { label: "81–100", min: 81, max: 100, tone: "GREEN" },
];
const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** "5,000 USDT" → { amount: 5000, unit: "USDT" } */
export function parseAmount(v: string | null | undefined) {
  const m = String(v ?? "")
    .trim()
    .match(/^([\d,]*\.?\d+)\s*(.*)$/);
  return m
    ? { amount: Number(m[1].replace(/,/g, "")), unit: m[2].trim() }
    : null;
}
const paidLabel = (rows: Array<{ payoutAmount: string | null }>) => {
  const t = new Map<string, number>();
  for (const r of rows) {
    const p = parseAmount(r.payoutAmount);
    if (p) t.set(p.unit, (t.get(p.unit) ?? 0) + p.amount);
  }
  return {
    byUnit: [...t].map(([unit, amount]) => ({ unit, amount })),
    label:
      [...t]
        .map(([u, a]) => `${a.toLocaleString("en-US")} ${u}`.trim())
        .join(" + ") || "0",
  };
};
/** Short explanations for the (i) tooltips on the stat cards. */
export const CARD_HINTS: Record<string, string> = {
  completion: "Completed or approved responses ÷ all responses",
  avgCompletionRate:
    "Completed or approved responses ÷ all responses, averaged across forms",
  approval:
    "For ÷ (For + Against). Abstentions are excluded; uses voting weight when available",
  approvalRate: "Approved submissions ÷ all submissions",
  lastDay: "Responses received in the last 24 hours",
};
const completed = (r: Pick<FormResponse, "status">) =>
  r.status === "COMPLETED" || r.status === "APPROVED";
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

@Injectable()
export class FormAnalyticsService {
  constructor(
    private prisma: PrismaService,
    private responses: FormResponsesService,
  ) {}

  private async ownedForm(userId: string, id: string) {
    const f = await this.prisma.form.findFirst({
      where: { id, ownerId: userId, deletedAt: null },
    });
    if (!f) throw new NotFoundException("Form not found");
    return f;
  }

  private last7(rs: Array<{ createdAt: Date }>) {
    const now = new Date();
    const start =
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      6 * DAY;
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start + i * DAY);
      return {
        date: d.toISOString().slice(0, 10),
        label: WEEKDAY[d.getUTCDay()],
        count: 0,
      };
    });
    for (const r of rs) {
      const i = Math.floor((r.createdAt.getTime() - start) / DAY);
      if (i >= 0 && i < 7) days[i].count++;
    }
    return days;
  }
  private lastDay = (rs: Array<{ createdAt: Date }>) =>
    rs.filter((r) => r.createdAt.getTime() >= Date.now() - DAY).length;

  private countries(
    rs: Array<{ country: string | null }>,
    top = 5,
    asShare = false,
  ) {
    const m = new Map<string, number>();
    for (const r of rs)
      if (r.country) m.set(r.country, (m.get(r.country) ?? 0) + 1);
    const sorted = [...m].sort((a, b) => b[1] - a[1]);
    const total = rs.length;
    const rows = sorted.slice(0, top).map(([country, count]) => ({
      country,
      count,
      sharePct: pct(count, total),
    }));
    if (asShare) {
      const other =
        sorted.slice(top).reduce((s, [, c]) => s + c, 0) +
        (total - sorted.reduce((s, [, c]) => s + c, 0));
      if (other > 0)
        rows.push({
          country: "Other",
          count: other,
          sharePct: pct(other, total),
        });
    }
    return rows;
  }

  // ─── left list ───────────────────────────────────────────────────────────────

  async forms(userId: string) {
    const fs = await this.prisma.form.findMany({
      where: { ownerId: userId, deletedAt: null, status: { not: "DRAFT" } },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, title: true, type: true, status: true },
    });
    const c = await this.prisma.formResponse.groupBy({
      by: ["formId"],
      where: { formId: { in: fs.map((f) => f.id) } },
      _count: { _all: true },
    });
    const m = new Map(c.map((x) => [x.formId, x._count._all]));
    return {
      items: fs.map((f) => {
        const n = m.get(f.id) ?? 0;
        const unit =
          f.type === "QUIZ"
            ? "participants"
            : f.type === "GOVERNANCE"
              ? "votes cast"
              : f.type === "BOUNTY"
                ? "submissions"
                : "responses";
        return {
          id: f.id,
          title: f.title,
          type: f.type,
          typeLabel: TYPE_LABEL[f.type],
          count: n,
          subtitle: `${TYPE_LABEL[f.type]} · ${n.toLocaleString("en-US")} ${unit}`,
        };
      }),
    };
  }

  // ─── all forms ───────────────────────────────────────────────────────────────

  async overview(userId: string) {
    const fs = await this.prisma.form.findMany({
      where: { ownerId: userId, deletedAt: null, status: { not: "DRAFT" } },
      select: { id: true, title: true, type: true },
    });
    const ids = fs.map((f) => f.id);
    const rs = await this.prisma.formResponse.findMany({
      where: { formId: { in: ids } },
      take: CAP,
      select: {
        formId: true,
        userId: true,
        status: true,
        score: true,
        country: true,
        payoutStatus: true,
        payoutAmount: true,
        rewardAmount: true,
      },
    });
    const type = new Map(fs.map((f) => [f.id, f.type]));
    const byForm = new Map<string, number>();
    let web3 = 0,
      general = 0;
    for (const r of rs) {
      byForm.set(r.formId, (byForm.get(r.formId) ?? 0) + 1);
      if (type.get(r.formId) === "GENERAL") general++;
      else web3++;
    }
    const paid = paidLabel(rs.filter((r) => r.payoutStatus === "PAID"));
    // Per-form completion, averaged so a huge vote doesn't swamp small forms.
    const rates = fs
      .map((f) => {
        const x = rs.filter((r) => r.formId === f.id);
        return x.length ? pct(x.filter(completed).length, x.length) : null;
      })
      .filter((x): x is number => x !== null);
    // Best users: average quiz score, activity across all forms.
    const sc = new Map<string, { sum: number; n: number }>();
    const act = new Map<string, Set<string>>();
    for (const r of rs) {
      if (!r.userId) continue;
      (act.get(r.userId) ?? act.set(r.userId, new Set()).get(r.userId)!).add(
        r.formId,
      );
      if (r.score != null) {
        const s = sc.get(r.userId) ?? { sum: 0, n: 0 };
        s.sum += r.score;
        s.n++;
        sc.set(r.userId, s);
      }
    }
    const top = [...sc]
      .map(([u, s]) => ({ u, avg: Math.round(s.sum / s.n) }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 5);
    const names = await this.responses.names(top.map((t) => t.u));
    return {
      title: "All forms",
      subtitle: `Aggregate performance across all ${fs.length} published and live forms.`,
      cards: {
        totalForms: fs.length,
        totalResponses: rs.length,
        avgCompletionRate: rates.length
          ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length)
          : 0,
        rewardsPaid: paid.label,
        rewardsPaidByUnit: paid.byUnit,
      },
      byCategory: [
        { category: "Web3-Native", count: web3 },
        { category: "General Form", count: general },
      ],
      topForms: fs
        .map((f) => ({
          id: f.id,
          title: f.title,
          count: byForm.get(f.id) ?? 0,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      countries: this.countries(rs, 6, true),
      bestUsers: top.map((t, i) => ({
        rank: i + 1,
        userId: t.u,
        name: names.get(t.u) ?? "Participant",
        avgScore: t.avg,
        activeIn: act.get(t.u)?.size ?? 0,
        subtitle: `Active in ${act.get(t.u)?.size ?? 0} forms`,
      })),
      rewardStatus: {
        paid: rs.filter((r) => r.payoutStatus === "PAID").length,
        pending: rs.filter(
          (r) =>
            r.payoutStatus === "APPROVED" ||
            (r.rewardAmount && type.get(r.formId) === "QUIZ"),
        ).length,
        notEligible: rs.filter((r) => r.payoutStatus === "NOT_ELIGIBLE").length,
      },
    };
  }

  // ─── one form ────────────────────────────────────────────────────────────────

  async detail(userId: string, id: string) {
    const d: Obj = await this.detailRaw(userId, id);
    return {
      ...d,
      cards: (d.cards ?? []).map((c: Obj) => ({
        ...c,
        hint: CARD_HINTS[c.key] ?? null,
      })),
    };
  }

  private async detailRaw(userId: string, id: string) {
    const f = await this.ownedForm(userId, id);
    const rs = await this.prisma.formResponse.findMany({
      where: { formId: id },
      orderBy: { createdAt: "desc" },
      take: CAP,
    });
    const total = rs.length;
    const base = {
      id: f.id,
      title: f.title,
      type: f.type,
      typeLabel: TYPE_LABEL[f.type],
      status: f.status,
      responsesLast7Days: this.last7(rs),
      countries: this.countries(rs, 5),
    };
    const day = this.lastDay(rs);
    const s = (f.settings as Obj) ?? {};
    if (f.type === "QUIZ") return { ...base, ...(await this.quiz(f, rs, day)) };
    if (f.type === "GOVERNANCE") {
      const count = new Map<string, number>();
      const weight = new Map<string, number>();
      for (const o of (s.options ?? []) as string[]) {
        count.set(o, 0);
        weight.set(o, 0);
      }
      let weighted = false;
      for (const r of rs) {
        const v = (r.answers as Obj).vote as string | undefined;
        if (!v) continue;
        count.set(v, (count.get(v) ?? 0) + 1);
        if (r.votingWeight != null) {
          weighted = true;
          weight.set(v, (weight.get(v) ?? 0) + Number(r.votingWeight));
        }
      }
      const isFor = (k: string) => /^(for|yes)$/i.test(k);
      const isAgainst = (k: string) => /^(against|no)$/i.test(k);
      const sum = (m: Map<string, number>, pred: (k: string) => boolean) =>
        [...m].filter(([k]) => pred(k)).reduce((a, [, n]) => a + n, 0);
      // Approval = For ÷ (For + Against); abstentions are neither. By weight when votes carry weight, else by headcount.
      const basis = weighted ? weight : count;
      const forV = sum(basis, isFor),
        againstV = sum(basis, isAgainst);
      const approval =
        forV + againstV ? Math.round((forV / (forV + againstV)) * 100) : 0;
      // Quorum = everything voted (incl. abstain) ÷ eligible supply (owner-set, else the snapshot's total supply); headcount ÷ cap as a fallback.
      const supply =
        Number(s.eligibleSupply ?? s.snapshot?.totalSupply ?? 0) || null;
      const votedWeight = [...weight.values()].reduce((a, n) => a + n, 0);
      const reached =
        weighted && supply
          ? Math.min(100, Math.round((votedWeight / supply) * 1000) / 10)
          : f.maxParticipants
            ? Math.min(100, pct(total, f.maxParticipants))
            : null;
      const required = Number(s.quorumPct) || null;
      const quorumMet =
        reached !== null && required !== null ? reached >= required : null;
      const left = f.endAt
        ? Math.max(0, Math.ceil((f.endAt.getTime() - Date.now()) / DAY))
        : null;
      const tone = (k: string) =>
        isFor(k) ? "GREEN" : isAgainst(k) ? "RED" : "GRAY";
      return {
        ...base,
        cards: [
          { key: "votes", label: "Votes cast", value: total },
          {
            key: "approval",
            label: "Approval rate",
            value: approval,
            unit: "%",
          },
          { key: "lastDay", label: "Responses (last day)", value: day },
        ],
        banner:
          reached === null
            ? null
            : `${reached}% quorum reached — needs ${required ?? "?"}% to pass${left === null ? "" : `, ${left} days remaining`}`,
        quorum: {
          reachedPct: reached,
          requiredPct: required,
          daysRemaining: left,
          met: quorumMet,
          basis: weighted && supply ? "WEIGHT_OF_SUPPLY" : "HEADCOUNT_OF_CAP",
        },
        outcome:
          quorumMet === null
            ? null
            : !quorumMet
              ? "QUORUM_NOT_MET"
              : approval > 50
                ? "PASSING"
                : "FAILING",
        weighted,
        snapshot: s.snapshot ?? null,
        statusBreakdown: [...count].map(([option, n]) => ({
          option,
          count: n,
          weight: weighted ? (weight.get(option) ?? 0) : null,
          tone: tone(option),
          sharePct: pct(n, total),
        })),
      };
    }
    if (f.type === "BOUNTY") {
      const n = (st: string) => rs.filter((r) => r.status === st).length;
      const paid = rs.filter((r) => r.payoutStatus === "PAID");
      const pl = paidLabel(paid);
      return {
        ...base,
        cards: [
          { key: "submissions", label: "Submissions", value: total },
          {
            key: "approvalRate",
            label: "Approval rate",
            value: pct(n("APPROVED"), total),
            unit: "%",
          },
          { key: "approved", label: "Approved", value: n("APPROVED") },
          { key: "lastDay", label: "Responses (last day)", value: day },
        ],
        banner: paid.length
          ? `${pl.label} paid out to date across ${paid.length} validated report${paid.length === 1 ? "" : "s"}`
          : null,
        paidOut: pl.byUnit,
        statusBreakdown: [
          { option: "Approved", count: n("APPROVED"), tone: "GREEN" },
          { option: "Pending review", count: n("PENDING"), tone: "AMBER" },
          { option: "Rejected", count: n("REJECTED"), tone: "RED" },
        ],
      };
    }
    // general form: most-skipped fields
    const fields = (f.fields as Obj[]) ?? [];
    const skipped = fields
      .map((q) => ({
        fieldId: q.id,
        label: q.label,
        skippedPct: pct(
          rs.filter((r) => !answered((r.answers as Obj)[q.id])).length,
          total,
        ),
        required: !!q.required,
      }))
      .filter((x) => x.skippedPct > 0)
      .sort((a, b) => b.skippedPct - a.skippedPct)
      .slice(0, 5);
    return {
      ...base,
      cards: [
        { key: "responses", label: "Responses", value: total },
        {
          key: "completion",
          label: "Completion rate",
          value: pct(rs.filter(completed).length, total),
          unit: "%",
        },
        { key: "lastDay", label: "Responses (last day)", value: day },
      ],
      mostSkipped: skipped,
    };
  }

  private async quiz(f: Form, rs: FormResponse[], day: number) {
    const s = (f.settings as Obj) ?? {};
    const pass = Number(s.passingScore ?? 60);
    const total = rs.length;
    const scored = rs.filter((r) => r.score != null);
    const qs = ((f.fields as Obj[]) ?? []).filter(
      (q) => q.correct !== undefined && q.correct !== null,
    );
    const hardest = qs
      .map((q) => {
        const wrong = new Map<string, number>();
        let missed = 0;
        for (const r of rs) {
          const a = (r.answers as Obj)[q.id];
          if (answered(a) && sameAnswer(a, q.correct)) continue;
          missed++;
          if (answered(a)) {
            const k = Array.isArray(a) ? a.join(", ") : String(a);
            wrong.set(k, (wrong.get(k) ?? 0) + 1);
          }
        }
        const top = [...wrong].sort((a, b) => b[1] - a[1])[0];
        const correct = Array.isArray(q.correct)
          ? q.correct.join(", ")
          : String(q.correct);
        return {
          questionId: q.id,
          label: q.label,
          missedPct: pct(missed, total),
          detail: top
            ? `Most missed picked “${top[0]}” instead of “${correct}”`
            : null,
        };
      })
      .filter((q) => q.missedPct > 0)
      .sort((a, b) => b.missedPct - a.missedPct)
      .slice(0, 3);
    const dist = BUCKETS.map((b) => ({
      range: b.label,
      tone: b.tone,
      count: scored.filter((r) => r.score! >= b.min && r.score! <= b.max)
        .length,
    }));
    const best = [...scored]
      .sort(
        (a, b) =>
          b.score! - a.score! ||
          (a.timeSpentSec ?? 1e9) - (b.timeSpentSec ?? 1e9),
      )
      .slice(0, 5);
    const names = await this.responses.names(best.map((r) => r.userId));
    const mm = (n: number | null) =>
      n == null
        ? null
        : `${Math.floor(n / 60)}m ${String(n % 60).padStart(2, "0")}s`;
    const hasReward = !!(f.reward as Obj | null)?.enabled;
    const failed = scored.filter((r) => r.score! < pass).length;
    const paid = rs.filter((r) => r.payoutStatus === "PAID").length;
    const pending = rs.filter(
      (r) => r.rewardAmount && r.payoutStatus !== "PAID",
    ).length;
    return {
      cards: [
        { key: "participants", label: "Participants", value: total },
        {
          key: "completion",
          label: "Completion rate",
          value: pct(rs.filter(completed).length, total),
          unit: "%",
        },
        {
          key: "avgScore",
          label: "Avg score",
          value: scored.length
            ? Math.round(
                scored.reduce((a, r) => a + r.score!, 0) / scored.length,
              )
            : null,
        },
        { key: "lastDay", label: "Responses (last day)", value: day },
      ],
      hardestQuestions: hardest,
      scoreDistribution: dist,
      bestUsers: best.map((r, i) => ({
        rank: i + 1,
        id: r.id,
        name: r.userId
          ? (names.get(r.userId) ?? "Participant")
          : r.walletAddress
            ? `${r.walletAddress.slice(0, 6)}...${r.walletAddress.slice(-4)}`
            : "Anonymous",
        score: r.score,
        time: mm(r.timeSpentSec),
        country: r.country,
        subtitle: [mm(r.timeSpentSec), r.country].filter(Boolean).join(" · "),
      })),
      rewardStatus: hasReward
        ? {
            paid,
            pending,
            notEligible: failed,
            noRewardTier: Math.max(0, total - pending - paid - failed),
          }
        : null,
    };
  }

  // ─── export ──────────────────────────────────────────────────────────────────

  async export(
    userId: string,
    formId: string | undefined,
    format: "csv" | "pdf",
  ) {
    if (format !== "csv" && format !== "pdf")
      throw new BadRequestException("format must be csv or pdf");
    const data: Obj = formId
      ? await this.detail(userId, formId)
      : await this.overview(userId);
    const rows: Array<[string, string, unknown]> = [];
    for (const c of (data.cards as any) ?? [])
      rows.push(["Summary", c.label ?? c.key, c.value ?? ""]);
    if (formId) {
      for (const d of data.responsesLast7Days)
        rows.push(["Responses last 7 days", d.date, d.count]);
      for (const q of data.hardestQuestions ?? [])
        rows.push(["Hardest questions", q.label, `${q.missedPct}% missed`]);
      for (const b of data.scoreDistribution ?? [])
        rows.push(["Score distribution", b.range, b.count]);
      for (const b of data.statusBreakdown ?? [])
        rows.push(["Status breakdown", b.option, b.count]);
      for (const q of data.mostSkipped ?? [])
        rows.push(["Most skipped", q.label, `${q.skippedPct}%`]);
      for (const u of data.bestUsers ?? [])
        rows.push(["Best users", u.name, u.score ?? ""]);
      for (const c of data.countries)
        rows.push(["Countries", c.country, c.count]);
    } else {
      rows.push(["Summary", "Rewards paid", data.cards.rewardsPaid]);
      for (const c of data.byCategory)
        rows.push(["Responses by category", c.category, c.count]);
      for (const c of data.topForms) rows.push(["Top forms", c.title, c.count]);
      for (const c of data.countries)
        rows.push(["Countries (share)", c.country, `${c.sharePct}%`]);
      for (const u of data.bestUsers)
        rows.push(["Best users", u.name, `${u.avgScore}%`]);
      for (const [k, v] of Object.entries(data.rewardStatus))
        rows.push(["Reward status", k, v as number]);
    }
    const name = (data.title as string) || "analytics";
    if (format === "csv")
      return {
        contentType: "text/csv; charset=utf-8",
        filename: "forms-analytics.csv",
        body:
          [
            "section,label,value",
            ...rows.map((r) => r.map(csvCell).join(",")),
          ].join("\n") + "\n",
      };
    const sections = [...new Set(rows.map((r) => r[0]))]
      .map(
        (s) =>
          `<h2>${esc(s)}</h2><table>${rows
            .filter((r) => r[0] === s)
            .map((r) => `<tr><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`)
            .join("")}</table>`,
      )
      .join("");
    return {
      contentType: "text/html; charset=utf-8",
      filename: "forms-analytics.html",
      body: `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(name)}</title><style>body{font-family:'Segoe UI',sans-serif;font-size:12px;padding:32px;color:#1e293b}h1{font-size:20px;color:#2563eb}h2{font-size:13px;margin:16px 0 6px}table{width:100%;border-collapse:collapse}td{padding:6px 8px;border-bottom:1px solid #e2e8f0}td:last-child{text-align:right}</style></head><body><h1>${esc(name)} — Analytics</h1>${sections}</body></html>`,
    };
  }
}
