import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  AccountStatus,
  Prisma,
  Role,
  VerificationRequestStatus,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import { RedisService } from "../../redis/redis.service";
import { MessagingService } from "../messaging/messaging.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  AdminBadgeRequestsQueryDto,
  AdminRevokedBadgesQueryDto,
  AdminVerifiedAccountsQueryDto,
  ManualBadgeGrantDto,
  RevokeBadgeDto,
} from "./dto/admin-badges.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
const BADGES_SUMMARY_CACHE_KEY = "admin:badges:summary";
const BADGES_SUMMARY_TTL_SECONDS = 60;
const URGENT_REQUEST_HOURS = 48;
const ACCOUNT_AGE_DAYS_THRESHOLD = 90;
const EXPORT_MAX_ROWS = 5000;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROLE_BADGE_LABELS: Record<Role, string> = {
  [Role.PROJECT_OWNER]: "Verified Project Owner",
  [Role.PUBLISHER]: "Verified Publisher",
  [Role.RESEARCHER]: "Verified Researcher",
  [Role.INDIVIDUAL]: "Verified Individual",
  [Role.ADMIN]: "Verified Admin",
};

const USER_BADGE_INCLUDE = {
  profile: {
    select: {
      firstName: true,
      lastName: true,
      displayName: true,
      username: true,
      avatarKey: true,
      avatarColor: true,
      country: true,
      location: true,
      bio: true,
      twitter: true,
      linkedin: true,
      github: true,
      website: true,
      telegram: true,
    },
  },
  _count: {
    select: {
      articles: { where: { deletedAt: null } },
      researchPapers: { where: { deletedAt: null } },
      projects: { where: { deletedAt: null } },
      jobPosts: { where: { deletedAt: null } },
      airdrops: { where: { deletedAt: null } },
      ambassadorPrograms: { where: { deletedAt: null } },
      articleComments: { where: { deletedAt: null } },
      sessions: true,
    },
  },
} as const;

type UserWithBadgeMeta = Prisma.UserGetPayload<{
  include: typeof USER_BADGE_INCLUDE;
}>;

@Injectable()
export class AdminBadgesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly messagingService: MessagingService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.redisService.del(BADGES_SUMMARY_CACHE_KEY),
      this.redisService.del("admin:users:summary"),
      this.redisService.delPattern("admin:dashboard:overview:*"),
      this.redisService.del("admin:dashboard:stats"),
    ]);
  }

  async getSummary() {
    const cached = await this.redisService.getJson<Record<string, unknown>>(
      BADGES_SUMMARY_CACHE_KEY,
    );
    if (cached) return cached;

    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const weekAgo = new Date(now.getTime() - 7 * dayMs);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * dayMs);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * dayMs);
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );

    const [
      pendingCount,
      pendingNewThisWeek,
      verifiedCount,
      approvedCurrent30d,
      approvedPrev30d,
      revokedLogs,
      revokedThisMonthCount,
    ] = await Promise.all([
      this.prisma.verificationRequest.count({
        where: { status: VerificationRequestStatus.PENDING },
      }),
      this.prisma.verificationRequest.count({
        where: {
          status: VerificationRequestStatus.PENDING,
          createdAt: { gte: weekAgo },
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          isVerified: true,
          id: { not: SYSTEM_USER_ID },
        },
      }),
      this.prisma.verificationRequest.findMany({
        where: {
          status: VerificationRequestStatus.APPROVED,
          reviewedAt: { gte: thirtyDaysAgo },
        },
        select: { createdAt: true, reviewedAt: true },
      }),
      this.prisma.verificationRequest.findMany({
        where: {
          status: VerificationRequestStatus.APPROVED,
          reviewedAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo },
        },
        select: { createdAt: true, reviewedAt: true },
      }),
      this._getCurrentlyRevokedEntries(),
      this.prisma.auditLog.count({
        where: {
          action: { in: ["badge.revoked", "user.unverified"] },
          createdAt: { gte: monthStart },
        },
      }),
    ]);

    const currentAvgDays = this._avgApprovalDays(approvedCurrent30d);
    const prevAvgDays = this._avgApprovalDays(approvedPrev30d);
    const avgApprovalTrend =
      prevAvgDays === null || currentAvgDays === null
        ? "STABLE"
        : currentAvgDays < prevAvgDays
          ? "FASTER"
          : currentAvgDays > prevAvgDays
            ? "SLOWER"
            : "STABLE";

    const verifiedChangePct = this._computeChangePct(
      approvedCurrent30d.length,
      approvedPrev30d.length,
    );

    const summary = {
      pendingRequests: {
        count: pendingCount,
        newThisWeek: pendingNewThisWeek,
      },
      verifiedAccounts: {
        count: verifiedCount,
        changePct: verifiedChangePct,
      },
      revokedBadges: {
        count: revokedLogs.length,
        revokedThisMonth: revokedThisMonthCount,
      },
      avgApprovalTime: {
        days: currentAvgDays ?? 0,
        trend: avgApprovalTrend,
      },
    };

    await this.redisService.setJson(
      BADGES_SUMMARY_CACHE_KEY,
      summary,
      BADGES_SUMMARY_TTL_SECONDS,
    );
    return summary;
  }

  async getPendingRequests(query: AdminBadgeRequestsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const sort = query.sort ?? "newest";
    const urgentCutoff = new Date(
      Date.now() - URGENT_REQUEST_HOURS * 60 * 60 * 1000,
    );

    const where: Prisma.VerificationRequestWhereInput = {
      status: VerificationRequestStatus.PENDING,
      user: {
        deletedAt: null,
        id: { not: SYSTEM_USER_ID },
        ...(query.role ? { role: query.role } : {}),
      },
    };

    if (query.search?.trim()) {
      const term = query.search.trim();
      const handle = term.startsWith("@") ? term.slice(1) : term;
      where.OR = [
        { note: { contains: term, mode: "insensitive" } },
        { user: { email: { contains: term, mode: "insensitive" } } },
        {
          user: {
            profile: {
              OR: [
                { firstName: { contains: term, mode: "insensitive" } },
                { lastName: { contains: term, mode: "insensitive" } },
                { displayName: { contains: term, mode: "insensitive" } },
                { username: { contains: handle, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    const orderBy: Prisma.VerificationRequestOrderByWithRelationInput =
      sort === "oldest" || sort === "urgent"
        ? { createdAt: "asc" }
        : { createdAt: "desc" };

    const [items, total, summary] = await Promise.all([
      this.prisma.verificationRequest.findMany({
        where,
        include: { user: { include: USER_BADGE_INCLUDE } },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.verificationRequest.count({ where }),
      this.getSummary(),
    ]);

    const data = items.map((req) => {
      const user = req.user;
      const contentCount = this._contentCount(user);
      const activityScore = this._activityScore(user, contentCount);
      const checklist = this._buildChecklist(user, req.note, contentCount);
      const isUrgent = req.createdAt <= urgentCutoff;
      const priority = isUrgent
        ? ("URGENT" as const)
        : checklist.passedCount < 4
          ? ("NEEDS_REVIEW" as const)
          : ("PENDING" as const);
      const name = this._resolveName(user);

      return {
        id: req.id,
        userId: req.userId,
        status: req.status,
        priority,
        isUrgent,
        isReviewed: Boolean(req.reviewedAt),
        reviewedAt: req.reviewedAt,
        note: req.note,
        createdAt: req.createdAt,
        checklist,
        user: {
          id: user.id,
          name,
          initials: this._computeInitials(name),
          username: user.profile?.username ?? null,
          email: user.email,
          role: user.role,
          location: user.profile?.country ?? user.profile?.location ?? null,
          avatarKey: user.profile?.avatarKey ?? null,
          avatarColor: user.profile?.avatarColor ?? null,
          joinedAt: user.createdAt,
          contentCount,
          activityScore,
        },
        platformStats: {
          sessions: user._count.sessions,
          posts: contentCount,
          rating: null,
        },
      };
    });

    return {
      summary,
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async markRequestReviewed(requestId: string, actorId: string) {
    const req = await this.prisma.verificationRequest.findUnique({
      where: { id: requestId },
      select: { id: true, status: true, reviewedAt: true },
    });
    if (!req) throw new NotFoundException("Verification request not found");
    if (req.status !== VerificationRequestStatus.PENDING) {
      throw new BadRequestException("Only pending requests can be marked");
    }

    const updated = await this.prisma.verificationRequest.update({
      where: { id: requestId },
      data: {
        reviewedById: actorId,
        reviewedAt: new Date(),
      },
      select: { id: true, reviewedAt: true, reviewedById: true },
    });

    return {
      requestId: updated.id,
      isReviewed: true,
      reviewedAt: updated.reviewedAt,
    };
  }

  async markAllRequestsReviewed(actorId: string) {
    const now = new Date();
    const updated = await this.prisma.verificationRequest.updateMany({
      where: {
        status: VerificationRequestStatus.PENDING,
        reviewedAt: null,
      },
      data: {
        reviewedById: actorId,
        reviewedAt: now,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "verification.mark_all_reviewed",
        targetType: "verification_request",
        targetId: "all_pending",
        details: { markedCount: updated.count },
      },
    });

    return { markedCount: updated.count, reviewedAt: now.toISOString() };
  }

  async approveAllPendingRequests(actorId: string) {
    const pending = await this.prisma.verificationRequest.findMany({
      where: { status: VerificationRequestStatus.PENDING },
      include: { user: { select: { id: true, role: true } } },
    });

    if (pending.length === 0) {
      return { approvedCount: 0 };
    }

    const now = new Date();
    const requestIds = pending.map((r) => r.id);

    await this.prisma.$transaction([
      this.prisma.verificationRequest.updateMany({
        where: { id: { in: requestIds } },
        data: {
          status: VerificationRequestStatus.APPROVED,
          reviewedById: actorId,
          reviewedAt: now,
          rejectReason: null,
        },
      }),
      ...pending.map((r) =>
        this.prisma.user.update({
          where: { id: r.userId },
          data: {
            isVerified: true,
            badgeType: ROLE_BADGE_LABELS[r.user.role],
          },
        }),
      ),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "verification.approve_all",
          targetType: "verification_request",
          targetId: "all_pending",
          details: { approvedCount: pending.length, requestIds },
        },
      }),
    ]);

    await Promise.allSettled(
      pending.map(async (r) => {
        await this.messagingService.postVerificationMessage(
          r.id,
          actorId,
          "Your account has been verified.",
        );
        await this.notificationsService.notify(
          r.userId,
          "PROFILE_VERIFICATION_UPDATES",
          "Account verified",
          "Your account has been verified.",
          { verificationRequestId: r.id },
        );
      }),
    );

    await this.invalidateCaches();
    return { approvedCount: pending.length };
  }

  async getVerifiedAccounts(query: AdminVerifiedAccountsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const sort = query.sort ?? "newest";
    const where = this._buildVerifiedWhere(query);

    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ updatedAt: "asc" }]
        : sort === "name_asc"
          ? [
              { profile: { displayName: "asc" } },
              { profile: { firstName: "asc" } },
              { email: "asc" },
            ]
          : [{ updatedAt: "desc" }];

    const [users, total, summary] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: {
          ...USER_BADGE_INCLUDE,
          verificationRequests: {
            where: { status: VerificationRequestStatus.APPROVED },
            select: { reviewedAt: true },
            orderBy: { reviewedAt: "desc" },
            take: 1,
          },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
      this.getSummary(),
    ]);

    const data = users.map((u) => {
      const name = this._resolveName(u);
      const contentCount = this._contentCount(u);
      const activityScore = this._activityScore(u, contentCount);
      const verifiedSince =
        u.verificationRequests[0]?.reviewedAt ?? u.updatedAt;
      return {
        id: u.id,
        name,
        initials: this._computeInitials(name),
        username: u.profile?.username ?? null,
        email: u.email,
        role: u.role,
        verifiedSince,
        activityScore,
        badgeLabel: u.badgeType || ROLE_BADGE_LABELS[u.role],
        avatarKey: u.profile?.avatarKey ?? null,
        avatarColor: u.profile?.avatarColor ?? null,
      };
    });

    return {
      summary,
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async exportVerifiedCsv(
    query: AdminVerifiedAccountsQueryDto,
  ): Promise<string> {
    const where = this._buildVerifiedWhere(query);
    const users = await this.prisma.user.findMany({
      where,
      include: {
        ...USER_BADGE_INCLUDE,
        verificationRequests: {
          where: { status: VerificationRequestStatus.APPROVED },
          select: { reviewedAt: true },
          orderBy: { reviewedAt: "desc" },
          take: 1,
        },
      },
      orderBy: { updatedAt: "desc" },
      take: EXPORT_MAX_ROWS,
    });

    const header = [
      "User ID",
      "Name",
      "Username",
      "Email",
      "Role",
      "Badge",
      "Activity Score (%)",
      "Verified Since",
    ];

    const lines = [
      header.join(","),
      ...users.map((u) => {
        const name = this._resolveName(u);
        const contentCount = this._contentCount(u);
        const activityScore = this._activityScore(u, contentCount);
        const verifiedSince =
          u.verificationRequests[0]?.reviewedAt ?? u.updatedAt;
        return [
          u.id,
          name,
          u.profile?.username ? `@${u.profile.username}` : "",
          u.email,
          u.role,
          u.badgeType || ROLE_BADGE_LABELS[u.role],
          String(activityScore),
          verifiedSince.toISOString(),
        ]
          .map((v) => this._csvEscape(v))
          .join(",");
      }),
    ];

    return lines.join("\n");
  }

  async manualGrant(dto: ManualBadgeGrantDto, actorId: string) {
    const raw = dto.identifier.trim();
    const handle = raw.startsWith("@") ? raw.slice(1) : raw;

    const user = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        id: { not: SYSTEM_USER_ID },
        OR: [
          ...(UUID_REGEX.test(raw) ? [{ id: raw }] : []),
          { email: { equals: raw.toLowerCase(), mode: "insensitive" } },
          {
            profile: {
              username: { equals: handle, mode: "insensitive" },
            },
          },
        ],
      },
      include: { profile: true },
    });

    if (!user) {
      throw new NotFoundException(
        "No active user found matching that email, username, or ID",
      );
    }

    const badgeLabel = dto.badgeType?.trim() || ROLE_BADGE_LABELS[user.role];
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { isVerified: true, badgeType: badgeLabel },
      }),
      this.prisma.verificationRequest.updateMany({
        where: { userId: user.id, status: VerificationRequestStatus.PENDING },
        data: {
          status: VerificationRequestStatus.APPROVED,
          reviewedById: actorId,
          reviewedAt: now,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "badge.manual_grant",
          targetType: "user",
          targetId: user.id,
          details: {
            badgeLabel,
            note: dto.note?.trim() ?? null,
          },
        },
      }),
    ]);

    await this.notificationsService.notify(
      user.id,
      "PROFILE_VERIFICATION_UPDATES",
      "Verified badge granted",
      `Your account has been granted the ${badgeLabel} badge.`,
      { userId: user.id },
    );

    await this.invalidateCaches();
    return {
      userId: user.id,
      name: this._resolveName(user),
      email: user.email,
      isVerified: true,
      badgeLabel,
      grantedAt: now.toISOString(),
    };
  }

  async revokeBadge(userId: string, dto: RevokeBadgeDto, actorId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, isVerified: true },
    });
    if (!user) throw new NotFoundException("User not found");
    if (!user.isVerified) {
      throw new BadRequestException("User does not currently hold a badge");
    }

    const reason = dto.reason.trim();
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { isVerified: false },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "badge.revoked",
          targetType: "user",
          targetId: userId,
          details: { reason },
        },
      }),
    ]);

    await this.notificationsService.notify(
      userId,
      "PROFILE_VERIFICATION_UPDATES",
      "Verified badge revoked",
      `Your verified badge was revoked. Reason: ${reason}`,
      { userId },
    );

    await this.invalidateCaches();
    return {
      userId,
      isVerified: false,
      reason,
      revokedAt: now.toISOString(),
    };
  }

  async getRevokedBadges(query: AdminRevokedBadgesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const sort = query.sort ?? "newest";

    const [allRevoked, summary] = await Promise.all([
      this._getCurrentlyRevokedEntries(query.search),
      this.getSummary(),
    ]);

    const sorted = [...allRevoked].sort((a, b) => {
      if (sort === "oldest") {
        return a.revokedAt.getTime() - b.revokedAt.getTime();
      }
      if (sort === "name_asc") {
        return a.name.localeCompare(b.name);
      }
      return b.revokedAt.getTime() - a.revokedAt.getTime();
    });

    const total = sorted.length;
    const start = (page - 1) * limit;

    return {
      summary,
      data: sorted.slice(start, start + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async exportRevokedCsv(query: AdminRevokedBadgesQueryDto): Promise<string> {
    const entries = await this._getCurrentlyRevokedEntries(query.search);
    const header = [
      "User ID",
      "Name",
      "Username",
      "Email",
      "Role",
      "Reason",
      "Revoked At",
    ];
    const lines = [
      header.join(","),
      ...entries
        .slice(0, EXPORT_MAX_ROWS)
        .map((e) =>
          [
            e.userId,
            e.name,
            e.username ? `@${e.username}` : "",
            e.email,
            e.role,
            e.reason,
            e.revokedAt.toISOString(),
          ]
            .map((v) => this._csvEscape(v))
            .join(","),
        ),
    ];
    return lines.join("\n");
  }

  async restoreBadge(userId: string, actorId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, role: true, isVerified: true, badgeType: true },
    });
    if (!user) throw new NotFoundException("User not found");
    if (user.isVerified) {
      throw new BadRequestException("User already holds a verified badge");
    }

    const badgeLabel = user.badgeType || ROLE_BADGE_LABELS[user.role];
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { isVerified: true, badgeType: badgeLabel },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "badge.restored",
          targetType: "user",
          targetId: userId,
          details: { badgeLabel },
        },
      }),
    ]);

    await this.notificationsService.notify(
      userId,
      "PROFILE_VERIFICATION_UPDATES",
      "Verified badge restored",
      `Your ${badgeLabel} badge has been restored.`,
      { userId },
    );

    await this.invalidateCaches();
    return {
      userId,
      isVerified: true,
      badgeLabel,
      restoredAt: now.toISOString(),
    };
  }

  private async _getCurrentlyRevokedEntries(search?: string) {
    const logs = await this.prisma.auditLog.findMany({
      where: {
        action: { in: ["badge.revoked", "user.unverified"] },
        targetType: "user",
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });

    const latestByUser = new Map<
      string,
      { reason: string; revokedAt: Date; actorId: string }
    >();
    for (const log of logs) {
      if (!latestByUser.has(log.targetId)) {
        const details = (log.details ?? {}) as Record<string, unknown>;
        const reason =
          typeof details.reason === "string" && details.reason.trim()
            ? details.reason.trim()
            : "Revoked by administrator";
        latestByUser.set(log.targetId, {
          reason,
          revokedAt: log.createdAt,
          actorId: log.actorId,
        });
      }
    }

    if (latestByUser.size === 0) return [];

    const users = await this.prisma.user.findMany({
      where: {
        id: { in: [...latestByUser.keys()] },
        deletedAt: null,
        isVerified: false,
      },
      include: {
        profile: {
          select: {
            firstName: true,
            lastName: true,
            displayName: true,
            username: true,
            avatarKey: true,
            avatarColor: true,
          },
        },
      },
    });

    const term = search?.trim().toLowerCase();
    const entries = users
      .map((u) => {
        const rev = latestByUser.get(u.id)!;
        const name = this._resolveName(u);
        return {
          userId: u.id,
          name,
          initials: this._computeInitials(name),
          username: u.profile?.username ?? null,
          email: u.email,
          role: u.role,
          avatarKey: u.profile?.avatarKey ?? null,
          avatarColor: u.profile?.avatarColor ?? null,
          reason: rev.reason,
          revokedAt: rev.revokedAt,
        };
      })
      .filter((item) => {
        if (!term) return true;
        return (
          item.name.toLowerCase().includes(term) ||
          item.email.toLowerCase().includes(term) ||
          (item.username?.toLowerCase().includes(term) ?? false) ||
          item.reason.toLowerCase().includes(term)
        );
      });

    return entries;
  }

  private _buildVerifiedWhere(
    query: AdminVerifiedAccountsQueryDto,
  ): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      isVerified: true,
      id: { not: SYSTEM_USER_ID },
      ...(query.role ? { role: query.role } : {}),
    };

    if (query.search?.trim()) {
      const term = query.search.trim();
      const handle = term.startsWith("@") ? term.slice(1) : term;
      where.OR = [
        { email: { contains: term, mode: "insensitive" } },
        {
          profile: {
            OR: [
              { firstName: { contains: term, mode: "insensitive" } },
              { lastName: { contains: term, mode: "insensitive" } },
              { displayName: { contains: term, mode: "insensitive" } },
              { username: { contains: handle, mode: "insensitive" } },
            ],
          },
        },
      ];
    }

    return where;
  }

  private _buildChecklist(
    user: UserWithBadgeMeta,
    note: string | null,
    contentCount: number,
  ) {
    const accountAgeDays =
      (Date.now() - user.createdAt.getTime()) / (24 * 60 * 60 * 1000);
    const hasSocial = Boolean(
      user.profile?.twitter ||
      user.profile?.linkedin ||
      user.profile?.github ||
      user.profile?.website ||
      user.profile?.telegram,
    );
    const hasIdentityInfo = Boolean(note?.trim() || user.profile?.bio?.trim());

    const items = [
      {
        key: "identity_document",
        label: "Identity document submitted",
        passed: hasIdentityInfo,
      },
      {
        key: "email_verified",
        label: "Email address verified",
        passed: user.status === AccountStatus.ACTIVE,
      },
      {
        key: "account_age",
        label: `Account age ≥ ${ACCOUNT_AGE_DAYS_THRESHOLD} days`,
        passed: accountAgeDays >= ACCOUNT_AGE_DAYS_THRESHOLD,
      },
      {
        key: "content_threshold",
        label: "Minimum content threshold met",
        passed: contentCount >= 1,
      },
      {
        key: "social_profile",
        label: "Social profile link confirmed",
        passed: hasSocial,
      },
    ];

    return {
      passedCount: items.filter((i) => i.passed).length,
      totalCount: items.length,
      items,
    };
  }

  private _contentCount(user: UserWithBadgeMeta): number {
    return (
      user._count.articles +
      user._count.researchPapers +
      user._count.projects +
      user._count.jobPosts +
      user._count.airdrops +
      user._count.ambassadorPrograms
    );
  }

  private _activityScore(
    user: UserWithBadgeMeta,
    contentCount: number,
  ): number {
    let score = 0;
    if (user.lastSeenAt) {
      const daysAgo =
        (Date.now() - user.lastSeenAt.getTime()) / (24 * 60 * 60 * 1000);
      if (daysAgo <= 1) score += 45;
      else if (daysAgo <= 7) score += 35;
      else if (daysAgo <= 30) score += 20;
      else score += 10;
    }
    score += Math.min(35, contentCount * 3);
    score += Math.min(15, user._count.articleComments * 2);
    if (user.isVerified) score += 5;
    return Math.min(100, Math.max(0, Math.round(score)));
  }

  private _avgApprovalDays(
    rows: { createdAt: Date; reviewedAt: Date | null }[],
  ): number | null {
    const diffs = rows
      .filter((r) => r.reviewedAt)
      .map(
        (r) =>
          Math.max(0, r.reviewedAt!.getTime() - r.createdAt.getTime()) /
          (24 * 60 * 60 * 1000),
      );
    if (diffs.length === 0) return null;
    const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
    return Math.round(avg * 10) / 10;
  }

  private _resolveName(user: {
    email: string;
    profile: {
      firstName: string | null;
      lastName: string | null;
      displayName: string | null;
      username: string | null;
    } | null;
  }): string {
    const full =
      `${user.profile?.firstName ?? ""} ${user.profile?.lastName ?? ""}`.trim();
    return (
      user.profile?.displayName?.trim() ||
      full ||
      user.profile?.username?.trim() ||
      user.email.split("@")[0]
    );
  }

  private _computeInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  private _computeChangePct(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 1000) / 10;
  }

  private _csvEscape(value: string): string {
    return escapeCsvCell(value);
  }
}
