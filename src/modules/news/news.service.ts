import {
    Injectable,
    NotFoundException,
    ForbiddenException,
} from '@nestjs/common';
import slugify from 'slugify';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { PaginationQueryDto } from '../../common/dto';

@Injectable()
export class NewsService {
    constructor(
        private prisma: PrismaService,
        private redisService: RedisService,
    ) { }

    async create(authorId: string, data: any) {
        const slug = await this.generateUniqueSlug(data.title);

        const news = await this.prisma.news.create({
            data: {
                authorId,
                title: data.title,
                slug,
                content: data.content,
                excerpt: data.excerpt,
                coverImageKey: data.coverImageKey,
                categoryId: data.categoryId,
                tags: data.tags || [],
                publishedAt: new Date(),
            },
            include: {
                author: {
                    include: { profile: true },
                },
                category: true,
            },
        });

        await this.redisService.delPattern('news:list:*');
        return news;
    }

    async findAll(query: PaginationQueryDto) {
        const cacheKey = `news:list:${JSON.stringify(query)}`;
        const cached = await this.redisService.getJson(cacheKey);
        if (cached) return cached;

        const where: any = { deletedAt: null };

        if (query.search) {
            where.OR = [
                { title: { contains: query.search, mode: 'insensitive' } },
                { content: { contains: query.search, mode: 'insensitive' } },
            ];
        }

        const [items, total] = await Promise.all([
            this.prisma.news.findMany({
                where,
                include: {
                    author: { include: { profile: true } },
                    category: true,
                },
                orderBy: { [query.sort || 'createdAt']: query.order?.toLowerCase() || 'desc' },
                skip: query.skip,
                take: query.limit,
            }),
            this.prisma.news.count({ where }),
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
        const cacheKey = `news:detail:${id}`;
        const cached = await this.redisService.getJson(cacheKey);
        if (cached) return cached;

        const news = await this.prisma.news.findUnique({
            where: { id, deletedAt: null },
            include: {
                author: { include: { profile: true } },
                category: true,
            },
        });

        if (!news) throw new NotFoundException('News item not found');

        await this.redisService.setJson(cacheKey, news, 300);
        return news;
    }

    async findBySlug(slug: string) {
        const news = await this.prisma.news.findUnique({
            where: { slug, deletedAt: null },
            include: {
                author: { include: { profile: true } },
                category: true,
            },
        });
        if (!news) throw new NotFoundException('News item not found');
        return news;
    }

    async update(id: string, userId: string, data: any) {
        const news = await this.prisma.news.findUnique({ where: { id } });
        if (!news || news.deletedAt) throw new NotFoundException('News item not found');

        const updated = await this.prisma.news.update({
            where: { id },
            data: {
                title: data.title,
                content: data.content,
                excerpt: data.excerpt,
                coverImageKey: data.coverImageKey,
                categoryId: data.categoryId,
                tags: data.tags,
            },
            include: {
                author: { include: { profile: true } },
                category: true,
            },
        });

        await this.redisService.del(`news:detail:${id}`);
        await this.redisService.delPattern('news:list:*');
        return updated;
    }

    async remove(id: string) {
        const news = await this.prisma.news.findUnique({ where: { id } });
        if (!news || news.deletedAt) throw new NotFoundException('News item not found');

        await this.prisma.news.update({
            where: { id },
            data: { deletedAt: new Date() },
        });

        await this.redisService.del(`news:detail:${id}`);
        await this.redisService.delPattern('news:list:*');
        return { message: 'News item deleted' };
    }

    async getFeatured() {
        return this.prisma.news.findMany({
            where: { isFeatured: true, deletedAt: null },
            include: {
                author: { include: { profile: true } },
                category: true,
            },
            orderBy: { featuredAt: 'desc' },
            take: 10,
        });
    }

    private async generateUniqueSlug(title: string): Promise<string> {
        let slug = slugify(title, { lower: true, strict: true });
        let existing = await this.prisma.news.findUnique({ where: { slug } });
        let counter = 1;
        while (existing) {
            slug = `${slugify(title, { lower: true, strict: true })}-${counter}`;
            existing = await this.prisma.news.findUnique({ where: { slug } });
            counter++;
        }
        return slug;
    }
}
