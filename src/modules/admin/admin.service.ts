import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AccountStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { MessagingService } from "../messaging/messaging.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PaginationQueryDto } from "../../common/dto";
import { revokeAllSessions } from "../../common/auth/session-revocation";

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private emailService: EmailService,
    private configService: ConfigService,
    private messagingService: MessagingService,
    private notificationsService: NotificationsService,
  ) {}

  async getUsers(
    query: PaginationQueryDto & { role?: string; status?: string },
  ) {
    const where: any = { deletedAt: null };
    if (query.role) where.role = query.role;
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [{ email: { contains: query.search, mode: "insensitive" } }];
    }
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: { profile: true },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    // Strip sensitive fields
    const safe = items.map(
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      ({ passwordHash: _passwordHash, totpSecret: _totpSecret, ...u }: any) =>
        u,
    );
    return {
      data: safe,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 25)),
      },
    };
  }

  async updateUserStatus(userId: string, status: string, actorId: string) {
    const normalized = status === "HIDDEN" ? AccountStatus.DEACTIVATED : status;
    const validStatuses = Object.values(AccountStatus).filter(
      (s) => s !== AccountStatus.PENDING_VERIFICATION,
    );
    if (
      !(validStatuses as AccountStatus[]).includes(normalized as AccountStatus)
    )
      throw new BadRequestException("Invalid status");
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: normalized as AccountStatus },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: `user.${normalized.toLowerCase()}`,
          targetType: "user",
          targetId: userId,
          details: {},
        },
      }),
    ]);
    // A frozen or deactivated account is signed out everywhere at once, not when its tokens expire.
    if (normalized !== AccountStatus.ACTIVE) {
      await revokeAllSessions(this.prisma, this.redisService, userId);
    }
    await this.invalidateDashboardCache();
    return { message: `User status updated to ${normalized}` };
  }

  async deleteUser(userId: string, actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");

    const anonymizedEmail = `deleted_${userId}@deleted.invalid`;

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          deletedAt: new Date(),
          status: AccountStatus.DEACTIVATED,
          email: anonymizedEmail,
          originalEmail: user.email,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "user.delete",
          targetType: "user",
          targetId: userId,
          details: {},
        },
      }),
    ]);
    await revokeAllSessions(this.prisma, this.redisService, userId);
    await this.invalidateDashboardCache();
    return { message: "User account has been soft-deleted" };
  }

  async inviteResearcher(email: string, actorId: string) {
    const normalizedEmail = email.toLowerCase().trim();

    const activeUser = await this.prisma.user.findFirst({
      where: { email: normalizedEmail, deletedAt: null },
    });
    if (activeUser) {
      throw new BadRequestException(
        "An active account already exists with this email",
      );
    }

    // Invalidate any previous unused invites for this email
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
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "researcher.invite",
          targetType: "researcher_invite",
          targetId: normalizedEmail,
          details: {},
        },
      }),
    ]);

    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const inviteUrl = `${frontendUrl}/register/researcher?token=${token}`;
    await this.emailService.sendResearcherInviteEmail(
      normalizedEmail,
      inviteUrl,
    );

    return { message: `Researcher invitation sent to ${normalizedEmail}` };
  }

  async getArchivedUsers(query: PaginationQueryDto) {
    const where: any = { status: AccountStatus.ARCHIVED };
    if (query.search) {
      where.OR = [
        { originalEmail: { contains: query.search, mode: "insensitive" } },
      ];
    }
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: { profile: true },
        orderBy: { deletedAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    const safe = items.map(
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      ({ passwordHash: _p, totpSecret: _t, ...u }: any) => u,
    );
    return {
      data: safe,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 25)),
      },
    };
  }

  async getArchivedUserActivity(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        articles: { orderBy: { createdAt: "desc" }, take: 50 },
        jobPosts: { orderBy: { createdAt: "desc" }, take: 50 },
        jobApplications: {
          include: { job: { select: { title: true, company: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        },
        airdrops: { orderBy: { createdAt: "desc" }, take: 50 },
        airdropParticipations: {
          include: { airdrop: { select: { title: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        },
        ambassadorPrograms: { orderBy: { createdAt: "desc" }, take: 50 },
        ambassadorApplications: {
          include: { program: { select: { title: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        },
        projects: { orderBy: { createdAt: "desc" }, take: 50 },
        walletConnections: true,
        publisherActivities: { orderBy: { createdAt: "desc" }, take: 100 },
        auditLogs: { orderBy: { createdAt: "desc" }, take: 100 },
      },
    });

    if (!user || user.status !== AccountStatus.ARCHIVED) {
      throw new NotFoundException("Archived user not found");
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash: _p, totpSecret: _t, ...safeUser } = user as any;
    return safeUser;
  }

  async getFeatureFlags() {
    return this.prisma.featureFlag.findMany({ orderBy: { key: "asc" } });
  }

  async toggleFeatureFlag(key: string, value: boolean, actorId: string) {
    const flag = await this.prisma.$transaction(async (tx) => {
      const result = await tx.featureFlag.upsert({
        where: { key },
        update: { value, toggledById: actorId },
        create: { key, value, toggledById: actorId },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: "feature_flag.toggle",
          targetType: "feature_flag",
          targetId: key,
          details: { value },
        },
      });
      return result;
    });
    // Invalidate cache outside the transaction — Redis is not part of the DB tx
    await this.redisService.del("feature_flags");
    return flag;
  }

  async moderateContent(
    entityType: string,
    entityId: string,
    action: string,
    actorId: string,
  ) {
    const DELETABLE = ["article", "job", "airdrop", "project", "ambassador"];
    const FEATURABLE = ["article", "job", "airdrop", "project"];

    if (!DELETABLE.includes(entityType))
      throw new BadRequestException("Invalid entity type");
    if (action !== "delete" && action !== "feature" && action !== "unfeature")
      throw new BadRequestException("Invalid action");
    if (
      (action === "feature" || action === "unfeature") &&
      !FEATURABLE.includes(entityType)
    )
      throw new BadRequestException(
        `Entity type '${entityType}' does not support featuring`,
      );

    await this.prisma.$transaction(async (tx) => {
      if (action === "delete") {
        const model = this.getModelByType(entityType, tx);
        await model.update({
          where: { id: entityId },
          data: { deletedAt: new Date() },
        });
      } else {
        const model = this.getFeaturableModel(entityType, tx);
        await model.update({
          where: { id: entityId },
          data:
            action === "feature"
              ? { isFeatured: true, featuredAt: new Date() }
              : { isFeatured: false, featuredAt: null },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId,
          action: `content.${action}`,
          targetType: entityType,
          targetId: entityId,
          details: {},
        },
      });
    });

    return { message: `Content ${action}d successfully` };
  }

  private async invalidateDashboardCache() {
    await Promise.all([
      this.redisService.del("admin:account-actions:summary"),
      this.redisService.del("admin:badges:summary"),
      this.redisService.del("admin:users:summary"),
      this.redisService.delPattern("admin:dashboard:overview:*"),
      this.redisService.del("admin:dashboard:stats"),
    ]);
  }

  async reviewArticle(
    articleId: string,
    editorId: string,
    decision: "APPROVE" | "REQUEST_CHANGES",
    note?: string,
  ) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { id: true, title: true, authorId: true, status: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    const newStatus = decision === "APPROVE" ? "PUBLISHED" : "DRAFT";
    await this.prisma.$transaction([
      this.prisma.article.update({
        where: { id: articleId },
        data: {
          status: newStatus,
          publishedAt: decision === "APPROVE" ? new Date() : undefined,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId: editorId,
          action: decision === "APPROVE" ? "article.approve" : "article.reject",
          targetType: "article",
          targetId: articleId,
          details: { note: note?.trim() ?? null },
        },
      }),
    ]);

    const defaultMessage =
      decision === "APPROVE"
        ? `Your article "${article.title}" has been approved and published.`
        : `Your article "${article.title}" needs changes before it can be published.`;

    const { conversationId } =
      await this.messagingService.postArticleReviewMessage(
        articleId,
        editorId,
        note?.trim() ? note : defaultMessage,
      );

    if (decision === "APPROVE") {
      await this.notificationsService.notify(
        article.authorId,
        "ARTICLE_PUBLISHED",
        "Article published",
        defaultMessage,
        { articleId },
      );
    }

    await this.invalidateDashboardCache();
    return { articleId, status: newStatus, conversationId };
  }

  async getVerificationRequests(status?: string) {
    return this.prisma.verificationRequest.findMany({
      where: status ? { status: status as any } : undefined,
      include: { user: { include: { profile: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async reviewVerificationRequest(
    requestId: string,
    adminId: string,
    decision: "APPROVED" | "REJECTED",
    rejectReason?: string,
  ) {
    const request = await this.prisma.verificationRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) throw new NotFoundException("Verification request not found");

    await this.prisma.$transaction([
      this.prisma.verificationRequest.update({
        where: { id: requestId },
        data: {
          status: decision,
          rejectReason: decision === "REJECTED" ? (rejectReason ?? null) : null,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      }),
      ...(decision === "APPROVED"
        ? [
            this.prisma.user.update({
              where: { id: request.userId },
              data: { isVerified: true },
            }),
          ]
        : []),
      this.prisma.auditLog.create({
        data: {
          actorId: adminId,
          action:
            decision === "APPROVED"
              ? "verification.approved"
              : "verification.rejected",
          targetType: "verification_request",
          targetId: requestId,
          details: {
            userId: request.userId,
            rejectReason:
              decision === "REJECTED" ? (rejectReason ?? null) : null,
          },
        },
      }),
    ]);

    const defaultMessage =
      decision === "APPROVED"
        ? "Your account has been verified."
        : `Your verification request was declined.${rejectReason ? ` Reason: ${rejectReason}` : ""}`;

    const { conversationId } =
      await this.messagingService.postVerificationMessage(
        requestId,
        adminId,
        defaultMessage,
      );

    await this.notificationsService.notify(
      request.userId,
      "PROFILE_VERIFICATION_UPDATES",
      decision === "APPROVED"
        ? "Account verified"
        : "Verification request declined",
      defaultMessage,
      { verificationRequestId: requestId },
    );

    await this.invalidateDashboardCache();
    return { requestId, status: decision, conversationId };
  }

  async getDashboardStats() {
    const cacheKey = "admin:dashboard:stats";
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const [
      totalUsers,
      activeUsers,
      totalArticles,
      totalJobs,
      totalAirdrops,
      totalProjects,
      contactSubmissions,
    ] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.user.count({
        where: { status: AccountStatus.ACTIVE, deletedAt: null },
      }),
      this.prisma.article.count({ where: { deletedAt: null } }),
      this.prisma.jobPost.count({ where: { deletedAt: null } }),
      this.prisma.airdrop.count({ where: { deletedAt: null } }),
      this.prisma.project.count({ where: { deletedAt: null } }),
      this.prisma.contactSubmission.count(),
    ]);

    const stats = {
      totalUsers,
      activeUsers,
      totalArticles,
      totalJobs,
      totalAirdrops,
      totalProjects,
      contactSubmissions,
    };
    await this.redisService.setJson(cacheKey, stats, 300); // 5 min
    return stats;
  }

  async getAuditLog(query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        include: { actor: { select: { id: true, email: true } } },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.auditLog.count(),
    ]);
    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 25)),
      },
    };
  }

  async getContactSubmissions(query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.contactSubmission.findMany({
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.contactSubmission.count(),
    ]);
    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 25)),
      },
    };
  }

  private getModelByType(
    type: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const map: Record<string, { update: (args: any) => Promise<any> }> = {
      article: tx.article,
      job: tx.jobPost,
      airdrop: tx.airdrop,
      project: tx.project,
      ambassador: tx.ambassadorProgram,
    };
    return map[type];
  }

  private getFeaturableModel(
    type: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const map: Record<string, { update: (args: any) => Promise<any> }> = {
      article: tx.article,
      job: tx.jobPost,
      airdrop: tx.airdrop,
      project: tx.project,
    };
    return map[type];
  }
}
