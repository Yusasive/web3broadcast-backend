import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import {
  ApplyVerificationDto,
  ArticlesQueryDto,
  CommentsQueryDto,
  FlagCommentDto,
  FollowersQueryDto,
  ParticipationsQueryDto,
  RecordReadSessionDto,
} from "./dto/publisher.dto";

// Maps internal DB status values to the labels the dashboard UI expects.
const PARTICIPATION_STATUS_LABEL: Record<string, string> = {
  pending: "IN-REVIEW",
  accepted: "ACCEPTED",
  rejected: "REJECTED",
  withdrawn: "WITHDRAWN",
  active: "ACCEPTED",
};

@Injectable()
export class PublisherService {
  constructor(private prisma: PrismaService) {}

  // ─── Dashboard Overview ─────────────────────────────────────────────────────

  async getOverview(userId: string) {
    const now = new Date();
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const [
      totalArticlesThisMonth,
      totalArticlesLastMonth,
      totalPublishedArticles,
      readerReach,
      totalComments,
      activeApplications,
      recentActivities,
      recentArticles,
      topArticles,
      recentApplications,
      verificationRequest,
      user,
    ] = await Promise.all([
      // Articles this month
      this.prisma.article.count({
        where: {
          authorId: userId,
          deletedAt: null,
          createdAt: { gte: startOfThisMonth },
        },
      }),
      // Articles last month
      this.prisma.article.count({
        where: {
          authorId: userId,
          deletedAt: null,
          createdAt: { gte: startOfLastMonth, lt: startOfThisMonth },
        },
      }),
      // Total published
      this.prisma.article.count({
        where: { authorId: userId, status: "PUBLISHED", deletedAt: null },
      }),
      // Unique reader reach (distinct IP addresses across all articles)
      this.prisma.articleView.groupBy({
        by: ["ipAddress"],
        where: {
          article: { authorId: userId, deletedAt: null },
        },
        _count: true,
      }),
      // Total comments across all of the publisher's articles
      this.prisma.articleComment.count({
        where: {
          article: { authorId: userId, deletedAt: null },
          deletedAt: null,
        },
      }),
      // Active ambassador applications
      this.prisma.ambassadorApplication.count({
        where: {
          applicantId: userId,
          withdrawnAt: null,
          status: { in: ["pending", "accepted"] },
          program: { deletedAt: null },
        },
      }),
      // Recent publisher activities (timeline)
      this.prisma.publisherActivity.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      // Recent articles
      this.prisma.article.findMany({
        where: { authorId: userId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          viewCount: true,
          likesCount: true,
          publishedAt: true,
          createdAt: true,
          category: { select: { name: true, slug: true } },
        },
      }),
      // Top performing articles — sort by views, add monthly views & comment count
      this.prisma.article.findMany({
        where: { authorId: userId, status: "PUBLISHED", deletedAt: null },
        orderBy: { viewCount: "desc" },
        take: 5,
        select: {
          id: true,
          title: true,
          slug: true,
          viewCount: true,
          likesCount: true,
          publishedAt: true,
          _count: { select: { comments: true } },
          views: {
            where: { viewedAt: { gte: startOfThisMonth } },
            select: { id: true },
          },
        },
      }),
      // Recent program participation (ambassador applications)
      this.prisma.ambassadorApplication.findMany({
        where: { applicantId: userId },
        include: {
          program: { select: { id: true, title: true, slug: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      // Latest verification request, if any
      this.prisma.verificationRequest.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
      }),
      // Current verification flag
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { isVerified: true },
      }),
    ]);

    const topArticlesFormatted = topArticles.map((a) => ({
      id: a.id,
      title: a.title,
      slug: a.slug,
      totalViews: a.viewCount,
      monthlyViews: a.views.length,
      totalComments: a._count.comments,
      likes: a.likesCount,
      publishedAt: a.publishedAt,
    }));

    const programParticipation = recentApplications.map((a) => ({
      id: a.id,
      programId: a.program.id,
      title: a.program.title,
      slug: a.program.slug,
      status:
        PARTICIPATION_STATUS_LABEL[a.withdrawnAt ? "withdrawn" : a.status] ??
        a.status.toUpperCase(),
      appliedAt: a.createdAt,
    }));

    const verification = user?.isVerified
      ? { status: "VERIFIED" as const, appliedAt: null, reviewedAt: null }
      : verificationRequest
        ? {
            status: verificationRequest.status,
            appliedAt: verificationRequest.createdAt,
            reviewedAt: verificationRequest.reviewedAt,
          }
        : { status: "NOT_APPLIED" as const, appliedAt: null, reviewedAt: null };

    return {
      kpis: {
        articles: {
          thisMonth: totalArticlesThisMonth,
          lastMonth: totalArticlesLastMonth,
          total: totalPublishedArticles,
        },
        readerReach: readerReach.length,
        totalPostsPublished: totalPublishedArticles,
        totalComments,
        activeApplications,
      },
      recentActivities,
      recentArticles,
      topArticles: topArticlesFormatted,
      programParticipation,
      verification,
    };
  }

  // ─── Verification ────────────────────────────────────────────────────────────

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

  async applyForVerification(userId: string, dto: ApplyVerificationDto) {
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
      data: { userId, note: dto.note ?? null },
    });
  }

  // ─── Articles Management ─────────────────────────────────────────────────────

  async getArticles(userId: string, query: ArticlesQueryDto) {
    const { search, status, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: any = { authorId: userId, deletedAt: null };
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { summary: { contains: search, mode: "insensitive" } },
      ];
    }

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        include: {
          category: { select: { name: true, slug: true } },
          _count: { select: { comments: true, likes: true, views: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.article.count({ where }),
    ]);

    return {
      data: articles,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Participations Management ───────────────────────────────────────────────

  async getParticipations(userId: string, query: ParticipationsQueryDto) {
    const { status, search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;
    const now = new Date();

    // Map UI status to DB status values
    const statusMap: Record<string, string[]> = {
      active: ["pending", "accepted"],
      completed: ["accepted"],
      rejected: ["rejected", "withdrawn"],
    };

    // ── Ambassador applications ──
    const ambassadorWhere: any = { applicantId: userId };
    if (status === "active") {
      ambassadorWhere.status = { in: statusMap.active };
      ambassadorWhere.withdrawnAt = null;
      ambassadorWhere.program = { endDate: { gt: now }, deletedAt: null };
    } else if (status === "completed") {
      ambassadorWhere.status = "accepted";
      ambassadorWhere.program = {
        OR: [{ endDate: { lte: now } }, { endDate: null }],
        deletedAt: null,
      };
    } else if (status === "rejected") {
      ambassadorWhere.OR = [
        { status: "rejected" },
        { withdrawnAt: { not: null } },
      ];
    }
    if (search) {
      ambassadorWhere.program = {
        ...ambassadorWhere.program,
        title: { contains: search, mode: "insensitive" },
      };
    }

    // ── Airdrop participations ──
    const airdropWhere: any = { userId };
    if (status === "active") {
      airdropWhere.airdrop = {
        OR: [{ endDate: { gt: now } }, { endDate: null }],
        deletedAt: null,
      };
    } else if (status === "completed") {
      airdropWhere.airdrop = { endDate: { lte: now }, deletedAt: null };
    }
    // Airdrops have no rejection concept — the "rejected" tab never includes them
    // (handled below by skipping the airdrop query entirely when status is "rejected").
    if (search) {
      airdropWhere.airdrop = {
        ...airdropWhere.airdrop,
        title: { contains: search, mode: "insensitive" },
      };
    }

    const programSelect = {
      id: true,
      title: true,
      slug: true,
      category: true,
      startDate: true,
      endDate: true,
      rewards: true,
      rewardAmount: true,
      rewardToken: true,
    } as const;

    const airdropSelect = {
      id: true,
      title: true,
      slug: true,
      type: true,
      startDate: true,
      endDate: true,
      rewardAmount: true,
      rewardType: true,
      perParticipantCap: true,
    } as const;

    const [ambassadorApps, airdropParts, allAmbassadorApps, allAirdropParts] =
      await Promise.all([
        this.prisma.ambassadorApplication.findMany({
          where: ambassadorWhere,
          include: { program: { select: programSelect } },
          orderBy: { createdAt: "desc" },
        }),
        status === "rejected"
          ? Promise.resolve([])
          : this.prisma.airdropParticipant.findMany({
              where: airdropWhere,
              include: { airdrop: { select: airdropSelect } },
              orderBy: { createdAt: "desc" },
            }),
        // Unfiltered — used to compute header KPIs regardless of the active tab
        this.prisma.ambassadorApplication.findMany({
          where: { applicantId: userId },
          include: { program: { select: programSelect } },
        }),
        this.prisma.airdropParticipant.findMany({
          where: { userId },
          include: { airdrop: { select: airdropSelect } },
        }),
      ]);

    const kpis = this._buildParticipationKpis(
      allAmbassadorApps,
      allAirdropParts,
    );

    return {
      kpis,
      ...this._buildParticipationPage(
        ambassadorApps,
        airdropParts,
        skip,
        limit,
        page,
      ),
    };
  }

  // Derives the UI-facing status label for an ambassador application.
  private _deriveAmbassadorStatus(app: any, now: Date): string {
    if (app.withdrawnAt) return "WITHDRAWN";
    if (app.status === "pending") return "IN-REVIEW";
    if (app.status === "rejected") return "REJECTED";
    if (app.status === "accepted") {
      const ended = app.program?.endDate && app.program.endDate <= now;
      return ended ? "COMPLETED" : "ACCEPTED";
    }
    return app.status.toUpperCase();
  }

  // Airdrop participants have no status field — joining implies acceptance.
  private _deriveAirdropStatus(participant: any, now: Date): string {
    const ended =
      participant.airdrop?.endDate && participant.airdrop.endDate <= now;
    return ended ? "COMPLETED" : "ACCEPTED";
  }

  private _formatProgramReward(program: any): string | null {
    if (program.rewardAmount != null && program.rewardToken) {
      return `${program.rewardAmount} ${program.rewardToken}`;
    }
    return program.rewards ?? null;
  }

  private _formatAirdropReward(airdrop: any): string | null {
    if (airdrop.perParticipantCap != null && airdrop.rewardType) {
      return `${airdrop.perParticipantCap} ${airdrop.rewardType}`;
    }
    if (airdrop.rewardAmount && airdrop.rewardType) {
      return `${airdrop.rewardAmount} ${airdrop.rewardType}`;
    }
    return null;
  }

  private _buildParticipationKpis(ambassadorApps: any[], airdropParts: any[]) {
    const now = new Date();
    let active = 0;
    const rewardTotals: Record<string, number> = {};

    ambassadorApps.forEach((a) => {
      const uiStatus = this._deriveAmbassadorStatus(a, now);
      if (uiStatus === "ACCEPTED" || uiStatus === "IN-REVIEW") active++;
      if (
        (uiStatus === "ACCEPTED" || uiStatus === "COMPLETED") &&
        a.program?.rewardAmount != null &&
        a.program?.rewardToken
      ) {
        const token = a.program.rewardToken;
        rewardTotals[token] =
          (rewardTotals[token] ?? 0) + Number(a.program.rewardAmount);
      }
    });

    airdropParts.forEach((p) => {
      const uiStatus = this._deriveAirdropStatus(p, now);
      if (uiStatus === "ACCEPTED") active++;
      if (p.airdrop?.perParticipantCap != null && p.airdrop?.rewardType) {
        const token = p.airdrop.rewardType;
        rewardTotals[token] =
          (rewardTotals[token] ?? 0) + Number(p.airdrop.perParticipantCap);
      }
    });

    return {
      active,
      rewards: Object.entries(rewardTotals).map(([token, amount]) => ({
        token,
        amount,
      })),
    };
  }

  private _buildParticipationPage(
    ambassadorApps: any[],
    airdropParts: any[],
    skip: number,
    limit: number,
    page: number,
  ) {
    const now = new Date();
    const items: Array<{
      id: string;
      type: string;
      title: string;
      slug: string;
      category: string | null;
      status: string;
      startDate: Date | null;
      endDate: Date | null;
      reward: string | null;
      participatedAt: Date;
    }> = [
      ...ambassadorApps.map((a) => ({
        id: a.id,
        type: "AMBASSADOR",
        title: a.program.title,
        slug: a.program.slug,
        category: a.program.category ?? null,
        status: this._deriveAmbassadorStatus(a, now),
        startDate: a.program.startDate,
        endDate: a.program.endDate,
        reward: this._formatProgramReward(a.program),
        participatedAt: a.createdAt as Date,
      })),
      ...airdropParts.map((p) => ({
        id: p.id,
        type: p.airdrop.type as string,
        title: p.airdrop.title,
        slug: p.airdrop.slug,
        category: null,
        status: this._deriveAirdropStatus(p, now),
        startDate: p.airdrop.startDate,
        endDate: p.airdrop.endDate,
        reward: this._formatAirdropReward(p.airdrop),
        participatedAt: p.createdAt as Date,
      })),
    ].sort(
      (a, b) =>
        new Date(b.participatedAt).getTime() -
        new Date(a.participatedAt).getTime(),
    );

    const total = items.length;
    const paginated = items.slice(skip, skip + limit);

    return {
      data: paginated,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Comments Management ─────────────────────────────────────────────────────

  async getComments(userId: string, query: CommentsQueryDto) {
    const { status, search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: any = {
      article: { authorId: userId, deletedAt: null },
      deletedAt: null,
    };
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { body: { contains: search, mode: "insensitive" } },
        {
          user: {
            profile: { username: { contains: search, mode: "insensitive" } },
          },
        },
      ];
    }

    const baseWhere = {
      article: { authorId: userId, deletedAt: null },
      deletedAt: null,
    };

    const [comments, total, pending, approved, flagged, spam, flaggedByAi] =
      await Promise.all([
        this.prisma.articleComment.findMany({
          where,
          include: {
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
            article: { select: { id: true, title: true, slug: true } },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        this.prisma.articleComment.count({ where }),
        this.prisma.articleComment.count({
          where: { ...baseWhere, status: "PENDING" },
        }),
        this.prisma.articleComment.count({
          where: { ...baseWhere, status: "APPROVED" },
        }),
        this.prisma.articleComment.count({
          where: { ...baseWhere, status: "FLAGGED" },
        }),
        this.prisma.articleComment.count({
          where: { ...baseWhere, status: "SPAM" },
        }),
        this.prisma.articleComment.count({
          where: { ...baseWhere, status: "FLAGGED", moderatedById: null },
        }),
      ]);

    return {
      data: comments.map((c) => ({
        ...c,
        flaggedByAi: c.status === "FLAGGED" && c.moderatedById === null,
      })),
      counts: { pending, approved, flagged, spam, flaggedByAi },
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async approveComment(commentId: string, publisherId: string) {
    const comment = await this._getOwnedComment(commentId, publisherId);
    return this.prisma.articleComment.update({
      where: { id: comment.id },
      data: {
        status: "APPROVED",
        moderatedAt: new Date(),
        moderatedById: publisherId,
      },
    });
  }

  async flagComment(
    commentId: string,
    publisherId: string,
    dto: FlagCommentDto,
  ) {
    const comment = await this._getOwnedComment(commentId, publisherId);
    return this.prisma.articleComment.update({
      where: { id: comment.id },
      data: {
        status: "FLAGGED",
        flagReason: dto.reason ?? null,
        moderatedAt: new Date(),
        moderatedById: publisherId,
      },
    });
  }

  async markCommentSpam(commentId: string, publisherId: string) {
    const comment = await this._getOwnedComment(commentId, publisherId);
    return this.prisma.articleComment.update({
      where: { id: comment.id },
      data: {
        status: "SPAM",
        moderatedAt: new Date(),
        moderatedById: publisherId,
      },
    });
  }

  async deleteComment(commentId: string, publisherId: string) {
    const comment = await this._getOwnedComment(commentId, publisherId);
    await this.prisma.articleComment.update({
      where: { id: comment.id },
      data: { deletedAt: new Date() },
    });
    return { message: "Comment deleted" };
  }

  private async _getOwnedComment(commentId: string, publisherId: string) {
    const comment = await this.prisma.articleComment.findFirst({
      where: {
        id: commentId,
        deletedAt: null,
        article: { authorId: publisherId, deletedAt: null },
      },
    });
    if (!comment) {
      throw new NotFoundException("Comment not found or not on your article");
    }
    return comment;
  }

  // ─── Followers ───────────────────────────────────────────────────────────────

  async getFollowers(userId: string, query: FollowersQueryDto) {
    const { search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: any = { publisherId: userId };
    if (search) {
      where.follower = {
        profile: {
          OR: [
            { username: { contains: search, mode: "insensitive" } },
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
          ],
        },
      };
    }

    const articleIds = await this._publisherArticleIds(userId);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      followers,
      total,
      totalFollowers,
      newThisMonth,
      newLastMonth,
      newToday,
      activeFollowers,
    ] = await Promise.all([
      this.prisma.publisherFollower.findMany({
        where,
        include: {
          follower: {
            select: {
              id: true,
              createdAt: true,
              role: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  username: true,
                  avatarKey: true,
                  bio: true,
                  location: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.publisherFollower.count({ where }),
      this.prisma.publisherFollower.count({ where: { publisherId: userId } }),
      this._countFollowersInPeriod(userId, "thisMonth"),
      this._countFollowersInPeriod(userId, "lastMonth"),
      this._countFollowersInPeriod(userId, "today"),
      this._countActiveFollowers(userId, articleIds, thirtyDaysAgo),
    ]);

    const followerIds = followers.map((f) => f.follower.id);
    const [recentEngagement, allTimeEngagement] = await Promise.all([
      this._getEngagementCounts(followerIds, articleIds, thirtyDaysAgo),
      this._getEngagementCounts(followerIds, articleIds),
    ]);

    return {
      kpis: {
        total,
        newThisMonth,
        newLastMonth,
        newToday,
        growth:
          newLastMonth > 0
            ? Math.round(((newThisMonth - newLastMonth) / newLastMonth) * 100)
            : null,
        engagementRate:
          totalFollowers > 0
            ? Math.round((activeFollowers / totalFollowers) * 100)
            : 0,
      },
      data: followers.map((f) => {
        const recentCount = recentEngagement.get(f.follower.id) ?? 0;
        const allTimeCount = allTimeEngagement.get(f.follower.id) ?? 0;
        return {
          followedAt: f.createdAt,
          user: f.follower,
          activityLevel: this._activityLevel(recentCount),
          isTopFan: allTimeCount >= 10,
        };
      }),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getAudienceInterests(userId: string) {
    // Find the articles by this publisher that have the highest engagement,
    // then aggregate tags and categories to infer follower interests.
    const topArticles = await this.prisma.article.findMany({
      where: {
        authorId: userId,
        status: "PUBLISHED",
        deletedAt: null,
      },
      select: {
        tags: true,
        category: { select: { name: true } },
        viewCount: true,
        likesCount: true,
        _count: { select: { comments: true } },
      },
      orderBy: { viewCount: "desc" },
      take: 20,
    });

    // Weighted tag counts (engagement = views + likes*2 + comments*3)
    const tagWeights: Record<string, number> = {};
    const categoryWeights: Record<string, number> = {};

    topArticles.forEach((a) => {
      const weight = a.viewCount + a.likesCount * 2 + a._count.comments * 3;
      a.tags.forEach((tag) => {
        tagWeights[tag] = (tagWeights[tag] ?? 0) + weight;
      });
      if (a.category?.name) {
        categoryWeights[a.category.name] =
          (categoryWeights[a.category.name] ?? 0) + weight;
      }
    });

    const tagTotal = Object.values(tagWeights).reduce((s, w) => s + w, 0);
    const categoryTotal = Object.values(categoryWeights).reduce(
      (s, w) => s + w,
      0,
    );

    const topTags = Object.entries(tagWeights)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, score]) => ({
        tag,
        score,
        percentage: tagTotal > 0 ? Math.round((score / tagTotal) * 100) : 0,
      }));

    const topCategories = Object.entries(categoryWeights)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, score]) => ({
        category,
        score,
        percentage:
          categoryTotal > 0 ? Math.round((score / categoryTotal) * 100) : 0,
      }));

    const onChainAudience = await this._getOnChainAudienceStats(userId);

    return { topTags, topCategories, onChainAudience };
  }

  // ─── Read Session (public — records reader analytics) ────────────────────────

  async recordReadSession(articleId: string, dto: RecordReadSessionDto) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, status: "PUBLISHED", deletedAt: null },
      select: { id: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    await this.prisma.articleReadSession.upsert({
      where: {
        articleId_sessionId: { articleId, sessionId: dto.sessionId },
      },
      update: {
        readTimeSeconds: dto.readTimeSeconds,
        completionPct: dto.completionPct,
      },
      create: {
        articleId,
        sessionId: dto.sessionId,
        readTimeSeconds: dto.readTimeSeconds,
        completionPct: dto.completionPct,
      },
    });

    return { recorded: true };
  }

  // ─── Publisher Activity Helpers (called from other services) ─────────────────

  async logActivity(
    userId: string,
    type: string,
    title: string,
    description?: string,
    metadata?: object,
  ) {
    return this.prisma.publisherActivity.create({
      data: {
        userId,
        type: type as any,
        title,
        description,
        metadata: metadata ?? {},
      },
    });
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  private async _countFollowersInPeriod(
    userId: string,
    period: "thisMonth" | "lastMonth" | "today",
  ) {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const createdAt =
      period === "today"
        ? { gte: startOfToday }
        : period === "thisMonth"
          ? { gte: startOfThisMonth }
          : { gte: startOfLastMonth, lt: startOfThisMonth };

    return this.prisma.publisherFollower.count({
      where: { publisherId: userId, createdAt },
    });
  }

  private async _publisherArticleIds(userId: string): Promise<string[]> {
    const articles = await this.prisma.article.findMany({
      where: { authorId: userId, status: "PUBLISHED", deletedAt: null },
      select: { id: true },
    });
    return articles.map((a) => a.id);
  }

  // Count of this publisher's followers who liked/commented/saved one of
  // the publisher's articles since `since` (or ever, if omitted).
  private async _countActiveFollowers(
    userId: string,
    articleIds: string[],
    since?: Date,
  ): Promise<number> {
    if (!articleIds.length) return 0;
    const dateFilter = since ? { createdAt: { gte: since } } : {};

    return this.prisma.publisherFollower.count({
      where: {
        publisherId: userId,
        follower: {
          OR: [
            {
              articleLikes: {
                some: { articleId: { in: articleIds }, ...dateFilter },
              },
            },
            {
              articleComments: {
                some: {
                  articleId: { in: articleIds },
                  deletedAt: null,
                  ...dateFilter,
                },
              },
            },
            {
              articleSaves: {
                some: { articleId: { in: articleIds }, ...dateFilter },
              },
            },
          ],
        },
      },
    });
  }

  // Per-user interaction counts (likes + comments + saves) on the given
  // articles, since `since` (or all-time, if omitted).
  private async _getEngagementCounts(
    userIds: string[],
    articleIds: string[],
    since?: Date,
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (!userIds.length || !articleIds.length) return counts;
    const dateFilter = since ? { createdAt: { gte: since } } : {};

    const [likes, comments, saves] = await Promise.all([
      this.prisma.articleLike.groupBy({
        by: ["userId"],
        where: {
          userId: { in: userIds },
          articleId: { in: articleIds },
          ...dateFilter,
        },
        _count: true,
      }),
      this.prisma.articleComment.groupBy({
        by: ["userId"],
        where: {
          userId: { in: userIds },
          articleId: { in: articleIds },
          deletedAt: null,
          ...dateFilter,
        },
        _count: true,
      }),
      this.prisma.articleSave.groupBy({
        by: ["userId"],
        where: {
          userId: { in: userIds },
          articleId: { in: articleIds },
          ...dateFilter,
        },
        _count: true,
      }),
    ]);

    const add = (rows: Array<{ userId: string; _count: number }>) =>
      rows.forEach((r) =>
        counts.set(r.userId, (counts.get(r.userId) ?? 0) + r._count),
      );
    add(likes);
    add(comments);
    add(saves);
    return counts;
  }

  private _activityLevel(interactionCount: number): "HIGH" | "MEDIUM" | "LOW" {
    if (interactionCount >= 5) return "HIGH";
    if (interactionCount >= 1) return "MEDIUM";
    return "LOW";
  }

  private async _getOnChainAudienceStats(userId: string) {
    const totalFollowers = await this.prisma.publisherFollower.count({
      where: { publisherId: userId },
    });
    if (totalFollowers === 0) {
      return { verifiedCount: 0, totalFollowers: 0, verifiedPct: 0 };
    }

    const verifiedCount = await this.prisma.publisherFollower.count({
      where: {
        publisherId: userId,
        follower: { walletConnections: { some: {} } },
      },
    });

    return {
      verifiedCount,
      totalFollowers,
      verifiedPct: Math.round((verifiedCount / totalFollowers) * 100),
    };
  }
}
