import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AccountStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { PaginationQueryDto } from "../../common/dto";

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
    const validStatuses = Object.values(AccountStatus).filter(
      (s) => s !== AccountStatus.PENDING_VERIFICATION,
    );
    if (!(validStatuses as AccountStatus[]).includes(status as AccountStatus))
      throw new BadRequestException("Invalid status");
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");

    await this.prisma.user.update({
      where: { id: userId },
      data: { status: status as AccountStatus },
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
      data: { deletedAt: new Date(), status: AccountStatus.DEACTIVATED },
    });
    await this.logAction(actorId, "user.delete", "user", userId);
    return { message: "User account has been soft-deleted" };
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
    const DELETABLE = ["article", "job", "airdrop", "project", "ambassador"];
    const FEATURABLE = ["article", "job", "airdrop", "project"];

    if (!DELETABLE.includes(entityType))
      throw new BadRequestException("Invalid entity type");

    if (action === "delete") {
      const model = this.getModelByType(entityType);
      await model.update({
        where: { id: entityId },
        data: { deletedAt: new Date() },
      });
    } else if (action === "feature" || action === "unfeature") {
      if (!FEATURABLE.includes(entityType))
        throw new BadRequestException(
          `Entity type '${entityType}' does not support featuring`,
        );
      const model = this.getFeaturableModel(entityType);
      await model.update({
        where: { id: entityId },
        data:
          action === "feature"
            ? { isFeatured: true, featuredAt: new Date() }
            : { isFeatured: false, featuredAt: null },
      });
    } else {
      throw new BadRequestException("Invalid action");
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
    const map: Record<string, { update: (args: any) => Promise<any> }> = {
      article: this.prisma.article,
      job: this.prisma.jobPost,
      airdrop: this.prisma.airdrop,
      project: this.prisma.project,
      ambassador: this.prisma.ambassadorProgram,
    };
    return map[type];
  }

  private getFeaturableModel(type: string) {
    const map: Record<string, { update: (args: any) => Promise<any> }> = {
      article: this.prisma.article,
      job: this.prisma.jobPost,
      airdrop: this.prisma.airdrop,
      project: this.prisma.project,
    };
    return map[type];
  }
}
