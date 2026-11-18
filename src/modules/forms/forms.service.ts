import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Form, FormStatus, Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { CreateFormDto, FormsQueryDto, UpdateFormDto } from "./dto/forms.dto";
import { publishIssues } from "./form-validation";
import { GovernancePowerService } from "./governance-power.service";

const TYPE_LABEL = {
  GENERAL: "General Form",
  QUIZ: "Quiz",
  GOVERNANCE: "Governance Proposal",
  BOUNTY: "Bounty / Task Submission",
} as const;
const GROUP = {
  GENERAL: "General Form",
  QUIZ: "Web3-Native",
  GOVERNANCE: "Web3-Native",
  BOUNTY: "Web3-Native",
} as const;

/** Defaults the wizard shows before anything is typed. */
const DEFAULTS: Record<
  Form["type"],
  { fields: unknown[]; settings: Record<string, unknown> }
> = {
  GENERAL: { fields: [], settings: {} },
  QUIZ: {
    fields: [],
    settings: {
      passingScore: 60,
      randomize: false,
      tabSwitchMonitoring: false,
      source: "MANUAL",
    },
  },
  GOVERNANCE: {
    fields: [],
    settings: {
      quorumPct: 65,
      votingPowerSource: "TOKEN_BALANCE",
      options: ["Yes", "No"],
    },
  },
  BOUNTY: {
    fields: [
      { type: "short_text", label: "Title of report", required: true },
      { type: "long_text", label: "Description", required: true },
      { type: "file", label: "Proof / attachment", required: true },
      { type: "wallet", label: "Payout wallet", required: true },
    ],
    settings: {
      severityTiers: [
        { severity: "Low", payout: "250 USDT" },
        { severity: "Medium", payout: "1,000 USDT" },
        { severity: "High", payout: "3,000 USDT" },
        { severity: "Critical", payout: "5,000 USDT" },
      ],
    },
  },
};

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

@Injectable()
export class FormsService {
  constructor(
    private prisma: PrismaService,
    private power: GovernancePowerService,
  ) {}

  private async owned(userId: string, id: string) {
    const f = await this.prisma.form.findFirst({
      where: { id, ownerId: userId, deletedAt: null },
    });
    if (!f) throw new NotFoundException("Form not found");
    return f;
  }

  /** Status as users see it: a live form past its end date is Ended. */
  private effectiveStatus(f: Pick<Form, "status" | "endAt">): FormStatus {
    return f.status === "LIVE" && f.endAt && f.endAt.getTime() <= Date.now()
      ? "ENDED"
      : f.status;
  }

  // ─── create / edit ───────────────────────────────────────────────────────────

  async create(userId: string, dto: CreateFormDto) {
    const d = DEFAULTS[dto.type];
    const f = await this.prisma.form.create({
      data: {
        ownerId: userId,
        type: dto.type,
        fields: d.fields as Prisma.InputJsonValue,
        settings: d.settings as Prisma.InputJsonValue,
      },
    });
    return this.present(f);
  }

  /** Every wizard step saves through here; "Save as draft" needs no extra call. */
  async update(userId: string, id: string, dto: UpdateFormDto) {
    const f = await this.owned(userId, id);
    const data: Prisma.FormUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.description !== undefined)
      data.description = dto.description.trim() || null;
    if (dto.startAt !== undefined)
      data.startAt = dto.startAt ? new Date(dto.startAt) : null;
    if (dto.endAt !== undefined)
      data.endAt = dto.endAt ? new Date(dto.endAt) : null;
    if (dto.maxParticipants !== undefined)
      data.maxParticipants = dto.maxParticipants;
    if (dto.timerMinutes !== undefined) data.timerMinutes = dto.timerMinutes;
    if (dto.bannerKey !== undefined) data.bannerKey = dto.bannerKey;
    if (dto.fields) {
      data.fields = dto.fields.map((q) => ({
        ...q,
        id: (q.id as string) || randomUUID(),
      })) as Prisma.InputJsonValue;
    }
    if (dto.settings)
      data.settings = {
        ...(f.settings as object),
        ...dto.settings,
      } as Prisma.InputJsonValue;
    if (dto.reward !== undefined)
      data.reward =
        dto.reward === null
          ? Prisma.JsonNull
          : (dto.reward as Prisma.InputJsonValue);
    if (dto.protection)
      data.protection = dto.protection as Prisma.InputJsonValue;
    if (dto.socialTasks !== undefined)
      data.socialTasks =
        dto.socialTasks === null
          ? Prisma.JsonNull
          : (dto.socialTasks as Prisma.InputJsonValue);

    // Slug: explicit, else derived from the title the first time one exists.
    const wanted =
      dto.slug ?? (!f.slug && dto.title ? slugify(dto.title) : undefined);
    if (wanted)
      data.slug = await this.uniqueSlug(wanted, id, dto.slug !== undefined);
    const u = await this.prisma.form.update({ where: { id }, data });
    return this.present(u);
  }

  private async uniqueSlug(base: string, selfId: string, strict: boolean) {
    let slug = base;
    for (let i = 2; i < 50; i++) {
      const hit = await this.prisma.form.findFirst({
        where: { slug, id: { not: selfId } },
        select: { id: true },
      });
      if (!hit) return slug;
      if (strict) throw new ConflictException("That slug is already taken");
      slug = `${base}-${i}`;
    }
    throw new ConflictException("Could not find a free slug");
  }

  async slugAvailable(userId: string, slug: string, formId?: string) {
    const hit = await this.prisma.form.findFirst({
      where: { slug, ...(formId && { id: { not: formId } }) },
      select: { id: true },
    });
    return { slug, available: !hit && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) };
  }

  // ─── publish / lifecycle ─────────────────────────────────────────────────────

  async review(userId: string, id: string) {
    const f = await this.owned(userId, id);
    const issues = publishIssues(f);
    return { ...this.present(f), issues, canPublish: issues.length === 0 };
  }

  async setPublished(userId: string, id: string, published: boolean) {
    const f = await this.owned(userId, id);
    if (published) {
      const issues = publishIssues(f);
      if (issues.length)
        throw new BadRequestException({
          message: "Form is not ready to publish",
          issues,
        });
    }
    // Weighted proposals pin a snapshot the first time they go live; later publishes keep it.
    let settings: Prisma.InputJsonValue | undefined;
    if (published && f.type === "GOVERNANCE") {
      const cur = (f.settings as Record<string, any>) ?? {};
      if (this.power.token(cur) && !cur.snapshot) {
        const snap = await this.power.snapshot(cur);
        if (snap)
          settings = { ...cur, snapshot: snap } as Prisma.InputJsonValue;
      }
    }
    const u = await this.prisma.form.update({
      where: { id },
      data: published
        ? {
            status: "LIVE",
            publishedAt: f.publishedAt ?? new Date(),
            ...(settings && { settings }),
          }
        : { status: "DRAFT" },
    });
    return this.present(u);
  }

  /** Copy of a form as a new draft (the card's copy icon). */
  async duplicate(userId: string, id: string) {
    const f = await this.owned(userId, id);
    const title = `${f.title || "Untitled"} (copy)`.slice(0, 80);
    const copy = await this.prisma.form.create({
      data: {
        ownerId: userId,
        type: f.type,
        title,
        description: f.description,
        slug: await this.uniqueSlug(slugify(title) || "form", "", false),
        maxParticipants: f.maxParticipants,
        timerMinutes: f.timerMinutes,
        bannerKey: f.bannerKey,
        fields: (f.fields as Prisma.InputJsonValue) ?? [],
        settings: (f.settings as Prisma.InputJsonValue) ?? {},
        reward:
          f.reward === null
            ? Prisma.JsonNull
            : (f.reward as Prisma.InputJsonValue),
        protection: (f.protection as Prisma.InputJsonValue) ?? {},
        socialTasks:
          f.socialTasks === null
            ? Prisma.JsonNull
            : (f.socialTasks as Prisma.InputJsonValue),
      },
    });
    return this.present(copy);
  }

  async remove(userId: string, id: string) {
    await this.owned(userId, id);
    await this.prisma.form.update({
      where: { id },
      data: { deletedAt: new Date(), status: "DRAFT" },
    });
    return { deleted: true };
  }

  // ─── list / detail ───────────────────────────────────────────────────────────

  private present(f: Form) {
    const fields = (f.fields as unknown[]) ?? [];
    return {
      id: f.id,
      type: f.type,
      typeLabel: TYPE_LABEL[f.type],
      group: GROUP[f.type],
      status: this.effectiveStatus(f),
      title: f.title,
      description: f.description,
      slug: f.slug,
      url: f.slug ? `web3bc.com/${f.slug}` : null,
      startAt: f.startAt,
      endAt: f.endAt,
      maxParticipants: f.maxParticipants,
      timerMinutes: f.timerMinutes,
      bannerKey: f.bannerKey,
      fields: f.fields,
      fieldCount: fields.length,
      settings: f.settings,
      reward: f.reward,
      protection: f.protection,
      socialTasks: f.socialTasks,
      publishedAt: f.publishedAt,
      createdAt: f.createdAt,
      updatedAt: f.updatedAt,
    };
  }

  /** Per-type stats pair shown on the card / detail modal. */
  private async stats(forms: Form[]) {
    const ids = forms.map((f) => f.id);
    const [byStatus, scores] = await Promise.all([
      this.prisma.formResponse.groupBy({
        by: ["formId", "status"],
        where: { formId: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.formResponse.groupBy({
        by: ["formId"],
        where: { formId: { in: ids }, score: { not: null } },
        _avg: { score: true },
      }),
    ]);
    const total = new Map<string, number>();
    const approved = new Map<string, number>();
    for (const r of byStatus) {
      total.set(r.formId, (total.get(r.formId) ?? 0) + r._count._all);
      if (r.status === "APPROVED") approved.set(r.formId, r._count._all);
    }
    const avg = new Map(scores.map((s) => [s.formId, s._avg.score]));
    return new Map(
      forms.map((f) => {
        const n = total.get(f.id) ?? 0;
        const fieldCount = ((f.fields as unknown[]) ?? []).length;
        const a = avg.get(f.id);
        const stat = (
          {
            BOUNTY: [
              { key: "submissions", label: "Submissions", value: n },
              {
                key: "approved",
                label: "Approved",
                value: approved.get(f.id) ?? 0,
              },
            ],
            GOVERNANCE: [
              { key: "votes", label: "Votes casts", value: n },
              // Share of the participant cap that has voted; unknown without a cap.
              {
                key: "quorum",
                label: "Quorum reached",
                value: f.maxParticipants
                  ? Math.min(100, Math.round((n / f.maxParticipants) * 100))
                  : null,
                unit: "%",
              },
            ],
            QUIZ: [
              { key: "participants", label: "Participants", value: n },
              {
                key: "avgScore",
                label: "Avg score",
                value: a == null ? null : Math.round(a),
                unit: "%",
              },
            ],
            GENERAL: [
              { key: "responses", label: "Responses", value: n },
              { key: "fields", label: "Fields", value: fieldCount },
            ],
          } as const
        )[f.type];
        return [f.id, { responses: n, stats: stat }] as const;
      }),
    );
  }

  async list(userId: string, q: FormsQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 12;
    const search = q.search?.trim();
    const base: Prisma.FormWhereInput = {
      ownerId: userId,
      deletedAt: null,
      ...(search && {
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ],
      }),
    };
    // "Ended" also covers live forms past their end date, so status is filtered on the effective value.
    const now = new Date();
    const statusWhere: Prisma.FormWhereInput =
      q.status === "ENDED"
        ? { OR: [{ status: "ENDED" }, { status: "LIVE", endAt: { lte: now } }] }
        : q.status === "LIVE"
          ? { status: "LIVE", OR: [{ endAt: null }, { endAt: { gt: now } }] }
          : q.status
            ? { status: q.status }
            : {};
    const where: Prisma.FormWhereInput = {
      AND: [base, statusWhere, ...(q.type ? [{ type: q.type }] : [])],
    };

    const [counts, grouped] = await Promise.all([
      this.prisma.form.groupBy({
        by: ["type"],
        where: { AND: [base, statusWhere] },
        _count: { _all: true },
      }),
      Promise.resolve(null),
    ]);
    void grouped;
    const total = await this.prisma.form.count({ where });

    let rows: Form[];
    if (q.sort === "responses") {
      // Response counts live in another table: rank by count, then page.
      const all = await this.prisma.form.findMany({
        where,
        take: 2000,
        orderBy: { createdAt: "desc" },
      });
      const c = await this.prisma.formResponse.groupBy({
        by: ["formId"],
        where: { formId: { in: all.map((f) => f.id) } },
        _count: { _all: true },
      });
      const m = new Map(c.map((x) => [x.formId, x._count._all]));
      rows = all
        .sort((a, b) => (m.get(b.id) ?? 0) - (m.get(a.id) ?? 0))
        .slice((page - 1) * limit, page * limit);
    } else {
      rows = await this.prisma.form.findMany({
        where,
        orderBy: q.sort === "title" ? { title: "asc" } : { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      });
    }
    const st = await this.stats(rows);
    const n = (t: string) => counts.find((c) => c.type === t)?._count._all ?? 0;
    const general = n("GENERAL");
    const web3 = n("QUIZ") + n("GOVERNANCE") + n("BOUNTY");
    return {
      items: rows.map((f) => ({
        id: f.id,
        type: f.type,
        typeLabel: TYPE_LABEL[f.type],
        group: GROUP[f.type],
        status: this.effectiveStatus(f),
        title: f.title || "Untitled",
        description: f.description,
        createdAt: f.createdAt,
        ...st.get(f.id)!,
      })),
      // Tab counts: All / General Form / Web3-Native
      tabs: { all: general + web3, general, web3Native: web3 },
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async detail(userId: string, id: string) {
    const f = await this.owned(userId, id);
    const st = (await this.stats([f])).get(id)!;
    const status = this.effectiveStatus(f);
    return {
      ...this.present(f),
      ...st,
      completionRate: null as number | null,
      timerLabel: f.timerMinutes ? `${f.timerMinutes} min` : "No timer",
      published: status === "LIVE",
      publishedHint:
        status === "LIVE"
          ? "Visible and accepting responses"
          : "Not visible to participants",
    };
  }
}
