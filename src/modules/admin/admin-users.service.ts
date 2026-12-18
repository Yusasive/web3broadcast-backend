import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AccountStatus,
  Prisma,
  Role,
  VerificationRequestStatus,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { MessagingService } from "../messaging/messaging.service";
import { NotificationsService } from "../notifications/notifications.service";
import { revokeAllSessions } from "../../common/auth/session-revocation";
import {
  AdminBulkUserActionDto,
  AdminDirectMessageDto,
  AdminInviteUserDto,
  AdminUsersQueryDto,
  AdminUserStatusFilter,
  AdminVerifyUserDto,
} from "./dto/admin-users.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
const USERS_SUMMARY_CACHE_KEY = "admin:users:summary";
const USERS_SUMMARY_TTL_SECONDS = 60;
const EXPORT_MAX_ROWS = 5000;
const BULK_MESSAGE_BATCH_SIZE = 50;

export type DisplayUserStatus =
  | "ACTIVE"
  | "PENDING"
  | "FROZEN"
  | "HIDDEN"
  | "FLAGGED";

const USER_LIST_INCLUDE = {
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
      messageReportsAgainst: { where: { status: "OPEN" } },
    },
  },
} as const;

type UserListRow = Prisma.UserGetPayload<{ include: typeof USER_LIST_INCLUDE }>;

@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
    private readonly messagingService: MessagingService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.redisService.del(USERS_SUMMARY_CACHE_KEY),
      this.redisService.delPattern("admin:dashboard:overview:*"),
      this.redisService.del("admin:dashboard:stats"),
    ]);
  }

  async getUsersSummary() {
    const cached = await this.redisService.getJson<Record<string, unknown>>(
      USERS_SUMMARY_CACHE_KEY,
    );
    if (cached) return cached;

    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const currentStart = new Date(now.getTime() - 30 * dayMs);
    const previousStart = new Date(now.getTime() - 60 * dayMs);
    const baseWhere: Prisma.UserWhereInput = {
      deletedAt: null,
      id: { not: SYSTEM_USER_ID },
    };

    const [totals, currentPeriod, previousPeriod] = await Promise.all([
      this.prisma.user.groupBy({
        by: ["role"],
        where: baseWhere,
        _count: { _all: true },
      }),
      this.prisma.user.groupBy({
        by: ["role"],
        where: { ...baseWhere, createdAt: { gte: currentStart } },
        _count: { _all: true },
      }),
      this.prisma.user.groupBy({
        by: ["role"],
        where: {
          ...baseWhere,
          createdAt: { gte: previousStart, lt: currentStart },
        },
        _count: { _all: true },
      }),
    ]);

    const toMap = (rows: { role: Role; _count: { _all: number } }[]) => {
      const m = new Map<Role, number>();
      for (const r of rows) m.set(r.role, r._count._all);
      return m;
    };

    const totalMap = toMap(totals);
    const curMap = toMap(currentPeriod);
    const prevMap = toMap(previousPeriod);

    const sumAll = (m: Map<Role, number>) =>
      [...m.values()].reduce((acc, n) => acc + n, 0);

    const roleStat = (role: Role) => ({
      count: totalMap.get(role) ?? 0,
      changePct: this._computeChangePct(
        curMap.get(role) ?? 0,
        prevMap.get(role) ?? 0,
      ),
    });

    const summary = {
      totalUsers: {
        count: sumAll(totalMap),
        changePct: this._computeChangePct(sumAll(curMap), sumAll(prevMap)),
      },
      projectOwners: roleStat(Role.PROJECT_OWNER),
      publishers: roleStat(Role.PUBLISHER),
      researchers: roleStat(Role.RESEARCHER),
      individuals: roleStat(Role.INDIVIDUAL),
      admins: roleStat(Role.ADMIN),
    };

    await this.redisService.setJson(
      USERS_SUMMARY_CACHE_KEY,
      summary,
      USERS_SUMMARY_TTL_SECONDS,
    );
    return summary;
  }

  async getUsers(query: AdminUsersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const sort = query.sort ?? "newest";
    const where = this._buildUsersWhere(query);

    const summaryPromise = this.getUsersSummary();

    if (sort === "most_active") {
      const [allMatched, summary] = await Promise.all([
        this.prisma.user.findMany({
          where,
          include: USER_LIST_INCLUDE,
          orderBy: { createdAt: "desc" },
          take: 1000,
        }),
        summaryPromise,
      ]);

      const formatted = allMatched
        .map((u) => this._formatListUser(u))
        .sort(
          (a, b) =>
            b.activityScore - a.activityScore ||
            b.contentCount - a.contentCount,
        );

      const total = formatted.length;
      const start = (page - 1) * limit;
      return {
        summary,
        data: formatted.slice(start, start + limit),
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      };
    }

    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ createdAt: "asc" }]
        : sort === "name_asc"
          ? [
              { profile: { displayName: "asc" } },
              { profile: { firstName: "asc" } },
              { email: "asc" },
            ]
          : [{ createdAt: "desc" }];

    const [items, total, summary] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: USER_LIST_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
      summaryPromise,
    ]);

    return {
      summary,
      data: items.map((u) => this._formatListUser(u)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async exportUsersCsv(query: AdminUsersQueryDto): Promise<string> {
    const where = this._buildUsersWhere(query);
    const sort = query.sort ?? "newest";

    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ createdAt: "asc" }]
        : sort === "name_asc"
          ? [{ profile: { firstName: "asc" } }, { email: "asc" }]
          : [{ createdAt: "desc" }];

    const rows = await this.prisma.user.findMany({
      where,
      include: USER_LIST_INCLUDE,
      orderBy,
      take: EXPORT_MAX_ROWS,
    });

    let formatted = rows.map((u) => this._formatListUser(u));
    if (sort === "most_active") {
      formatted = formatted.sort(
        (a, b) =>
          b.activityScore - a.activityScore || b.contentCount - a.contentCount,
      );
    }

    const header = [
      "ID",
      "Name",
      "Username",
      "Email",
      "Role",
      "Status",
      "Verified",
      "Activity Score (%)",
      "Content Count",
      "Country",
      "Joined",
      "Last Seen",
    ];

    const lines = [
      header.join(","),
      ...formatted.map((u) =>
        [
          u.id,
          u.name,
          u.username ? `@${u.username}` : "",
          u.email,
          u.role,
          u.displayStatus,
          u.isVerified ? "Yes" : "No",
          String(u.activityScore),
          String(u.contentCount),
          u.country ?? "",
          u.createdAt.toISOString(),
          u.lastSeenAt ? u.lastSeenAt.toISOString() : "",
        ]
          .map((val) => this._csvEscape(val))
          .join(","),
      ),
    ];

    return lines.join("\n");
  }

  async getUserDetail(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: USER_LIST_INCLUDE,
    });
    if (!user) throw new NotFoundException("User not found");

    const [
      recentArticles,
      recentComments,
      recentProjects,
      recentPapers,
      recentJobs,
      recentAirdrops,
      profileRecord,
    ] = await Promise.all([
      this.prisma.article.findMany({
        where: { authorId: userId, deletedAt: null },
        select: { id: true, title: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 4,
      }),
      this.prisma.articleComment.findMany({
        where: { userId, deletedAt: null },
        select: {
          id: true,
          createdAt: true,
          article: { select: { title: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 4,
      }),
      this.prisma.project.findMany({
        where: { ownerId: userId, deletedAt: null },
        select: { id: true, name: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      this.prisma.researchPaper.findMany({
        where: { authorId: userId, deletedAt: null },
        select: { id: true, title: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      this.prisma.jobPost.findMany({
        where: { ownerId: userId, deletedAt: null },
        select: { id: true, title: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      this.prisma.airdrop.findMany({
        where: { ownerId: userId, deletedAt: null },
        select: { id: true, title: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      this.prisma.userProfile.findUnique({
        where: { userId },
      }),
    ]);

    const recentActivity = [
      ...recentArticles.map((a) => ({
        id: `article:${a.id}`,
        type: "ARTICLE" as const,
        title:
          a.status === "PUBLISHED"
            ? `Published a new article: "${a.title}"`
            : `Created article draft: "${a.title}"`,
        occurredAt: a.createdAt,
      })),
      ...recentComments.map((c) => ({
        id: `comment:${c.id}`,
        type: "COMMENT" as const,
        title: `Commented on "${c.article.title}"`,
        occurredAt: c.createdAt,
      })),
      ...recentProjects.map((p) => ({
        id: `project:${p.id}`,
        type: "PROJECT" as const,
        title: `Submitted project listing: "${p.name}"`,
        occurredAt: p.createdAt,
      })),
      ...recentPapers.map((p) => ({
        id: `research:${p.id}`,
        type: "RESEARCH" as const,
        title:
          p.status === "PUBLISHED"
            ? `Published research report: "${p.title}"`
            : `Uploaded research report: "${p.title}"`,
        occurredAt: p.createdAt,
      })),
      ...recentJobs.map((j) => ({
        id: `job:${j.id}`,
        type: "JOB" as const,
        title: `Posted job listing: "${j.title}"`,
        occurredAt: j.createdAt,
      })),
      ...recentAirdrops.map((a) => ({
        id: `airdrop:${a.id}`,
        type: "AIRDROP" as const,
        title: `Created airdrop campaign: "${a.title}"`,
        occurredAt: a.createdAt,
      })),
      ...(profileRecord &&
      profileRecord.updatedAt.getTime() >
        profileRecord.createdAt.getTime() + 60_000
        ? [
            {
              id: `profile:${profileRecord.id}`,
              type: "PROFILE" as const,
              title: "Updated profile information",
              occurredAt: profileRecord.updatedAt,
            },
          ]
        : []),
    ]
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .slice(0, 8);

    const summary = this._formatListUser(user);

    return {
      ...summary,
      badgeType: user.badgeType,
      joinedAt: user.createdAt,
      contentPublished: summary.contentCount,
      contentBreakdown: {
        articles: user._count.articles,
        researchPapers: user._count.researchPapers,
        projects: user._count.projects,
        jobs: user._count.jobPosts,
        airdrops: user._count.airdrops,
        ambassadorPrograms: user._count.ambassadorPrograms,
      },
      profile: profileRecord,
      recentActivity,
    };
  }

  async setUserVerified(
    userId: string,
    dto: AdminVerifyUserDto,
    actorId: string,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, isVerified: true, badgeType: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          isVerified: dto.isVerified,
          ...(dto.badgeType !== undefined
            ? { badgeType: dto.badgeType || null }
            : {}),
        },
      }),
      ...(dto.isVerified
        ? [
            this.prisma.verificationRequest.updateMany({
              where: { userId, status: VerificationRequestStatus.PENDING },
              data: {
                status: VerificationRequestStatus.APPROVED,
                reviewedById: actorId,
                reviewedAt: now,
              },
            }),
          ]
        : []),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: dto.isVerified ? "verification.approved" : "user.unverified",
          targetType: "user",
          targetId: userId,
          details: {
            isVerified: dto.isVerified,
            badgeType: dto.badgeType ?? null,
          },
        },
      }),
    ]);

    await this.notificationsService.notify(
      userId,
      "PROFILE_VERIFICATION_UPDATES",
      dto.isVerified ? "Verified badge granted" : "Verified badge removed",
      dto.isVerified
        ? "An administrator has verified your account."
        : "Your account verification badge has been removed.",
      { userId },
    );

    await this.invalidateCaches();
    return {
      userId,
      isVerified: dto.isVerified,
      badgeType: dto.badgeType ?? user.badgeType,
    };
  }

  async messageUser(
    userId: string,
    dto: AdminDirectMessageDto,
    actorId: string,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const message = dto.message.trim();
    if (!message) throw new BadRequestException("Message cannot be empty");
    const subject = dto.subject?.trim() || "Message from Web3Broadcast Admin";

    const sent = await this.messagingService.sendSystemMessage(
      userId,
      subject,
      message,
    );

    await this.notificationsService.create(
      userId,
      "ADMIN_DIRECT_MESSAGE",
      subject,
      message.length > 240 ? `${message.slice(0, 237)}...` : message,
      { conversationId: sent.conversationId, sentBy: actorId },
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "user.message",
        targetType: "user",
        targetId: userId,
        details: { subject, messagePreview: message.slice(0, 160) },
      },
    });

    return {
      userId,
      conversationId: sent.conversationId,
      messageId: sent.id,
      sentAt: sent.createdAt,
    };
  }

  async inviteUser(dto: AdminInviteUserDto, actorId: string) {
    const normalizedEmail = dto.email.toLowerCase().trim();
    const activeUser = await this.prisma.user.findFirst({
      where: { email: normalizedEmail, deletedAt: null },
      select: { id: true },
    });
    if (activeUser) {
      throw new BadRequestException(
        "An active account already exists with this email",
      );
    }

    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );

    if (dto.role === Role.RESEARCHER) {
      await this.prisma.researcherInvite.updateMany({
        where: { email: normalizedEmail, usedAt: null },
        data: { expiresAt: new Date() },
      });

      const { randomBytes } = await import("crypto");
      const token = randomBytes(32).toString("hex");

      await this.prisma.$transaction([
        this.prisma.researcherInvite.create({
          data: {
            email: normalizedEmail,
            token,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        }),
        this.prisma.auditLog.create({
          data: {
            actorId,
            action: "researcher.invite",
            targetType: "researcher_invite",
            targetId: normalizedEmail,
            details: { role: Role.RESEARCHER },
          },
        }),
      ]);

      const inviteUrl = `${frontendUrl}/register/researcher?token=${token}`;
      await this.emailService.sendResearcherInviteEmail(
        normalizedEmail,
        inviteUrl,
      );

      return {
        email: normalizedEmail,
        role: Role.RESEARCHER,
        message: `Invitation sent to ${normalizedEmail}`,
      };
    }

    const params = new URLSearchParams({ email: normalizedEmail });
    if (dto.role) params.set("role", dto.role);
    const onboardingUrl = `${frontendUrl}/register?${params.toString()}`;

    await this.emailService.sendNotificationEmail(
      normalizedEmail,
      "there",
      "You're invited to join Web3Broadcast",
      "An administrator has invited you to create your account on Web3Broadcast. Use the link below to complete your onboarding.",
      onboardingUrl,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "user.invite",
        targetType: "user_invite",
        targetId: normalizedEmail,
        details: { role: dto.role ?? null },
      },
    });

    return {
      email: normalizedEmail,
      role: dto.role ?? null,
      message: `Invitation sent to ${normalizedEmail}`,
    };
  }

  async bulkAction(dto: AdminBulkUserActionDto, actorId: string) {
    if (dto.action === "MESSAGE" && !dto.message?.trim()) {
      throw new BadRequestException(
        "Message body is required for bulk MESSAGE action",
      );
    }

    const skippedIds: string[] = [];
    const targetIds = dto.userIds.filter((id) => {
      if (id === actorId || id === SYSTEM_USER_ID) {
        skippedIds.push(id);
        return false;
      }
      return true;
    });

    if (targetIds.length === 0) {
      throw new BadRequestException("No eligible users selected");
    }

    const existingUsers = await this.prisma.user.findMany({
      where: { id: { in: targetIds }, deletedAt: null },
      select: { id: true, email: true },
    });
    const foundIdSet = new Set(existingUsers.map((u) => u.id));
    for (const id of targetIds) {
      if (!foundIdSet.has(id)) skippedIds.push(id);
    }

    let affectedCount = 0;

    if (dto.action === "FREEZE" || dto.action === "HIDE") {
      const nextStatus =
        dto.action === "FREEZE"
          ? AccountStatus.FROZEN
          : AccountStatus.DEACTIVATED;

      const updated = await this.prisma.user.updateMany({
        where: { id: { in: existingUsers.map((u) => u.id) } },
        data: { status: nextStatus },
      });
      affectedCount = updated.count;

      await Promise.allSettled(
        existingUsers.map((u) =>
          revokeAllSessions(this.prisma, this.redisService, u.id),
        ),
      );
    } else if (dto.action === "DELETE") {
      const now = new Date();
      for (const u of existingUsers) {
        await this.prisma.user.update({
          where: { id: u.id },
          data: {
            deletedAt: now,
            status: AccountStatus.DEACTIVATED,
            email: `deleted_${u.id}@deleted.invalid`,
            originalEmail: u.email,
          },
        });
        await revokeAllSessions(this.prisma, this.redisService, u.id);
        affectedCount++;
      }
    } else if (dto.action === "MESSAGE") {
      const message = dto.message!.trim();
      const subject = dto.subject?.trim() || "Message from Web3Broadcast Admin";

      for (let i = 0; i < existingUsers.length; i += BULK_MESSAGE_BATCH_SIZE) {
        const batch = existingUsers.slice(i, i + BULK_MESSAGE_BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.map(async (u) => {
            await this.messagingService.sendSystemMessage(
              u.id,
              subject,
              message,
            );
            await this.notificationsService.create(
              u.id,
              "ADMIN_DIRECT_MESSAGE",
              subject,
              message.length > 240 ? `${message.slice(0, 237)}...` : message,
              { sentBy: actorId, bulk: true },
            );
          }),
        );
        for (const r of results) {
          if (r.status === "fulfilled") {
            affectedCount++;
          } else {
            this.logger.warn(`Bulk message failed for a user: ${r.reason}`);
          }
        }
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: `user.bulk_${dto.action.toLowerCase()}`,
        targetType: "user",
        targetId: "bulk",
        details: {
          action: dto.action,
          requestedCount: dto.userIds.length,
          affectedCount,
          userIds: existingUsers.map((u) => u.id),
        },
      },
    });

    await this.invalidateCaches();

    return {
      action: dto.action,
      requestedCount: dto.userIds.length,
      affectedCount,
      skippedIds,
    };
  }

  private _buildUsersWhere(query: AdminUsersQueryDto): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      id: { not: SYSTEM_USER_ID },
    };

    if (query.role) {
      where.role = query.role;
    }

    if (query.status) {
      this._applyStatusFilter(where, query.status);
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      const handleTerm = term.startsWith("@") ? term.slice(1) : term;
      where.OR = [
        { email: { contains: term, mode: "insensitive" } },
        {
          profile: {
            OR: [
              { firstName: { contains: term, mode: "insensitive" } },
              { lastName: { contains: term, mode: "insensitive" } },
              { displayName: { contains: term, mode: "insensitive" } },
              { username: { contains: handleTerm, mode: "insensitive" } },
            ],
          },
        },
      ];
    }

    return where;
  }

  private _applyStatusFilter(
    where: Prisma.UserWhereInput,
    status: AdminUserStatusFilter,
  ) {
    switch (status) {
      case "ACTIVE":
        where.status = AccountStatus.ACTIVE;
        break;
      case "PENDING":
      case "PENDING_VERIFICATION":
        where.status = AccountStatus.PENDING_VERIFICATION;
        break;
      case "FROZEN":
        where.status = AccountStatus.FROZEN;
        break;
      case "HIDDEN":
      case "DEACTIVATED":
        where.status = AccountStatus.DEACTIVATED;
        break;
      case "FLAGGED":
        where.messageReportsAgainst = { some: { status: "OPEN" } };
        break;
    }
  }

  private _formatListUser(user: UserListRow) {
    const name = this._resolveName(user);
    const contentCount =
      user._count.articles +
      user._count.researchPapers +
      user._count.projects +
      user._count.jobPosts +
      user._count.airdrops +
      user._count.ambassadorPrograms;

    const openReportsCount = user._count.messageReportsAgainst;
    const isFlagged = openReportsCount > 0;
    const displayStatus = this._resolveDisplayStatus(user.status, isFlagged);
    const activityScore = this._computeActivityScore(
      user.lastSeenAt,
      contentCount,
      user._count.articleComments,
      user.isVerified,
    );

    return {
      id: user.id,
      name,
      initials: this._computeInitials(name),
      username: user.profile?.username ?? null,
      email: user.email,
      role: user.role,
      status: user.status,
      displayStatus,
      isVerified: user.isVerified,
      isFlagged,
      openReportsCount,
      activityScore,
      contentCount,
      country: user.profile?.country ?? user.profile?.location ?? null,
      avatarKey: user.profile?.avatarKey ?? null,
      avatarColor: user.profile?.avatarColor ?? null,
      createdAt: user.createdAt,
      lastSeenAt: user.lastSeenAt,
    };
  }

  private _resolveDisplayStatus(
    status: AccountStatus,
    isFlagged: boolean,
  ): DisplayUserStatus {
    if (status === AccountStatus.DEACTIVATED) return "HIDDEN";
    if (status === AccountStatus.FROZEN) return "FROZEN";
    if (status === AccountStatus.PENDING_VERIFICATION) return "PENDING";
    if (isFlagged) return "FLAGGED";
    return "ACTIVE";
  }

  private _computeActivityScore(
    lastSeenAt: Date | null,
    contentCount: number,
    commentsCount: number,
    isVerified: boolean,
  ): number {
    let score = 0;

    if (lastSeenAt) {
      const daysAgo =
        (Date.now() - lastSeenAt.getTime()) / (24 * 60 * 60 * 1000);
      if (daysAgo <= 1) score += 45;
      else if (daysAgo <= 7) score += 35;
      else if (daysAgo <= 30) score += 20;
      else score += 10;
    }

    score += Math.min(35, contentCount * 3);
    score += Math.min(15, commentsCount * 2);
    if (isVerified) score += 5;

    return Math.min(100, Math.max(0, Math.round(score)));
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
