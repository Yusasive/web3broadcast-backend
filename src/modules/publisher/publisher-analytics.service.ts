import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

type Period = "7d" | "30d" | "90d" | "12m";

@Injectable()
export class PublisherAnalyticsService {
  constructor(private prisma: PrismaService) {}

  // ─── KPI Overview ────────────────────────────────────────────────────────────

  async getOverview(userId: string, period: Period = "30d") {
    const { current, previous } = this._dateRanges(period);

    const articleIds = await this._publisherArticleIds(userId);
    if (!articleIds.length) {
      return this._emptyOverview();
    }

    const [
      totalReads,
      prevTotalReads,
      uniqueReads,
      prevUniqueReads,
      sessions,
      prevSessions,
      commentsCount,
      prevCommentsCount,
      likesCount,
    ] = await Promise.all([
      // Total reads (all views in period)
      this.prisma.articleView.count({
        where: { articleId: { in: articleIds }, viewedAt: { gte: current } },
      }),
      this.prisma.articleView.count({
        where: {
          articleId: { in: articleIds },
          viewedAt: { gte: previous, lt: current },
        },
      }),
      // Unique reads (distinct readers by userId or IP)
      this.prisma.articleView.groupBy({
        by: ["ipAddress"],
        where: { articleId: { in: articleIds }, viewedAt: { gte: current } },
        _count: true,
      }),
      this.prisma.articleView.groupBy({
        by: ["ipAddress"],
        where: {
          articleId: { in: articleIds },
          viewedAt: { gte: previous, lt: current },
        },
        _count: true,
      }),
      // Read sessions for avg read time
      this.prisma.articleReadSession.aggregate({
        where: {
          articleId: { in: articleIds },
          createdAt: { gte: current },
        },
        _avg: { readTimeSeconds: true, completionPct: true },
        _count: true,
      }),
      this.prisma.articleReadSession.aggregate({
        where: {
          articleId: { in: articleIds },
          createdAt: { gte: previous, lt: current },
        },
        _avg: { readTimeSeconds: true },
        _count: true,
      }),
      // Engagement — comments
      this.prisma.articleComment.count({
        where: {
          articleId: { in: articleIds },
          createdAt: { gte: current },
          deletedAt: null,
        },
      }),
      this.prisma.articleComment.count({
        where: {
          articleId: { in: articleIds },
          createdAt: { gte: previous, lt: current },
          deletedAt: null,
        },
      }),
      // Likes in period
      this.prisma.articleLike.count({
        where: {
          articleId: { in: articleIds },
          createdAt: { gte: current },
        },
      }),
    ]);

    const uniqueCount = uniqueReads.length;
    const prevUniqueCount = prevUniqueReads.length;
    const avgReadTimeSec = Math.round(sessions._avg.readTimeSeconds ?? 0);
    const engagementTotal = commentsCount + likesCount;
    const prevEngagement = prevCommentsCount; // simplified

    return {
      totalReads: {
        value: totalReads,
        change: this._pctChange(totalReads, prevTotalReads),
      },
      uniqueReads: {
        value: uniqueCount,
        change: this._pctChange(uniqueCount, prevUniqueCount),
      },
      engagement: {
        value: engagementTotal,
        change: this._pctChange(engagementTotal, prevEngagement),
      },
      avgReadTime: {
        seconds: avgReadTimeSec,
        formatted: this._formatSeconds(avgReadTimeSec),
        change: this._pctChange(
          sessions._avg.readTimeSeconds ?? 0,
          prevSessions._avg.readTimeSeconds ?? 0,
        ),
      },
    };
  }

  // ─── Reads Over Time (daily chart data) ──────────────────────────────────────

  async getReadsOverTime(userId: string, period: Period = "30d") {
    const { current } = this._dateRanges(period);
    const articleIds = await this._publisherArticleIds(userId);

    if (!articleIds.length) return { data: [] };

    // Fetch all views in the period
    const views = await this.prisma.articleView.findMany({
      where: { articleId: { in: articleIds }, viewedAt: { gte: current } },
      select: { viewedAt: true, ipAddress: true },
      orderBy: { viewedAt: "asc" },
    });

    // Bucket by day
    const byDay: Record<string, { reads: number; uniqueIps: Set<string> }> = {};
    views.forEach((v) => {
      const day = v.viewedAt.toISOString().slice(0, 10);
      if (!byDay[day]) byDay[day] = { reads: 0, uniqueIps: new Set() };
      byDay[day].reads++;
      byDay[day].uniqueIps.add(v.ipAddress);
    });

    const data = Object.entries(byDay).map(([date, bucket]) => ({
      date,
      reads: bucket.reads,
      uniqueReads: bucket.uniqueIps.size,
    }));

    return { data };
  }

  // ─── Content Insights (per-article breakdown) ────────────────────────────────

  async getContentInsights(userId: string, period: Period = "30d") {
    const { current } = this._dateRanges(period);
    const articleIds = await this._publisherArticleIds(userId);

    if (!articleIds.length) return { data: [] };

    const articles = await this.prisma.article.findMany({
      where: { id: { in: articleIds } },
      select: {
        id: true,
        title: true,
        slug: true,
        publishedAt: true,
        viewCount: true,
        likesCount: true,
        _count: { select: { comments: true } },
        views: {
          where: { viewedAt: { gte: current } },
          select: { ipAddress: true },
        },
        readSessions: {
          where: { createdAt: { gte: current } },
          select: { readTimeSeconds: true, completionPct: true },
        },
      },
      orderBy: { viewCount: "desc" },
      take: 20,
    });

    return {
      data: articles.map((a) => {
        const uniqueReaders = new Set(a.views.map((v) => v.ipAddress)).size;
        const avgTime =
          a.readSessions.length > 0
            ? Math.round(
                a.readSessions.reduce((s, r) => s + r.readTimeSeconds, 0) /
                  a.readSessions.length,
              )
            : 0;
        const avgCompletion =
          a.readSessions.length > 0
            ? Math.round(
                a.readSessions.reduce((s, r) => s + r.completionPct, 0) /
                  a.readSessions.length,
              )
            : 0;

        return {
          id: a.id,
          title: a.title,
          slug: a.slug,
          publishedAt: a.publishedAt,
          totalViews: a.viewCount,
          periodViews: a.views.length,
          uniqueReaders,
          totalComments: a._count.comments,
          totalLikes: a.likesCount,
          avgReadTimeSec: avgTime,
          avgReadTimeFormatted: this._formatSeconds(avgTime),
          avgCompletionPct: avgCompletion,
        };
      }),
    };
  }

  // ─── Engagement Breakdown ────────────────────────────────────────────────────

  async getEngagementBreakdown(userId: string, period: Period = "30d") {
    const { current, previous } = this._dateRanges(period);
    const articleIds = await this._publisherArticleIds(userId);

    if (!articleIds.length) {
      return { saves: 0, comments: 0, likes: 0, shares: 0 };
    }

    const [comments, prevComments, likes, prevLikes, saves, prevSaves, shares] =
      await Promise.all([
        this.prisma.articleComment.count({
          where: {
            articleId: { in: articleIds },
            createdAt: { gte: current },
            deletedAt: null,
          },
        }),
        this.prisma.articleComment.count({
          where: {
            articleId: { in: articleIds },
            createdAt: { gte: previous, lt: current },
            deletedAt: null,
          },
        }),
        this.prisma.articleLike.count({
          where: { articleId: { in: articleIds }, createdAt: { gte: current } },
        }),
        this.prisma.articleLike.count({
          where: {
            articleId: { in: articleIds },
            createdAt: { gte: previous, lt: current },
          },
        }),
        this.prisma.articleSave.count({
          where: { articleId: { in: articleIds }, createdAt: { gte: current } },
        }),
        this.prisma.articleSave.count({
          where: {
            articleId: { in: articleIds },
            createdAt: { gte: previous, lt: current },
          },
        }),
        this.prisma.articleShare.count({
          where: { articleId: { in: articleIds }, createdAt: { gte: current } },
        }),
      ]);

    return {
      comments: {
        value: comments,
        change: this._pctChange(comments, prevComments),
      },
      likes: { value: likes, change: this._pctChange(likes, prevLikes) },
      saves: { value: saves, change: this._pctChange(saves, prevSaves) },
      shares,
    };
  }

  // ─── Top Articles ─────────────────────────────────────────────────────────────

  async getTopArticles(userId: string, period: Period = "30d") {
    const { current } = this._dateRanges(period);
    const articleIds = await this._publisherArticleIds(userId);

    if (!articleIds.length) return { data: [] };

    const articles = await this.prisma.article.findMany({
      where: { id: { in: articleIds } },
      select: {
        id: true,
        title: true,
        slug: true,
        viewCount: true,
        likesCount: true,
        publishedAt: true,
        _count: { select: { comments: true, saves: true } },
        views: {
          where: { viewedAt: { gte: current } },
          select: { id: true },
        },
      },
      orderBy: { viewCount: "desc" },
      take: 10,
    });

    return {
      data: articles.map((a) => ({
        id: a.id,
        title: a.title,
        slug: a.slug,
        publishedAt: a.publishedAt,
        totalViews: a.viewCount,
        periodViews: a.views.length,
        likes: a.likesCount,
        comments: a._count.comments,
        saves: a._count.saves,
        engagement: a.likesCount + a._count.comments + a._count.saves,
      })),
    };
  }

  // ─── Content Insights Summary (computed text tips) ───────────────────────────

  async getInsightsSummary(userId: string) {
    const articleIds = await this._publisherArticleIds(userId);

    if (articleIds.length < 3) return { insights: [] };

    const articles = await this.prisma.article.findMany({
      where: { id: { in: articleIds }, publishedAt: { not: null } },
      select: {
        viewCount: true,
        publishedAt: true,
        category: { select: { name: true } },
      },
    });

    if (articles.length < 3) return { insights: [] };

    const insights: Array<{ type: string; message: string }> = [];
    const overallAvg =
      articles.reduce((s, a) => s + a.viewCount, 0) / articles.length;

    // ── Best-performing category vs. the rest ──
    const byCategory = new Map<string, number[]>();
    articles.forEach((a) => {
      if (!a.category?.name) return;
      const list = byCategory.get(a.category.name) ?? [];
      list.push(a.viewCount);
      byCategory.set(a.category.name, list);
    });

    if (byCategory.size >= 2 && overallAvg > 0) {
      let bestCategory: string | null = null;
      let bestAvg = 0;
      byCategory.forEach((views, category) => {
        const avg = views.reduce((s, v) => s + v, 0) / views.length;
        if (avg > bestAvg) {
          bestAvg = avg;
          bestCategory = category;
        }
      });
      if (bestCategory && bestAvg > overallAvg) {
        const pct = Math.round(((bestAvg - overallAvg) / overallAvg) * 100);
        if (pct >= 5) {
          insights.push({
            type: "TOP_CATEGORY",
            message: `Articles in ${bestCategory} get ${pct}% more reads than your average.`,
          });
        }
      }
    }

    // ── Best-performing publish day-of-week ──
    const DAY_NAMES = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];
    const byDay = new Map<number, number[]>();
    articles.forEach((a) => {
      if (!a.publishedAt) return;
      const day = a.publishedAt.getDay();
      const list = byDay.get(day) ?? [];
      list.push(a.viewCount);
      byDay.set(day, list);
    });

    if (byDay.size >= 2 && overallAvg > 0) {
      let bestDay: number | null = null;
      let bestAvg = 0;
      byDay.forEach((views, day) => {
        const avg = views.reduce((s, v) => s + v, 0) / views.length;
        if (avg > bestAvg) {
          bestAvg = avg;
          bestDay = day;
        }
      });
      if (bestDay !== null && bestAvg > overallAvg) {
        insights.push({
          type: "BEST_PUBLISH_DAY",
          message: `Posts published on ${DAY_NAMES[bestDay]} perform best for your audience.`,
        });
      }
    }

    return { insights };
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  private async _publisherArticleIds(userId: string): Promise<string[]> {
    const articles = await this.prisma.article.findMany({
      where: { authorId: userId, status: "PUBLISHED", deletedAt: null },
      select: { id: true },
    });
    return articles.map((a) => a.id);
  }

  private _dateRanges(period: Period): { current: Date; previous: Date } {
    const now = new Date();
    const ms = {
      "7d": 7 * 24 * 60 * 60 * 1000,
      "30d": 30 * 24 * 60 * 60 * 1000,
      "90d": 90 * 24 * 60 * 60 * 1000,
      "12m": 365 * 24 * 60 * 60 * 1000,
    }[period];

    return {
      current: new Date(now.getTime() - ms),
      previous: new Date(now.getTime() - ms * 2),
    };
  }

  private _pctChange(current: number, previous: number): number | null {
    if (previous === 0) return current > 0 ? 100 : null;
    return Math.round(((current - previous) / previous) * 100);
  }

  private _formatSeconds(sec: number): string {
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }

  private _emptyOverview() {
    return {
      totalReads: { value: 0, change: null },
      uniqueReads: { value: 0, change: null },
      engagement: { value: 0, change: null },
      avgReadTime: { seconds: 0, formatted: "0s", change: null },
    };
  }
}
