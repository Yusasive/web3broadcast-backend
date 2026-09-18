import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { ArticleType, PostStatus, ArticleVisibility } from "@prisma/client";
import { RedisService } from "../../redis/redis.service";
import { MessagingService } from "../messaging/messaging.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  ArticleQueryDto,
  CreateArticleDto,
  UpdateArticleDto,
} from "./dto/article-query.dto";
import { PaginationQueryDto } from "../../common/dto";
import {
  generateUniqueSlug,
  paginate,
  assertOwner,
  requireActive,
} from "../../common/utils";

@Injectable()
export class ArticlesService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private messagingService: MessagingService,
    private notificationsService: NotificationsService,
  ) {}

  private readonly articleInclude = {
    author: { include: { profile: true } },
    category: true,
    _count: { select: { likes: true, comments: true } },
  } as const;

  async create(authorId: string, data: CreateArticleDto) {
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

    const slug = await generateUniqueSlug(data.title, (s) =>
      this.prisma.article.findUnique({ where: { slug: s } }),
    );

    const articleData = {
      authorId,
      type: (data.type ?? "ARTICLE") as ArticleType,
      title: data.title,
      slug,
      summary: data.summary,
      content: data.content,
      excerpt: data.excerpt,
      coverImageKey: data.coverImageKey,
      categoryId: data.categoryId,
      tags: data.tags || [],
      source: data.source,
      visibility: data.visibility as ArticleVisibility,
      commentsEnabled: data.commentsEnabled ?? true,
      allowCommentLinks: data.allowCommentLinks ?? false,
      moderateBeforePublish: data.moderateBeforePublish ?? false,
      status: (data.status as PostStatus) ?? PostStatus.DRAFT,
      eventDate: data.eventDate,
      venueType: data.venueType,
      venue: data.venue,
      registrationDeadline: data.registrationDeadline,
      capacity: data.capacity,
      publishedAt: data.status === PostStatus.PUBLISHED ? new Date() : null,
      scheduledAt: data.scheduledAt,
    };

    try {
      const article = await this.prisma.article.create({
        data: articleData,
        include: this.articleInclude,
      });
      await this.redisService.delPattern("articles:list:*");
      await this._notifyIfPublished(article);
      return article;
    } catch (err: any) {
      if (err?.code === "P2002") {
        const article = await this.prisma.article.create({
          data: { ...articleData, slug: `${slug}-${Date.now()}` },
          include: this.articleInclude,
        });
        await this.redisService.delPattern("articles:list:*");
        await this._notifyIfPublished(article);
        return article;
      }
      throw err;
    }
  }

  private async _notifyIfPublished(article: {
    id: string;
    title: string;
    authorId: string;
    status: PostStatus;
  }) {
    if (article.status !== PostStatus.PUBLISHED) return;
    const body = `Your article "${article.title}" has been approved and published.`;
    await Promise.all([
      this.messagingService.sendSystemMessage(
        article.authorId,
        "Article Published",
        body,
      ),
      this.notificationsService.notify(
        article.authorId,
        "ARTICLE_PUBLISHED",
        "Article published",
        body,
        { articleId: article.id },
      ),
    ]);
  }

  async findAll(query: ArticleQueryDto, userRole?: string) {
    const cacheKey = `articles:list:${userRole ?? "public"}:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : { status: "PUBLISHED" }),
    };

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
        include: this.articleInclude,
        orderBy: {
          [sortField as string]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.article.count({ where }),
    ]);

    const result = paginate(items, total, query);
    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id, deletedAt: null },
      include: this.articleInclude,
    });
    if (!article) throw new NotFoundException("Article not found");
    return article;
  }

  async update(
    id: string,
    userId: string,
    userRole: string,
    data: UpdateArticleDto,
  ) {
    const article = requireActive(
      await this.prisma.article.findUnique({ where: { id } }),
      "Article",
    );
    assertOwner(article.authorId, userId, userRole);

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
        source: data.source,
        visibility: data.visibility as ArticleVisibility,
        commentsEnabled: data.commentsEnabled,
        allowCommentLinks: data.allowCommentLinks,
        moderateBeforePublish: data.moderateBeforePublish,
        status: data.status as PostStatus,
        eventDate: data.eventDate,
        venueType: data.venueType,
        venue: data.venue,
        registrationDeadline: data.registrationDeadline,
        capacity: data.capacity,
        publishedAt:
          data.status === PostStatus.PUBLISHED ? new Date() : undefined,
        scheduledAt: data.scheduledAt,
      },
      include: this.articleInclude,
    });

    await this.redisService.del(`articles:detail:${id}`);
    await this.redisService.delPattern("articles:list:*");

    if (
      article.status !== PostStatus.PUBLISHED &&
      updated.status === PostStatus.PUBLISHED
    ) {
      await this._notifyIfPublished(updated);
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const article = requireActive(
      await this.prisma.article.findUnique({ where: { id } }),
      "Article",
    );
    assertOwner(article.authorId, userId, userRole);

    await this.prisma.article.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.del(`articles:detail:${id}`);
    await this.redisService.delPattern("articles:list:*");
    return { message: "Article deleted" };
  }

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

  async toggleEventRegistration(articleId: string, userId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");
    if (article.type !== "EVENT") {
      throw new BadRequestException("This article is not an event");
    }

    const existing = await this.prisma.eventRegistration.findUnique({
      where: { articleId_userId: { articleId, userId } },
    });

    if (existing) {
      await this.prisma.eventRegistration.delete({
        where: { id: existing.id },
      });
      return { registered: false };
    }
    await this.prisma.eventRegistration.create({
      data: { articleId, userId },
    });
    return { registered: true };
  }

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
    }

    await this.prisma.$transaction([
      this.prisma.articleLike.create({ data: { articleId, userId } }),
      this.prisma.article.update({
        where: { id: articleId },
        data: { likesCount: { increment: 1 } },
      }),
    ]);
    return { liked: true };
  }

  async incrementView(articleId: string, ipAddress: string, userId?: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");

    const dedupeKey = `view:${articleId}:${ipAddress}`;
    const alreadySeen = await this.redisService.get(dedupeKey);
    if (alreadySeen) return { viewCount: article.viewCount };

    await this.redisService.set(dedupeKey, "1", 3600);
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

  async getComments(articleId: string, query: PaginationQueryDto) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");

    const [items, total] = await Promise.all([
      this.prisma.articleComment.findMany({
        where: {
          articleId,
          parentId: null,
          deletedAt: null,
          status: "APPROVED",
        },
        include: {
          user: { include: { profile: true } },
          replies: {
            where: { deletedAt: null, status: "APPROVED" },
            include: { user: { include: { profile: true } } },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.articleComment.count({
        where: {
          articleId,
          parentId: null,
          deletedAt: null,
          status: "APPROVED",
        },
      }),
    ]);

    return paginate(items, total, query);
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

    const spamReason = this._detectLikelySpam(body, article.allowCommentLinks);
    const status = spamReason
      ? "FLAGGED"
      : article.moderateBeforePublish
        ? "PENDING"
        : "APPROVED";

    const comment = await this.prisma.articleComment.create({
      data: {
        articleId,
        userId,
        body,
        parentId,
        status,
        flagReason: spamReason ?? undefined,
        moderatedAt: spamReason ? new Date() : undefined,
      },
      include: { user: { include: { profile: true } } },
    });

    if (article.authorId !== userId && status !== "FLAGGED") {
      this.notificationsService
        .notify(
          article.authorId,
          "NEW_COMMENT_RECEIVED",
          "New comment on your article",
          `${comment.user.profile?.displayName ?? "Someone"} commented on "${article.title}"`,
          { articleId, commentId: comment.id },
        )
        .catch(() => {});
    }

    return comment;
  }

  // Lightweight heuristic — not a real ML/AI model. Flags a comment as
  // possible spam when it contains a link (and links aren't allowed on the
  // article) or common spam phrasing. moderatedById is left unset so this
  // can be distinguished from a human moderator's manual flag.
  private static readonly SPAM_KEYWORDS = [
    "free tokens",
    "airdrop now",
    "claim now",
    "click here",
    "guaranteed profit",
    "double your",
    "dm me",
  ];
  private static readonly URL_PATTERN =
    /(https?:\/\/|www\.|bit\.ly\/|tinyurl\.com\/)\S+/i;

  private _detectLikelySpam(
    body: string,
    allowCommentLinks: boolean,
  ): string | null {
    const hasUrl = ArticlesService.URL_PATTERN.test(body);
    if (hasUrl && !allowCommentLinks) {
      return "Auto-flagged: contains a link, which isn't allowed on this article";
    }

    const lower = body.toLowerCase();
    const matchedKeyword = ArticlesService.SPAM_KEYWORDS.find((k) =>
      lower.includes(k),
    );
    if (matchedKeyword) {
      return `Auto-flagged: possible spam (matched "${matchedKeyword}")`;
    }
    if (hasUrl) {
      return "Auto-flagged: possible spam (contains a link)";
    }
    return null;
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
}
