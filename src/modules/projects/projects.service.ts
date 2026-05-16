import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import slugify from "slugify";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";
import {
  CreateProjectDto,
  CreateProjectUpdateDto,
  ProjectQueryDto,
  UpdateProjectDto,
} from "./dto/project.dto";
import { SubscribersService } from "../subscribers/subscribers.service";

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private subscribersService: SubscribersService,
  ) {}

  async create(ownerId: string, data: CreateProjectDto) {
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
        tagline: data.tagline,
        launchDate: data.launchDate,
        totalRaised: data.totalRaised,
        contactAddress: data.contactAddress,
        investors: data.investors,
        fundingRound: data.fundingRound,
        fundingDate: data.fundingDate,
        fundsAllocated: data.fundsAllocated,
        announcementLink: data.announcementLink,
        status: (data.status as any) || "DRAFT",
        publishedAt: data.status === ("PUBLISHED" as any) ? new Date() : null,
        scheduledAt: data.scheduledAt,
        contracts: (data as any).contracts
          ? { createMany: { data: (data as any).contracts } }
          : undefined,
        teamMembers: (data as any).teamMembers
          ? { createMany: { data: (data as any).teamMembers } }
          : undefined,
      },
      include: {
        owner: { include: { profile: true } },
        contracts: true,
        teamMembers: true,
      },
    });
    await this.redisService.delPattern("projects:*");

    if (data.status === ("PUBLISHED" as any)) {
      this.subscribersService
        .notifySubscribers(
          "projects",
          project.name,
          (project.description ?? "").slice(0, 200),
          `/projects/${project.slug}`,
        )
        .catch(() => {});
    }

    return project;
  }

  async findAll(query: ProjectQueryDto) {
    const cacheKey = `projects:list:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : { status: "PUBLISHED" }),
    };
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

  async update(
    id: string,
    userId: string,
    userRole: string,
    data: UpdateProjectDto,
  ) {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project || project.deletedAt) throw new NotFoundException("Not found");
    if (project.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        ...(data as any),
        publishedAt:
          data.status === ("PUBLISHED" as any) ? new Date() : undefined,
      },
      include: {
        owner: { include: { profile: true } },
        contracts: true,
        teamMembers: true,
      },
    });
    await this.redisService.delPattern("projects:*");

    if (
      (project.status as string) !== "PUBLISHED" &&
      data.status === ("PUBLISHED" as any)
    ) {
      this.subscribersService
        .notifySubscribers(
          "projects",
          updated.name,
          (updated.description ?? "").slice(0, 200),
          `/projects/${updated.slug}`,
        )
        .catch(() => {});
    }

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

  async createUpdate(
    projectId: string,
    userId: string,
    data: CreateProjectUpdateDto,
  ) {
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
