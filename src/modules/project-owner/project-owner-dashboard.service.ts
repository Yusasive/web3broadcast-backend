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
      recentConversations,
      recentPosts,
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
      // Recent conversations (for messages widget)
      this.prisma.conversationParticipant.findMany({
        where: { userId },
        include: {
          conversation: {
            include: {
              participants: {
                where: { userId: { not: userId } },
                include: { user: { select: { id: true, profile: true } } },
              },
              messages: { orderBy: { createdAt: "desc" }, take: 1 },
            },
          },
        },
        orderBy: { conversation: { updatedAt: "desc" } },
        take: 5,
      }),
      // Recent posts (created or published) for posts & publish widget
      this.prisma.article.findMany({
        where: { authorId: userId, deletedAt: null },
        select: {
          id: true,
          title: true,
          slug: true,
          type: true,
          status: true,
          coverImageKey: true,
          publishedAt: true,
          scheduledAt: true,
          createdAt: true,
          updatedAt: true,
          viewCount: true,
          likesCount: true,
          _count: { select: { comments: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
    ]);

    // ─── Recent Messages ──────────────────────────────────────────────────────
    const conversationIds = recentConversations.map((c) => c.conversationId);
    const unreadCounts = conversationIds.length
      ? await this.prisma.message.groupBy({
          by: ["conversationId"],
          where: {
            conversationId: { in: conversationIds },
            senderId: { not: userId },
            isRead: false,
          },
          _count: { _all: true },
        })
      : [];
    const unreadByConversation = new Map(
      unreadCounts.map((u) => [u.conversationId, u._count._all]),
    );

    const recentMessages = recentConversations.map((c) => {
      const other = c.conversation.participants[0]?.user;
      const lastMessage = c.conversation.messages[0] ?? null;
      return {
        conversationId: c.conversationId,
        participant: other ? this._formatApplicant(other) : null,
        lastMessage: lastMessage
          ? {
              id: lastMessage.id,
              body: lastMessage.body,
              senderId: lastMessage.senderId,
              isRead: lastMessage.isRead,
              createdAt: lastMessage.createdAt,
            }
          : null,
        unreadCount: unreadByConversation.get(c.conversationId) ?? 0,
        updatedAt: c.conversation.updatedAt,
      };
    });

    // ─── Recent Posts & Publish ───────────────────────────────────────────────
    const recentPostsFormatted = recentPosts.map((a) => ({
      id: a.id,
      title: a.title,
      slug: a.slug,
      type: a.type,
      status: a.status,
      coverImageKey: a.coverImageKey,
      publishedAt: a.publishedAt,
      scheduledAt: a.scheduledAt,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      viewCount: a.viewCount,
      likesCount: a.likesCount,
      commentsCount: a._count.comments,
    }));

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
      recentMessages,
      recentPosts: recentPostsFormatted,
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
