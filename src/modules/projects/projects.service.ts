import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import slugify from "slugify";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
  ) {}

  async create(ownerId: string, data: any) {
    const slug = await this.generateUniqueSlug(data.name);
    const project = await this.prisma.project.create({
      data: {
        ownerId,
        name: data.name,
        slug,
        description: data.description,
        logoKey: data.logoKey,
        bannerKey: data.bannerKey,
        category: data.category,
        blockchain: data.blockchain,
        tokenTicker: data.tokenTicker,
        websiteUrl: data.websiteUrl,
        whitepaperUrl: data.whitepaperUrl,
        whitepaperKey: data.whitepaperKey,
        introVideoUrl: data.introVideoUrl,
        socialLinks: data.socialLinks || {},
        contracts: data.contracts
          ? { createMany: { data: data.contracts } }
          : undefined,
        teamMembers: data.teamMembers
          ? { createMany: { data: data.teamMembers } }
          : undefined,
      },
      include: {
        owner: { include: { profile: true } },
        contracts: true,
        teamMembers: true,
      },
    });
    await this.redisService.delPattern("projects:*");
    return project;
  }

  async findAll(
    query: PaginationQueryDto & { category?: string; blockchain?: string },
  ) {
    const cacheKey = `projects:list:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = { deletedAt: null };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
        { tokenTicker: { contains: query.search, mode: "insensitive" } },
      ];
    }
    if (query.category) where.category = query.category;
    if (query.blockchain) where.blockchain = query.blockchain;

    const [items, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        include: {
          owner: { include: { profile: true } },
          contracts: true,
          teamMembers: true,
          _count: { select: { updates: true } },
        },
        orderBy: {
          [query.sort || "createdAt"]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.project.count({ where }),
    ]);

    const result = {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };
    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const project = await this.prisma.project.findUnique({
      where: { id, deletedAt: null },
      include: {
        owner: { include: { profile: true } },
        contracts: true,
        teamMembers: true,
        exchanges: true,
        contacts: true,
        funding: true,
        updates: { orderBy: { createdAt: "desc" }, take: 10 },
      },
    });
    if (!project) throw new NotFoundException("Project not found");
    return project;
  }

  async update(id: string, userId: string, userRole: string, data: any) {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project || project.deletedAt) throw new NotFoundException("Not found");
    if (project.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        name: data.name,
        description: data.description,
        logoKey: data.logoKey,
        bannerKey: data.bannerKey,
        category: data.category,
        blockchain: data.blockchain,
        tokenTicker: data.tokenTicker,
        websiteUrl: data.websiteUrl,
        whitepaperUrl: data.whitepaperUrl,
        introVideoUrl: data.introVideoUrl,
        socialLinks: data.socialLinks,
      },
      include: {
        owner: { include: { profile: true } },
        contracts: true,
        teamMembers: true,
      },
    });
    await this.redisService.delPattern("projects:*");
    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project || project.deletedAt) throw new NotFoundException("Not found");
    if (project.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    await this.prisma.project.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("projects:*");
    return { message: "Project deleted" };
  }

  async createUpdate(projectId: string, userId: string, data: any) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project || project.ownerId !== userId)
      throw new ForbiddenException("Insufficient permissions");
    return this.prisma.projectUpdate.create({
      data: { projectId, title: data.title, content: data.content },
    });
  }

  async getUpdates(projectId: string, query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.projectUpdate.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.projectUpdate.count({ where: { projectId } }),
    ]);
    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    let slug = slugify(name, { lower: true, strict: true });
    let existing = await this.prisma.project.findUnique({ where: { slug } });
    let counter = 1;
    while (existing) {
      slug = `${slugify(name, { lower: true, strict: true })}-${counter}`;
      existing = await this.prisma.project.findUnique({ where: { slug } });
      counter++;
    }
    return slug;
  }
}
