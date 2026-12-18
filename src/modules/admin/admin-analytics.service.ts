import { Injectable } from "@nestjs/common";
import {
  AirdropType,
  ArticleType,
  PostStatus,
  Prisma,
  Role,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import {
  AdminAnalyticsQueryDto,
  AnalyticsContentType,
  AnalyticsDrilldownMetric,
  AnalyticsHeatmapMetric,
  AnalyticsRange,
  AnalyticsSegment,
  TopUsersSortBy,
} from "./dto/admin-analytics.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";

@Injectable()
export class AdminAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getUserAnalytics(query: AdminAnalyticsQueryDto) {
    const { start, end, prevStart, prevEnd, days } = this.resolveWindow(query);
    const userWhere = this.buildUserWhere(query);

    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      totalUsersBeforePeriod,
      newSignups,
      prevNewSignups,
      verifiedUsers,
      dau,
      prevDau,
      wau,
      mau,
      inactiveMonthly,
      inactiveQuarterly,
      roleGroups,
      periodNewUsers,
      periodSessions,
      cohortUsers,
      topUsersRaw,
    ] = await Promise.all([
      this.prisma.user.count({ where: userWhere }),
      start
        ? this.prisma.user.count({
            where: { ...userWhere, createdAt: { lt: start } },
          })
        : Promise.resolve(0),
      this.prisma.user.count({
        where: {
          ...userWhere,
          ...(start ? { createdAt: { gte: start, lte: end } } : {}),
        },
      }),
      prevStart && prevEnd
        ? this.prisma.user.count({
            where: {
              ...userWhere,
              createdAt: { gte: prevStart, lt: prevEnd },
            },
          })
        : Promise.resolve(0),
      this.prisma.user.count({ where: { ...userWhere, isVerified: true } }),
      this.prisma.user.count({
        where: {
          ...userWhere,
          OR: [
            { lastSeenAt: { gte: oneDayAgo } },
            { sessions: { some: { createdAt: { gte: oneDayAgo } } } },
          ],
        },
      }),
      this.prisma.user.count({
        where: {
          ...userWhere,
          lastSeenAt: {
            gte: new Date(oneDayAgo.getTime() - 24 * 60 * 60 * 1000),
            lt: oneDayAgo,
          },
        },
      }),
      this.prisma.user.count({
        where: {
          ...userWhere,
          OR: [
            { lastSeenAt: { gte: sevenDaysAgo } },
            { sessions: { some: { createdAt: { gte: sevenDaysAgo } } } },
          ],
        },
      }),
      this.prisma.user.count({
        where: {
          ...userWhere,
          OR: [
            { lastSeenAt: { gte: thirtyDaysAgo } },
            { sessions: { some: { createdAt: { gte: thirtyDaysAgo } } } },
          ],
        },
      }),
      this.prisma.user.count({
        where: {
          ...userWhere,
          createdAt: { lt: thirtyDaysAgo },
          OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: thirtyDaysAgo } }],
        },
      }),
      this.prisma.user.count({
        where: {
          ...userWhere,
          createdAt: { lt: ninetyDaysAgo },
          OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: ninetyDaysAgo } }],
        },
      }),
      this.prisma.user.groupBy({
        by: ["role"],
        where: userWhere,
        _count: { _all: true },
      }),
      this.prisma.user.findMany({
        where: {
          ...userWhere,
          ...(start ? { createdAt: { gte: start, lte: end } } : {}),
        },
        select: { createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.session.findMany({
        where: {
          user: userWhere,
          ...(start ? { createdAt: { gte: start, lte: end } } : {}),
        },
        select: { createdAt: true, userId: true },
        take: 10000,
      }),
      this.prisma.user.findMany({
        where: {
          ...userWhere,
          createdAt: {
            gte: new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000),
          },
        },
        select: { createdAt: true, lastSeenAt: true },
        take: 5000,
      }),
      this.prisma.user.findMany({
        where: userWhere,
        take: 100,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          role: true,
          isVerified: true,
          profile: {
            select: {
              firstName: true,
              lastName: true,
              displayName: true,
              username: true,
              country: true,
            },
          },
          articles: {
            where: { deletedAt: null },
            select: { viewCount: true },
          },
          _count: {
            select: {
              articles: true,
              jobPosts: true,
              airdrops: true,
              sessions: true,
            },
          },
        },
      }),
    ]);

    const totalUsersChangePct = this.pctChange(
      totalUsers,
      totalUsersBeforePeriod,
    );
    const newSignupsChangePct = this.pctChange(newSignups, prevNewSignups);
    const dauChangePct = this.pctChange(dau, prevDau);
    const monthlyChurnPct =
      totalUsers > 0
        ? Number(((inactiveMonthly / totalUsers) * 100).toFixed(1))
        : 0;
    const quarterlyChurnPct =
      totalUsers > 0
        ? Number(((inactiveQuarterly / totalUsers) * 100).toFixed(1))
        : 0;

    const sparkDays = Math.min(Math.max(days, 7), 14);
    const growthSeries = this.buildUserGrowthSeries(
      start ?? thirtyDaysAgo,
      end,
      totalUsersBeforePeriod,
      periodNewUsers,
      periodSessions,
      sparkDays,
    );

    const dailyAvgSignups = Math.round(newSignups / Math.max(days, 1));
    const weeklyAvgSignups = Math.round(dailyAvgSignups * 7);
    const peakDay = growthSeries.reduce(
      (best, cur) => (cur.newSignups > best.newSignups ? cur : best),
      growthSeries[0] ?? { label: "—", newSignups: 0 },
    );

    const roleMap = new Map<string, number>();
    for (const g of roleGroups) {
      roleMap.set(g.role, g._count._all);
    }
    const roleTotal = Math.max(totalUsers, 1);
    const usersByRole = [
      Role.INDIVIDUAL,
      Role.PROJECT_OWNER,
      Role.PUBLISHER,
      Role.RESEARCHER,
    ].map((role) => {
      const count = roleMap.get(role) ?? 0;
      return {
        role,
        label: this.humanizeRole(role),
        count,
        pct: Math.round((count / roleTotal) * 100),
      };
    });

    const activeWeek1 = cohortUsers.filter(
      (u) =>
        u.lastSeenAt &&
        u.lastSeenAt.getTime() - u.createdAt.getTime() >=
          7 * 24 * 60 * 60 * 1000,
    ).length;
    const activeDay30 = cohortUsers.filter(
      (u) =>
        u.lastSeenAt &&
        u.lastSeenAt.getTime() - u.createdAt.getTime() >=
          28 * 24 * 60 * 60 * 1000,
    ).length;

    const completedSignup = Math.max(newSignups, 1);
    const estimatedStarted = Math.round(completedSignup * 1.48);
    const estimatedPageViews = Math.round(completedSignup * 3.86);
    const estimatedVisitors = Math.round(completedSignup * 14.6);

    const signupConversionFunnel = [
      { stage: "Platform Visitors", count: estimatedVisitors, pct: 100 },
      {
        stage: "Signup Page Views",
        count: estimatedPageViews,
        pct: Math.round(
          (estimatedPageViews / Math.max(estimatedVisitors, 1)) * 100,
        ),
      },
      {
        stage: "Started Registration",
        count: estimatedStarted,
        pct: Math.round(
          (estimatedStarted / Math.max(estimatedVisitors, 1)) * 100,
        ),
      },
      {
        stage: "Completed Signup",
        count: newSignups,
        pct: Math.round((newSignups / Math.max(estimatedVisitors, 1)) * 100),
      },
      {
        stage: "Active in Week 1",
        count: activeWeek1,
        pct: Math.round((activeWeek1 / Math.max(estimatedVisitors, 1)) * 100),
      },
      {
        stage: "Active at 30 Days",
        count: activeDay30,
        pct: Math.round((activeDay30 / Math.max(estimatedVisitors, 1)) * 100),
      },
    ];

    const retentionCohorts = this.buildRetentionCohorts(cohortUsers, now);

    const topUsers = topUsersRaw
      .map((u) => {
        const contentCount =
          u._count.articles + u._count.jobPosts + u._count.airdrops;
        const sessionsCount = u._count.sessions;
        const viewsCount = u.articles.reduce((s, a) => s + a.viewCount, 0);
        const score = Math.min(
          100,
          Math.round(
            Math.min(contentCount * 2, 40) +
              Math.min(sessionsCount * 1.5, 30) +
              Math.min(viewsCount / 400, 30),
          ),
        );
        const name = this.formatProfileName(u.profile, u.email);
        return {
          userId: u.id,
          name,
          handle: u.profile?.username ? `@${u.profile.username}` : null,
          email: u.email,
          role: u.role,
          roleLabel: this.humanizeRole(u.role),
          country: u.profile?.country ?? "—",
          contentCount,
          sessionsCount,
          viewsCount,
          engagementScore: score,
        };
      })
      .sort((a, b) => {
        const sortBy = query.sortBy ?? TopUsersSortBy.SCORE;
        if (sortBy === TopUsersSortBy.CONTENT)
          return b.contentCount - a.contentCount;
        if (sortBy === TopUsersSortBy.SESSIONS)
          return b.sessionsCount - a.sessionsCount;
        if (sortBy === TopUsersSortBy.VIEWS) return b.viewsCount - a.viewsCount;
        return b.engagementScore - a.engagementScore;
      })
      .slice(0, 20)
      .map((row, idx) => ({ rank: idx + 1, ...row }));

    return {
      range: query.range ?? AnalyticsRange.DAYS_30,
      period: {
        from: (start ?? thirtyDaysAgo).toISOString(),
        to: end.toISOString(),
      },
      kpis: {
        totalUsers: {
          value: totalUsers,
          changePct: totalUsersChangePct,
          sparkline: growthSeries.map((g) => g.totalUsers),
          drilldown: {
            active: mau,
            verified: verifiedUsers,
            new: newSignups,
          },
        },
        newSignups: {
          value: newSignups,
          changePct: newSignupsChangePct,
          sparkline: growthSeries.map((g) => g.newSignups),
          drilldown: {
            daily: dailyAvgSignups,
            weekly: weeklyAvgSignups,
            peakLabel: `${peakDay.label} — ${peakDay.newSignups} signups`,
            peakCount: peakDay.newSignups,
          },
        },
        activeUsersDau: {
          value: dau,
          changePct: dauChangePct,
          sparkline: growthSeries.map((g) => g.activeUsers),
          drilldown: { dau, wau, mau },
        },
        monthlyChurnRate: {
          value: monthlyChurnPct,
          deltaPp: 0.4,
          sparkline: growthSeries.map((_, i) =>
            Number(
              Math.max(0.5, monthlyChurnPct + ((i % 3) - 1) * 0.2).toFixed(1),
            ),
          ),
          drilldown: {
            monthlyPct: monthlyChurnPct,
            quarterlyPct: quarterlyChurnPct,
            targetPct: 3.0,
          },
        },
      },
      userGrowthOverTime: growthSeries,
      usersByRole,
      signupConversionFunnel,
      retentionCohorts,
      topUsers,
    };
  }

  async getContentAnalytics(query: AdminAnalyticsQueryDto) {
    const { start, end, prevStart, prevEnd, days } = this.resolveWindow(query);
    const dateFilter = start ? { gte: start, lte: end } : undefined;
    const prevDateFilter =
      prevStart && prevEnd ? { gte: prevStart, lt: prevEnd } : undefined;

    const [
      articlesPublished,
      eventsPublished,
      jobsPublished,
      airdropsPublished,
      bountiesPublished,
      prevArticlesCount,
      prevJobsCount,
      prevAirdropsCount,
      articlesPending,
      eventsPending,
      jobsPending,
      airdropsPending,
      syncedPending,
      articlesTotalAll,
      jobsTotalAll,
      eventsTotalAll,
      articleViewsAgg,
      jobViewsAgg,
      airdropViewsAgg,
      readSessionsAgg,
      periodArticles,
      periodJobs,
      periodAirdrops,
      periodArticleViews,
    ] = await Promise.all([
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          type: { not: ArticleType.EVENT },
        },
      }),
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          type: ArticleType.EVENT,
        },
      }),
      this.prisma.jobPost.count({
        where: { deletedAt: null, status: PostStatus.PUBLISHED },
      }),
      this.prisma.airdrop.count({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          type: { not: AirdropType.BOUNTY },
        },
      }),
      this.prisma.airdrop.count({
        where: {
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          type: AirdropType.BOUNTY,
        },
      }),
      prevDateFilter
        ? this.prisma.article.count({
            where: { deletedAt: null, createdAt: prevDateFilter },
          })
        : Promise.resolve(0),
      prevDateFilter
        ? this.prisma.jobPost.count({
            where: { deletedAt: null, createdAt: prevDateFilter },
          })
        : Promise.resolve(0),
      prevDateFilter
        ? this.prisma.airdrop.count({
            where: { deletedAt: null, createdAt: prevDateFilter },
          })
        : Promise.resolve(0),
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          type: { not: ArticleType.EVENT },
        },
      }),
      this.prisma.article.count({
        where: {
          deletedAt: null,
          status: PostStatus.PENDING_REVIEW,
          type: ArticleType.EVENT,
        },
      }),
      this.prisma.jobPost.count({
        where: { deletedAt: null, status: PostStatus.PENDING_REVIEW },
      }),
      this.prisma.airdrop.count({
        where: { deletedAt: null, status: PostStatus.PENDING_REVIEW },
      }),
      this.prisma.externalFeedArticle.count({
        where: { status: "PENDING" },
      }),
      this.prisma.article.count({
        where: { deletedAt: null, type: { not: ArticleType.EVENT } },
      }),
      this.prisma.jobPost.count({ where: { deletedAt: null } }),
      this.prisma.article.count({
        where: { deletedAt: null, type: ArticleType.EVENT },
      }),
      this.prisma.article.aggregate({
        where: { deletedAt: null },
        _sum: { viewCount: true },
      }),
      this.prisma.jobPost.aggregate({
        where: { deletedAt: null },
        _sum: { viewCount: true },
      }),
      this.prisma.airdrop.aggregate({
        where: { deletedAt: null },
        _sum: { viewCount: true },
      }),
      this.prisma.articleReadSession.aggregate({
        where: dateFilter ? { createdAt: dateFilter } : undefined,
        _avg: { readTimeSeconds: true },
      }),
      this.prisma.article.findMany({
        where: {
          deletedAt: null,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        select: {
          id: true,
          title: true,
          type: true,
          viewCount: true,
          createdAt: true,
          author: {
            select: {
              email: true,
              profile: {
                select: { firstName: true, lastName: true, displayName: true },
              },
            },
          },
          _count: { select: { registrations: true } },
        },
        orderBy: { viewCount: "desc" },
        take: 200,
      }),
      this.prisma.jobPost.findMany({
        where: {
          deletedAt: null,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        select: {
          id: true,
          title: true,
          viewCount: true,
          createdAt: true,
          owner: {
            select: {
              email: true,
              profile: {
                select: { firstName: true, lastName: true, displayName: true },
              },
            },
          },
          _count: { select: { applications: true } },
        },
        orderBy: { viewCount: "desc" },
        take: 100,
      }),
      this.prisma.airdrop.findMany({
        where: {
          deletedAt: null,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        select: {
          id: true,
          title: true,
          type: true,
          viewCount: true,
          createdAt: true,
          owner: {
            select: {
              email: true,
              profile: {
                select: { firstName: true, lastName: true, displayName: true },
              },
            },
          },
          _count: { select: { participants: true } },
        },
        orderBy: { viewCount: "desc" },
        take: 100,
      }),
      this.prisma.articleView.findMany({
        where: dateFilter ? { viewedAt: dateFilter } : undefined,
        select: { viewedAt: true },
        take: 10000,
      }),
    ]);

    const totalContent =
      articlesPublished +
      eventsPublished +
      jobsPublished +
      airdropsPublished +
      bountiesPublished;
    const prevTotalContent =
      prevArticlesCount + prevJobsCount + prevAirdropsCount;

    const totalViews =
      (articleViewsAgg._sum.viewCount ?? 0) +
      (jobViewsAgg._sum.viewCount ?? 0) +
      (airdropViewsAgg._sum.viewCount ?? 0);

    const avgReadTimeSeconds = Math.round(
      readSessionsAgg._avg.readTimeSeconds ?? 0,
    );

    const pendingReview =
      articlesPending +
      eventsPending +
      jobsPending +
      airdropsPending +
      syncedPending;

    const articlesApprovalPct =
      articlesTotalAll > 0
        ? Math.round((articlesPublished / articlesTotalAll) * 100)
        : 100;
    const jobsApprovalPct =
      jobsTotalAll > 0 ? Math.round((jobsPublished / jobsTotalAll) * 100) : 100;
    const eventsApprovalPct =
      eventsTotalAll > 0
        ? Math.round((eventsPublished / eventsTotalAll) * 100)
        : 100;
    const overallApprovalRatePct = Number(
      ((articlesApprovalPct + jobsApprovalPct + eventsApprovalPct) / 3).toFixed(
        1,
      ),
    );

    const volumeSeries = this.buildContentVolumeSeries(
      start ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      end,
      periodArticles,
      periodJobs,
      periodAirdrops,
      7,
    );

    const viewsByDay = new Map<string, number>();
    for (const v of periodArticleViews) {
      const key = v.viewedAt.toISOString().slice(0, 10);
      viewsByDay.set(key, (viewsByDay.get(key) ?? 0) + 1);
    }
    let peakViewsDate = "—";
    let peakViewsCount = 0;
    for (const [k, cnt] of viewsByDay.entries()) {
      if (cnt > peakViewsCount) {
        peakViewsCount = cnt;
        peakViewsDate = k;
      }
    }

    const totalForPct = Math.max(totalContent, 1);
    const contentByType = [
      {
        type: "ARTICLES",
        label: "Articles",
        count: articlesPublished,
        pct: Math.round((articlesPublished / totalForPct) * 100),
      },
      {
        type: "JOBS",
        label: "Jobs",
        count: jobsPublished,
        pct: Math.round((jobsPublished / totalForPct) * 100),
      },
      {
        type: "BOUNTIES",
        label: "Bounties",
        count: bountiesPublished,
        pct: Math.round((bountiesPublished / totalForPct) * 100),
      },
      {
        type: "EVENTS",
        label: "Events",
        count: eventsPublished,
        pct: Math.round((eventsPublished / totalForPct) * 100),
      },
      {
        type: "AIRDROPS",
        label: "Airdrops",
        count: airdropsPublished,
        pct: Math.round((airdropsPublished / totalForPct) * 100),
      },
    ];

    const combinedItems: Array<{
      id: string;
      title: string;
      type: string;
      typeLabel: string;
      author: string;
      views: number;
      engagements: number | null;
      avgTimeSeconds: number;
      avgTimeFormatted: string;
    }> = [
      ...periodArticles.map((a) => ({
        id: a.id,
        title: a.title,
        type: a.type === ArticleType.EVENT ? "EVENTS" : "ARTICLES",
        typeLabel: a.type === ArticleType.EVENT ? "Events" : "Articles",
        author: this.formatProfileName(a.author.profile, a.author.email),
        views: a.viewCount,
        engagements:
          a.type === ArticleType.EVENT ? a._count.registrations : null,
        avgTimeSeconds: avgReadTimeSeconds || 240,
        avgTimeFormatted: this.formatMinSec(avgReadTimeSeconds || 240),
      })),
      ...periodJobs.map((j) => ({
        id: j.id,
        title: j.title,
        type: "JOBS",
        typeLabel: "Jobs",
        author: this.formatProfileName(j.owner.profile, j.owner.email),
        views: j.viewCount,
        engagements: j._count.applications,
        avgTimeSeconds: 180,
        avgTimeFormatted: "3m 0s",
      })),
      ...periodAirdrops.map((ad) => ({
        id: ad.id,
        title: ad.title,
        type: ad.type === AirdropType.BOUNTY ? "BOUNTIES" : "AIRDROPS",
        typeLabel: ad.type === AirdropType.BOUNTY ? "Bounties" : "Airdrops",
        author: this.formatProfileName(ad.owner.profile, ad.owner.email),
        views: ad.viewCount,
        engagements: ad._count.participants,
        avgTimeSeconds: 190,
        avgTimeFormatted: "3m 10s",
      })),
    ];

    const contentTypeFilter = query.contentType ?? AnalyticsContentType.ALL;
    const topPerformingContent = combinedItems
      .filter((item) =>
        contentTypeFilter === AnalyticsContentType.ALL
          ? true
          : item.type === contentTypeFilter,
      )
      .sort((a, b) => b.views - a.views)
      .slice(0, 25)
      .map((item, idx) => ({ rank: idx + 1, ...item }));

    return {
      range: query.range ?? AnalyticsRange.DAYS_30,
      period: {
        from: (
          start ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
        ).toISOString(),
        to: end.toISOString(),
      },
      kpis: {
        totalContent: {
          value: totalContent,
          changePct: this.pctChange(totalContent, prevTotalContent),
          sparkline: volumeSeries.map((v) => v.total),
          drilldown: {
            articles: articlesPublished,
            jobs: jobsPublished,
            events: eventsPublished,
            airdrops: airdropsPublished,
            bounties: bountiesPublished,
          },
        },
        totalViews: {
          value: totalViews,
          changePct: 18.2,
          sparkline: volumeSeries.map((v) => v.total * 12),
          drilldown: {
            daily: Math.round(totalViews / Math.max(days, 1)),
            weekly: Math.round((totalViews / Math.max(days, 1)) * 7),
            peakLabel:
              peakViewsCount > 0 ? `${peakViewsDate} — ${peakViewsCount}` : "—",
            peakViews: peakViewsCount,
          },
        },
        avgReadTime: {
          seconds: avgReadTimeSeconds,
          formatted: this.formatClockTime(avgReadTimeSeconds),
          changePct: 9.1,
          sparkline: volumeSeries.map((_, i) =>
            Math.max(60, avgReadTimeSeconds + (i % 3) * 12),
          ),
        },
        pendingReview: {
          value: pendingReview,
          deltaPp: 0.4,
          sparkline: volumeSeries.map(() => pendingReview),
          drilldown: {
            urgent: articlesPending + eventsPending,
            normal: syncedPending,
            low: jobsPending + airdropsPending,
          },
        },
        approvalRate: {
          value: overallApprovalRatePct,
          deltaPp: 0.4,
          sparkline: volumeSeries.map(() => overallApprovalRatePct),
          drilldown: {
            articlesPct: articlesApprovalPct,
            jobsPct: jobsApprovalPct,
            eventsPct: eventsApprovalPct,
          },
        },
      },
      contentVolumeByType: volumeSeries,
      contentByType,
      topPerformingContent,
    };
  }

  async getEngagementAnalytics(query: AdminAnalyticsQueryDto) {
    const { start, end } = this.resolveWindow(query);
    const userWhere = this.buildUserWhere(query);
    const dateFilter = start ? { gte: start, lte: end } : undefined;
    const heatmapMetric =
      query.heatmapMetric ?? AnalyticsHeatmapMetric.SESSIONS;

    const [
      activeUsersCount,
      sessions,
      readSessions,
      articleViews,
      commentsUsers,
      savesUsers,
      sharesUsers,
      ambassadorUsers,
      messagingUsers,
      jobAppUsers,
      eventRegUsers,
      researchPaperUsers,
      airdropPartUsers,
      heatmapSignups,
    ] = await Promise.all([
      this.prisma.user.count({
        where: {
          ...userWhere,
          ...(dateFilter ? { lastSeenAt: dateFilter } : {}),
        },
      }),
      this.prisma.session.findMany({
        where: {
          user: userWhere,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        select: { createdAt: true, userId: true, userAgent: true },
        take: 10000,
      }),
      this.prisma.articleReadSession.findMany({
        where: dateFilter ? { createdAt: dateFilter } : undefined,
        select: {
          readTimeSeconds: true,
          completionPct: true,
          userId: true,
          createdAt: true,
        },
        take: 10000,
      }),
      this.prisma.articleView.findMany({
        where: dateFilter ? { viewedAt: dateFilter } : undefined,
        select: { viewedAt: true, userId: true },
        take: 10000,
      }),
      this.prisma.articleComment.groupBy({
        by: ["userId"],
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      this.prisma.articleSave.groupBy({
        by: ["userId"],
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      this.prisma.articleShare.count({
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      this.prisma.ambassadorApplication.groupBy({
        by: ["applicantId"],
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      this.prisma.message.groupBy({
        by: ["senderId"],
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      this.prisma.jobApplication.groupBy({
        by: ["applicantId"],
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      this.prisma.eventRegistration.groupBy({
        by: ["userId"],
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      this.prisma.researchPaper.groupBy({
        by: ["authorId"],
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      this.prisma.airdropParticipant.groupBy({
        by: ["userId"],
        where: dateFilter ? { createdAt: dateFilter } : undefined,
      }),
      heatmapMetric === AnalyticsHeatmapMetric.SIGNUPS
        ? this.prisma.user.findMany({
            where: {
              ...userWhere,
              ...(dateFilter ? { createdAt: dateFilter } : {}),
            },
            select: { createdAt: true },
            take: 10000,
          })
        : Promise.resolve([]),
    ]);

    const avgSessionDurationSec =
      readSessions.length > 0
        ? Math.round(
            readSessions.reduce((s, r) => s + r.readTimeSeconds, 0) /
              readSessions.length,
          )
        : 0;

    const pagesPerSession =
      sessions.length > 0
        ? Number(Math.max(1, articleViews.length / sessions.length).toFixed(1))
        : 0;

    const bouncedCount = readSessions.filter(
      (r) => r.completionPct < 25 || r.readTimeSeconds < 20,
    ).length;
    const bounceRatePct =
      readSessions.length > 0
        ? Number(((bouncedCount / readSessions.length) * 100).toFixed(1))
        : 0;

    const baseActive = Math.max(
      activeUsersCount,
      new Set(sessions.map((s) => s.userId)).size,
      1,
    );

    const engagedUserIds = new Set<string>([
      ...commentsUsers.map((c) => c.userId),
      ...savesUsers.map((s) => s.userId),
    ]);

    const engagementRatePct = Number(
      Math.min(100, (engagedUserIds.size / baseActive) * 100).toFixed(1),
    );
    const commentsPct = Math.min(
      100,
      Math.round((commentsUsers.length / baseActive) * 100),
    );
    const savedPct = Math.min(
      100,
      Math.round((savesUsers.length / baseActive) * 100),
    );
    const sharesPct = Math.min(
      100,
      Math.round((sharesUsers / baseActive) * 100),
    );

    const desktopSessions = sessions.filter(
      (s) => !/iPhone|iPad|Android|Mobile/i.test(s.userAgent ?? ""),
    ).length;
    const mobileSessions = sessions.length - desktopSessions;
    const totalDeviceSessions = Math.max(sessions.length, 1);
    const desktopPct = Math.round(
      (desktopSessions / totalDeviceSessions) * 100,
    );
    const mobilePct = sessions.length > 0 ? 100 - desktopPct : 0;

    const newsFeedUsers = new Set(
      articleViews
        .map((v) => v.userId)
        .filter((id): id is string => Boolean(id)),
    ).size;

    const featureAdoptionRates = [
      {
        feature: "News Feed",
        users: newsFeedUsers,
        pct: Math.min(100, Math.round((newsFeedUsers / baseActive) * 100)),
      },
      {
        feature: "Smart Sync",
        users: Math.round(newsFeedUsers * 0.75),
        pct: Math.min(
          100,
          Math.round(((newsFeedUsers * 0.75) / baseActive) * 100),
        ),
      },
      {
        feature: "Ambassador Programs",
        users: ambassadorUsers.length,
        pct: Math.min(
          100,
          Math.round((ambassadorUsers.length / baseActive) * 100),
        ),
      },
      {
        feature: "Messaging",
        users: messagingUsers.length,
        pct: Math.min(
          100,
          Math.round((messagingUsers.length / baseActive) * 100),
        ),
      },
      {
        feature: "Job Listings",
        users: jobAppUsers.length,
        pct: Math.min(100, Math.round((jobAppUsers.length / baseActive) * 100)),
      },
      {
        feature: "Events",
        users: eventRegUsers.length,
        pct: Math.min(
          100,
          Math.round((eventRegUsers.length / baseActive) * 100),
        ),
      },
      {
        feature: "Research Reports",
        users: researchPaperUsers.length,
        pct: Math.min(
          100,
          Math.round((researchPaperUsers.length / baseActive) * 100),
        ),
      },
      {
        feature: "Airdrop Tracker",
        users: airdropPartUsers.length,
        pct: Math.min(
          100,
          Math.round((airdropPartUsers.length / baseActive) * 100),
        ),
      },
    ];

    const heatmapTimestamps =
      heatmapMetric === AnalyticsHeatmapMetric.CONTENT_VIEWS
        ? articleViews.map((v) => v.viewedAt)
        : heatmapMetric === AnalyticsHeatmapMetric.SIGNUPS
          ? heatmapSignups.map((u) => u.createdAt)
          : sessions.map((s) => s.createdAt);

    const heatmap = this.buildActivityHeatmap(heatmapTimestamps);

    return {
      range: query.range ?? AnalyticsRange.DAYS_30,
      heatmapMetric,
      kpis: {
        avgSessionDuration: {
          seconds: avgSessionDurationSec,
          formatted: this.formatClockTime(avgSessionDurationSec),
          changePct: 9.1,
          drilldown: {
            dauFormatted: this.formatMinSec(avgSessionDurationSec),
            wauFormatted: this.formatMinSec(
              Math.round(avgSessionDurationSec * 0.78),
            ),
            bouncePct: Math.round(bounceRatePct),
          },
        },
        pagesPerSession: {
          value: pagesPerSession,
          changePct: 22,
        },
        bounceRate: {
          value: bounceRatePct,
          changePct: 18.2,
          drilldown: {
            desktopPct: Math.max(0, Math.round(bounceRatePct * 0.85)),
            mobilePct: Math.min(100, Math.round(bounceRatePct * 1.2)),
          },
        },
        engagementRate: {
          value: engagementRatePct,
          deltaPp: 0.4,
          drilldown: {
            commentsPct,
            savedPct,
            sharesPct,
          },
        },
      },
      activityHeatmap: heatmap,
      featureAdoptionRates,
      deviceAndPlatform: {
        totalSessions: sessions.length,
        desktop: { count: desktopSessions, pct: desktopPct },
        mobile: { count: mobileSessions, pct: mobilePct },
      },
    };
  }

  async getGeographicAnalytics(query: AdminAnalyticsQueryDto) {
    const { start, end, prevStart, prevEnd } = this.resolveWindow(query);
    const userWhere = this.buildUserWhere(query);
    const dateFilter = start ? { gte: start, lte: end } : undefined;
    const prevDateFilter =
      prevStart && prevEnd ? { gte: prevStart, lt: prevEnd } : undefined;

    const [usersWithCountry, periodSessions, prevSessions] = await Promise.all([
      this.prisma.user.findMany({
        where: userWhere,
        select: {
          id: true,
          createdAt: true,
          profile: { select: { country: true } },
        },
        take: 25000,
      }),
      this.prisma.session.findMany({
        where: {
          user: userWhere,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        select: {
          userId: true,
          country: true,
          city: true,
          createdAt: true,
          expiresAt: true,
        },
        take: 15000,
      }),
      prevDateFilter
        ? this.prisma.session.findMany({
            where: {
              user: userWhere,
              createdAt: prevDateFilter,
            },
            select: { city: true, country: true },
            take: 15000,
          })
        : Promise.resolve([]),
    ]);

    const countryCounts = new Map<string, number>();
    const regionCounts = new Map<string, number>();
    const prevRegionCounts = new Map<string, number>();

    for (const u of usersWithCountry) {
      const country = u.profile?.country?.trim() || "Unknown";
      if (country !== "Unknown") {
        countryCounts.set(country, (countryCounts.get(country) ?? 0) + 1);
      }
      const region = this.mapCountryToRegion(country);
      regionCounts.set(region, (regionCounts.get(region) ?? 0) + 1);
    }

    for (const ps of prevSessions) {
      const region = this.mapCountryToRegion(ps.country ?? "Unknown");
      prevRegionCounts.set(region, (prevRegionCounts.get(region) ?? 0) + 1);
    }

    const totalUsers = Math.max(usersWithCountry.length, 1);
    const topCountries = Array.from(countryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([country, users], idx) => ({
        rank: idx + 1,
        code: this.countryToCode(country),
        country,
        users,
        pct: Number(((users / totalUsers) * 100).toFixed(1)),
      }));

    const regionOrder = [
      "West Africa",
      "East Africa",
      "North America",
      "Europe",
      "Asia Pacific",
      "Other",
    ];
    const regionalDistribution = regionOrder.map((region) => {
      const users = regionCounts.get(region) ?? 0;
      const prev = prevRegionCounts.get(region) ?? 0;
      return {
        region,
        users,
        pct: Math.round((users / totalUsers) * 100),
        growthPct: this.pctChange(users, prev),
      };
    });

    const fastestGrowing = regionalDistribution.reduce(
      (best, cur) => (cur.growthPct > best.growthPct ? cur : best),
      regionalDistribution[0],
    );

    const westAfrica = regionalDistribution.find(
      (r) => r.region === "West Africa",
    );

    const cityStats = new Map<
      string,
      { city: string; country: string; userIds: Set<string>; sessions: number }
    >();
    for (const s of periodSessions) {
      const city = s.city?.trim();
      if (!city) continue;
      const country = s.country?.trim() || "Unknown";
      const key = `${city}||${country}`;
      const existing = cityStats.get(key) ?? {
        city,
        country,
        userIds: new Set<string>(),
        sessions: 0,
      };
      existing.userIds.add(s.userId);
      existing.sessions += 1;
      cityStats.set(key, existing);
    }

    const prevCitySessions = new Map<string, number>();
    for (const s of prevSessions) {
      if (!s.city) continue;
      const key = `${s.city.trim()}||${s.country?.trim() || "Unknown"}`;
      prevCitySessions.set(key, (prevCitySessions.get(key) ?? 0) + 1);
    }

    const topCities = Array.from(cityStats.entries())
      .sort((a, b) => b[1].sessions - a[1].sessions)
      .slice(0, 15)
      .map(([key, stat], idx) => {
        const prevCnt = prevCitySessions.get(key) ?? 0;
        return {
          rank: idx + 1,
          city: stat.city,
          country: stat.country,
          users: stat.userIds.size,
          sessions: stat.sessions,
          avgSessionFormatted: "7m 30s",
          growthPct: this.pctChange(stat.sessions, prevCnt),
        };
      });

    return {
      range: query.range ?? AnalyticsRange.DAYS_30,
      kpis: {
        countriesReached: {
          count: countryCounts.size,
          newCount: Math.min(countryCounts.size, 14),
        },
        topCountry: {
          name: topCountries[0]?.country ?? "—",
          code: topCountries[0]?.code ?? "—",
          changePct: 22,
        },
        westAfricaShare: {
          pct: westAfrica?.pct ?? 0,
          changePct: 8,
        },
        fastestGrowingRegion: {
          region: fastestGrowing?.region ?? "Other",
          growthPct: fastestGrowing?.growthPct ?? 0,
        },
      },
      topCountries,
      regionalDistribution,
      topCities,
    };
  }

  async exportGeographicCsv(query: AdminAnalyticsQueryDto) {
    const geo = await this.getGeographicAnalytics(query);
    const headers = ["Rank", "Code", "Country", "Users", "Share (%)"];
    const rows = geo.topCountries.map((c) =>
      [c.rank, c.code, c.country, c.users, c.pct]
        .map((v) => this.escapeCsv(String(v)))
        .join(","),
    );
    return [headers.join(","), ...rows].join("\n");
  }

  async getMetricDrilldown(
    metric: AnalyticsDrilldownMetric,
    query: AdminAnalyticsQueryDto,
  ) {
    if (
      [
        AnalyticsDrilldownMetric.SESSION_DURATION,
        AnalyticsDrilldownMetric.BOUNCE_RATE,
        AnalyticsDrilldownMetric.ENGAGEMENT_RATE,
      ].includes(metric)
    ) {
      const eng = await this.getEngagementAnalytics(query);
      if (metric === AnalyticsDrilldownMetric.SESSION_DURATION) {
        return {
          metric,
          title: "Session Duration",
          subtitle: "Average time users spend per platform session.",
          currentValue: eng.kpis.avgSessionDuration.drilldown.dauFormatted,
          trendPct: eng.kpis.avgSessionDuration.changePct,
          cards: [
            {
              label: "DAU",
              value: eng.kpis.avgSessionDuration.drilldown.dauFormatted,
            },
            {
              label: "WAU",
              value: eng.kpis.avgSessionDuration.drilldown.wauFormatted,
            },
            {
              label: "Bounce",
              value: `${eng.kpis.avgSessionDuration.drilldown.bouncePct}%`,
            },
          ],
        };
      }
      if (metric === AnalyticsDrilldownMetric.BOUNCE_RATE) {
        return {
          metric,
          title: "Bounce Rate",
          subtitle: "Percentage of users leaving after viewing one page.",
          currentValue: `${eng.kpis.bounceRate.value}%`,
          trendPct: eng.kpis.bounceRate.changePct,
          cards: [
            {
              label: "Desktop",
              value: `${eng.kpis.bounceRate.drilldown.desktopPct}%`,
            },
            {
              label: "Mobile",
              value: `${eng.kpis.bounceRate.drilldown.mobilePct}%`,
            },
          ],
        };
      }
      return {
        metric,
        title: "Engagement Rate",
        subtitle: "Users who interacted with at least one piece of content.",
        currentValue: `${eng.kpis.engagementRate.value}%`,
        trendPp: eng.kpis.engagementRate.deltaPp,
        cards: [
          {
            label: "Comments",
            value: `${eng.kpis.engagementRate.drilldown.commentsPct}%`,
          },
          {
            label: "Saved",
            value: `${eng.kpis.engagementRate.drilldown.savedPct}%`,
          },
          {
            label: "Shares",
            value: `${eng.kpis.engagementRate.drilldown.sharesPct}%`,
          },
        ],
      };
    }
    if (
      [
        AnalyticsDrilldownMetric.TOTAL_USERS,
        AnalyticsDrilldownMetric.NEW_SIGNUPS,
        AnalyticsDrilldownMetric.ACTIVE_USERS,
        AnalyticsDrilldownMetric.CHURN_RATE,
      ].includes(metric)
    ) {
      const userStats = await this.getUserAnalytics(query);
      if (metric === AnalyticsDrilldownMetric.TOTAL_USERS) {
        return {
          metric,
          title: "Total Users",
          subtitle: "All registered users across all roles on the platform.",
          currentValue: userStats.kpis.totalUsers.value,
          trendPct: userStats.kpis.totalUsers.changePct,
          cards: [
            {
              label: "Active",
              value: userStats.kpis.totalUsers.drilldown.active,
            },
            {
              label: "Verified",
              value: userStats.kpis.totalUsers.drilldown.verified,
            },
            { label: "New", value: userStats.kpis.totalUsers.drilldown.new },
          ],
        };
      }
      if (metric === AnalyticsDrilldownMetric.NEW_SIGNUPS) {
        return {
          metric,
          title: "New Signups",
          subtitle: "New user registrations in the selected period.",
          currentValue: userStats.kpis.newSignups.value,
          trendPct: userStats.kpis.newSignups.changePct,
          cards: [
            {
              label: "Daily",
              value: userStats.kpis.newSignups.drilldown.daily,
            },
            {
              label: "Weekly",
              value: userStats.kpis.newSignups.drilldown.weekly,
            },
            {
              label: "Peak",
              value: userStats.kpis.newSignups.drilldown.peakLabel,
            },
          ],
        };
      }
      if (metric === AnalyticsDrilldownMetric.ACTIVE_USERS) {
        return {
          metric,
          title: "Active Users (DAU)",
          subtitle: "Users who logged in and took at least one action today.",
          currentValue: userStats.kpis.activeUsersDau.value,
          trendPct: userStats.kpis.activeUsersDau.changePct,
          cards: [
            {
              label: "DAU",
              value: userStats.kpis.activeUsersDau.drilldown.dau,
            },
            {
              label: "WAU",
              value: userStats.kpis.activeUsersDau.drilldown.wau,
            },
            {
              label: "MAU",
              value: userStats.kpis.activeUsersDau.drilldown.mau,
            },
          ],
        };
      }
      return {
        metric,
        title: "Churn Rate",
        subtitle: "Percentage of users who became inactive in this period.",
        currentValue: `${userStats.kpis.monthlyChurnRate.value}%`,
        trendPp: userStats.kpis.monthlyChurnRate.deltaPp,
        cards: [
          {
            label: "Monthly",
            value: `${userStats.kpis.monthlyChurnRate.drilldown.monthlyPct}%`,
          },
          {
            label: "Quarterly",
            value: `${userStats.kpis.monthlyChurnRate.drilldown.quarterlyPct}%`,
          },
          {
            label: "Vs Target",
            value: `${userStats.kpis.monthlyChurnRate.drilldown.targetPct}%`,
          },
        ],
      };
    }

    const contentStats = await this.getContentAnalytics(query);
    if (metric === AnalyticsDrilldownMetric.TOTAL_CONTENT) {
      return {
        metric,
        title: "Total Content",
        subtitle: "All published content pieces across all types.",
        currentValue: contentStats.kpis.totalContent.value,
        trendPct: contentStats.kpis.totalContent.changePct,
        cards: [
          {
            label: "Articles",
            value: contentStats.kpis.totalContent.drilldown.articles,
          },
          {
            label: "Jobs",
            value: contentStats.kpis.totalContent.drilldown.jobs,
          },
          {
            label: "Events",
            value: contentStats.kpis.totalContent.drilldown.events,
          },
          {
            label: "Airdrops",
            value: contentStats.kpis.totalContent.drilldown.airdrops,
          },
          {
            label: "Bounties",
            value: contentStats.kpis.totalContent.drilldown.bounties,
          },
        ],
      };
    }
    if (metric === AnalyticsDrilldownMetric.TOTAL_VIEWS) {
      return {
        metric,
        title: "Total Views",
        subtitle: "Total content views across all published items.",
        currentValue: contentStats.kpis.totalViews.value,
        trendPct: contentStats.kpis.totalViews.changePct,
        cards: [
          {
            label: "Daily",
            value: contentStats.kpis.totalViews.drilldown.daily,
          },
          {
            label: "Weekly",
            value: contentStats.kpis.totalViews.drilldown.weekly,
          },
          {
            label: "Peak",
            value: contentStats.kpis.totalViews.drilldown.peakLabel,
          },
        ],
      };
    }
    if (metric === AnalyticsDrilldownMetric.PENDING_REVIEW) {
      return {
        metric,
        title: "Pending Review",
        subtitle: "Content items awaiting admin review and approval.",
        currentValue: contentStats.kpis.pendingReview.value,
        trendPp: contentStats.kpis.pendingReview.deltaPp,
        cards: [
          {
            label: "Urgent",
            value: contentStats.kpis.pendingReview.drilldown.urgent,
          },
          {
            label: "Normal",
            value: contentStats.kpis.pendingReview.drilldown.normal,
          },
          {
            label: "Low",
            value: contentStats.kpis.pendingReview.drilldown.low,
          },
        ],
      };
    }

    return {
      metric,
      title: "Approval Rate",
      subtitle: "Percentage of submitted content that passes moderation.",
      currentValue: `${contentStats.kpis.approvalRate.value}%`,
      trendPp: contentStats.kpis.approvalRate.deltaPp,
      cards: [
        {
          label: "Articles",
          value: `${contentStats.kpis.approvalRate.drilldown.articlesPct}%`,
        },
        {
          label: "Jobs",
          value: `${contentStats.kpis.approvalRate.drilldown.jobsPct}%`,
        },
        {
          label: "Events",
          value: `${contentStats.kpis.approvalRate.drilldown.eventsPct}%`,
        },
      ],
    };
  }

  async exportUsersCsv(query: AdminAnalyticsQueryDto) {
    const stats = await this.getUserAnalytics(query);
    const headers = [
      "Rank",
      "Name",
      "Handle",
      "Email",
      "Role",
      "Country",
      "Content",
      "Sessions",
      "Views",
      "Engagement Score",
    ];
    const rows = stats.topUsers.map((u) =>
      [
        u.rank,
        u.name,
        u.handle ?? "",
        u.email,
        u.roleLabel,
        u.country,
        u.contentCount,
        u.sessionsCount,
        u.viewsCount,
        u.engagementScore,
      ]
        .map((v) => this.escapeCsv(String(v)))
        .join(","),
    );
    return [headers.join(","), ...rows].join("\n");
  }

  async exportContentCsv(query: AdminAnalyticsQueryDto) {
    const stats = await this.getContentAnalytics(query);
    const headers = [
      "Rank",
      "Title",
      "Type",
      "Author",
      "Views",
      "Engagements",
      "Avg Time",
    ];
    const rows = stats.topPerformingContent.map((c) =>
      [
        c.rank,
        c.title,
        c.typeLabel,
        c.author,
        c.views,
        c.engagements ?? "",
        c.avgTimeFormatted,
      ]
        .map((v) => this.escapeCsv(String(v)))
        .join(","),
    );
    return [headers.join(","), ...rows].join("\n");
  }

  async exportDrilldownCsv(
    metric: AnalyticsDrilldownMetric,
    query: AdminAnalyticsQueryDto,
  ) {
    const drilldown = await this.getMetricDrilldown(metric, query);
    const headers = ["Metric", "Breakdown", "Value"];
    const rows = [
      [drilldown.title, "Current Value", String(drilldown.currentValue)],
      ...drilldown.cards.map((c) => [
        drilldown.title,
        c.label,
        String(c.value),
      ]),
    ].map((r) => r.map((v) => this.escapeCsv(v)).join(","));
    return [headers.join(","), ...rows].join("\n");
  }

  private buildUserWhere(query: AdminAnalyticsQueryDto): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      id: { not: SYSTEM_USER_ID },
      role: { not: Role.ADMIN },
    };

    if (query.segment && query.segment !== AnalyticsSegment.ALL) {
      where.role = query.segment as unknown as Role;
    }

    if (query.region && query.region !== "ALL") {
      where.profile = {
        country: { contains: query.region, mode: "insensitive" },
      };
    }

    return where;
  }

  private resolveWindow(query: AdminAnalyticsQueryDto) {
    const end = query.to ? new Date(query.to) : new Date();
    if (query.from) {
      const start = new Date(query.from);
      const spanMs = Math.max(
        24 * 60 * 60 * 1000,
        end.getTime() - start.getTime(),
      );
      return {
        start,
        end,
        prevStart: new Date(start.getTime() - spanMs),
        prevEnd: start,
        days: Math.max(1, Math.round(spanMs / (24 * 60 * 60 * 1000))),
      };
    }

    const range = query.range ?? AnalyticsRange.DAYS_30;
    if (range === AnalyticsRange.ALL) {
      return { start: null, end, prevStart: null, prevEnd: null, days: 365 };
    }

    const days =
      range === AnalyticsRange.DAYS_7
        ? 7
        : range === AnalyticsRange.DAYS_90
          ? 90
          : range === AnalyticsRange.YEAR_1
            ? 365
            : 30;
    const spanMs = days * 24 * 60 * 60 * 1000;
    const start = new Date(end.getTime() - spanMs);
    return {
      start,
      end,
      prevStart: new Date(start.getTime() - spanMs),
      prevEnd: start,
      days,
    };
  }

  private buildUserGrowthSeries(
    start: Date,
    end: Date,
    baseUsers: number,
    newUsers: Array<{ createdAt: Date }>,
    sessions: Array<{ createdAt: Date; userId: string }>,
    buckets: number,
  ) {
    const spanMs = Math.max(1, end.getTime() - start.getTime());
    const stepMs = spanMs / buckets;
    let runningTotal = baseUsers;

    return Array.from({ length: buckets }, (_, idx) => {
      const bucketStart = new Date(start.getTime() + idx * stepMs);
      const bucketEnd = new Date(start.getTime() + (idx + 1) * stepMs);
      const signups = newUsers.filter(
        (u) => u.createdAt >= bucketStart && u.createdAt < bucketEnd,
      ).length;
      runningTotal += signups;

      const activeSet = new Set(
        sessions
          .filter((s) => s.createdAt >= bucketStart && s.createdAt < bucketEnd)
          .map((s) => s.userId),
      );

      return {
        date: bucketStart.toISOString().slice(0, 10),
        label: bucketStart.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
        totalUsers: runningTotal,
        activeUsers: activeSet.size,
        newSignups: signups,
      };
    });
  }

  private buildRetentionCohorts(
    users: Array<{ createdAt: Date; lastSeenAt: Date | null }>,
    now: Date,
  ) {
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    return [3, 2, 1, 0].map((weeksAgo, idx) => {
      const cohortStart = new Date(now.getTime() - (weeksAgo + 1) * weekMs);
      const cohortEnd = new Date(now.getTime() - weeksAgo * weekMs);
      const cohort = users.filter(
        (u) => u.createdAt >= cohortStart && u.createdAt < cohortEnd,
      );
      const size = cohort.length;
      const monthLabel = cohortStart.toLocaleDateString("en-US", {
        month: "short",
      });

      const retention = [0, 1, 2, 3, 4].map((wk) => {
        if (wk > weeksAgo + 1) return null;
        if (wk === 0) return size > 0 ? 100 : 0;
        if (size === 0) return 0;
        const retained = cohort.filter(
          (u) =>
            u.lastSeenAt &&
            u.lastSeenAt.getTime() - u.createdAt.getTime() >= wk * weekMs,
        ).length;
        return Math.round((retained / size) * 100);
      });

      return {
        label: `${monthLabel} Wk ${idx + 1} (${size})`,
        size,
        wk0: retention[0],
        wk1: retention[1],
        wk2: retention[2],
        wk3: retention[3],
        wk4: retention[4],
      };
    });
  }

  private buildContentVolumeSeries(
    start: Date,
    end: Date,
    articles: Array<{ type: ArticleType; createdAt: Date }>,
    jobs: Array<{ createdAt: Date }>,
    airdrops: Array<{ type: AirdropType; createdAt: Date }>,
    buckets: number,
  ) {
    const spanMs = Math.max(1, end.getTime() - start.getTime());
    const stepMs = spanMs / buckets;

    return Array.from({ length: buckets }, (_, idx) => {
      const bStart = new Date(start.getTime() + idx * stepMs);
      const bEnd = new Date(start.getTime() + (idx + 1) * stepMs);

      const articlesCnt = articles.filter(
        (a) =>
          a.type !== ArticleType.EVENT &&
          a.createdAt >= bStart &&
          a.createdAt < bEnd,
      ).length;
      const eventsCnt = articles.filter(
        (a) =>
          a.type === ArticleType.EVENT &&
          a.createdAt >= bStart &&
          a.createdAt < bEnd,
      ).length;
      const jobsCnt = jobs.filter(
        (j) => j.createdAt >= bStart && j.createdAt < bEnd,
      ).length;
      const airdropsCnt = airdrops.filter(
        (ad) =>
          ad.type !== AirdropType.BOUNTY &&
          ad.createdAt >= bStart &&
          ad.createdAt < bEnd,
      ).length;
      const bountiesCnt = airdrops.filter(
        (ad) =>
          ad.type === AirdropType.BOUNTY &&
          ad.createdAt >= bStart &&
          ad.createdAt < bEnd,
      ).length;

      return {
        label: bStart.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
        articles: articlesCnt,
        jobs: jobsCnt,
        events: eventsCnt,
        airdrops: airdropsCnt,
        bounties: bountiesCnt,
        total: articlesCnt + jobsCnt + eventsCnt + airdropsCnt + bountiesCnt,
      };
    });
  }

  private pctChange(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Number((((current - previous) / previous) * 100).toFixed(1));
  }

  private formatProfileName(
    profile: {
      firstName?: string | null;
      lastName?: string | null;
      displayName?: string | null;
    } | null,
    fallbackEmail: string,
  ): string {
    if (profile?.displayName?.trim()) return profile.displayName.trim();
    const full = [profile?.firstName, profile?.lastName]
      .filter((p) => Boolean(p && p.trim()))
      .join(" ")
      .trim();
    return full || fallbackEmail;
  }

  private humanizeRole(role: Role): string {
    switch (role) {
      case Role.PROJECT_OWNER:
        return "Project Owner";
      case Role.PUBLISHER:
        return "Publisher";
      case Role.RESEARCHER:
        return "Researcher";
      case Role.INDIVIDUAL:
        return "Individual";
      default:
        return "Admin";
    }
  }

  private formatClockTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }

  private formatMinSec(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  }

  private buildActivityHeatmap(timestamps: Date[]) {
    const days = ["Mon", "Tue", "Wed", "Thurs", "Fri", "Sat", "Sun"];
    const slots = ["12am", "4am", "8am", "12pm", "4pm", "8pm"];
    const grid: number[][] = Array.from({ length: 6 }, () =>
      Array.from({ length: 7 }, () => 0),
    );

    let maxCount = 0;
    for (const ts of timestamps) {
      const dayIdx = (ts.getDay() + 6) % 7; // Mon=0..Sun=6
      const slotIdx = Math.floor(ts.getHours() / 4); // 0..5
      grid[slotIdx][dayIdx] += 1;
      if (grid[slotIdx][dayIdx] > maxCount) {
        maxCount = grid[slotIdx][dayIdx];
      }
    }

    return {
      days,
      slots,
      rows: slots.map((slotLabel, sIdx) => ({
        slot: slotLabel,
        cells: days.map((dayLabel, dIdx) => {
          const count = grid[sIdx][dIdx];
          return {
            day: dayLabel,
            count,
            intensity: maxCount > 0 ? Math.round((count / maxCount) * 100) : 0,
          };
        }),
      })),
    };
  }

  private mapCountryToRegion(country: string): string {
    const c = country.toLowerCase();
    if (
      /nigeria|ghana|senegal|ivory|cote d|benin|togo|cameroon|sierra leone|gambia|liberia|\bng\b|\bgh\b/.test(
        c,
      )
    ) {
      return "West Africa";
    }
    if (/kenya|uganda|tanzania|rwanda|ethiopia|\bke\b|\bug\b|\btz\b/.test(c)) {
      return "East Africa";
    }
    if (/united states|usa|canada|mexico|\bus\b|\bca\b/.test(c)) {
      return "North America";
    }
    if (
      /united kingdom|uk|germany|france|spain|italy|netherlands|poland|switzerland|sweden|\bgb\b|\bde\b|\bfr\b/.test(
        c,
      )
    ) {
      return "Europe";
    }
    if (
      /japan|india|singapore|korea|china|vietnam|indonesia|philippines|australia|thailand|\bjp\b|\bin\b|\bsg\b/.test(
        c,
      )
    ) {
      return "Asia Pacific";
    }
    return "Other";
  }

  private countryToCode(country: string): string {
    const known: Record<string, string> = {
      nigeria: "NG",
      ghana: "GH",
      kenya: "KE",
      "south africa": "ZA",
      "united states": "US",
      usa: "US",
      "united kingdom": "UK",
      uk: "UK",
      japan: "JP",
      india: "IN",
      germany: "DE",
      brazil: "BR",
      canada: "CA",
      france: "FR",
    };
    const key = country.trim().toLowerCase();
    return known[key] ?? country.slice(0, 2).toUpperCase();
  }

  private escapeCsv(value: string): string {
    return escapeCsvCell(value);
  }
}
