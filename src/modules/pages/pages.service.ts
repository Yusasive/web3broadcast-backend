import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { sanitizeRichContent } from "../../common/utils";

@Injectable()
export class PagesService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
  ) {}

  async findBySlug(slug: string) {
    const cacheKey = `pages:${slug}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const page = await this.prisma.staticPage.findUnique({ where: { slug } });
    if (!page) throw new NotFoundException("Page not found");

    await this.redisService.setJson(cacheKey, page, 3600); // 1 hour
    return page;
  }

  async update(slug: string, content: string, editedBy: string) {
    const page = await this.prisma.staticPage.findUnique({ where: { slug } });
    if (!page) throw new NotFoundException("Page not found");

    // Save version for rollback
    await this.prisma.staticPageVersion.create({
      data: { pageId: page.id, content: page.content, editedBy },
    });

    const updated = await this.prisma.staticPage.update({
      where: { slug },
      data: { content: sanitizeRichContent(content) },
    });
    await this.redisService.del(`pages:${slug}`);
    return updated;
  }

  async getVersions(slug: string) {
    const page = await this.prisma.staticPage.findUnique({ where: { slug } });
    if (!page) throw new NotFoundException("Page not found");
    return this.prisma.staticPageVersion.findMany({
      where: { pageId: page.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
  }
}
