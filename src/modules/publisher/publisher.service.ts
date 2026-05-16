import {
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import {
  ArticlesQueryDto,
  CommentsQueryDto,
  FlagCommentDto,
  FollowersQueryDto,
  ParticipationsQueryDto,
  RecordReadSessionDto,
} from "./dto/publisher.dto";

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
      activeApplications,
      recentActivities,
      recentArticles,
      topArticles,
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

    return {
      kpis: {
        articles: {
          thisMonth: totalArticlesThisMonth,
          lastMonth: totalArticlesLastMonth,
          total: totalPublishedArticles,
        },
        readerReach: readerReach.length,
        totalPostsPublished: totalPublishedArticles,
        activeApplications,
      },
      recentActivities,
      recentArticles,
      topArticles: topArticlesFormatted,
    };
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
    } else if (status === "rejected") {
      // Airdrops don't have rejections — skip
      return this._buildParticipationPage([], [], skip, limit, page);
    }
    if (search) {
      airdropWhere.airdrop = {
        ...airdropWhere.airdrop,
        title: { contains: search, mode: "insensitive" },
      };
    }

    const [ambassadorApps, airdropParts] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where: ambassadorWhere,
        include: {
          program: {
            select: {
              id: true,
              title: true,
              slug: true,
              startDate: true,
              endDate: true,
              rewards: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.airdropParticipant.findMany({
        where: airdropWhere,
        include: {
          airdrop: {
            select: {
              id: true,
              title: true,
              slug: true,
              type: true,
              startDate: true,
              endDate: true,
              rewardAmount: true,
              rewardType: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return this._buildParticipationPage(
      ambassadorApps,
      airdropParts,
      skip,
      limit,
      page,
    );
  }

  private _buildParticipationPage(
    ambassadorApps: any[],
    airdropParts: any[],
    skip: number,
    limit: number,
    page: number,
  ) {
    const items: Array<{
      id: string;
      type: string;
      title: string;
      slug: string;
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
        status: a.withdrawnAt ? "withdrawn" : a.status,
        startDate: a.program.startDate,
        endDate: a.program.endDate,
        reward: a.program.rewards ?? null,
        participatedAt: a.createdAt as Date,
      })),
      ...airdropParts.map((p) => ({
        id: p.id,
        type: p.airdrop.type as string,
        title: p.airdrop.title,
        slug: p.airdrop.slug,
        status: "active",
        startDate: p.airdrop.startDate,
        endDate: p.airdrop.endDate,
        reward:
          `${p.airdrop.rewardAmount ?? ""} ${p.airdrop.rewardType ?? ""}`.trim() ||
          null,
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
    const { status, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: any = {
      article: { authorId: userId, deletedAt: null },
      deletedAt: null,
    };
    if (status) where.status = status;

    const [comments, total] = await Promise.all([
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
    ]);

    return {
      data: comments,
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
    const { page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const [followers, total, newThisMonth, newLastMonth] = await Promise.all([
      this.prisma.publisherFollower.findMany({
        where: { publisherId: userId },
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
      this.prisma.publisherFollower.count({ where: { publisherId: userId } }),
      this._countFollowersInPeriod(userId, "thisMonth"),
      this._countFollowersInPeriod(userId, "lastMonth"),
    ]);

    return {
      kpis: {
        total,
        newThisMonth,
        newLastMonth,
        growth:
          newLastMonth > 0
            ? Math.round(((newThisMonth - newLastMonth) / newLastMonth) * 100)
            : null,
      },
      data: followers.map((f) => ({
        followedAt: f.createdAt,
        user: f.follower,
      })),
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

    const topTags = Object.entries(tagWeights)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, score]) => ({ tag, score }));

    const topCategories = Object.entries(categoryWeights)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, score]) => ({ category, score }));

    return { topTags, topCategories };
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
    period: "thisMonth" | "lastMonth",
  ) {
    const now = new Date();
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    return this.prisma.publisherFollower.count({
      where: {
        publisherId: userId,
        createdAt:
          period === "thisMonth"
            ? { gte: startOfThisMonth }
            : { gte: startOfLastMonth, lt: startOfThisMonth },
      },
    });
  }
}
