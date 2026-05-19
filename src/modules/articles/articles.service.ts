import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import slugify from "slugify";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import {
  ArticleQueryDto,
  CreateArticleDto,
  UpdateArticleDto,
} from "./dto/article-query.dto";
import { PaginationQueryDto } from "../../common/dto";

@Injectable()
export class ArticlesService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
  ) {}

  async create(authorId: string, data: CreateArticleDto) {
    const user = await this.prisma.user.findUnique({ where: { id: authorId } });
    if (!user) throw new NotFoundException("User not found");
    const allowedRoles = ["PROJECT_OWNER", "ADMIN"];
    if (!allowedRoles.includes(user.role)) {
      throw new ForbiddenException(
        "You do not have permission to post articles",
      );
    }

    if (data.categoryId) {
      const category = await this.prisma.articleCategory.findUnique({
        where: { id: data.categoryId },
      });
      if (!category) {
        throw new BadRequestException(
          `Category with id "${data.categoryId}" does not exist`,
        );
      }
    }

    const slug = await this.generateUniqueSlug(data.title);

    try {
      const article = await this.prisma.article.create({
        data: {
          authorId,
          type: data.type ?? "ARTICLE",
          title: data.title,
          slug,
          summary: data.summary,
          content: data.content,
          excerpt: data.excerpt,
          coverImageKey: data.coverImageKey,
          categoryId: data.categoryId,
          tags: data.tags || [],
          commentsEnabled: data.commentsEnabled ?? true,
          moderateBeforePublish: data.moderateBeforePublish ?? false,
          status: (data.status as any) || "DRAFT",
          publishedAt: data.status === ("PUBLISHED" as any) ? new Date() : null,
          scheduledAt: data.scheduledAt,
        },
        include: {
          author: { include: { profile: true } },
          category: true,
          _count: { select: { likes: true, comments: true } },
        },
      });

      await this.redisService.delPattern("articles:list:*");
      return article;
    } catch (err: any) {
      if (err?.code === "P2002") {
        // Slug collision from concurrent insert — retry with timestamp suffix
        const fallbackSlug = `${slug}-${Date.now()}`;
        const article = await this.prisma.article.create({
          data: {
            authorId,
            type: data.type ?? "ARTICLE",
            title: data.title,
            slug: fallbackSlug,
            summary: data.summary,
            content: data.content,
            excerpt: data.excerpt,
            coverImageKey: data.coverImageKey,
            categoryId: data.categoryId,
            tags: data.tags || [],
            commentsEnabled: data.commentsEnabled ?? true,
            moderateBeforePublish: data.moderateBeforePublish ?? false,
            status: (data.status as any) || "DRAFT",
            publishedAt:
              data.status === ("PUBLISHED" as any) ? new Date() : null,
            scheduledAt: data.scheduledAt,
          },
          include: {
            author: { include: { profile: true } },
            category: true,
            _count: { select: { likes: true, comments: true } },
          },
        });
        await this.redisService.delPattern("articles:list:*");
        return article;
      }
      throw err;
    }
  }

  async findAll(query: ArticleQueryDto, userRole?: string) {
    const cacheKey = `articles:list:${userRole ?? "public"}:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : { status: "PUBLISHED" }),
    };

    // Non-admins can only see published articles
    if (userRole !== "ADMIN" && query.status && query.status !== "PUBLISHED") {
      where.status = "PUBLISHED";
    }

    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { content: { contains: query.search, mode: "insensitive" } },
      ];
    }
    if (query.type) where.type = query.type;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.authorId) where.authorId = query.authorId;

    const ALLOWED_SORT = [
      "createdAt",
      "publishedAt",
      "viewCount",
      "likesCount",
    ] as const;
    const sortField = ALLOWED_SORT.includes(query.sort as any)
      ? query.sort
      : "createdAt";

    const [items, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        include: {
          author: { include: { profile: true } },
          category: true,
          _count: { select: { likes: true, comments: true } },
        },
        orderBy: {
          [sortField as string]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.article.count({ where }),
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
    const article = await this.prisma.article.findUnique({
      where: { id, deletedAt: null },
      include: {
        author: { include: { profile: true } },
        category: true,
        _count: { select: { likes: true, comments: true } },
      },
    });
    if (!article) throw new NotFoundException("Article not found");
    return article;
  }

  async update(id: string, userId: string, data: UpdateArticleDto) {
    const article = await this.prisma.article.findUnique({ where: { id } });
    if (!article || article.deletedAt)
      throw new NotFoundException("Article not found");
    if (article.authorId !== userId) {
      throw new ForbiddenException("You can only edit your own articles");
    }

    if (data.categoryId) {
      const category = await this.prisma.articleCategory.findUnique({
        where: { id: data.categoryId },
      });
      if (!category) {
        throw new BadRequestException(
          `Category with id "${data.categoryId}" does not exist`,
        );
      }
    }

    const updated = await this.prisma.article.update({
      where: { id },
      data: {
        ...(data.type && { type: data.type }),
        title: data.title,
        summary: data.summary,
        content: data.content,
        excerpt: data.excerpt,
        coverImageKey: data.coverImageKey,
        categoryId: data.categoryId,
        tags: data.tags,
        commentsEnabled: data.commentsEnabled,
        moderateBeforePublish: data.moderateBeforePublish,
        status: data.status as any,
        publishedAt:
          data.status === ("PUBLISHED" as any) ? new Date() : undefined,
        scheduledAt: data.scheduledAt,
      },
      include: {
        author: { include: { profile: true } },
        category: true,
      },
    });

    await this.redisService.del(`articles:detail:${id}`);
    await this.redisService.delPattern("articles:list:*");
    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const article = await this.prisma.article.findUnique({ where: { id } });
    if (!article || article.deletedAt)
      throw new NotFoundException("Article not found");
    if (article.authorId !== userId && userRole !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }

    await this.prisma.article.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    await this.redisService.del(`articles:detail:${id}`);
    await this.redisService.delPattern("articles:list:*");
    return { message: "Article deleted" };
  }

  // ── Save toggle (bookmark) ──
  async toggleSave(articleId: string, userId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");

    const existing = await this.prisma.articleSave.findUnique({
      where: { articleId_userId: { articleId, userId } },
    });

    if (existing) {
      await this.prisma.articleSave.delete({ where: { id: existing.id } });
      return { saved: false };
    }

    await this.prisma.articleSave.create({ data: { articleId, userId } });
    return { saved: true };
  }

  // ── Like toggle ──
  async toggleLike(articleId: string, userId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");

    const existing = await this.prisma.articleLike.findUnique({
      where: { articleId_userId: { articleId, userId } },
    });

    if (existing) {
      await this.prisma.$transaction([
        this.prisma.articleLike.delete({ where: { id: existing.id } }),
        this.prisma.article.update({
          where: { id: articleId },
          data: { likesCount: { decrement: 1 } },
        }),
      ]);
      return { liked: false };
    } else {
      await this.prisma.$transaction([
        this.prisma.articleLike.create({ data: { articleId, userId } }),
        this.prisma.article.update({
          where: { id: articleId },
          data: { likesCount: { increment: 1 } },
        }),
      ]);
      return { liked: true };
    }
  }

  // ── View count (debounced via Redis) ──
  async incrementView(articleId: string, ipAddress: string, userId?: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");

    const dedupeKey = `view:${articleId}:${ipAddress}`;
    const alreadySeen = await this.redisService.get(dedupeKey);
    if (alreadySeen) return { viewCount: article.viewCount };

    await this.redisService.set(dedupeKey, "1", 3600); // 1-hour TTL
    await this.prisma.$transaction([
      this.prisma.articleView.create({
        data: { articleId, ipAddress, userId },
      }),
      this.prisma.article.update({
        where: { id: articleId },
        data: { viewCount: { increment: 1 } },
      }),
    ]);

    return { viewCount: article.viewCount + 1 };
  }

  // ── Comments ──
  async getComments(articleId: string, query: PaginationQueryDto) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");

    const [items, total] = await Promise.all([
      this.prisma.articleComment.findMany({
        where: { articleId, parentId: null, deletedAt: null },
        include: {
          user: { include: { profile: true } },
          replies: {
            where: { deletedAt: null },
            include: { user: { include: { profile: true } } },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.articleComment.count({
        where: { articleId, parentId: null, deletedAt: null },
      }),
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

  async createComment(
    articleId: string,
    userId: string,
    body: string,
    parentId?: string,
  ) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");
    if (!article.commentsEnabled) {
      throw new ForbiddenException("Comments are disabled for this article");
    }

    return this.prisma.articleComment.create({
      data: { articleId, userId, body, parentId },
      include: { user: { include: { profile: true } } },
    });
  }

  async toggleComments(articleId: string, userId: string, userRole: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
    });
    if (!article || article.deletedAt)
      throw new NotFoundException("Article not found");
    if (article.authorId !== userId && userRole !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }

    const updated = await this.prisma.article.update({
      where: { id: articleId },
      data: { commentsEnabled: !article.commentsEnabled },
    });
    return { commentsEnabled: updated.commentsEnabled };
  }

  async getCategories() {
    return this.prisma.articleCategory.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true, isCustom: true },
    });
  }

  // ── Slug helper ──
  private async generateUniqueSlug(title: string): Promise<string> {
    let slug = slugify(title, { lower: true, strict: true });
    let existing = await this.prisma.article.findUnique({ where: { slug } });
    let counter = 1;
    while (existing) {
      slug = `${slugify(title, { lower: true, strict: true })}-${counter}`;
      existing = await this.prisma.article.findUnique({ where: { slug } });
      counter++;
    }
    return slug;
  }
}
