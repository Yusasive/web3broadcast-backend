import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import slugify from "slugify";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";
import {
  AirdropQueryDto,
  CreateAirdropDto,
  UpdateAirdropDto,
} from "./dto/airdrop.dto";
import { SubscribersService } from "../subscribers/subscribers.service";

@Injectable()
export class AirdropsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private subscribersService: SubscribersService,
  ) {}

  async create(ownerId: string, data: CreateAirdropDto) {
    const slug = await this.generateUniqueSlug(data.title);
    const airdrop = await this.prisma.airdrop.create({
      data: {
        ownerId,
        title: data.title,
        slug,
        description: data.description,
        type: data.type,
        blockchain: data.blockchain,
        tokenName: data.tokenName,
        rewardAmount: data.rewardAmount,
        rewardType: data.rewardType,
        websiteUrl: data.websiteUrl,
        coverImageKey: data.coverImageKey,
        startDate: data.startDate,
        endDate: data.endDate,
        totalSupply: data.totalSupply,
        perParticipantCap: data.perParticipantCap,
        maxParticipants: data.maxParticipants,
        requireWalletAddress: data.requireWalletAddress,
        requireSocialFollow: data.requireSocialFollow,
        status: (data.status as any) || "DRAFT",
        publishedAt: data.status === ("PUBLISHED" as any) ? new Date() : null,
        scheduledAt: data.scheduledAt,
        tasks: data.tasks ? { createMany: { data: data.tasks } } : undefined,
      },
      include: { owner: { include: { profile: true } }, tasks: true },
    });
    await this.redisService.delPattern("airdrops:*");

    if (data.status === ("PUBLISHED" as any)) {
      this.subscribersService
        .notifySubscribers(
          "airdrops",
          airdrop.title,
          (airdrop.description ?? "").slice(0, 200),
          `/airdrops/${airdrop.slug}`,
        )
        .catch(() => {});
    }

    return airdrop;
  }

  async findAll(query: AirdropQueryDto) {
    const cacheKey = `airdrops:list:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = {
      deletedAt: null,
      ...(query.publishStatus
        ? { status: query.publishStatus }
        : { status: "PUBLISHED" }),
    };
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }
    if (query.type) where.type = query.type;
    if (query.blockchain) where.blockchain = query.blockchain;

    // Dynamic timeline filtering
    const now = new Date();
    if (query.status === "ongoing") {
      where.startDate = { lte: now };
      where.OR = [{ endDate: { gte: now } }, { endDate: null }];
    } else if (query.status === "upcoming") {
      where.startDate = { gt: now };
    } else if (query.status === "ended") {
      where.endDate = { lt: now };
    }

    const [items, total] = await Promise.all([
      this.prisma.airdrop.findMany({
        where,
        include: {
          owner: { include: { profile: true } },
          tasks: true,
          _count: { select: { participants: true } },
        },
        orderBy: {
          [query.sort || "createdAt"]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.airdrop.count({ where }),
    ]);

    // Add computed status to each airdrop
    const enriched = items.map((a: any) => ({
      ...a,
      status: this.computeStatus(a.startDate, a.endDate),
    }));

    const result = {
      data: enriched,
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
    const airdrop = await this.prisma.airdrop.findUnique({
      where: { id, deletedAt: null },
      include: {
        owner: { include: { profile: true } },
        tasks: true,
        _count: { select: { participants: true } },
      },
    });
    if (!airdrop) throw new NotFoundException("Airdrop not found");
    return {
      ...airdrop,
      status: this.computeStatus(airdrop.startDate, airdrop.endDate),
    };
  }

  async update(
    id: string,
    userId: string,
    userRole: string,
    data: UpdateAirdropDto,
  ) {
    const airdrop = await this.prisma.airdrop.findUnique({ where: { id } });
    if (!airdrop || airdrop.deletedAt)
      throw new NotFoundException("Airdrop not found");
    if (airdrop.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");

    const updated = await this.prisma.airdrop.update({
      where: { id },
      data: {
        ...data,
        publishedAt:
          data.status === ("PUBLISHED" as any) ? new Date() : undefined,
        tasks: data.tasks
          ? {
              deleteMany: {},
              createMany: { data: data.tasks },
            }
          : undefined,
      },
      include: { owner: { include: { profile: true } }, tasks: true },
    });
    await this.redisService.delPattern("airdrops:*");

    if (
      (airdrop.status as string) !== "PUBLISHED" &&
      data.status === ("PUBLISHED" as any)
    ) {
      this.subscribersService
        .notifySubscribers(
          "airdrops",
          updated.title,
          (updated.description ?? "").slice(0, 200),
          `/airdrops/${updated.slug}`,
        )
        .catch(() => {});
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const airdrop = await this.prisma.airdrop.findUnique({ where: { id } });
    if (!airdrop || airdrop.deletedAt)
      throw new NotFoundException("Airdrop not found");
    if (airdrop.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");

    await this.prisma.airdrop.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("airdrops:*");
    return { message: "Airdrop deleted" };
  }

  async participate(airdropId: string, userId: string, walletAddress?: string) {
    const airdrop = await this.prisma.airdrop.findUnique({
      where: { id: airdropId },
    });
    if (!airdrop || airdrop.deletedAt)
      throw new NotFoundException("Airdrop not found");
    if (airdrop.ownerId === userId)
      throw new BadRequestException(
        "Project owners cannot participate in airdrops",
      );

    const status = this.computeStatus(airdrop.startDate, airdrop.endDate);
    if (status === "ended")
      throw new BadRequestException("This airdrop has ended");

    const existing = await this.prisma.airdropParticipant.findUnique({
      where: { airdropId_userId: { airdropId, userId } },
    });
    if (existing)
      throw new BadRequestException("You are already participating");

    const participant = await this.prisma.airdropParticipant.create({
      data: { airdropId, userId, walletAddress },
    });

    this.prisma.notification
      .create({
        data: {
          userId: airdrop.ownerId,
          type: "NEW_AIRDROP_PARTICIPANT",
          title: "New airdrop participant",
          body: `Someone joined "${airdrop.title}"`,
          data: { airdropId, participantId: participant.id },
        },
      })
      .catch(() => {});

    return participant;
  }

  async getParticipants(
    airdropId: string,
    userId: string,
    userRole: string,
    query: PaginationQueryDto,
  ) {
    const airdrop = await this.prisma.airdrop.findUnique({
      where: { id: airdropId },
    });
    if (!airdrop) throw new NotFoundException("Airdrop not found");
    if (airdrop.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");

    const [items, total] = await Promise.all([
      this.prisma.airdropParticipant.findMany({
        where: { airdropId },
        include: { user: { include: { profile: true } } },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.airdropParticipant.count({ where: { airdropId } }),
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

  private computeStatus(startDate: Date, endDate: Date | null): string {
    const now = new Date();
    if (startDate > now) return "upcoming";
    if (!endDate || endDate >= now) return "ongoing";
    return "ended";
  }

  private async generateUniqueSlug(title: string): Promise<string> {
    let slug = slugify(title, { lower: true, strict: true });
    let existing = await this.prisma.airdrop.findUnique({ where: { slug } });
    let counter = 1;
    while (existing) {
      slug = `${slugify(title, { lower: true, strict: true })}-${counter}`;
      existing = await this.prisma.airdrop.findUnique({ where: { slug } });
      counter++;
    }
    return slug;
  }
}
