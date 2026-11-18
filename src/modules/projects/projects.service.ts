import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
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
  AddInvestorDto,
  AddTeamMemberDto,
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

  private readonly memberSelect = {
    id: true,
    createdAt: true,
    user: {
      select: {
        id: true,
        role: true,
        isVerified: true,
        badgeType: true,
        createdAt: true,
        profile: {
          select: {
            firstName: true,
            lastName: true,
            displayName: true,
            username: true,
            avatarKey: true,
            bio: true,
            location: true,
            twitter: true,
            linkedin: true,
            telegram: true,
            website: true,
          },
        },
      },
    },
  } as const;

  private readonly projectInclude = {
    owner: { include: { profile: true } },
    contracts: true,
    teamMembers: { select: this.memberSelect },
    investorEntries: { select: this.memberSelect },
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
        auditFirm: data.auditFirm,
        auditCompletedAt: data.auditCompletedAt,
        auditStatus: data.auditStatus,
        auditCriticalCount: data.auditCriticalCount,
        auditHighCount: data.auditHighCount,
        auditMediumCount: data.auditMediumCount,
        auditLowCount: data.auditLowCount,
        status: (data.status as PostStatus) ?? PostStatus.DRAFT,
        publishedAt: data.status === PostStatus.PUBLISHED ? new Date() : null,
        scheduledAt: data.scheduledAt,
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

    // The public directory only lists published, public profiles.
    const where: any = {
      deletedAt: null,
      status: "PUBLISHED",
      visibility: "PUBLIC",
    };
    if (query.search) {
      where.OR = [
        { tags: { has: query.search } },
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

  // ─── Team Members ───────────────────────────────────────────────────────────

  async addTeamMember(
    projectId: string,
    userId: string,
    userRole: string,
    dto: AddTeamMemberDto,
  ) {
    const project = requireActive(
      await this.prisma.project.findUnique({ where: { id: projectId } }),
      "Project",
    );
    assertOwner(project.ownerId, userId, userRole);

    const member = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!member) throw new NotFoundException("No user found with that email");

    try {
      return await this.prisma.projectTeamMember.create({
        data: { projectId, userId: member.id },
        select: this.memberSelect,
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        throw new BadRequestException("User is already a team member");
      }
      throw err;
    }
  }

  async getTeamMembers(projectId: string) {
    return this.prisma.projectTeamMember.findMany({
      where: { projectId },
      select: this.memberSelect,
      orderBy: { createdAt: "asc" },
    });
  }

  async removeTeamMember(
    projectId: string,
    memberId: string,
    userId: string,
    userRole: string,
  ) {
    const project = requireActive(
      await this.prisma.project.findUnique({ where: { id: projectId } }),
      "Project",
    );
    assertOwner(project.ownerId, userId, userRole);

    const member = await this.prisma.projectTeamMember.findFirst({
      where: { id: memberId, projectId },
    });
    if (!member) throw new NotFoundException("Team member not found");

    await this.prisma.projectTeamMember.delete({ where: { id: memberId } });
    return { message: "Team member removed" };
  }

  // ─── Investors ───────────────────────────────────────────────────────────────

  async addInvestor(
    projectId: string,
    userId: string,
    userRole: string,
    dto: AddInvestorDto,
  ) {
    const project = requireActive(
      await this.prisma.project.findUnique({ where: { id: projectId } }),
      "Project",
    );
    assertOwner(project.ownerId, userId, userRole);

    const investor = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!investor) throw new NotFoundException("No user found with that email");

    try {
      return await this.prisma.projectInvestor.create({
        data: { projectId, userId: investor.id },
        select: this.memberSelect,
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        throw new BadRequestException("User is already listed as an investor");
      }
      throw err;
    }
  }

  async getInvestors(projectId: string) {
    return this.prisma.projectInvestor.findMany({
      where: { projectId },
      select: this.memberSelect,
      orderBy: { createdAt: "asc" },
    });
  }

  async removeInvestor(
    projectId: string,
    investorId: string,
    userId: string,
    userRole: string,
  ) {
    const project = requireActive(
      await this.prisma.project.findUnique({ where: { id: projectId } }),
      "Project",
    );
    assertOwner(project.ownerId, userId, userRole);

    const investor = await this.prisma.projectInvestor.findFirst({
      where: { id: investorId, projectId },
    });
    if (!investor) throw new NotFoundException("Investor not found");

    await this.prisma.projectInvestor.delete({ where: { id: investorId } });
    return { message: "Investor removed" };
  }
}
