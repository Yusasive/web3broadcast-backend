import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";

@Injectable()
export class PublisherProfileService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  // ─── Public Profile ──────────────────────────────────────────────────────────

  async getPublicProfile(username: string, viewerId?: string) {
    const profile = await this.prisma.userProfile.findUnique({
      where: { username },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            isVerified: true,
            createdAt: true,
            walletConnections: {
              where: { isPrimary: true },
              select: { walletAddress: true },
              take: 1,
            },
            settings: {
              select: {
                publicProfile: true,
                displayWallet: true,
                showActivityHistory: true,
                showMetrics: true,
                displayAsVerified: true,
              },
            },
            publisherBadges: {
              select: { badgeType: true, awardedAt: true },
              orderBy: { awardedAt: "desc" },
            },
            _count: {
              select: {
                publisherFollowers: true,
                followingPublishers: true,
                articles: { where: { status: "PUBLISHED", deletedAt: null } },
                researchPapers: {
                  where: { status: "PUBLISHED", deletedAt: null },
                },
              },
            },
          },
        },
      },
    });

    if (!profile) throw new NotFoundException("Publisher not found");

    const settings = profile.user.settings;

    // Respect privacy settings — only surface if public profile is enabled
    if (settings && !settings.publicProfile && viewerId !== profile.user.id) {
      throw new ForbiddenException("This profile is private");
    }

    // Wallet addresses — only if displayWallet is enabled
    const wallets = settings?.displayWallet
      ? await this.prisma.walletConnection.findMany({
          where: { userId: profile.user.id },
          select: { walletAddress: true, walletType: true, isPrimary: true },
        })
      : [];

    // Activity timeline — only if showActivityHistory is enabled
    const activities =
      settings?.showActivityHistory || viewerId === profile.user.id
        ? await this.prisma.publisherActivity.findMany({
            where: { userId: profile.user.id },
            orderBy: { createdAt: "desc" },
            take: 20,
          })
        : [];

    // Contributions — ambassador programs they participated in
    const contributions = await this.prisma.ambassadorApplication.count({
      where: {
        applicantId: profile.user.id,
        status: "accepted",
        withdrawnAt: null,
      },
    });

    // Published content — recent articles and research papers, merged and sorted
    const [recentArticles, recentPapers] = await Promise.all([
      this.prisma.article.findMany({
        where: {
          authorId: profile.user.id,
          status: "PUBLISHED",
          deletedAt: null,
        },
        select: {
          id: true,
          title: true,
          slug: true,
          viewCount: true,
          publishedAt: true,
        },
        orderBy: { publishedAt: "desc" },
        take: 10,
      }),
      this.prisma.researchPaper.findMany({
        where: {
          authorId: profile.user.id,
          status: "PUBLISHED",
          deletedAt: null,
        },
        select: {
          id: true,
          title: true,
          viewCount: true,
          publicationDate: true,
        },
        orderBy: { publicationDate: "desc" },
        take: 10,
      }),
    ]);

    const publishedContent = [
      ...recentArticles.map((a) => ({
        id: a.id,
        type: "Article" as const,
        title: a.title,
        slug: a.slug,
        views: a.viewCount,
        publishedAt: a.publishedAt,
      })),
      ...recentPapers.map((p) => ({
        id: p.id,
        type: "Research Paper" as const,
        title: p.title,
        slug: null,
        views: p.viewCount,
        publishedAt: p.publicationDate,
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.publishedAt ?? 0).getTime() -
          new Date(a.publishedAt ?? 0).getTime(),
      )
      .slice(0, 10);

    // Web3 Authority — badges of trust derived from verification, wallet, and output
    const primaryWallet = profile.user.walletConnections[0]?.walletAddress;
    const web3Authority = [
      {
        label: "Verified Web3 Publisher",
        achieved: profile.user.isVerified,
      },
      {
        label: "On-chain identity confirmed",
        achieved: !!primaryWallet,
      },
      {
        label: "Contributor to ecosystem research",
        achieved: contributions > 0,
      },
      {
        label: "Published multi-network reports",
        achieved: profile.user._count.researchPapers > 0,
      },
    ];

    // Is the viewer following this publisher?
    const isFollowing = viewerId
      ? !!(await this.prisma.publisherFollower.findUnique({
          where: {
            publisherId_followerId: {
              publisherId: profile.user.id,
              followerId: viewerId,
            },
          },
        }))
      : false;

    return {
      id: profile.user.id,
      username: profile.username,
      displayName: profile.displayName,
      firstName: profile.firstName,
      lastName: profile.lastName,
      bio: profile.bio,
      location: profile.location,
      avatarKey: profile.avatarKey,
      publisherTitle: profile.publisherTitle,
      tagline: profile.tagline,
      expertiseFocus: profile.expertiseFocus,
      twitter: profile.twitter,
      linkedin: profile.linkedin,
      website: profile.website,
      walletAddress: settings?.displayWallet ? (primaryWallet ?? null) : null,
      role: profile.user.role,
      isVerified: profile.user.isVerified,
      displayAsVerified: settings?.displayAsVerified ?? false,
      joinedAt: profile.user.createdAt,
      stats: {
        publications: profile.user._count.articles,
        followers: profile.user._count.publisherFollowers,
        following: profile.user._count.followingPublishers,
        researchReports: profile.user._count.researchPapers,
        contributions,
      },
      badges: profile.user.publisherBadges,
      wallets,
      publishedContent,
      web3Authority,
      activityTimeline: activities,
      isFollowing,
    };
  }

  // ─── Follow / Unfollow ───────────────────────────────────────────────────────

  async toggleFollow(publisherUsername: string, followerId: string) {
    const publisherProfile = await this.prisma.userProfile.findUnique({
      where: { username: publisherUsername },
      select: { userId: true },
    });
    if (!publisherProfile) throw new NotFoundException("Publisher not found");

    const publisherId = publisherProfile.userId;

    if (publisherId === followerId) {
      throw new ForbiddenException("You cannot follow yourself");
    }

    const existing = await this.prisma.publisherFollower.findUnique({
      where: {
        publisherId_followerId: { publisherId, followerId },
      },
    });

    if (existing) {
      // Unfollow
      await this.prisma.publisherFollower.delete({
        where: { id: existing.id },
      });

      // Check and remove FOLLOWER_MILESTONE activity if count drops below threshold
      const newCount = await this.prisma.publisherFollower.count({
        where: { publisherId },
      });
      await this._checkFollowerMilestone(publisherId, newCount);

      return { following: false };
    }

    // Follow
    await this.prisma.publisherFollower.create({
      data: { publisherId, followerId },
    });
    this.notifications
      .notify(
        publisherId,
        "NEW_FOLLOWER",
        "New follower",
        "Someone started following you",
        { followerId },
      )
      .catch(() => {});

    const newCount = await this.prisma.publisherFollower.count({
      where: { publisherId },
    });
    await this._checkFollowerMilestone(publisherId, newCount);

    return { following: true };
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  private async _checkFollowerMilestone(publisherId: string, count: number) {
    const milestones = [10, 50, 100, 500, 1000, 5000, 10000];
    if (!milestones.includes(count)) return;

    // Idempotent — upsert so duplicates don't accumulate
    const existing = await this.prisma.publisherActivity.findFirst({
      where: {
        userId: publisherId,
        type: "FOLLOWER_MILESTONE",
        title: { contains: `${count}` },
      },
    });
    if (existing) return;

    await this.prisma.publisherActivity.create({
      data: {
        userId: publisherId,
        type: "FOLLOWER_MILESTONE",
        title: `Reached ${count.toLocaleString()} followers`,
        metadata: { count },
      },
    });
  }
}
