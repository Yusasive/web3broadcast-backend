import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, SavedQuestion } from "@prisma/client";
import { randomUUID } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import {
  AddToQuizDto,
  DEFAULT_TOPICS,
  SavedQuestionDto,
  SavedQuestionsQueryDto,
} from "./dto/saved-questions.dto";

const TYPE_LABEL = {
  MULTIPLE_CHOICE: "Multiple choice",
  TRUE_FALSE: "True / False",
  SINGLE_ANSWER: "Single Answer",
} as const;
const DIFF_LABEL = {
  EASY: "Easy",
  MEDIUM: "Medium",
  ADVANCED: "Advanced",
} as const;
const FIELD_TYPE = {
  MULTIPLE_CHOICE: "multiple_choice",
  TRUE_FALSE: "true_false",
  SINGLE_ANSWER: "short_text",
} as const;
const SOURCE_LABEL: Record<string, string> = {
  MANUAL: "Manually added",
  AI: "AI-generated",
  BUILDER: "Saved from quiz builder",
};

const tagsOf = (t?: string[]) =>
  [
    ...new Set(
      (t ?? [])
        .map((x) =>
          x.trim().replace(/^#+/, "").toLowerCase().replace(/\s+/g, "-"),
        )
        .filter(Boolean),
    ),
  ].slice(0, 10);

/** Validates and normalises a question; throws a readable error. */
export function normalise(dto: SavedQuestionDto) {
  const text = dto.text.trim();
  if (text.length < 5)
    throw new BadRequestException("Question text is too short");
  let options: string[] = [];
  let correct = dto.correct.trim();
  if (dto.type === "TRUE_FALSE") {
    options = ["True", "False"];
    correct = /^true$/i.test(correct)
      ? "True"
      : /^false$/i.test(correct)
        ? "False"
        : "";
    if (!correct)
      throw new BadRequestException("Correct answer must be True or False");
  } else if (dto.type === "MULTIPLE_CHOICE") {
    options = (dto.options ?? []).map((o) => o.trim()).filter(Boolean);
    if (options.length < 2)
      throw new BadRequestException("Add at least 2 options");
    if (new Set(options.map((o) => o.toLowerCase())).size !== options.length)
      throw new BadRequestException("Options must be unique");
    if (!options.includes(correct))
      throw new BadRequestException("Mark one of the options as correct");
  } else if (!correct)
    throw new BadRequestException("Enter the expected answer");
  return {
    text,
    type: dto.type,
    options,
    correct,
    difficulty: dto.difficulty ?? "MEDIUM",
    points: dto.points ?? 10,
    topic: dto.topic?.trim() || "General",
    tags: tagsOf(dto.tags),
    source: dto.source ?? "MANUAL",
  };
}

@Injectable()
export class SavedQuestionsService {
  constructor(private prisma: PrismaService) {}

  private async owned(userId: string, id: string) {
    const q = await this.prisma.savedQuestion.findFirst({
      where: { id, ownerId: userId },
    });
    if (!q) throw new NotFoundException("Question not found");
    return q;
  }

  private card(
    q: SavedQuestion & { _count?: { usages: number } },
    used = q._count?.usages ?? 0,
  ) {
    return {
      id: q.id,
      text: q.text,
      type: q.type,
      typeLabel: TYPE_LABEL[q.type],
      difficulty: q.difficulty,
      difficultyLabel: DIFF_LABEL[q.difficulty],
      points: q.points,
      topic: q.topic,
      options: q.options,
      correct: q.correct,
      tags: q.tags.map((t) => `#${t}`),
      source: q.source,
      sourceLabel: SOURCE_LABEL[q.source] ?? q.source,
      usedCount: used,
      usedLabel:
        used === 0
          ? "Never used"
          : `Used in ${used} ${used === 1 ? "quiz" : "quizzes"}`,
      createdAt: q.createdAt,
      savedLabel: `${SOURCE_LABEL[q.source] ?? q.source} · Saved ${q.createdAt.toISOString().slice(0, 10)}`,
    };
  }

  // ─── page ────────────────────────────────────────────────────────────────────

  async summary(userId: string) {
    const [total, usages, never] = await Promise.all([
      this.prisma.savedQuestion.count({ where: { ownerId: userId } }),
      this.prisma.savedQuestionUsage.findMany({
        where: { question: { ownerId: userId } },
        select: { question: { select: { topic: true } } },
      }),
      this.prisma.savedQuestion.count({
        where: { ownerId: userId, usages: { none: {} } },
      }),
    ]);
    const byTopic = new Map<string, number>();
    for (const u of usages)
      byTopic.set(u.question.topic, (byTopic.get(u.question.topic) ?? 0) + 1);
    const top = [...byTopic].sort((a, b) => b[1] - a[1])[0];
    return {
      saved: total,
      mostReusedTopic: top?.[0] ?? null,
      avgReuse: total ? Math.round((usages.length / total) * 10) / 10 : 0,
      neverUsed: never,
    };
  }

  async list(userId: string, q: SavedQuestionsQueryDto) {
    const page = q.page ?? 1,
      limit = q.limit ?? 24;
    const s = q.search?.trim();
    const base: Prisma.SavedQuestionWhereInput = {
      ownerId: userId,
      ...(q.difficulty && { difficulty: q.difficulty }),
      ...(q.type && { type: q.type }),
      ...(q.usage === "used" && { usages: { some: {} } }),
      ...(q.usage === "never" && { usages: { none: {} } }),
      ...(s && {
        OR: [
          { text: { contains: s, mode: "insensitive" } },
          { correct: { contains: s, mode: "insensitive" } },
          { tags: { has: s.replace(/^#/, "").toLowerCase() } },
        ],
      }),
    };
    const where = { ...base, ...(q.topic && { topic: q.topic }) };
    const orderBy: Prisma.SavedQuestionOrderByWithRelationInput[] =
      q.sort === "most_used"
        ? [{ usages: { _count: "desc" } }, { createdAt: "desc" }]
        : q.sort === "least_used"
          ? [{ usages: { _count: "asc" } }, { createdAt: "desc" }]
          : q.sort === "az"
            ? [{ text: "asc" }]
            : [{ createdAt: "desc" }];
    const [rows, total, topics] = await Promise.all([
      this.prisma.savedQuestion.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { usages: true } } },
      }),
      this.prisma.savedQuestion.count({ where }),
      this.prisma.savedQuestion.groupBy({
        by: ["topic"],
        where: base,
        _count: { _all: true },
      }),
    ]);
    const counts = new Map(topics.map((t) => [t.topic, t._count._all]));
    const names = [
      ...new Set([...DEFAULT_TOPICS, ...topics.map((t) => t.topic)]),
    ];
    return {
      items: rows.map((r) => this.card(r)),
      // Tabs follow the other filters, so counts always match what the tab will show.
      topics: [
        {
          topic: null,
          label: "All topics",
          count: topics.reduce((n, t) => n + t._count._all, 0),
        },
        ...names.map((t) => ({
          topic: t,
          label: t,
          count: counts.get(t) ?? 0,
        })),
      ],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Topic dropdown in the create/edit modal. */
  async topics(userId: string) {
    const rows = await this.prisma.savedQuestion.findMany({
      where: { ownerId: userId },
      distinct: ["topic"],
      select: { topic: true },
    });
    return {
      topics: [...new Set([...DEFAULT_TOPICS, ...rows.map((r) => r.topic)])],
    };
  }

  async get(userId: string, id: string) {
    const q = await this.owned(userId, id);
    const usages = await this.prisma.savedQuestionUsage.findMany({
      where: { questionId: id },
      orderBy: { addedAt: "desc" },
      include: { form: { select: { id: true, title: true, status: true } } },
    });
    return {
      ...this.card(q, usages.length),
      usedIn: usages.map((u) => ({
        formId: u.form.id,
        title: u.form.title || "Untitled",
        date: u.addedAt,
      })),
    };
  }

  // ─── write ───────────────────────────────────────────────────────────────────

  async create(userId: string, dto: SavedQuestionDto) {
    return this.card(
      await this.prisma.savedQuestion.create({
        data: { ownerId: userId, ...normalise(dto) },
      }),
      0,
    );
  }

  /** Builder's "Save all to Saved Questions": skips questions already in the bank. */
  async bulk(userId: string, questions: SavedQuestionDto[]) {
    const existing = new Set(
      (
        await this.prisma.savedQuestion.findMany({
          where: { ownerId: userId },
          select: { text: true },
        })
      ).map((q) => q.text.trim().toLowerCase()),
    );
    const data: Prisma.SavedQuestionCreateManyInput[] = [];
    const skipped: string[] = [];
    for (const dto of questions) {
      const n = normalise({ source: "BUILDER", ...dto });
      const k = n.text.toLowerCase();
      if (existing.has(k)) {
        skipped.push(n.text);
        continue;
      }
      existing.add(k);
      data.push({ ownerId: userId, ...n });
    }
    if (data.length) await this.prisma.savedQuestion.createMany({ data });
    return {
      saved: data.length,
      skipped: skipped.length,
      skippedQuestions: skipped,
    };
  }

  async update(userId: string, id: string, dto: SavedQuestionDto) {
    await this.owned(userId, id);
    const q = await this.prisma.savedQuestion.update({
      where: { id },
      data: normalise(dto),
      include: { _count: { select: { usages: true } } },
    });
    return this.card(q);
  }

  /** Quizzes already built from this question keep their own copy. */
  async remove(userId: string, id: string) {
    await this.owned(userId, id);
    await this.prisma.savedQuestion.delete({ where: { id } });
    return { deleted: true };
  }

  async duplicate(userId: string, id: string) {
    const q = await this.owned(userId, id);
    const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = q;
    void _i;
    void _c;
    void _u;
    return this.card(
      await this.prisma.savedQuestion.create({
        data: { ...rest, text: `${q.text} (copy)`.slice(0, 500) },
      }),
      0,
    );
  }

  // ─── add to quiz ─────────────────────────────────────────────────────────────

  /** Draft quizzes the owner can add to ("Add to Quiz" dropdown). */
  async targets(userId: string) {
    const rows = await this.prisma.form.findMany({
      where: {
        ownerId: userId,
        type: "QUIZ",
        status: "DRAFT",
        deletedAt: null,
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: { id: true, title: true, fields: true },
    });
    return {
      items: rows.map((f) => ({
        id: f.id,
        title: f.title || "Untitled quiz",
        questions: ((f.fields as unknown[]) ?? []).length,
      })),
    };
  }

  async addToQuiz(userId: string, dto: AddToQuizDto) {
    const form = await this.prisma.form.findFirst({
      where: { id: dto.formId, ownerId: userId, type: "QUIZ", deletedAt: null },
    });
    if (!form) throw new NotFoundException("Quiz not found");
    if (form.status !== "DRAFT")
      throw new ConflictException(
        "Only draft quizzes can be changed — unpublish it first",
      );
    const ids = [...new Set(dto.ids)];
    const qs = await this.prisma.savedQuestion.findMany({
      where: { id: { in: ids }, ownerId: userId },
    });
    if (!qs.length) throw new NotFoundException("No matching questions");
    const have = new Set(
      (
        await this.prisma.savedQuestionUsage.findMany({
          where: { formId: form.id, questionId: { in: ids } },
          select: { questionId: true },
        })
      ).map((u) => u.questionId),
    );
    const fresh = qs.filter((q) => !have.has(q.id));
    const fields = (form.fields as Prisma.JsonArray) ?? [];
    if (fields.length + fresh.length > 200)
      throw new BadRequestException("A quiz can have at most 200 questions");
    await this.prisma.$transaction([
      this.prisma.form.update({
        where: { id: form.id },
        data: {
          fields: [
            ...fields,
            ...fresh.map((q) => ({
              id: randomUUID(),
              type: FIELD_TYPE[q.type],
              label: q.text,
              required: true,
              options: q.options,
              correct: q.correct,
              points: q.points,
              savedQuestionId: q.id,
            })),
          ] as Prisma.InputJsonValue,
        },
      }),
      this.prisma.savedQuestionUsage.createMany({
        data: fresh.map((q) => ({ questionId: q.id, formId: form.id })),
      }),
    ]);
    return {
      added: fresh.length,
      alreadyInQuiz: qs.length - fresh.length,
      total: fields.length + fresh.length,
    };
  }
}
