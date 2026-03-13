import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { PaginationQueryDto } from "../../common/dto";
import { randomBytes } from "crypto";

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private emailService: EmailService,
    private configService: ConfigService,
  ) {}

  // ── User Management ──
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
    const validStatuses = ["ACTIVE", "FROZEN", "DEACTIVATED"];
    if (!validStatuses.includes(status))
      throw new BadRequestException("Invalid status");
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");

    await this.prisma.user.update({
      where: { id: userId },
      data: { status: status as any },
    });
    await this.logAction(
      actorId,
      `user.${status.toLowerCase()}`,
      "user",
      userId,
    );
    return { message: `User status updated to ${status}` };
  }

  async deleteUser(userId: string, actorId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { deletedAt: new Date(), status: "DEACTIVATED" as any },
    });
    await this.logAction(actorId, "user.delete", "user", userId);
    return { message: "User account has been soft-deleted" };
  }

  // ── Researcher Invites ──
  async createResearcherInvite(email: string) {
    const token = randomBytes(32).toString("hex");
    await this.prisma.researcherInvite.create({
      data: {
        email,
        token,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      }, // 7 days
    });

    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const inviteUrl = `${frontendUrl}/researcher/register?token=${token}`;
    await this.emailService.sendResearcherInviteEmail(email, inviteUrl);

    return { token, message: `Invite created for ${email}` };
  }

  // ── Feature Flags ──
  async getFeatureFlags() {
    return this.prisma.featureFlag.findMany({ orderBy: { key: "asc" } });
  }

  async toggleFeatureFlag(key: string, value: boolean, actorId: string) {
    const flag = await this.prisma.featureFlag.upsert({
      where: { key },
      update: { value, toggledById: actorId },
      create: { key, value, toggledById: actorId },
    });
    await this.redisService.del("feature_flags");
    await this.logAction(actorId, "feature_flag.toggle", "feature_flag", key, {
      value,
    });
    return flag;
  }

  // ── Content Moderation ──
  async moderateContent(
    entityType: string,
    entityId: string,
    action: string,
    actorId: string,
  ) {
    // Soft-delete content (news, articles, jobs, etc.)
    const model = this.getModelByType(entityType);
    if (!model) throw new BadRequestException("Invalid entity type");

    if (action === "delete") {
      await (model as any).update({
        where: { id: entityId },
        data: { deletedAt: new Date() },
      });
    } else if (action === "feature") {
      await (model as any).update({
        where: { id: entityId },
        data: { isFeatured: true, featuredAt: new Date() },
      });
    } else if (action === "unfeature") {
      await (model as any).update({
        where: { id: entityId },
        data: { isFeatured: false, featuredAt: null },
      });
    }

    await this.logAction(actorId, `content.${action}`, entityType, entityId);
    return { message: `Content ${action}d successfully` };
  }

  // ── Dashboard Analytics ──
  async getDashboardStats() {
    const cacheKey = "admin:dashboard:stats";
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const [
      totalUsers,
      activeUsers,
      totalNews,
      totalArticles,
      totalJobs,
      totalAirdrops,
      totalEvents,
      totalProjects,
      contactSubmissions,
    ] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.user.count({ where: { status: "ACTIVE", deletedAt: null } }),
      this.prisma.news.count({ where: { deletedAt: null } }),
      this.prisma.article.count({ where: { deletedAt: null } }),
      this.prisma.jobPost.count({ where: { deletedAt: null } }),
      this.prisma.airdrop.count({ where: { deletedAt: null } }),
      this.prisma.event.count({ where: { deletedAt: null } }),
      this.prisma.project.count({ where: { deletedAt: null } }),
      this.prisma.contactSubmission.count(),
    ]);

    const stats = {
      totalUsers,
      activeUsers,
      totalNews,
      totalArticles,
      totalJobs,
      totalAirdrops,
      totalEvents,
      totalProjects,
      contactSubmissions,
    };
    await this.redisService.setJson(cacheKey, stats, 300); // 5 min
    return stats;
  }

  // ── Audit Log ──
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

  // ── Helpers ──
  private async logAction(
    actorId: string,
    action: string,
    targetType: string,
    targetId: string,
    details?: any,
  ) {
    await this.prisma.auditLog.create({
      data: { actorId, action, targetType, targetId, details: details || {} },
    });
  }

  private getModelByType(type: string) {
    switch (type) {
      case "news":
        return this.prisma.news;
      case "article":
        return this.prisma.article;
      case "job":
        return this.prisma.jobPost;
      case "airdrop":
        return this.prisma.airdrop;
      case "event":
        return this.prisma.event;
      case "project":
        return this.prisma.project;
      case "ambassador":
        return this.prisma.ambassadorProgram;
      default:
        return null;
    }
  }
}
