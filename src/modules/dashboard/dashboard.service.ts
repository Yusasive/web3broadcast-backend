import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MessagingService } from "../messaging/messaging.service";

const STAGE_ORDER = ["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "DECISION"];

@Injectable()
export class DashboardService {
  constructor(
    private prisma: PrismaService,
    private messaging: MessagingService,
  ) {}

  async getOverview(userId: string) {
    const now = new Date();

    const [
      jobApplicationCount,
      ambassadorApplicationCount,
      savedItemCount,
      unreadMessages,
      upcomingEvents,
      recentActivity,
      recentMessages,
      recentSavedItems,
      recommendations,
    ] = await Promise.all([
      this.prisma.jobApplication.count({
        where: { applicantId: userId, withdrawnAt: null },
      }),
      this.prisma.ambassadorApplication.count({
        where: { applicantId: userId, withdrawnAt: null },
      }),
      this.prisma.savedItem.count({ where: { userId } }),
      this.messaging
        .unreadByConversation(userId)
        .then((m) => [...m.values()].reduce((n, v) => n + v, 0)),
      this.prisma.eventRegistration.count({
        where: {
          userId,
          article: { eventDate: { gt: now }, deletedAt: null },
        },
      }),
      this._buildActivityFeed(userId, { limit: 10 }),
      this.prisma.conversationParticipant.findMany({
        where: { userId },
        include: {
          conversation: {
            include: {
              participants: {
                include: { user: { include: { profile: true } } },
              },
              messages: { orderBy: { createdAt: "desc" }, take: 1 },
            },
          },
        },
        orderBy: { conversation: { updatedAt: "desc" } },
        take: 5,
      }),
      this.prisma.savedItem.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      this._getRecommendations(userId),
    ]);

    return {
      kpis: {
        applications: jobApplicationCount + ambassadorApplicationCount,
        savedItems: savedItemCount,
        unreadMessages,
        upcomingEvents,
      },
      recentActivity,
      recommendations,
      messages: recentMessages.map((p: any) => ({
        conversationId: p.conversationId,
        participants: p.conversation.participants
          .filter((part: any) => part.userId !== userId)
          .map((part: any) => ({
            id: part.user.id,
            displayName: part.user.profile?.displayName,
            avatarKey: part.user.profile?.avatarKey,
          })),
        lastMessage: p.conversation.messages[0] ?? null,
        updatedAt: p.conversation.updatedAt,
      })),
      savedItems: await this._hydrateSavedItems(recentSavedItems),
    };
  }

  async getActivities(userId: string, filter?: string, page = 1, limit = 20) {
    return this._buildActivityFeed(userId, { filter, page, limit });
  }

  // ─── Private helpers ────────────────────────────────────────────────────────

  private async _buildActivityFeed(
    userId: string,
    opts: { filter?: string; page?: number; limit?: number },
  ) {
    const { filter, page = 1, limit = 20 } = opts;
    const skip = (page - 1) * limit;
    const activities: any[] = [];

    const includeAll = !filter || filter === "all";

    if (includeAll || filter === "applications") {
      const [jobApps, ambassadorApps] = await Promise.all([
        this.prisma.jobApplication.findMany({
          where: { applicantId: userId },
          include: {
            job: {
              select: {
                id: true,
                title: true,
                company: true,
                slug: true,
                status: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        this.prisma.ambassadorApplication.findMany({
          where: { applicantId: userId },
          include: {
            program: {
              select: {
                id: true,
                title: true,
                slug: true,
                status: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      jobApps.forEach((a) =>
        activities.push({
          id: a.id,
          type: "JOB_APPLICATION",
          title: `Applied for ${a.job.title}`,
          subtitle: a.job.company,
          status: a.withdrawnAt ? "WITHDRAWN" : a.status,
          stage: a.currentStage,
          refId: a.jobId,
          refSlug: a.job.slug,
          createdAt: a.createdAt,
        }),
      );

      ambassadorApps.forEach((a) =>
        activities.push({
          id: a.id,
          type: "AMBASSADOR_APPLICATION",
          title: `Applied for ${a.program.title}`,
          subtitle: "Ambassador Program",
          status: a.withdrawnAt ? "WITHDRAWN" : a.status,
          refId: a.programId,
          refSlug: a.program.slug,
          createdAt: a.createdAt,
        }),
      );
    }

    if (includeAll || filter === "participations") {
      const participations = await this.prisma.airdropParticipant.findMany({
        where: { userId },
        include: {
          airdrop: {
            select: {
              id: true,
              title: true,
              slug: true,
              type: true,
              endDate: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      participations.forEach((p) =>
        activities.push({
          id: p.id,
          type: "AIRDROP_PARTICIPATION",
          title: `Joined ${p.airdrop.title}`,
          subtitle: p.airdrop.type,
          status: "ACTIVE",
          refId: p.airdropId,
          refSlug: p.airdrop.slug,
          endDate: p.airdrop.endDate,
          createdAt: p.createdAt,
        }),
      );

      const eventRegistrations = await this.prisma.eventRegistration.findMany({
        where: { userId },
        include: {
          article: {
            select: { id: true, title: true, slug: true, eventDate: true },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      eventRegistrations.forEach((r) =>
        activities.push({
          id: r.id,
          type: "EVENT_REGISTRATION",
          title: `Registered for ${r.article.title}`,
          subtitle: "Event",
          status: "REGISTERED",
          refId: r.articleId,
          refSlug: r.article.slug,
          endDate: r.article.eventDate,
          createdAt: r.createdAt,
        }),
      );
    }

    if (includeAll || filter === "comments") {
      const comments = await this.prisma.articleComment.findMany({
        where: { userId, deletedAt: null },
        include: {
          article: { select: { id: true, title: true, slug: true } },
        },
        orderBy: { createdAt: "desc" },
      });

      comments.forEach((c) =>
        activities.push({
          id: c.id,
          type: "ARTICLE_COMMENT",
          title: `Commented on "${c.article.title}"`,
          subtitle: c.body.slice(0, 80),
          refId: c.articleId,
          refSlug: c.article.slug,
          createdAt: c.createdAt,
        }),
      );
    }

    if (includeAll || filter === "saved") {
      const saved = await this.prisma.savedItem.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      });

      saved.forEach((s) =>
        activities.push({
          id: s.id,
          type: "SAVED_ITEM",
          title: `Saved a ${s.itemType.toLowerCase()}`,
          subtitle: s.itemType,
          refId: s.itemId,
          createdAt: s.createdAt,
        }),
      );
    }

    activities.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    const paginated = activities.slice(skip, skip + limit);
    return {
      data: paginated,
      meta: {
        page,
        limit,
        total: activities.length,
        totalPages: Math.ceil(activities.length / limit),
      },
    };
  }

  private async _getRecommendations(userId: string) {
    const [jobApps, participations] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where: { applicantId: userId },
        include: { job: { select: { categoryId: true } } },
        take: 10,
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.airdropParticipant.findMany({
        where: { userId },
        include: { airdrop: { select: { blockchain: true, type: true } } },
        take: 10,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const categoryIds = [
      ...new Set(
        jobApps.map((a) => a.job.categoryId).filter(Boolean) as string[],
      ),
    ];
    const blockchains = [
      ...new Set(
        participations
          .map((p) => p.airdrop.blockchain)
          .filter(Boolean) as string[],
      ),
    ];

    const now = new Date();

    const [
      recommendedJobs,
      recommendedAirdrops,
      recommendedAmbassadorPrograms,
      recommendedEvents,
    ] = await Promise.all([
      this.prisma.jobPost.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          ...(categoryIds.length ? { categoryId: { in: categoryIds } } : {}),
        },
        include: {
          owner: { include: { profile: true } },
          category: true,
        },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      this.prisma.airdrop.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          ...(blockchains.length ? { blockchain: { in: blockchains } } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      this.prisma.ambassadorProgram.findMany({
        where: { status: "PUBLISHED", deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      this.prisma.article.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          type: "EVENT",
          eventDate: { gt: now },
        },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
    ]);

    return [
      ...recommendedJobs.map((j) => ({
        type: "JOB",
        id: j.id,
        title: j.title,
        subtitle: j.company,
        slug: j.slug,
        createdAt: j.createdAt,
      })),
      ...recommendedAirdrops.map((a) => ({
        type: "AIRDROP",
        id: a.id,
        title: a.title,
        subtitle: a.type,
        slug: a.slug,
        createdAt: a.createdAt,
      })),
      ...recommendedAmbassadorPrograms.map((p) => ({
        type: "AMBASSADOR",
        id: p.id,
        title: p.title,
        subtitle: "Ambassador Program",
        slug: p.slug,
        createdAt: p.createdAt,
      })),
      ...recommendedEvents.map((e) => ({
        type: "EVENT",
        id: e.id,
        title: e.title,
        subtitle: e.venue ?? "Event",
        slug: e.slug,
        createdAt: e.createdAt,
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .slice(0, 8);
  }

  private async _hydrateSavedItems(items: any[]) {
    const byType: Record<string, string[]> = {
      JOB: [],
      AIRDROP: [],
      RESEARCH: [],
    };
    items.forEach((i) => byType[i.itemType]?.push(i.itemId));

    const [jobs, airdrops, papers] = await Promise.all([
      byType.JOB.length
        ? this.prisma.jobPost.findMany({
            where: { id: { in: byType.JOB }, deletedAt: null },
            select: { id: true, title: true, company: true, slug: true },
          })
        : [],
      byType.AIRDROP.length
        ? this.prisma.airdrop.findMany({
            where: { id: { in: byType.AIRDROP }, deletedAt: null },
            select: { id: true, title: true, type: true, slug: true },
          })
        : [],
      byType.RESEARCH.length
        ? this.prisma.researchPaper.findMany({
            where: { id: { in: byType.RESEARCH }, deletedAt: null },
            select: { id: true, title: true },
          })
        : [],
    ]);

    const lookup: Record<string, any> = {};
    [...(jobs as any[]), ...(airdrops as any[]), ...(papers as any[])].forEach(
      (r) => (lookup[r.id] = r),
    );

    return items.map((item) => ({
      savedItemId: item.id,
      itemType: item.itemType,
      savedAt: item.createdAt,
      item: lookup[item.itemId] ?? null,
    }));
  }

  getNextStage(current: string): string | null {
    const idx = STAGE_ORDER.indexOf(current);
    return idx >= 0 && idx < STAGE_ORDER.length - 1
      ? STAGE_ORDER[idx + 1]
      : null;
  }
}
