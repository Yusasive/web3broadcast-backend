import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";

export interface SearchResult {
  type: string;
  id: string;
  title: string;
  excerpt?: string;
  slug: string;
  createdAt: Date;
}

@Injectable()
export class SearchService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
  ) {}

  async globalSearch(
    query: string,
    types?: string[],
    page: number = 1,
    limit: number = 10,
  ): Promise<{ data: SearchResult[]; total: number }> {
    if (!query || query.length < 2) return { data: [], total: 0 };

    const cacheKey = `search:${query}:${types?.join(",")}:${page}:${limit}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached as any;

    const searchTypes = types || [
      "news",
      "articles",
      "jobs",
      "airdrops",
      "events",
      "projects",
    ];
    const results: SearchResult[] = [];

    const searchPromises = searchTypes.map((type) =>
      this.searchByType(type, query, limit),
    );
    const allResults = await Promise.all(searchPromises);

    for (const typeResults of allResults) {
      results.push(...typeResults);
    }

    // Sort by relevance (title match first, then date)
    results.sort((a, b) => {
      const aTitle = a.title.toLowerCase().includes(query.toLowerCase())
        ? 0
        : 1;
      const bTitle = b.title.toLowerCase().includes(query.toLowerCase())
        ? 0
        : 1;
      if (aTitle !== bTitle) return aTitle - bTitle;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    const paginated = results.slice((page - 1) * limit, page * limit);
    const result = { data: paginated, total: results.length };
    await this.redisService.setJson(cacheKey, result, 30); // 30s cache
    return result;
  }

  private async searchByType(
    type: string,
    query: string,
    limit: number,
  ): Promise<SearchResult[]> {
    const searchCondition = { contains: query, mode: "insensitive" as const };
    const where = { deletedAt: null };

    switch (type) {
      case "news": {
        const items = await this.prisma.news.findMany({
          where: {
            ...where,
            OR: [{ title: searchCondition }, { content: searchCondition }],
          },
          select: {
            id: true,
            title: true,
            excerpt: true,
            slug: true,
            createdAt: true,
          },
          take: limit,
        });
        return items.map(
          (i: any): SearchResult => ({
            type: "news",
            id: i.id,
            title: i.title,
            excerpt: i.excerpt || undefined,
            slug: i.slug,
            createdAt: i.createdAt,
          }),
        );
      }
      case "articles": {
        const items = await this.prisma.article.findMany({
          where: {
            ...where,
            OR: [{ title: searchCondition }, { content: searchCondition }],
          },
          select: {
            id: true,
            title: true,
            excerpt: true,
            slug: true,
            createdAt: true,
          },
          take: limit,
        });
        return items.map(
          (i: any): SearchResult => ({
            type: "articles",
            id: i.id,
            title: i.title,
            excerpt: i.excerpt || undefined,
            slug: i.slug,
            createdAt: i.createdAt,
          }),
        );
      }
      case "jobs": {
        const items = await this.prisma.jobPost.findMany({
          where: {
            ...where,
            status: "ACTIVE",
            OR: [{ title: searchCondition }, { company: searchCondition }],
          },
          select: { id: true, title: true, slug: true, createdAt: true },
          take: limit,
        });
        return items.map(
          (i: any): SearchResult => ({
            type: "jobs",
            id: i.id,
            title: i.title,
            slug: i.slug,
            createdAt: i.createdAt,
          }),
        );
      }
      case "airdrops": {
        const items = await this.prisma.airdrop.findMany({
          where: {
            ...where,
            OR: [{ title: searchCondition }, { description: searchCondition }],
          },
          select: { id: true, title: true, slug: true, createdAt: true },
          take: limit,
        });
        return items.map(
          (i: any): SearchResult => ({
            type: "airdrops",
            id: i.id,
            title: i.title,
            slug: i.slug,
            createdAt: i.createdAt,
          }),
        );
      }
      case "events": {
        const items = await this.prisma.event.findMany({
          where: {
            ...where,
            OR: [{ title: searchCondition }, { description: searchCondition }],
          },
          select: { id: true, title: true, slug: true, createdAt: true },
          take: limit,
        });
        return items.map(
          (i: any): SearchResult => ({
            type: "events",
            id: i.id,
            title: i.title,
            slug: i.slug,
            createdAt: i.createdAt,
          }),
        );
      }
      case "projects": {
        const items = await this.prisma.project.findMany({
          where: {
            ...where,
            OR: [{ name: searchCondition }, { description: searchCondition }],
          },
          select: { id: true, name: true, slug: true, createdAt: true },
          take: limit,
        });
        return items.map(
          (i: any): SearchResult => ({
            type: "projects",
            id: i.id,
            title: i.name,
            slug: i.slug,
            createdAt: i.createdAt,
          }),
        );
      }
      default:
        return [];
    }
  }
}
