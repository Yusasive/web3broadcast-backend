import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MessagingService } from "../messaging/messaging.service";

@Injectable()
export class ProjectOwnerDashboardService {
  constructor(
    private prisma: PrismaService,
    private messaging: MessagingService,
  ) {}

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
        where: {
          ownerId: userId,
          status: "PUBLISHED",
          deletedAt: null,
          pausedAt: null,
        },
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
        where: {
          ownerId: userId,
          status: "PUBLISHED",
          deletedAt: null,
          pausedAt: null,
        },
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

    const extras = await this._loadExtras(userId);

    // ─── Recent Messages ──────────────────────────────────────────────────────
    const conversationIds = recentConversations.map((c) => c.conversationId);
    // Unread counts come from each person's read position, so group chats are included.
    const unreadByConversation = await this.messaging.unreadByConversation(
      userId,
      conversationIds,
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
      ...extras.recentComments.map((c) => ({
        id: c.id,
        type: "ARTICLE_COMMENT" as const,
        programTitle: c.article.title,
        programSlug: c.article.slug,
        programId: c.article.id,
        applicant: c.isAnonymous
          ? { id: null, name: "Anonymous", username: null, avatarKey: null }
          : this._formatApplicant(c.user),
        status: c.status.toLowerCase(),
        stage: null,
        occurredAt: c.createdAt,
      })),
      ...recentPosts
        .filter((a) => a.status === "PUBLISHED" && a.publishedAt)
        .map((a) => ({
          id: a.id,
          type: "ARTICLE_PUBLISHED" as const,
          programTitle: a.title,
          programSlug: a.slug,
          programId: a.id,
          applicant: null,
          status: "published",
          stage: null,
          occurredAt: a.publishedAt as Date,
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
        status: "OPEN" as const,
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
        status: "LIVE" as const,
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
        status: "OPEN" as const,
        deadline: p.applicationDeadline,
        publishedAt: p.publishedAt,
        applicationsCount: p._count.applications,
        participantsCount: null,
      })),
      ...recentPosts
        .filter((a) => a.status === "PUBLISHED" || a.status === "DRAFT")
        .map((a) => ({
          id: a.id,
          type: "ARTICLE" as const,
          title: a.title,
          slug: a.slug,
          meta: { articleType: a.type },
          status:
            a.status === "PUBLISHED" ? ("LIVE" as const) : ("DRAFT" as const),
          deadline: null,
          publishedAt: a.publishedAt ?? a.updatedAt,
          applicationsCount: null,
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
      ...recentAirdropParts.map((p) => ({
        id: p.id,
        type: "AIRDROP" as const,
        programTitle: p.airdrop.title,
        programId: p.airdrop.id,
        applicant: this._formatApplicant(p.user),
        status: "participated",
        stage: null,
        appliedAt: p.createdAt,
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime(),
      )
      .slice(0, 8);

    // ─── Program Progress ─────────────────────────────────────────────────────
    const programProgressFormatted = programProgress.map((p) => ({
      type: "AMBASSADOR" as const,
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

    programProgressFormatted.push(
      ...(activeAirdrops.map((a) => ({
        type: "AIRDROP" as const,
        id: a.id,
        title: a.title,
        slug: a.slug,
        maxParticipants: a.maxParticipants,
        openSpots: a.maxParticipants
          ? Math.max(0, a.maxParticipants - a._count.participants)
          : null,
        endDate: a.endDate,
        applicationsCount: a._count.participants,
        progressPct: a.maxParticipants
          ? Math.min(
              100,
              Math.round((a._count.participants / a.maxParticipants) * 100),
            )
          : null,
      })) as any[]),
      ...(activeJobs.map((j) => ({
        type: "JOB" as const,
        id: j.id,
        title: j.title,
        slug: j.slug,
        maxParticipants: null,
        openSpots: null,
        endDate: j.deadline,
        applicationsCount: j._count.applications,
        progressPct: null,
      })) as any[]),
    );

    return {
      verification: extras.verification,
      alerts: extras.alerts,
      project: extras.project,
      kpiTrends: extras.kpiTrends,
      totals: {
        totalApplicants:
          airdropParticipants + ambassadorApplicants + jobApplications,
        activeListings: extras.activeListingsCount,
        unreadMessages: extras.unreadMessages,
      },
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

  private async _loadExtras(userId: string) {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [
      verification,
      airdropsThisWeek,
      ambassadorNew,
      jobsPendingReview,
      liveJobs,
      livePrograms,
      liveAirdropsCount,
      unreadMessages,
      recentComments,
      newAirdrops,
      project,
    ] = await Promise.all([
      this.getVerificationStatus(userId),
      this.prisma.airdropParticipant.count({
        where: {
          airdrop: { ownerId: userId, deletedAt: null },
          createdAt: { gte: weekAgo },
        },
      }),
      this.prisma.ambassadorApplication.count({
        where: {
          program: { ownerId: userId, deletedAt: null },
          withdrawnAt: null,
          createdAt: { gte: weekAgo },
        },
      }),
      this.prisma.jobApplication.count({
        where: {
          job: { ownerId: userId, deletedAt: null },
          withdrawnAt: null,
          status: "pending",
          currentStage: "APPLIED",
        },
      }),
      this.prisma.jobPost.count({
        where: {
          ownerId: userId,
          status: "PUBLISHED",
          deletedAt: null,
          pausedAt: null,
        },
      }),
      this.prisma.ambassadorProgram.count({
        where: { ownerId: userId, status: "PUBLISHED", deletedAt: null },
      }),
      this.prisma.airdrop.count({
        where: {
          ownerId: userId,
          status: "PUBLISHED",
          deletedAt: null,
          pausedAt: null,
        },
      }),
      this.messaging
        .unreadByConversation(userId)
        .then((m) => [...m.values()].reduce((n, v) => n + v, 0)),
      this.prisma.articleComment.findMany({
        where: {
          deletedAt: null,
          userId: { not: userId },
          article: { authorId: userId, deletedAt: null },
        },
        include: {
          article: { select: { id: true, title: true, slug: true } },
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
      // Airdrops that went live recently (drives the "airdrop is live" banner)
      this.prisma.airdrop.findMany({
        where: {
          ownerId: userId,
          status: "PUBLISHED",
          deletedAt: null,
          publishedAt: { gte: weekAgo },
        },
        select: {
          id: true,
          title: true,
          slug: true,
          publishedAt: true,
          _count: { select: { participants: true } },
        },
        orderBy: { publishedAt: "desc" },
        take: 3,
      }),
      this.prisma.project.findFirst({
        where: { ownerId: userId },
        select: { id: true, name: true, slug: true, logoKey: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    return {
      verification,
      project,
      unreadMessages,
      recentComments,
      activeListingsCount: liveJobs + livePrograms + liveAirdropsCount,
      kpiTrends: {
        airdropParticipantsThisWeek: airdropsThisWeek,
        ambassadorApplicantsNew: ambassadorNew,
        jobApplicantsPendingReview: jobsPendingReview,
      },
      alerts: newAirdrops.map((a) => ({
        type: "AIRDROP_LIVE" as const,
        id: a.id,
        title: `Your airdrop "${a.title}" is live!`,
        message: `${a._count.participants} participants have registered so far. Review applicants or manage settings anytime.`,
        link: `/airdrops/${a.slug}`,
        occurredAt: a.publishedAt,
      })),
    };
  }

  // ─── Verification ────────────────────────────────────────────────────────

  async getVerificationStatus(userId: string) {
    const [user, latest] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { isVerified: true },
      }),
      this.prisma.verificationRequest.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    if (user?.isVerified) {
      return { status: "VERIFIED", appliedAt: null, reviewedAt: null };
    }
    if (!latest) {
      return { status: "NOT_APPLIED", appliedAt: null, reviewedAt: null };
    }
    return {
      status: latest.status,
      appliedAt: latest.createdAt,
      reviewedAt: latest.reviewedAt,
      rejectReason: latest.rejectReason,
    };
  }

  async applyForVerification(userId: string, note?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isVerified: true },
    });
    if (user?.isVerified) {
      throw new BadRequestException("You are already verified");
    }
    const pending = await this.prisma.verificationRequest.findFirst({
      where: { userId, status: "PENDING" },
    });
    if (pending) {
      throw new BadRequestException(
        "You already have a verification request pending review",
      );
    }
    return this.prisma.verificationRequest.create({
      data: { userId, note: note ?? null },
    });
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
