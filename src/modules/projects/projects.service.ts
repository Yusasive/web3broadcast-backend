import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { PostStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";
import {
  generateUniqueSlug,
  paginate,
  assertOwner,
  requireActive,
} from "../../common/utils";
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

  private readonly projectInclude = {
    owner: { include: { profile: true } },
    contracts: true,
    teamMembers: true,
  } as const;

  private notifyOnPublish(entity: {
    name: string;
    description?: string | null;
    slug: string;
  }) {
    this.subscribersService
      .notifySubscribers(
        "projects",
        entity.name,
        (entity.description ?? "").slice(0, 200),
        `/projects/${entity.slug}`,
      )
      .catch(() => {});
  }

  async create(ownerId: string, data: CreateProjectDto) {
    const slug = await generateUniqueSlug(data.name, (s) =>
      this.prisma.project.findUnique({ where: { slug: s } }),
    );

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
        status: (data.status as PostStatus) ?? PostStatus.DRAFT,
        publishedAt: data.status === PostStatus.PUBLISHED ? new Date() : null,
        scheduledAt: data.scheduledAt,
        contracts: (data as any).contracts
          ? { createMany: { data: (data as any).contracts } }
          : undefined,
        teamMembers: (data as any).teamMembers
          ? { createMany: { data: (data as any).teamMembers } }
          : undefined,
      },
      include: {
        ...this.projectInclude,
      },
    });

    await this.redisService.delPattern("projects:*");
    if (data.status === PostStatus.PUBLISHED) this.notifyOnPublish(project);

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
          ...this.projectInclude,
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

    const result = paginate(items, total, query);
    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const project = await this.prisma.project.findUnique({
      where: { id, deletedAt: null },
      include: {
        ...this.projectInclude,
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
    const project = requireActive(
      await this.prisma.project.findUnique({ where: { id } }),
      "Project",
    );
    assertOwner(project.ownerId, userId, userRole);

    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        ...(data as any),
        publishedAt:
          data.status === PostStatus.PUBLISHED ? new Date() : undefined,
      },
      include: this.projectInclude,
    });

    await this.redisService.delPattern("projects:*");

    if (
      project.status !== PostStatus.PUBLISHED &&
      data.status === PostStatus.PUBLISHED
    ) {
      this.notifyOnPublish(updated);
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const project = requireActive(
      await this.prisma.project.findUnique({ where: { id } }),
      "Project",
    );
    assertOwner(project.ownerId, userId, userRole);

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
    if (!project || project.ownerId !== userId) {
      throw new ForbiddenException("Insufficient permissions");
    }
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
    return paginate(items, total, query);
  }
}
