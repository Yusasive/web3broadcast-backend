import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { AmbassadorProgram, PostStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingService } from "../messaging/messaging.service";
import {
  assertOwner,
  generateUniqueSlug,
  requireActive,
} from "../../common/utils";
import {
  AwardPointsDto,
  LeaderboardQueryDto,
  MessageAmbassadorsDto,
  MyProgramsQueryDto,
  ProgramPeopleQueryDto,
  ScoreApplicationDto,
} from "./dto/project-owner-ambassador.dto";

export type ProgramDisplayStatus = "DRAFT" | "UPCOMING" | "OPEN" | "CLOSED";

const ACCEPTED = ["accepted", "selected"];
const PENDING = ["pending", "review", "shortlisted"];

// Points needed for each tier (total points in a program).
const TIERS: { name: string; min: number }[] = [
  { name: "Gold", min: 2500 },
  { name: "Silver", min: 2200 },
  { name: "Bronze", min: 1800 },
];

type Counts = { accepted: number; pending: number; total: number };

@Injectable()
export class ProjectOwnerAmbassadorService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private notifications: NotificationsService,
    private messaging: MessagingService,
  ) {}

  // ─── helpers ──────────────────────────────────────────────────────────────

  private tier(points: number): string {
    return TIERS.find((t) => points >= t.min)?.name ?? "Active";
  }

  private displayStatus(
    p: AmbassadorProgram,
    accepted: number,
  ): ProgramDisplayStatus {
    if (
      p.status === PostStatus.DRAFT ||
      p.status === PostStatus.PENDING_REVIEW
    ) {
      return "DRAFT";
    }
    if (p.status === PostStatus.SCHEDULED) return "UPCOMING";
    const now = new Date();
    if (p.closedAt) return "CLOSED";
    if (p.startDate && p.startDate > now) return "UPCOMING";
    const closes = p.applicationDeadline ?? p.endDate;
    if (closes && closes < now) return "CLOSED";
    if (p.maxParticipants && accepted >= p.maxParticipants) return "CLOSED";
    return "OPEN";
  }

  private name(profile: any): string | null {
    return (
      profile?.displayName ||
      `${profile?.firstName ?? ""} ${profile?.lastName ?? ""}`.trim() ||
      profile?.username ||
      null
    );
  }

  private person(user: any) {
    const pr = user?.profile;
    return {
      id: user?.id,
      name: this.name(pr),
      username: pr?.username ?? null,
      avatarKey: pr?.avatarKey ?? null,
      country: pr?.country ?? null,
    };
  }

  private async countsByProgram(programIds: string[]) {
    const map = new Map<string, Counts>();
    for (const id of programIds)
      map.set(id, { accepted: 0, pending: 0, total: 0 });
    if (!programIds.length) return map;

    const rows = await this.prisma.ambassadorApplication.groupBy({
      by: ["programId", "status", "removedAt"],
      where: { programId: { in: programIds }, withdrawnAt: null },
      _count: { _all: true },
    });
    for (const r of rows) {
      const c = map.get(r.programId)!;
      const n = r._count._all;
      c.total += n;
      if (ACCEPTED.includes(r.status) && !r.removedAt) c.accepted += n;
      else if (PENDING.includes(r.status)) c.pending += n;
    }
    return map;
  }

  private card(p: AmbassadorProgram, c: Counts) {
    const status = this.displayStatus(p, c.accepted);
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      description: p.description,
      status,
      category: p.category,
      ambassadorRole: p.ambassadorRole,
      icon: p.icon,
      coverImageKey: p.coverImageKey,
      isFeatured: p.isFeatured,
      perks: p.perks,
      regionTags: p.regionTags,
      slotsFilled: c.accepted,
      maxSlots: p.maxParticipants,
      pendingCount: c.pending,
      applicantsCount: c.total,
      capacityPct: p.maxParticipants
        ? Math.min(100, Math.round((c.accepted / p.maxParticipants) * 100))
        : null,
      applicationDeadline: p.applicationDeadline,
      startDate: p.startDate,
      endDate: p.endDate,
      createdAt: p.createdAt,
    };
  }

  private async getOwned(id: string, userId: string, role: string) {
    const program = requireActive(
      await this.prisma.ambassadorProgram.findUnique({ where: { id } }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, role);
    return program;
  }

  // ─── My Programs ──────────────────────────────────────────────────────────

  async list(userId: string, query: MyProgramsQueryDto) {
    const { search, status, sort = "newest", page = 1, limit = 12 } = query;

    const programs = await this.prisma.ambassadorProgram.findMany({
      where: { ownerId: userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
    });
    const counts = await this.countsByProgram(programs.map((p) => p.id));
    const rows = programs.map((p) => {
      const c = counts.get(p.id)!;
      return { p, c, status: this.displayStatus(p, c.accepted) };
    });

    const tabCounts = {
      all: rows.length,
      open: 0,
      upcoming: 0,
      closed: 0,
      draft: 0,
    };
    for (const r of rows)
      tabCounts[r.status.toLowerCase() as keyof typeof tabCounts]++;

    const stats = await this.stats(userId, rows.length);
    const leaderboard = await this.leaderboard(userId, {
      period: "month",
      page: 1,
      limit: 7,
    });

    let filtered = rows;
    if (status && status !== "all") {
      filtered = filtered.filter((r) => r.status === status.toUpperCase());
    }
    if (search?.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        ({ p }) =>
          p.title.toLowerCase().includes(q) ||
          (p.category ?? "").toLowerCase().includes(q) ||
          (p.ambassadorRole ?? "").toLowerCase().replace(/_/g, " ").includes(q),
      );
    }
    const sorters: Record<string, (a: any, b: any) => number> = {
      newest: (a, b) => b.p.createdAt - a.p.createdAt,
      oldest: (a, b) => a.p.createdAt - b.p.createdAt,
      applicants: (a, b) => b.c.total - a.c.total,
      ending_soon: (a, b) =>
        (
          a.p.applicationDeadline ??
          a.p.endDate ??
          new Date(8.64e15)
        ).getTime() -
        (b.p.applicationDeadline ?? b.p.endDate ?? new Date(8.64e15)).getTime(),
    };
    filtered = [...filtered].sort(sorters[sort] ?? sorters.newest);

    const total = filtered.length;
    return {
      stats,
      topAmbassadors: leaderboard.data,
      counts: tabCounts,
      data: filtered
        .slice((page - 1) * limit, page * limit)
        .map(({ p, c }) => this.card(p, c)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  private async stats(userId: string, programCount: number) {
    const base = { program: { ownerId: userId, deletedAt: null } };
    const [active, pending, everAccepted] = await Promise.all([
      this.prisma.ambassadorApplication.count({
        where: {
          ...base,
          status: { in: ACCEPTED },
          removedAt: null,
          withdrawnAt: null,
        },
      }),
      this.prisma.ambassadorApplication.count({
        where: { ...base, status: { in: PENDING }, withdrawnAt: null },
      }),
      this.prisma.ambassadorApplication.count({
        where: { ...base, acceptedAt: { not: null } },
      }),
    ]);
    return {
      programs: programCount,
      activeAmbassadors: active,
      pendingApplications: pending,
      // Share of ambassadors ever accepted who are still active.
      avgRetention: everAccepted
        ? Math.min(100, Math.round((active / everAccepted) * 100))
        : null,
    };
  }

  // ─── Leaderboard ──────────────────────────────────────────────────────────

  async leaderboard(userId: string, query: LeaderboardQueryDto) {
    const { period = "month", page = 1, limit = 12, programId } = query;
    const since =
      period === "month"
        ? new Date(new Date().getFullYear(), new Date().getMonth(), 1)
        : undefined;

    const where: Prisma.AmbassadorPointEventWhereInput = {
      program: { ownerId: userId, deletedAt: null },
      ...(programId && { programId }),
      ...(since && { createdAt: { gte: since } }),
    };

    const grouped = await this.prisma.ambassadorPointEvent.groupBy({
      by: ["userId"],
      where,
      _sum: { points: true },
      orderBy: { _sum: { points: "desc" } },
      skip: (page - 1) * limit,
      take: limit,
    });
    const totalUsers = (
      await this.prisma.ambassadorPointEvent.groupBy({ by: ["userId"], where })
    ).length;

    const ids = grouped.map((g) => g.userId);
    const [users, totals] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          profile: {
            select: {
              firstName: true,
              lastName: true,
              displayName: true,
              username: true,
              avatarKey: true,
              country: true,
            },
          },
        },
      }),
      this.prisma.ambassadorApplication.groupBy({
        by: ["applicantId"],
        where: {
          applicantId: { in: ids },
          program: { ownerId: userId, deletedAt: null },
        },
        _sum: { points: true },
      }),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u]));
    const totalMap = new Map(
      totals.map((t) => [t.applicantId, t._sum.points ?? 0]),
    );

    return {
      period,
      data: grouped.map((g, i) => ({
        rank: (page - 1) * limit + i + 1,
        ...this.person(userMap.get(g.userId)),
        id: g.userId,
        points: g._sum.points ?? 0,
        totalPoints: totalMap.get(g.userId) ?? 0,
        tier: this.tier(totalMap.get(g.userId) ?? 0),
      })),
      meta: {
        page,
        limit,
        total: totalUsers,
        totalPages: Math.ceil(totalUsers / limit),
      },
    };
  }

  // ─── Details drawer ───────────────────────────────────────────────────────

  async details(id: string, userId: string, role: string) {
    const p = await this.getOwned(id, userId, role);
    const c = (await this.countsByProgram([id])).get(id)!;
    return {
      ...this.card(p, c),
      overview: {
        activeAmbassadors: c.accepted,
        totalApplicants: c.total,
        pendingReview: c.pending,
        maxSlots: p.maxParticipants,
        slotsFilled: c.accepted,
        slotsFilledPct: p.maxParticipants
          ? Math.min(100, Math.round((c.accepted / p.maxParticipants) * 100))
          : null,
        programType: p.category,
        ambassadorRole: p.ambassadorRole,
        regionTags: p.regionTags,
        languages: p.languages,
        applicationDeadline: p.applicationDeadline,
        startDate: p.startDate,
        endDate: p.endDate,
        skills: p.skills.length
          ? p.skills
          : (p.requiredSkills ?? "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
        description: p.description,
      },
      perksAndTasks: {
        perks: p.perks,
        tasks: p.tasks,
        compensationType: p.compensationType,
        rewardDetails: p.rewards,
      },
      applicationSetup: {
        requirements: p.applicationRequirements,
        customQuestions: p.customQuestions,
        scoringCriteria: p.scoringCriteria,
        enableDirectMessaging: p.enableDirectMessaging,
        autoRejectBelowScore: p.autoRejectBelowScore,
        requireInterviewRound: p.requireInterviewRound,
        allowReapplication: p.allowReapplication,
        notifyOnEveryApplication: p.notifyOnEveryApplication,
        showApplicantCount: p.showApplicantCount,
      },
    };
  }

  /** Ambassadors tab: accepted, still-active members with tier and points. */
  async ambassadors(
    id: string,
    userId: string,
    role: string,
    q: ProgramPeopleQueryDto,
  ) {
    await this.getOwned(id, userId, role);
    const { page = 1, limit = 20, search } = q;
    const where: Prisma.AmbassadorApplicationWhereInput = {
      programId: id,
      status: { in: ACCEPTED },
      removedAt: null,
      withdrawnAt: null,
      ...(search?.trim() && {
        applicant: { profile: this.profileSearch(search) },
      }),
    };
    const [items, total, pending] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where,
        include: {
          applicant: {
            select: {
              id: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  displayName: true,
                  username: true,
                  avatarKey: true,
                  country: true,
                },
              },
            },
          },
        },
        orderBy: [{ points: "desc" }, { acceptedAt: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.ambassadorApplication.count({ where }),
      this.prisma.ambassadorApplication.count({
        where: { programId: id, status: { in: PENDING }, withdrawnAt: null },
      }),
    ]);
    return {
      totalAmbassadors: total,
      pendingCount: pending,
      data: items.map((a) => ({
        applicationId: a.id,
        ...this.person(a.applicant),
        joinedAt: a.acceptedAt,
        points: a.points,
        tier: this.tier(a.points),
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Applicant picker for the Message dialog. */
  async applicants(
    id: string,
    userId: string,
    role: string,
    q: ProgramPeopleQueryDto,
  ) {
    await this.getOwned(id, userId, role);
    const { page = 1, limit = 50, search } = q;
    const where: Prisma.AmbassadorApplicationWhereInput = {
      programId: id,
      withdrawnAt: null,
      ...(search?.trim() && {
        applicant: { profile: this.profileSearch(search) },
      }),
    };
    const [items, total] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where,
        include: {
          applicant: {
            select: {
              id: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  displayName: true,
                  username: true,
                  avatarKey: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.ambassadorApplication.count({ where }),
    ]);
    return {
      data: items.map((a) => ({
        applicationId: a.id,
        status: a.status,
        ...this.person(a.applicant),
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  private profileSearch(search: string) {
    const s = search.trim();
    return {
      OR: [
        { firstName: { contains: s, mode: "insensitive" as const } },
        { lastName: { contains: s, mode: "insensitive" as const } },
        { username: { contains: s, mode: "insensitive" as const } },
        { displayName: { contains: s, mode: "insensitive" as const } },
      ],
    };
  }

  // ─── Actions ──────────────────────────────────────────────────────────────

  async close(id: string, userId: string, role: string) {
    const p = await this.getOwned(id, userId, role);
    if (p.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException("Only launched programs can be closed");
    }
    await this.prisma.ambassadorProgram.update({
      where: { id },
      data: { closedAt: new Date() },
    });
    await this.redis.delPattern("ambassador:*");
    return { status: "CLOSED" };
  }

  async reopen(id: string, userId: string, role: string) {
    const p = await this.getOwned(id, userId, role);
    if (!p.closedAt) throw new BadRequestException("Program is not closed");
    await this.prisma.ambassadorProgram.update({
      where: { id },
      data: { closedAt: null },
    });
    await this.redis.delPattern("ambassador:*");
    return { status: "OPEN" };
  }

  async duplicate(id: string, userId: string, role: string) {
    const p = await this.getOwned(id, userId, role);
    const title = `${p.title} (Copy)`.slice(0, 80);
    const slug = await generateUniqueSlug(title, (s) =>
      this.prisma.ambassadorProgram.findUnique({ where: { slug: s } }),
    );
    const copy = await this.prisma.ambassadorProgram.create({
      data: {
        ownerId: p.ownerId,
        title,
        slug,
        description: p.description,
        requirements: p.requirements,
        category: p.category,
        rewards: p.rewards,
        rewardAmount: p.rewardAmount,
        rewardToken: p.rewardToken,
        coverImageKey: p.coverImageKey,
        formFields: p.formFields ?? [],
        maxParticipants: p.maxParticipants,
        perksAndBenefits: p.perksAndBenefits,
        requiredSkills: p.requiredSkills,
        regionTags: p.regionTags,
        requireApplicationLetter: p.requireApplicationLetter,
        icon: p.icon,
        ambassadorRole: p.ambassadorRole,
        languages: p.languages,
        compensationType: p.compensationType,
        perks: p.perks,
        tasks: p.tasks,
        skills: p.skills,
        applicationRequirements: p.applicationRequirements ?? undefined,
        customQuestions: p.customQuestions,
        scoringCriteria: p.scoringCriteria ?? undefined,
        enableDirectMessaging: p.enableDirectMessaging,
        autoRejectBelowScore: p.autoRejectBelowScore,
        requireInterviewRound: p.requireInterviewRound,
        allowReapplication: p.allowReapplication,
        notifyOnEveryApplication: p.notifyOnEveryApplication,
        showApplicantCount: p.showApplicantCount,
        status: PostStatus.DRAFT,
      },
    });
    await this.redis.delPattern("ambassador:*");
    return { id: copy.id, slug: copy.slug, title: copy.title, status: "DRAFT" };
  }

  async awardPoints(
    programId: string,
    applicationId: string,
    userId: string,
    role: string,
    dto: AwardPointsDto,
  ) {
    await this.getOwned(programId, userId, role);
    const app = await this.prisma.ambassadorApplication.findFirst({
      where: {
        id: applicationId,
        programId,
        status: { in: ACCEPTED },
        removedAt: null,
      },
    });
    if (!app)
      throw new BadRequestException("Ambassador not found in this program");

    const [, updated] = await this.prisma.$transaction([
      this.prisma.ambassadorPointEvent.create({
        data: {
          applicationId,
          programId,
          userId: app.applicantId,
          awardedById: userId,
          points: dto.points,
          reason: dto.reason,
        },
      }),
      this.prisma.ambassadorApplication.update({
        where: { id: applicationId },
        data: { points: { increment: dto.points } },
        select: { points: true },
      }),
    ]);
    return { points: updated.points, tier: this.tier(updated.points) };
  }

  async removeAmbassador(
    programId: string,
    applicationId: string,
    userId: string,
    role: string,
  ) {
    await this.getOwned(programId, userId, role);
    const { count } = await this.prisma.ambassadorApplication.updateMany({
      where: {
        id: applicationId,
        programId,
        status: { in: ACCEPTED },
        removedAt: null,
      },
      data: { removedAt: new Date() },
    });
    if (!count)
      throw new BadRequestException("Ambassador not found in this program");
    return { removed: true };
  }

  async scoreApplication(
    programId: string,
    applicationId: string,
    userId: string,
    role: string,
    dto: ScoreApplicationDto,
  ) {
    const program = await this.getOwned(programId, userId, role);
    const app = await this.prisma.ambassadorApplication.findFirst({
      where: { id: applicationId, programId, withdrawnAt: null },
    });
    if (!app)
      throw new BadRequestException("Application not found in this program");

    const weights = (program.scoringCriteria ?? {
      communityReach: 30,
      contentQuality: 25,
      motivationFit: 20,
      technicalKnowledge: 15,
      regionalCoverage: 15,
    }) as Record<string, number>;
    const total = Math.round(
      Object.keys(weights).reduce(
        (n, k) => n + (weights[k] * ((dto as any)[k] ?? 0)) / 100,
        0,
      ),
    );

    const rejectBelow = program.autoRejectBelowScore;
    const autoReject =
      !!rejectBelow && total < rejectBelow && PENDING.includes(app.status);

    const updated = await this.prisma.ambassadorApplication.update({
      where: { id: applicationId },
      data: {
        score: total,
        scoreBreakdown: { ...dto } as Prisma.InputJsonValue,
        ...(autoReject && { status: "rejected" }),
      },
      select: { id: true, status: true, score: true, applicantId: true },
    });

    if (autoReject) {
      this.notifications
        .notify(
          updated.applicantId,
          "APPLICATION_REJECTED",
          `Your application to "${program.title}" was not selected`,
          undefined,
          { programId, applicationId },
        )
        .catch(() => {});
    }
    return {
      score: updated.score,
      status: updated.status,
      autoRejected: autoReject,
    };
  }

  async message(
    programId: string,
    userId: string,
    role: string,
    dto: MessageAmbassadorsDto,
  ) {
    const program = await this.getOwned(programId, userId, role);
    if (!program.enableDirectMessaging) {
      throw new ForbiddenException(
        "Direct messaging is disabled for this program",
      );
    }

    const apps = await this.prisma.ambassadorApplication.findMany({
      where: {
        programId,
        withdrawnAt: null,
        ...(dto.applicationIds?.length && { id: { in: dto.applicationIds } }),
      },
      select: { id: true, applicantId: true, conversationId: true },
      take: 200,
    });
    if (!apps.length) throw new BadRequestException("No recipients found");

    let sent = 0;
    for (const a of apps) {
      let conversationId = a.conversationId;
      if (!conversationId) {
        const conv = await this.prisma.conversation.create({
          data: {
            participants: {
              createMany: {
                data: [{ userId: program.ownerId }, { userId: a.applicantId }],
              },
            },
          },
        });
        conversationId = conv.id;
        await this.prisma.ambassadorApplication.update({
          where: { id: a.id },
          data: { conversationId },
        });
      }
      await this.messaging.sendMessage(conversationId, userId, dto.message);
      sent++;
    }
    return { sent };
  }
}
