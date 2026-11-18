import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PostStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";

const DAY = 86_400_000;

const PROFILE_INCLUDE = {
  owner: { select: { id: true, isVerified: true } },
  teamMembers: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      user: {
        select: {
          id: true,
          profile: {
            select: {
              firstName: true,
              lastName: true,
              displayName: true,
              username: true,
              avatarKey: true,
              tagline: true,
              publisherTitle: true,
              twitter: true,
              linkedin: true,
              github: true,
              discord: true,
              telegram: true,
            },
          },
        },
      },
    },
  },
  investorEntries: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      user: {
        select: {
          id: true,
          profile: {
            select: {
              firstName: true,
              lastName: true,
              displayName: true,
              username: true,
              avatarKey: true,
              tagline: true,
              twitter: true,
              linkedin: true,
              github: true,
            },
          },
        },
      },
    },
  },
  roadmapItems: { orderBy: { sortOrder: "asc" as const } },
  audits: { orderBy: { sortOrder: "asc" as const } },
} satisfies Prisma.ProjectInclude;

export type ProjectForProfile = Prisma.ProjectGetPayload<{
  include: typeof PROFILE_INCLUDE;
}>;

@Injectable()
export class ProjectProfileService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private config: ConfigService,
    private notifications: NotificationsService,
  ) {}

  static readonly include = PROFILE_INCLUDE;

  // ─── URLs ─────────────────────────────────────────────────────────────────

  publicUrl(slug: string) {
    const base = this.config
      .get<string>("FRONTEND_URL", "http://localhost:5173")
      .replace(/\/$/, "");
    return `${base}/projects/${slug}`;
  }

  /** Turns a stored domain / URL / @handle into an absolute https URL. */
  private normalizeLink(
    platform: string,
    value: string,
    kind: "project" | "person",
  ): string {
    const v = value.trim();
    if (/^https?:\/\//i.test(v)) return v;
    if (
      /^[A-Za-z0-9.-]+\.[A-Za-z]{2,}([/?#]|$)/.test(v) &&
      !v.startsWith("@")
    ) {
      return `https://${v}`;
    }
    const h = v.replace(/^@/, "");
    switch (platform) {
      case "twitter":
        return `https://x.com/${h}`;
      case "github":
        return `https://github.com/${h}`;
      case "telegram":
        return `https://t.me/${h}`;
      case "discord":
        return `https://discord.gg/${h}`;
      case "linkedin":
        return kind === "person"
          ? `https://www.linkedin.com/in/${h}`
          : `https://www.linkedin.com/company/${h}`;
      case "medium":
        return `https://medium.com/@${h}`;
      case "youtube":
        return `https://youtube.com/@${h}`;
      default:
        return `https://${h}`;
    }
  }

  private linkList(
    links: Record<string, any> | null,
    kind: "project" | "person",
  ) {
    return Object.entries(links ?? {})
      .filter(([, v]) => typeof v === "string" && v.trim())
      .map(([platform, v]) => ({
        platform,
        label: String(v),
        url: this.normalizeLink(platform, String(v), kind),
      }));
  }

  // ─── Loading & access ─────────────────────────────────────────────────────

  async loadBySlug(slug: string) {
    const project = await this.prisma.project.findFirst({
      where: { slug, deletedAt: null },
      include: PROFILE_INCLUDE,
    });
    if (!project) throw new NotFoundException("Project not found");
    return project;
  }

  /** Public/unlisted published profiles are visible to everyone; the rest to the owner. */
  canView(
    project: { ownerId: string; status: PostStatus; visibility: string },
    viewer?: { id?: string; role?: string },
  ) {
    const isOwner =
      !!viewer?.id &&
      (viewer.id === project.ownerId || viewer.role === "ADMIN");
    if (isOwner) return true;
    return (
      project.status === PostStatus.PUBLISHED &&
      project.visibility !== "PRIVATE"
    );
  }

  async publicProfile(
    slug: string,
    viewer: { id?: string; role?: string } | undefined,
    ip: string,
  ) {
    const project = await this.loadBySlug(slug);
    if (!this.canView(project, viewer))
      throw new NotFoundException("Project not found");
    const isOwner = !!viewer?.id && viewer.id === project.ownerId;
    if (!isOwner) await this.trackView(project.id, ip, viewer?.id);
    return this.build(project, { viewerId: viewer?.id, owner: false });
  }

  async trackView(projectId: string, ip: string, userId?: string) {
    const key = `project-view:${projectId}:${ip}`;
    if (await this.redis.get(key)) return;
    await this.redis.set(key, "1", 3600);
    await this.prisma.$transaction([
      this.prisma.projectView.create({
        data: { projectId, ipAddress: ip, userId },
      }),
      this.prisma.project.update({
        where: { id: projectId },
        data: { viewCount: { increment: 1 } },
      }),
    ]);
  }

  // ─── Build ────────────────────────────────────────────────────────────────

  private pct(current?: number | null, past?: number | null): number | null {
    if (current == null || past == null || past === 0) return null;
    return Math.round(((current - past) / past) * 1000) / 10;
  }

  private num(v: Prisma.Decimal | number | null | undefined): number | null {
    return v == null ? null : Number(v);
  }

  private async snapshotBefore(projectId: string, ms: number) {
    return this.prisma.projectMetricSnapshot.findFirst({
      where: { projectId, createdAt: { lte: new Date(Date.now() - ms) } },
      orderBy: { createdAt: "desc" },
    });
  }

  private weekChange(now: number, prev: number): number | null {
    if (!prev) return null;
    return Math.round(((now - prev) / prev) * 1000) / 10;
  }

  private person(m: any) {
    const pr = m.user?.profile;
    const name =
      m.name ||
      pr?.displayName ||
      `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
      pr?.username ||
      null;
    const own = (m.links ?? {}) as Record<string, string>;
    const fromProfile: Record<string, string> = {};
    for (const k of ["twitter", "linkedin", "github", "discord", "telegram"]) {
      if (!own[k] && pr?.[k]) fromProfile[k] = pr[k];
    }
    return {
      id: m.id,
      userId: m.userId ?? null,
      name,
      title: m.title ?? pr?.publisherTitle ?? pr?.tagline ?? null,
      avatarKey: m.avatarKey ?? pr?.avatarKey ?? null,
      username: pr?.username ?? null,
      links: this.linkList({ ...fromProfile, ...own }, "person"),
    };
  }

  async build(
    p: ProjectForProfile,
    opts: { viewerId?: string; owner: boolean },
  ) {
    const now = Date.now();
    const [
      snapDay,
      snapWeek,
      viewsThisWeek,
      viewsPrevWeek,
      watchers,
      watchersThisWeek,
      watchersPrevWeek,
      followers,
      isFollowing,
      isWatching,
    ] = await Promise.all([
      this.snapshotBefore(p.id, DAY),
      this.snapshotBefore(p.id, 7 * DAY),
      this.prisma.projectView.count({
        where: { projectId: p.id, viewedAt: { gte: new Date(now - 7 * DAY) } },
      }),
      this.prisma.projectView.count({
        where: {
          projectId: p.id,
          viewedAt: {
            gte: new Date(now - 14 * DAY),
            lt: new Date(now - 7 * DAY),
          },
        },
      }),
      this.prisma.projectWatchlist.count({ where: { projectId: p.id } }),
      this.prisma.projectWatchlist.count({
        where: { projectId: p.id, createdAt: { gte: new Date(now - 7 * DAY) } },
      }),
      this.prisma.projectWatchlist.count({
        where: {
          projectId: p.id,
          createdAt: {
            gte: new Date(now - 14 * DAY),
            lt: new Date(now - 7 * DAY),
          },
        },
      }),
      this.prisma.publisherFollower.count({
        where: { publisherId: p.ownerId },
      }),
      opts.viewerId
        ? this.prisma.publisherFollower
            .findUnique({
              where: {
                publisherId_followerId: {
                  publisherId: p.ownerId,
                  followerId: opts.viewerId,
                },
              },
              select: { id: true },
            })
            .then(Boolean)
        : Promise.resolve(false),
      opts.viewerId
        ? this.prisma.projectWatchlist
            .findUnique({
              where: {
                projectId_userId: { projectId: p.id, userId: opts.viewerId },
              },
              select: { id: true },
            })
            .then(Boolean)
        : Promise.resolve(false),
    ]);

    const tvl = this.num(p.tvl);
    const price = this.num(p.tokenPrice);
    const mcap = this.num(p.marketCap);
    const circ = this.num(p.circulatingSupply);
    const total = this.num(p.totalSupply);

    const legacyAudit =
      !p.audits.length && p.auditFirm
        ? [
            {
              id: null,
              firm: p.auditFirm,
              completedAt: p.auditCompletedAt,
              status: p.auditStatus,
              reportUrl: null,
              notes: null,
              critical: p.auditCriticalCount ?? 0,
              high: p.auditHighCount ?? 0,
              medium: p.auditMediumCount ?? 0,
              low: p.auditLowCount ?? 0,
            },
          ]
        : [];

    const links = (p.socialLinks ?? {}) as Record<string, any>;
    const socials = { ...links };
    if (!socials.website && p.websiteUrl) socials.website = p.websiteUrl;

    const profile: Record<string, any> = {
      id: p.id,
      slug: p.slug,
      publicUrl: this.publicUrl(p.slug),
      name: p.name,
      tokenTicker: p.tokenTicker,
      tagline: p.tagline,
      verified: p.owner.isVerified,
      status: p.status,
      visibility: p.visibility,
      inDirectory:
        p.status === PostStatus.PUBLISHED && p.visibility === "PUBLIC",
      logo: { key: p.logoKey, emoji: p.logoEmoji, theme: p.logoTheme },
      coverKey: p.bannerKey,
      stage: p.stage,
      networks: p.networks.length
        ? p.networks
        : p.blockchain
          ? [p.blockchain]
          : [],
      category: p.category,
      subCategories: p.subCategories,
      tags: p.tags,
      about: {
        shortDescription: p.shortDescription,
        description: p.description,
        keyFacts: {
          foundedYear: p.foundedYear,
          hqRegion: p.hqRegion,
          stage: p.stage,
          tvl,
          protocolVersion: p.protocolVersion,
          license: p.license,
          teamSize: p.teamSize,
        },
      },
      metrics: {
        tvl: { value: tvl, change7d: this.pct(tvl, this.num(snapWeek?.tvl)) },
        tokenPrice: {
          value: price,
          change24h: this.pct(price, this.num(snapDay?.tokenPrice)),
        },
        circulatingSupply: { value: circ, ofTotal: total },
        marketCap: {
          value: mcap,
          change7d: this.pct(mcap, this.num(snapWeek?.marketCap)),
        },
        profileViews: {
          value: p.viewCount,
          changeWeek: this.weekChange(viewsThisWeek, viewsPrevWeek),
        },
        watchlisting: {
          value: watchers,
          changeWeek: this.weekChange(watchersThisWeek, watchersPrevWeek),
        },
      },
      tokenomics: {
        tokenName: p.tokenName,
        tokenStandard: p.tokenStandard,
        totalSupply: total,
        circulatingSupply: circ,
        tokenPrice: price,
        marketCap: mcap,
        distribution: p.tokenDistribution ?? [],
      },
      roadmap: p.roadmapItems.map((r) => ({
        id: r.id,
        period: r.period,
        title: r.title,
        description: r.description,
        status: r.status,
      })),
      team: p.teamMembers.map((m) => this.person(m)),
      investors: p.investorEntries.map((m) => this.person(m)),
      links: this.linkList(socials, "project"),
      documents: {
        whitepaperKey: p.whitepaperKey,
        whitepaperUrl: p.whitepaperUrl,
        pitchDeckKey: p.pitchDeckKey,
        pitchDeckUrl: p.pitchDeckUrl,
        introVideoUrl: p.introVideoUrl,
      },
      audits: [...p.audits, ...legacyAudit].map((a) => ({
        id: a.id,
        firm: a.firm,
        completedAt: a.completedAt,
        status: a.status,
        reportUrl: a.reportUrl,
        notes: a.notes,
        counts: {
          critical: a.critical,
          high: a.high,
          medium: a.medium,
          low: a.low,
        },
      })),
      community: { followers, watchers },
      viewer: {
        isOwner: !!opts.viewerId && opts.viewerId === p.ownerId,
        isFollowing,
        isWatching,
      },
      seo: {
        title: p.seoTitle ?? p.name,
        description: p.seoDescription ?? p.shortDescription ?? p.tagline,
        ogImageKey: p.ogImageKey ?? p.bannerKey,
      },
    };

    // What the owner chose not to show publicly is removed from the public view
    // (the owner dashboard always gets everything).
    if (!opts.owner) {
      if (!p.showTeam) profile.team = [];
      if (!p.showTokenomics) {
        profile.tokenomics = null;
        profile.metrics.tokenPrice = null;
        profile.metrics.circulatingSupply = null;
        profile.metrics.marketCap = null;
      }
      if (!p.allowWatchlist) {
        profile.metrics.watchlisting = null;
        profile.community.watchers = null;
      }
    } else {
      profile.settings = {
        publicProfile: p.visibility !== "PRIVATE",
        showInSearch: p.visibility === "PUBLIC",
        showApplicantCounts: p.showApplicantCounts,
        showTeam: p.showTeam,
        showTokenomics: p.showTokenomics,
        allowWatchlist: p.allowWatchlist,
        isOffline: p.visibility === "PRIVATE",
      };
    }

    if (opts.owner) {
      profile.completeness = this.completeness(p);
      profile.directoryStats = await this.directoryStats(p, followers);
    }
    return profile;
  }

  // ─── Completeness ─────────────────────────────────────────────────────────

  completeness(p: ProjectForProfile) {
    const social = Object.values(
      (p.socialLinks ?? {}) as Record<string, any>,
    ).filter((v) => typeof v === "string" && v.trim()).length;
    const items = [
      {
        key: "name_logo",
        label: "Project name & logo",
        done: !!p.name && !!(p.logoKey || p.logoEmoji),
      },
      {
        key: "tagline_description",
        label: "Tagline & description",
        done: !!p.tagline && !!p.description,
      },
      {
        key: "category_networks",
        label: "Category & networks",
        done: !!p.category && (p.networks.length > 0 || !!p.blockchain),
      },
      {
        key: "social",
        label: "Social media links",
        done: social > 0 || !!p.websiteUrl,
      },
      {
        key: "team",
        label: "Team members added",
        done: p.teamMembers.length > 0,
      },
      {
        key: "tokenomics",
        label: "Tokenomics published",
        done:
          p.totalSupply != null &&
          Array.isArray(p.tokenDistribution) &&
          p.tokenDistribution.length > 0,
      },
      {
        key: "whitepaper",
        label: "White paper uploaded",
        done: !!(p.whitepaperKey || p.whitepaperUrl),
        optional: true,
      },
      {
        key: "pitch_deck",
        label: "Pitch deck added",
        done: !!(p.pitchDeckKey || p.pitchDeckUrl),
        optional: true,
      },
      {
        key: "roadmap",
        label: "Roadmap published",
        done: p.roadmapItems.length > 0,
      },
      {
        key: "video",
        label: "Video introduction",
        done: !!p.introVideoUrl,
        optional: true,
      },
    ];
    const done = items.filter((i) => i.done).length;
    return { score: Math.round((done / items.length) * 100), items };
  }

  /** Everything required to publish (the starred fields in the editor). */
  publishBlockers(p: {
    name?: string | null;
    description?: string | null;
    shortDescription?: string | null;
    category?: string | null;
    networks?: string[] | null;
    blockchain?: string | null;
    logoKey?: string | null;
    logoEmoji?: string | null;
    bannerKey?: string | null;
    tags?: string[] | null;
  }) {
    const missing: string[] = [];
    if (!p.name) missing.push("project name");
    if (!p.shortDescription && !p.description) missing.push("description");
    if (!p.category) missing.push("category");
    if (!p.networks?.length && !p.blockchain)
      missing.push("supported networks");
    if (!p.logoKey && !p.logoEmoji) missing.push("logo");
    if (!p.bannerKey) missing.push("cover banner");
    if (!p.tags?.length) missing.push("tags");
    return missing;
  }

  private async directoryStats(p: ProjectForProfile, followers: number) {
    const base = {
      ownerId: p.ownerId,
      deletedAt: null,
      status: PostStatus.PUBLISHED,
    };
    const [articles, airdrops, programs, jobs, events] = await Promise.all([
      this.prisma.article.count({
        where: {
          authorId: p.ownerId,
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          type: { not: "EVENT" },
        },
      }),
      this.prisma.airdrop.count({ where: base }),
      this.prisma.ambassadorProgram.count({ where: base }),
      this.prisma.jobPost.count({ where: base }),
      this.prisma.article.count({
        where: {
          authorId: p.ownerId,
          deletedAt: null,
          status: PostStatus.PUBLISHED,
          type: "EVENT",
        },
      }),
    ]);
    return {
      profileViews: p.viewCount,
      followers,
      articles,
      airdrops,
      programs,
      jobPosts: jobs,
      events,
    };
  }

  // ─── Feed, tabs, similar ──────────────────────────────────────────────────

  async feed(slug: string, viewer?: { id?: string; role?: string }) {
    const project = await this.loadBySlug(slug);
    if (!this.canView(project, viewer))
      throw new NotFoundException("Project not found");
    const o = project.ownerId;
    const pub = { deletedAt: null, status: PostStatus.PUBLISHED };

    const [articles, airdrops, jobs, programs, events] = await Promise.all([
      this.prisma.article.findMany({
        where: { authorId: o, ...pub, type: { not: "EVENT" } },
        orderBy: { publishedAt: "desc" },
        take: 4,
        select: {
          id: true,
          slug: true,
          title: true,
          publishedAt: true,
          createdAt: true,
          viewCount: true,
        },
      }),
      this.prisma.airdrop.findMany({
        where: { ownerId: o, ...pub },
        orderBy: { publishedAt: "desc" },
        take: 4,
        include: { _count: { select: { participants: true } } },
      }),
      this.prisma.jobPost.findMany({
        where: { ownerId: o, ...pub },
        orderBy: { publishedAt: "desc" },
        take: 4,
        include: { _count: { select: { applications: true } } },
      }),
      this.prisma.ambassadorProgram.findMany({
        where: { ownerId: o, ...pub },
        orderBy: { publishedAt: "desc" },
        take: 4,
      }),
      this.prisma.article.findMany({
        where: { authorId: o, ...pub, type: "EVENT" },
        orderBy: { publishedAt: "desc" },
        take: 4,
        select: {
          id: true,
          slug: true,
          title: true,
          publishedAt: true,
          createdAt: true,
          eventDate: true,
        },
      }),
    ]);

    const items = [
      ...articles.map((a) => ({
        type: "ARTICLE" as const,
        id: a.id,
        slug: a.slug,
        title: a.title,
        date: a.publishedAt ?? a.createdAt,
        meta: { views: a.viewCount },
      })),
      ...airdrops.map((a) => ({
        type: "AIRDROP" as const,
        id: a.id,
        slug: a.slug,
        title: a.title,
        date: a.publishedAt ?? a.createdAt,
        meta: {
          participants: a._count.participants,
          maxParticipants: a.maxParticipants,
        },
      })),
      ...jobs.map((j) => ({
        type: "JOB" as const,
        id: j.id,
        slug: j.slug,
        title: j.title,
        date: j.publishedAt ?? j.createdAt,
        meta: {
          jobType: j.jobType,
          workMode: j.locationType,
          applicants:
            j.showApplicantCount && project.showApplicantCounts
              ? j._count.applications
              : null,
        },
      })),
      ...programs.map((p) => ({
        type: "PROGRAM" as const,
        id: p.id,
        slug: p.slug,
        title: p.title,
        date: p.publishedAt ?? p.createdAt,
        meta: { maxSlots: p.maxParticipants },
      })),
      ...events.map((e) => ({
        type: "EVENT" as const,
        id: e.id,
        slug: e.slug,
        title: e.title,
        date: e.publishedAt ?? e.createdAt,
        meta: { startAt: e.eventDate },
      })),
    ]
      .sort((a, b) => b.date.getTime() - a.date.getTime())
      .slice(0, 8);

    return { items };
  }

  async latest(
    slug: string,
    type: string,
    viewer?: { id?: string; role?: string },
    limit = 6,
  ) {
    const project = await this.loadBySlug(slug);
    if (!this.canView(project, viewer))
      throw new NotFoundException("Project not found");
    const o = project.ownerId;
    const pub = { deletedAt: null, status: PostStatus.PUBLISHED };
    const take = Math.min(Math.max(limit, 1), 12);
    const now = new Date();

    switch (type) {
      case "articles": {
        const rows = await this.prisma.article.findMany({
          where: {
            authorId: o,
            ...pub,
            type: { not: "EVENT" },
            visibility: "PUBLIC",
          },
          orderBy: { publishedAt: "desc" },
          take,
          include: { category: { select: { name: true } } },
        });
        return rows.map((a) => ({
          id: a.id,
          slug: a.slug,
          title: a.title,
          category: a.category?.name ?? a.type,
          publishedAt: a.publishedAt,
          views: a.viewCount,
          readMinutes: Math.max(
            1,
            Math.round(a.content.split(/\s+/).length / 200),
          ),
          coverImageKey: a.coverImageKey,
        }));
      }
      case "airdrops": {
        const rows = await this.prisma.airdrop.findMany({
          where: { ownerId: o, ...pub },
          orderBy: { publishedAt: "desc" },
          take,
          include: { _count: { select: { participants: true } } },
        });
        return rows.map((a) => ({
          id: a.id,
          slug: a.slug,
          title: a.title,
          status:
            a.startDate > now
              ? "UPCOMING"
              : a.endDate && a.endDate < now
                ? "ENDED"
                : "ACTIVE",
          rewardType: a.rewardType,
          tokenName: a.tokenName,
          perParticipantCap: a.perParticipantCap?.toString() ?? null,
          startDate: a.startDate,
          endDate: a.endDate,
          participants: project.showApplicantCounts
            ? a._count.participants
            : null,
          maxParticipants: a.maxParticipants,
        }));
      }
      case "jobs": {
        const rows = await this.prisma.jobPost.findMany({
          where: { ownerId: o, ...pub, pausedAt: null },
          orderBy: { publishedAt: "desc" },
          take,
        });
        return rows.map((j) => ({
          id: j.id,
          slug: j.slug,
          title: j.title,
          jobType: j.jobType,
          workMode: j.locationType,
          department: j.department,
          salary: j.showSalary ? (j.salaryRange ?? null) : null,
          salaryMin: j.showSalary ? (j.salaryMin?.toString() ?? null) : null,
          salaryMax: j.showSalary ? (j.salaryMax?.toString() ?? null) : null,
          salaryCurrency: j.showSalary ? j.salaryCurrency : null,
          skills: j.skills.length
            ? j.skills
            : (j.requiredSkills ?? "")
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
          deadline: j.deadline,
        }));
      }
      case "programs": {
        const rows = await this.prisma.ambassadorProgram.findMany({
          where: { ownerId: o, ...pub, closedAt: null },
          orderBy: { publishedAt: "desc" },
          take,
        });
        const counts = await this.prisma.ambassadorApplication.groupBy({
          by: ["programId"],
          where: {
            programId: { in: rows.map((r) => r.id) },
            status: { in: ["accepted", "selected"] },
            removedAt: null,
            withdrawnAt: null,
          },
          _count: { _all: true },
        });
        const accepted = new Map(
          counts.map((c) => [c.programId, c._count._all]),
        );
        return rows.map((p) => {
          const filled = accepted.get(p.id) ?? 0;
          return {
            id: p.id,
            slug: p.slug,
            title: p.title,
            status:
              p.maxParticipants && filled >= p.maxParticipants
                ? "FULL"
                : "ACTIVE",
            regionTags: p.regionTags,
            compensationType: p.compensationType,
            rewards: p.rewards,
            slotsFilled: project.showApplicantCounts ? filled : null,
            maxSlots: p.maxParticipants,
          };
        });
      }
      case "events": {
        const rows = await this.prisma.article.findMany({
          where: { authorId: o, ...pub, type: "EVENT", visibility: "PUBLIC" },
          orderBy: { eventDate: "desc" },
          take,
          include: { eventProfile: true },
        });
        const counts = await this.prisma.eventRegistration.groupBy({
          by: ["articleId"],
          where: {
            articleId: { in: rows.map((r) => r.id) },
            status: "CONFIRMED",
          },
          _count: { _all: true },
        });
        const attending = new Map(
          counts.map((c) => [c.articleId, c._count._all]),
        );
        return rows.map((e) => {
          const start = e.eventDate;
          const end =
            e.eventProfile?.endAt ??
            (start ? new Date(start.getTime() + 3 * 3_600_000) : null);
          const status = e.eventProfile?.cancelledAt
            ? "CANCELLED"
            : !start || start > now
              ? "UPCOMING"
              : end && end >= now
                ? "LIVE"
                : "PAST";
          return {
            id: e.id,
            slug: e.slug,
            title: e.title,
            status,
            eventKind: e.eventProfile?.eventKind ?? null,
            format: e.eventProfile?.format ?? null,
            startAt: start,
            timezone: e.eventProfile?.timezone ?? null,
            location: e.eventProfile?.platform ?? e.venue ?? null,
            attending:
              e.eventProfile?.showAttendeeCount === false
                ? null
                : (attending.get(e.id) ?? 0),
            capacity: e.capacity,
            tags: e.tags,
          };
        });
      }
      default:
        throw new BadRequestException(
          "type must be articles, airdrops, jobs, programs or events",
        );
    }
  }

  async similar(slug: string, viewer?: { id?: string; role?: string }) {
    const project = await this.loadBySlug(slug);
    if (!this.canView(project, viewer))
      throw new NotFoundException("Project not found");
    const rows = await this.prisma.project.findMany({
      where: {
        id: { not: project.id },
        deletedAt: null,
        status: PostStatus.PUBLISHED,
        visibility: "PUBLIC",
        ...(project.category && { category: project.category }),
      },
      orderBy: { viewCount: "desc" },
      take: 3,
    });
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      logo: { key: r.logoKey, emoji: r.logoEmoji, theme: r.logoTheme },
      category: r.category,
      stage: r.stage,
      tagline: r.tagline,
    }));
  }

  // ─── Viewer actions ───────────────────────────────────────────────────────

  private async publicProject(id: string) {
    const project = await this.prisma.project.findFirst({
      where: {
        id,
        deletedAt: null,
        status: PostStatus.PUBLISHED,
        visibility: { not: "PRIVATE" },
      },
      select: { id: true, ownerId: true },
    });
    if (!project) throw new NotFoundException("Project not found");
    return project;
  }

  async toggleWatchlist(projectId: string, userId: string) {
    await this.publicProject(projectId);
    const allowed = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { allowWatchlist: true },
    });
    if (!allowed?.allowWatchlist) {
      throw new ForbiddenException("This project doesn't accept watchlists");
    }
    const existing = await this.prisma.projectWatchlist.findUnique({
      where: { projectId_userId: { projectId, userId } },
    });
    if (existing)
      await this.prisma.projectWatchlist.delete({ where: { id: existing.id } });
    else
      await this.prisma.projectWatchlist.create({
        data: { projectId, userId },
      });
    return {
      watching: !existing,
      watchers: await this.prisma.projectWatchlist.count({
        where: { projectId },
      }),
    };
  }

  /** Following a project follows its owner, so launch notifications reach them. */
  async toggleFollow(projectId: string, userId: string) {
    const project = await this.publicProject(projectId);
    if (project.ownerId === userId) {
      throw new ForbiddenException("You can't follow your own project");
    }
    const key = { publisherId: project.ownerId, followerId: userId };
    const existing = await this.prisma.publisherFollower.findUnique({
      where: { publisherId_followerId: key },
    });
    if (existing)
      await this.prisma.publisherFollower.delete({
        where: { id: existing.id },
      });
    else {
      await this.prisma.publisherFollower.create({ data: key });
      this.notifications
        .notify(
          project.ownerId,
          "NEW_FOLLOWER",
          "New follower",
          "Someone started following your project",
          { projectId },
        )
        .catch(() => {});
    }
    return {
      following: !existing,
      followers: await this.prisma.publisherFollower.count({
        where: { publisherId: project.ownerId },
      }),
    };
  }
}
