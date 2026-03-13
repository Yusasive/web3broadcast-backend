import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";

@Injectable()
export class BannersService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
  ) {}

  async create(data: any) {
    const banner = await this.prisma.banner.create({
      data: {
        title: data.title,
        imageKey: data.imageKey,
        linkUrl: data.linkUrl,
        isActive: data.isActive ?? true,
        startDate: data.startDate,
        endDate: data.endDate,
      },
    });
    if (data.placements) {
      await this.prisma.bannerPlacement.createMany({
        data: data.placements.map((p: any) => ({
          bannerId: banner.id,
          pageSlug: p.pageSlug,
          position: p.position,
          isActive: p.isActive ?? true,
        })),
      });
    }
    await this.redisService.delPattern("banners:*");
    return this.prisma.banner.findUnique({
      where: { id: banner.id },
      include: { placements: true },
    });
  }

  async findActive(pageSlug: string, position: string) {
    const cacheKey = `banners:${pageSlug}:${position}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const now = new Date();
    const placement = await this.prisma.bannerPlacement.findFirst({
      where: {
        pageSlug,
        position,
        isActive: true,
        banner: {
          isActive: true,
          OR: [{ startDate: null }, { startDate: { lte: now } }],
          AND: [{ OR: [{ endDate: null }, { endDate: { gte: now } }] }],
        },
      },
      include: { banner: true },
    });

    if (placement) await this.redisService.setJson(cacheKey, placement, 300); // 5 min cache
    return placement;
  }

  async trackImpression(
    bannerId: string,
    type: string,
    ipAddress: string,
    sessionId?: string,
  ) {
    // Debounce: check if same session/IP tracked in last 5 minutes
    if (type === "view" && sessionId) {
      const recent = await this.prisma.bannerImpression.findFirst({
        where: {
          bannerId,
          sessionId,
          type: "view",
          createdAt: { gte: new Date(Date.now() - 5 * 60 * 1000) },
        },
      });
      if (recent) return { tracked: false };
    }
    await this.prisma.bannerImpression.create({
      data: { bannerId, type, ipAddress, sessionId },
    });
    return { tracked: true };
  }

  async findAll() {
    return this.prisma.banner.findMany({
      include: { placements: true, _count: { select: { impressions: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async update(id: string, data: any) {
    const banner = await this.prisma.banner.findUnique({ where: { id } });
    if (!banner) throw new NotFoundException("Banner not found");
    const updated = await this.prisma.banner.update({
      where: { id },
      data,
      include: { placements: true },
    });
    await this.redisService.delPattern("banners:*");
    return updated;
  }

  async remove(id: string) {
    await this.prisma.banner.delete({ where: { id } });
    await this.redisService.delPattern("banners:*");
    return { message: "Banner deleted" };
  }
}
