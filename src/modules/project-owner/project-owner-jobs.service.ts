import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { ApplicationStage, JobPost, PostStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { MessagingService } from "../messaging/messaging.service";
import {
  assertOwner,
  generateUniqueSlug,
  requireActive,
} from "../../common/utils";
import {
  JobListingPeopleQueryDto,
  MessageJobApplicantsDto,
  MyJobListingsQueryDto,
} from "./dto/project-owner-jobs.dto";

export type JobDisplayStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "OPEN"
  | "PAUSED"
  | "CLOSED";

const DAY = 86_400_000;

const STAGE_LABEL: Record<ApplicationStage, string> = {
  APPLIED: "New",
  SCREENING: "In Review",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  DECISION: "Decision",
  REJECTED: "Rejected",
};

type JobCounts = {
  total: number;
  newCount: number;
  newThisWeek: number;
  stages: Record<ApplicationStage, number>;
};

@Injectable()
export class ProjectOwnerJobsService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private messaging: MessagingService,
  ) {}

  // ─── helpers ──────────────────────────────────────────────────────────────

  private emptyCounts(): JobCounts {
    return {
      total: 0,
      newCount: 0,
      newThisWeek: 0,
      stages: {
        APPLIED: 0,
        SCREENING: 0,
        INTERVIEW: 0,
        OFFER: 0,
        DECISION: 0,
        REJECTED: 0,
      },
    };
  }

  private async countsByJob(jobIds: string[]) {
    const map = new Map<string, JobCounts>();
    for (const id of jobIds) map.set(id, this.emptyCounts());
    if (!jobIds.length) return map;

    const weekAgo = new Date(Date.now() - 7 * DAY);
    const [byStage, recent] = await Promise.all([
      this.prisma.jobApplication.groupBy({
        by: ["jobId", "currentStage"],
        where: { jobId: { in: jobIds }, withdrawnAt: null },
        _count: { _all: true },
      }),
      this.prisma.jobApplication.groupBy({
        by: ["jobId"],
        where: {
          jobId: { in: jobIds },
          withdrawnAt: null,
          createdAt: { gte: weekAgo },
        },
        _count: { _all: true },
      }),
    ]);
    for (const r of byStage) {
      const c = map.get(r.jobId)!;
      c.total += r._count._all;
      c.stages[r.currentStage] += r._count._all;
    }
    for (const r of recent) map.get(r.jobId)!.newThisWeek = r._count._all;
    for (const c of map.values()) c.newCount = c.stages.APPLIED;
    return map;
  }

  private displayStatus(j: JobPost, applicants: number): JobDisplayStatus {
    if (
      j.status === PostStatus.DRAFT ||
      j.status === PostStatus.PENDING_REVIEW
    ) {
      return "DRAFT";
    }
    if (j.status === PostStatus.SCHEDULED) return "SCHEDULED";
    if (j.pausedAt) return "PAUSED";
    if (j.deadline && j.deadline < new Date()) return "CLOSED";
    if (
      j.autoCloseWhenFull &&
      j.applicationLimit &&
      applicants >= j.applicationLimit
    ) {
      return "CLOSED";
    }
    return "OPEN";
  }

  private daysLeft(deadline: Date | null): number | null {
    if (!deadline) return null;
    return Math.max(0, Math.ceil((deadline.getTime() - Date.now()) / DAY));
  }

  /** Share of the listing window that has elapsed (for the "closing in" bar). */
  private closingProgress(j: JobPost): number | null {
    if (!j.deadline) return null;
    const start = (j.publishedAt ?? j.createdAt).getTime();
    const end = j.deadline.getTime();
    if (end <= start) return 100;
    return Math.min(
      100,
      Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)),
    );
  }

  private skillsOf(j: JobPost): string[] {
    return j.skills.length
      ? j.skills
      : (j.requiredSkills ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
  }

  private salaryText(j: JobPost): string | null {
    if (j.salaryRange) return j.salaryRange;
    if (j.salaryMin == null && j.salaryMax == null) return null;
    const short = (v: unknown) => {
      const n = Number(v);
      return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
    };
    const cur =
      j.salaryCurrency === "USD" || !j.salaryCurrency
        ? "$"
        : `${j.salaryCurrency} `;
    return `${cur}${short(j.salaryMin)} – ${cur}${short(j.salaryMax)}`;
  }

  private card(j: JobPost & { owner?: any }, c: JobCounts) {
    const pr = j.owner?.profile;
    return {
      id: j.id,
      slug: j.slug,
      title: j.title,
      company: j.company,
      status: this.displayStatus(j, c.total),
      icon: j.icon,
      isFeatured: j.isFeatured,
      department: j.department,
      jobType: j.jobType,
      workMode: j.locationType,
      level: j.jobLevels,
      location: j.location ?? j.candidateLocation,
      description: j.description,
      skills: this.skillsOf(j),
      salaryMin: j.salaryMin?.toString() ?? null,
      salaryMax: j.salaryMax?.toString() ?? null,
      salaryCurrency: j.salaryCurrency,
      salaryPeriod: j.salaryPeriod,
      salaryText: this.salaryText(j),
      applicantsCount: c.total,
      newCount: c.newCount,
      newThisWeek: c.newThisWeek,
      deadline: j.deadline,
      daysLeft: this.daysLeft(j.deadline),
      closingProgress: this.closingProgress(j),
      postedAt: j.publishedAt ?? j.createdAt,
      postedBy: pr
        ? pr.displayName ||
          `${pr.firstName ?? ""} ${pr.lastName ?? ""}`.trim() ||
          pr.username
        : null,
      postedByAvatarKey: pr?.avatarKey ?? null,
    };
  }

  private async getOwned(id: string, userId: string, role: string) {
    const job = requireActive(
      await this.prisma.jobPost.findUnique({
        where: { id },
        include: {
          owner: {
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
      }),
      "Job",
    );
    assertOwner(job.ownerId, userId, role);
    return job;
  }

  // ─── Job Listings page ────────────────────────────────────────────────────

  async list(userId: string, query: MyJobListingsQueryDto) {
    const { search, status, sort = "newest", page = 1, limit = 12 } = query;

    // An owner has a bounded number of listings; status depends on deadline,
    // pause state and applicant limits, so it is computed in memory.
    const jobs = await this.prisma.jobPost.findMany({
      where: { ownerId: userId, deletedAt: null },
      include: {
        owner: {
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
    });
    const counts = await this.countsByJob(jobs.map((j) => j.id));
    const rows = jobs.map((j) => {
      const c = counts.get(j.id)!;
      return { j, c, status: this.displayStatus(j, c.total) };
    });

    const tab = { all: rows.length, open: 0, paused: 0, closed: 0, draft: 0 };
    for (const r of rows) {
      const key =
        r.status === "SCHEDULED"
          ? "draft"
          : (r.status.toLowerCase() as keyof typeof tab);
      tab[key]++;
    }

    const stats = {
      totalJobs: rows.length,
      open: tab.open,
      applicants: rows.reduce((n, r) => n + r.c.total, 0),
      inInterview: rows.reduce((n, r) => n + r.c.stages.INTERVIEW, 0),
    };

    let filtered = rows;
    if (status && status !== "all") {
      filtered = filtered.filter((r) =>
        status === "draft"
          ? r.status === "DRAFT" || r.status === "SCHEDULED"
          : r.status === status.toUpperCase(),
      );
    }
    if (search?.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        ({ j }) =>
          j.title.toLowerCase().includes(q) ||
          (j.department ?? "").toLowerCase().includes(q) ||
          (j.location ?? "").toLowerCase().includes(q) ||
          this.skillsOf(j).some((s) => s.toLowerCase().includes(q)),
      );
    }
    const sorters: Record<string, (a: any, b: any) => number> = {
      newest: (a, b) => b.j.createdAt - a.j.createdAt,
      applicants: (a, b) => b.c.total - a.c.total,
      salary: (a, b) => Number(b.j.salaryMax ?? 0) - Number(a.j.salaryMax ?? 0),
      title: (a, b) => a.j.title.localeCompare(b.j.title),
    };
    filtered = [...filtered].sort(sorters[sort] ?? sorters.newest);

    const total = filtered.length;
    return {
      stats,
      counts: tab,
      data: filtered
        .slice((page - 1) * limit, page * limit)
        .map(({ j, c }) => this.card(j, c)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Details drawer ───────────────────────────────────────────────────────

  async details(id: string, userId: string, role: string) {
    const j = await this.getOwned(id, userId, role);
    const c = (await this.countsByJob([id])).get(id)!;
    return {
      ...this.card(j, c),
      overview: {
        applicants: c.total,
        newThisWeek: c.newThisWeek,
        daysLeft: this.daysLeft(j.deadline),
        status: this.displayStatus(j, c.total),
        type: j.jobType,
        workMode: j.locationType,
        salary: this.salaryText(j),
        location: j.location ?? j.candidateLocation,
        postedAt: j.publishedAt ?? j.createdAt,
        description: j.description,
        skills: this.skillsOf(j),
        preferredSkills: j.preferredSkills,
      },
      setup: {
        aboutCompany: j.aboutCompany,
        requirements: j.requirements,
        candidateRegion: j.candidateLocation,
        applicationRequirements: j.applicationRequirements,
        benefits: j.benefitsList.length
          ? j.benefitsList
          : (j.benefits ?? "").split("\n").filter(Boolean),
        timezone: j.timezone,
        acceptInternalMessages: j.acceptInternalMessages,
        showApplicantCount: j.showApplicantCount,
        showSalary: j.showSalary,
        notifyOnEveryApplication: j.notifyOnEveryApplication,
        autoCloseWhenFull: j.autoCloseWhenFull,
        applicationLimit: j.applicationLimit,
        featuredRequested: j.featuredRequested,
        pausedAt: j.pausedAt,
      },
    };
  }

  /** Pipeline tab: funnel counts plus applicants grouped by stage. */
  async pipeline(id: string, userId: string, role: string) {
    await this.getOwned(id, userId, role);
    const c = (await this.countsByJob([id])).get(id)!;
    const apps = await this.prisma.jobApplication.findMany({
      where: { jobId: id, withdrawnAt: null },
      include: this.applicantInclude,
      orderBy: { createdAt: "desc" },
      take: 500,
    });

    const group = (stages: ApplicationStage[]) =>
      apps
        .filter((a) => stages.includes(a.currentStage))
        .map((a) => this.person(a));

    return {
      total: c.total,
      funnel: {
        new: c.stages.APPLIED,
        inReview: c.stages.SCREENING,
        interview: c.stages.INTERVIEW,
        offer: c.stages.OFFER + c.stages.DECISION,
        rejected: c.stages.REJECTED,
      },
      stages: {
        new: group(["APPLIED"]),
        inReview: group(["SCREENING"]),
        interview: group(["INTERVIEW"]),
        offer: group(["OFFER", "DECISION"]),
        rejected: group(["REJECTED"]),
      },
    };
  }

  private applicantInclude = {
    applicant: {
      select: {
        id: true,
        email: true,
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
    job: { select: { title: true } },
  } as const;

  private person(a: any) {
    const pr = a.applicant?.profile;
    return {
      applicationId: a.id,
      applicantId: a.applicant?.id,
      name:
        pr?.displayName ||
        `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
        pr?.username ||
        null,
      username: pr?.username ?? null,
      email: a.applicant?.email ?? null,
      roleApplied: a.job?.title ?? null,
      avatarKey: pr?.avatarKey ?? null,
      stage: a.currentStage,
      stageLabel: STAGE_LABEL[a.currentStage as ApplicationStage],
      matchScore: a.matchScore,
      appliedAt: a.createdAt,
    };
  }

  /** Applicants tab and the Message dialog's picker. */
  async applicants(
    id: string,
    userId: string,
    role: string,
    q: JobListingPeopleQueryDto,
  ) {
    await this.getOwned(id, userId, role);
    const { page = 1, limit = 50, search, stage } = q;
    const where: any = {
      jobId: id,
      withdrawnAt: null,
      ...(stage && { currentStage: stage }),
    };
    if (search?.trim()) {
      const s = search.trim();
      where.applicant = {
        profile: {
          OR: [
            { firstName: { contains: s, mode: "insensitive" } },
            { lastName: { contains: s, mode: "insensitive" } },
            { username: { contains: s, mode: "insensitive" } },
            { displayName: { contains: s, mode: "insensitive" } },
          ],
        },
      };
    }
    const [items, total, newCount] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where,
        include: this.applicantInclude,
        orderBy: { createdAt: "asc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.jobApplication.count({ where }),
      this.prisma.jobApplication.count({
        where: { jobId: id, withdrawnAt: null, currentStage: "APPLIED" },
      }),
    ]);
    return {
      newCount,
      data: items.map((a) => this.person(a)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Actions ──────────────────────────────────────────────────────────────

  async pause(id: string, userId: string, role: string) {
    const j = await this.getOwned(id, userId, role);
    if (j.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException("Only live listings can be paused");
    }
    if (j.pausedAt) throw new BadRequestException("Listing is already paused");
    await this.prisma.jobPost.update({
      where: { id },
      data: { pausedAt: new Date() },
    });
    await this.redis.delPattern("jobs:*");
    return { status: "PAUSED" };
  }

  async resume(id: string, userId: string, role: string) {
    const j = await this.getOwned(id, userId, role);
    if (!j.pausedAt) throw new BadRequestException("Listing is not paused");
    await this.prisma.jobPost.update({
      where: { id },
      data: { pausedAt: null },
    });
    await this.redis.delPattern("jobs:*");
    return { status: "OPEN" };
  }

  async duplicate(id: string, userId: string, role: string) {
    const j = await this.getOwned(id, userId, role);
    const title = `${j.title} (Copy)`.slice(0, 80);
    const slug = await generateUniqueSlug(title, (s) =>
      this.prisma.jobPost.findUnique({ where: { slug: s } }),
    );
    const copy = await this.prisma.jobPost.create({
      data: {
        ownerId: j.ownerId,
        title,
        slug,
        company: j.company,
        description: j.description,
        requirements: j.requirements,
        responsibilities: j.responsibilities,
        benefits: j.benefits,
        categoryId: j.categoryId,
        jobType: j.jobType,
        locationType: j.locationType,
        location: j.location,
        salaryMin: j.salaryMin,
        salaryMax: j.salaryMax,
        salaryCurrency: j.salaryCurrency,
        applicationUrl: j.applicationUrl,
        department: j.department,
        jobLevels: j.jobLevels,
        candidateLocation: j.candidateLocation,
        requiredSkills: j.requiredSkills,
        salaryRange: j.salaryRange,
        acceptInternalMessages: j.acceptInternalMessages,
        icon: j.icon,
        aboutCompany: j.aboutCompany,
        salaryPeriod: j.salaryPeriod,
        skills: j.skills,
        preferredSkills: j.preferredSkills,
        applicationRequirements: j.applicationRequirements ?? undefined,
        benefitsList: j.benefitsList,
        timezone: j.timezone,
        showApplicantCount: j.showApplicantCount,
        showSalary: j.showSalary,
        notifyOnEveryApplication: j.notifyOnEveryApplication,
        autoCloseWhenFull: j.autoCloseWhenFull,
        applicationLimit: j.applicationLimit,
        status: PostStatus.DRAFT,
      },
    });
    await this.redis.delPattern("jobs:*");
    return { id: copy.id, slug: copy.slug, title: copy.title, status: "DRAFT" };
  }

  async message(
    id: string,
    userId: string,
    role: string,
    dto: MessageJobApplicantsDto,
  ) {
    const job = await this.getOwned(id, userId, role);
    if (!job.acceptInternalMessages) {
      throw new ForbiddenException(
        "Direct messaging is disabled for this listing",
      );
    }
    const apps = await this.prisma.jobApplication.findMany({
      where: {
        jobId: id,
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
                data: [{ userId: job.ownerId }, { userId: a.applicantId }],
              },
            },
          },
        });
        conversationId = conv.id;
        await this.prisma.jobApplication.update({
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
