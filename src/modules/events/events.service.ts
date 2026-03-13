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
export class EventsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
  ) {}

  async create(ownerId: string, data: any) {
    const slug = await this.generateUniqueSlug(data.title);
    const event = await this.prisma.event.create({
      data: {
        ownerId,
        title: data.title,
        slug,
        description: data.description,
        bannerImageKey: data.bannerImageKey,
        venueType: data.venueType,
        platform: data.platform,
        meetingUrl: data.meetingUrl,
        address: data.address,
        city: data.city,
        country: data.country,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone,
        eventDate: data.eventDate,
        endDate: data.endDate,
        timezone: data.timezone,
        videoUrl: data.videoUrl,
      },
      include: { owner: { include: { profile: true } } },
    });
    await this.redisService.delPattern("events:*");
    return {
      ...event,
      status: this.computeStatus(event.eventDate, event.endDate),
    };
  }

  async findAll(
    query: PaginationQueryDto & { venueType?: string; status?: string },
  ) {
    const cacheKey = `events:list:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = { deletedAt: null };
    if (query.search) {
      where.OR = [{ title: { contains: query.search, mode: "insensitive" } }];
    }
    if (query.venueType) where.venueType = query.venueType;

    const now = new Date();
    if (query.status === "upcoming") where.eventDate = { gt: now };
    else if (query.status === "ongoing") {
      where.eventDate = { lte: now };
      where.OR = [{ endDate: { gte: now } }, { endDate: null }];
    } else if (query.status === "ended") where.endDate = { lt: now };

    const [items, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        include: {
          owner: { include: { profile: true } },
          _count: { select: { attendees: true, media: true } },
        },
        orderBy: {
          [query.sort || "eventDate"]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.event.count({ where }),
    ]);

    const enriched = items.map((e: any) => ({
      ...e,
      status: this.computeStatus(e.eventDate, e.endDate),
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
    const event = await this.prisma.event.findUnique({
      where: { id, deletedAt: null },
      include: {
        owner: { include: { profile: true } },
        attendees: true,
        media: { orderBy: { sortOrder: "asc" } },
        _count: { select: { attendees: true } },
      },
    });
    if (!event) throw new NotFoundException("Event not found");
    return {
      ...event,
      status: this.computeStatus(event.eventDate, event.endDate),
    };
  }

  async update(id: string, userId: string, userRole: string, data: any) {
    const event = await this.prisma.event.findUnique({ where: { id } });
    if (!event || event.deletedAt) throw new NotFoundException("Not found");
    if (event.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    const updated = await this.prisma.event.update({
      where: { id },
      data,
      include: { owner: { include: { profile: true } } },
    });
    await this.redisService.delPattern("events:*");
    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const event = await this.prisma.event.findUnique({ where: { id } });
    if (!event || event.deletedAt) throw new NotFoundException("Not found");
    if (event.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    await this.prisma.event.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("events:*");
    return { message: "Event deleted" };
  }

  async addMedia(eventId: string, userId: string, data: any) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });
    if (!event || event.ownerId !== userId)
      throw new ForbiddenException("Insufficient permissions");
    return this.prisma.eventMedia.create({
      data: {
        eventId,
        mediaKey: data.mediaKey,
        mediaType: data.mediaType,
        caption: data.caption,
        sortOrder: data.sortOrder || 0,
      },
    });
  }

  async getMedia(eventId: string) {
    return this.prisma.eventMedia.findMany({
      where: { eventId },
      orderBy: { sortOrder: "asc" },
    });
  }

  private computeStatus(eventDate: Date, endDate: Date | null): string {
    const now = new Date();
    if (eventDate > now) return "upcoming";
    if (!endDate || endDate >= now) return "ongoing";
    return "ended";
  }

  private async generateUniqueSlug(title: string): Promise<string> {
    let slug = slugify(title, { lower: true, strict: true });
    let existing = await this.prisma.event.findUnique({ where: { slug } });
    let counter = 1;
    while (existing) {
      slug = `${slugify(title, { lower: true, strict: true })}-${counter}`;
      existing = await this.prisma.event.findUnique({ where: { slug } });
      counter++;
    }
    return slug;
  }
}
