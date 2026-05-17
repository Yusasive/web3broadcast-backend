import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class ProjectOwnerDashboardService {
  constructor(private prisma: PrismaService) {}

  async getOverview(userId: string) {
    const now = new Date();
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const [
      articlesThisMonth,
      articlesLastMonth,
      publishedArticles,
      airdropParticipants,
      ambassadorApplicants,
      jobApplications,
      recentJobApps,
      recentAmbassadorApps,
      recentAirdropParts,
      activeJobs,
      activeAirdrops,
      activeAmbassadorPrograms,
      programProgress,
    ] = await Promise.all([
      this.prisma.article.count({
        where: {
          authorId: userId,
          deletedAt: null,
          createdAt: { gte: startOfThisMonth },
        },
      }),
      this.prisma.article.count({
        where: {
          authorId: userId,
          deletedAt: null,
          createdAt: { gte: startOfLastMonth, lt: startOfThisMonth },
        },
      }),
      this.prisma.article.count({
        where: { authorId: userId, status: "PUBLISHED", deletedAt: null },
      }),
      this.prisma.airdropParticipant.count({
        where: { airdrop: { ownerId: userId, deletedAt: null } },
      }),
      this.prisma.ambassadorApplication.count({
        where: {
          program: { ownerId: userId, deletedAt: null },
          withdrawnAt: null,
        },
      }),
      this.prisma.jobApplication.count({
        where: {
          job: { ownerId: userId, deletedAt: null },
          withdrawnAt: null,
        },
      }),
      // Recent job applications (activity + last applicants)
      this.prisma.jobApplication.findMany({
        where: { job: { ownerId: userId, deletedAt: null } },
        include: {
          job: { select: { id: true, title: true, slug: true } },
          applicant: {
            select: {
              id: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  username: true,
                  avatarKey: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      // Recent ambassador applications (activity + last applicants)
      this.prisma.ambassadorApplication.findMany({
        where: { program: { ownerId: userId, deletedAt: null } },
        include: {
          program: { select: { id: true, title: true, slug: true } },
          applicant: {
            select: {
              id: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  username: true,
                  avatarKey: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      // Recent airdrop participants (for activity feed)
      this.prisma.airdropParticipant.findMany({
        where: { airdrop: { ownerId: userId, deletedAt: null } },
        include: {
          airdrop: {
            select: { id: true, title: true, slug: true, type: true },
          },
          user: {
            select: {
              id: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  username: true,
                  avatarKey: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      // Active job listings
      this.prisma.jobPost.findMany({
        where: { ownerId: userId, status: "PUBLISHED", deletedAt: null },
        select: {
          id: true,
          title: true,
          slug: true,
          company: true,
          jobType: true,
          locationType: true,
          deadline: true,
          publishedAt: true,
          _count: { select: { applications: true } },
        },
        orderBy: { publishedAt: "desc" },
        take: 5,
      }),
      // Active airdrops
      this.prisma.airdrop.findMany({
        where: { ownerId: userId, status: "PUBLISHED", deletedAt: null },
        select: {
          id: true,
          title: true,
          slug: true,
          type: true,
          startDate: true,
          endDate: true,
          maxParticipants: true,
          publishedAt: true,
          _count: { select: { participants: true } },
        },
        orderBy: { publishedAt: "desc" },
        take: 5,
      }),
      // Active ambassador programs
      this.prisma.ambassadorProgram.findMany({
        where: { ownerId: userId, status: "PUBLISHED", deletedAt: null },
        select: {
          id: true,
          title: true,
          slug: true,
          startDate: true,
          endDate: true,
          maxParticipants: true,
          openSpots: true,
          applicationDeadline: true,
          publishedAt: true,
          _count: { select: { applications: true } },
        },
        orderBy: { publishedAt: "desc" },
        take: 5,
      }),
      // Ambassador program progress (published programs)
      this.prisma.ambassadorProgram.findMany({
        where: { ownerId: userId, status: "PUBLISHED", deletedAt: null },
        select: {
          id: true,
          title: true,
          slug: true,
          maxParticipants: true,
          openSpots: true,
          endDate: true,
          _count: { select: { applications: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

    // ─── Recent Activity ──────────────────────────────────────────────────────
    const recentActivity = [
      ...recentJobApps.map((a) => ({
        id: a.id,
        type: "JOB_APPLICATION" as const,
        programTitle: a.job.title,
        programSlug: a.job.slug,
        programId: a.job.id,
        applicant: this._formatApplicant(a.applicant),
        status: a.withdrawnAt ? "withdrawn" : a.status,
        stage: a.currentStage,
        occurredAt: a.createdAt,
      })),
      ...recentAmbassadorApps.map((a) => ({
        id: a.id,
        type: "AMBASSADOR_APPLICATION" as const,
        programTitle: a.program.title,
        programSlug: a.program.slug,
        programId: a.program.id,
        applicant: this._formatApplicant(a.applicant),
        status: a.withdrawnAt ? "withdrawn" : a.status,
        stage: null,
        occurredAt: a.createdAt,
      })),
      ...recentAirdropParts.map((p) => ({
        id: p.id,
        type: "AIRDROP_PARTICIPATION" as const,
        programTitle: p.airdrop.title,
        programSlug: p.airdrop.slug,
        programId: p.airdrop.id,
        applicant: this._formatApplicant(p.user),
        status: "participated",
        stage: null,
        occurredAt: p.createdAt,
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
      )
      .slice(0, 10);

    // ─── Active Listings ──────────────────────────────────────────────────────
    const activeListings = [
      ...activeJobs.map((j) => ({
        id: j.id,
        type: "JOB" as const,
        title: j.title,
        slug: j.slug,
        meta: {
          company: j.company,
          jobType: j.jobType,
          locationType: j.locationType,
        },
        deadline: j.deadline,
        publishedAt: j.publishedAt,
        applicationsCount: j._count.applications,
        participantsCount: null,
      })),
      ...activeAirdrops.map((a) => ({
        id: a.id,
        type: a.type,
        title: a.title,
        slug: a.slug,
        meta: {
          startDate: a.startDate,
          endDate: a.endDate,
          maxParticipants: a.maxParticipants,
        },
        deadline: a.endDate,
        publishedAt: a.publishedAt,
        applicationsCount: null,
        participantsCount: a._count.participants,
      })),
      ...activeAmbassadorPrograms.map((p) => ({
        id: p.id,
        type: "AMBASSADOR" as const,
        title: p.title,
        slug: p.slug,
        meta: {
          startDate: p.startDate,
          endDate: p.endDate,
          maxParticipants: p.maxParticipants,
          openSpots: p.openSpots,
        },
        deadline: p.applicationDeadline,
        publishedAt: p.publishedAt,
        applicationsCount: p._count.applications,
        participantsCount: null,
      })),
    ].sort(
      (a, b) =>
        new Date(b.publishedAt ?? 0).getTime() -
        new Date(a.publishedAt ?? 0).getTime(),
    );

    // ─── Last Applicants ──────────────────────────────────────────────────────
    const lastApplicants = [
      ...recentJobApps.map((a) => ({
        id: a.id,
        type: "JOB" as const,
        programTitle: a.job.title,
        programId: a.job.id,
        applicant: this._formatApplicant(a.applicant),
        status: a.withdrawnAt ? "withdrawn" : a.status,
        stage: a.currentStage,
        appliedAt: a.createdAt,
      })),
      ...recentAmbassadorApps.map((a) => ({
        id: a.id,
        type: "AMBASSADOR" as const,
        programTitle: a.program.title,
        programId: a.program.id,
        applicant: this._formatApplicant(a.applicant),
        status: a.withdrawnAt ? "withdrawn" : a.status,
        stage: null,
        appliedAt: a.createdAt,
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime(),
      )
      .slice(0, 8);

    // ─── Program Progress ─────────────────────────────────────────────────────
    const programProgressFormatted = programProgress.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      maxParticipants: p.maxParticipants,
      openSpots: p.openSpots,
      endDate: p.endDate,
      applicationsCount: p._count.applications,
      progressPct: p.maxParticipants
        ? Math.min(
            100,
            Math.round((p._count.applications / p.maxParticipants) * 100),
          )
        : null,
    }));

    return {
      kpis: {
        articles: {
          thisMonth: articlesThisMonth,
          lastMonth: articlesLastMonth,
          published: publishedArticles,
        },
        airdropParticipants,
        ambassadorApplicants,
        jobApplications,
      },
      recentActivity,
      activeListings,
      lastApplicants,
      programProgress: programProgressFormatted,
    };
  }

  private _formatApplicant(user: {
    id: string;
    profile?: {
      firstName?: string | null;
      lastName?: string | null;
      username?: string | null;
      avatarKey?: string | null;
    } | null;
  }) {
    const p = user.profile;
    const name =
      `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
      p?.username ||
      null;
    return {
      id: user.id,
      name,
      username: p?.username ?? null,
      avatarKey: p?.avatarKey ?? null,
    };
  }
}
