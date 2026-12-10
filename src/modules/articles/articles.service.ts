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
import { MentionsService } from "../notifications/mentions.service";
import { CommentSettingsService } from "../comment-settings/comment-settings.service";
import { EventsService } from "../events/events.service";
import { Cron, CronExpression } from "@nestjs/schedule";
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
    private commentSettings: CommentSettingsService,
    private mentions: MentionsService,
    private events: EventsService,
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

    const slug = data.slug
      ? await this._assertSlugFree(data.slug)
      : await generateUniqueSlug(data.title, (s) =>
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
      seoTitle: data.seoTitle,
      metaDescription: data.metaDescription,
      focusKeyword: data.focusKeyword,
      ogImageKey: data.ogImageKey,
      isFeatured: data.isFeatured ?? false,
      featuredAt: data.isFeatured ? new Date() : null,
    };

    try {
      const article = await this.prisma.article.create({
        data: articleData,
        include: this.articleInclude,
      });
      await this.redisService.delPattern("articles:list:*");
      await this._snapshot(
        article,
        authorId,
        article.status === "PUBLISHED" ? "PUBLISH" : "SAVE",
      );
      await this._notifyIfPublished(article);
      this._mentionsOnPublish(article);
      if (article.status === PostStatus.PUBLISHED && data.notifyFollowers) {
        await this._notifyFollowers(article);
      }
      return article;
    } catch (err: any) {
      if (err?.code === "P2002") {
        if (data.slug) throw new BadRequestException("Slug is already in use");
        const article = await this.prisma.article.create({
          data: { ...articleData, slug: `${slug}-${Date.now()}` },
          include: this.articleInclude,
        });
        await this.redisService.delPattern("articles:list:*");
        await this._snapshot(
          article,
          authorId,
          article.status === "PUBLISHED" ? "PUBLISH" : "SAVE",
        );
        await this._notifyIfPublished(article);
        this._mentionsOnPublish(article);
        if (article.status === PostStatus.PUBLISHED && data.notifyFollowers) {
          await this._notifyFollowers(article);
        }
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

  private _mentionsOnPublish(article: {
    id: string;
    title: string;
    content?: string | null;
    authorId: string;
    status: PostStatus;
  }) {
    if (article.status !== PostStatus.PUBLISHED || !article.content) return;
    void this.mentions.notifyProjectMentions({
      text: article.content,
      authorId: article.authorId,
      source: "ARTICLE",
      title: article.title,
      link: { articleId: article.id },
    });
  }

  private async _assertSlugFree(slug: string, exceptId?: string) {
    const existing = await this.prisma.article.findUnique({ where: { slug } });
    if (existing && existing.id !== exceptId) {
      throw new BadRequestException("Slug is already in use");
    }
    return slug;
  }

  private static readonly MAX_REVISIONS = 50;

  /** Stores a history snapshot (explicit saves, schedules and publishes only). */
  private async _snapshot(
    article: Record<string, any>,
    editorId: string,
    action: "SAVE" | "PUBLISH" | "SCHEDULE" | "RESTORE",
  ) {
    try {
      const snapshot = {
        title: article.title,
        slug: article.slug,
        summary: article.summary,
        excerpt: article.excerpt,
        content: article.content,
        coverImageKey: article.coverImageKey,
        categoryId: article.categoryId,
        tags: article.tags,
        source: article.source,
        visibility: article.visibility,
        status: article.status,
        type: article.type,
        seoTitle: article.seoTitle,
        metaDescription: article.metaDescription,
        focusKeyword: article.focusKeyword,
        ogImageKey: article.ogImageKey,
        isFeatured: article.isFeatured,
        commentsEnabled: article.commentsEnabled,
        allowCommentLinks: article.allowCommentLinks,
        moderateBeforePublish: article.moderateBeforePublish,
        eventDate: article.eventDate,
        venueType: article.venueType,
        venue: article.venue,
        registrationDeadline: article.registrationDeadline,
        capacity: article.capacity,
        scheduledAt: article.scheduledAt,
      };
      await this.prisma.articleRevision.create({
        data: { articleId: article.id, editorId, action, snapshot },
      });
      const stale = await this.prisma.articleRevision.findMany({
        where: { articleId: article.id },
        orderBy: { createdAt: "desc" },
        skip: ArticlesService.MAX_REVISIONS,
        select: { id: true },
      });
      if (stale.length) {
        await this.prisma.articleRevision.deleteMany({
          where: { id: { in: stale.map((r) => r.id) } },
        });
      }
    } catch {
      // History is best-effort and must never block saving an article.
    }
  }

  private async _notifyFollowers(article: {
    id: string;
    title: string;
    slug: string;
    authorId: string;
  }) {
    const followers = await this.prisma.publisherFollower.findMany({
      where: { publisherId: article.authorId },
      select: { followerId: true },
      take: 5000,
    });
    for (const f of followers) {
      this.notificationsService
        .notify(
          f.followerId,
          "NEW_ARTICLE_FROM_FOLLOWED",
          "New article",
          `New article: "${article.title}"`,
          { articleId: article.id, link: `/articles/${article.slug}` },
        )
        .catch(() => {});
    }
  }

  async getHistory(articleId: string, userId: string, userRole: string) {
    const article = requireActive(
      await this.prisma.article.findUnique({ where: { id: articleId } }),
      "Article",
    );
    assertOwner(article.authorId, userId, userRole);
    const revisions = await this.prisma.articleRevision.findMany({
      where: { articleId },
      orderBy: { createdAt: "desc" },
      take: ArticlesService.MAX_REVISIONS,
      include: {
        editor: {
          select: {
            id: true,
            profile: { select: { displayName: true, username: true } },
          },
        },
      },
    });
    return revisions.map((r) => ({
      id: r.id,
      action: r.action,
      createdAt: r.createdAt,
      editor: r.editor,
      title: (r.snapshot as any)?.title ?? null,
      status: (r.snapshot as any)?.status ?? null,
    }));
  }

  async getRevision(
    articleId: string,
    revisionId: string,
    userId: string,
    userRole: string,
  ) {
    const article = requireActive(
      await this.prisma.article.findUnique({ where: { id: articleId } }),
      "Article",
    );
    assertOwner(article.authorId, userId, userRole);
    const revision = await this.prisma.articleRevision.findFirst({
      where: { id: revisionId, articleId },
    });
    if (!revision) throw new NotFoundException("Revision not found");
    return revision;
  }

  /** Restores a revision as a draft (never republishes automatically). */
  async restoreRevision(
    articleId: string,
    revisionId: string,
    userId: string,
    userRole: string,
  ) {
    const revision = await this.getRevision(
      articleId,
      revisionId,
      userId,
      userRole,
    );
    const snap = revision.snapshot as Record<string, any>;
    const updated = await this.prisma.article.update({
      where: { id: articleId },
      data: {
        title: snap.title,
        summary: snap.summary,
        excerpt: snap.excerpt,
        content: snap.content,
        coverImageKey: snap.coverImageKey,
        categoryId: snap.categoryId,
        tags: snap.tags ?? [],
        source: snap.source,
        seoTitle: snap.seoTitle,
        metaDescription: snap.metaDescription,
        focusKeyword: snap.focusKeyword,
        ogImageKey: snap.ogImageKey,
        status: PostStatus.DRAFT,
      },
      include: this.articleInclude,
    });
    await this.redisService.del(`articles:detail:${articleId}`);
    await this.redisService.delPattern("articles:list:*");
    await this._snapshot(updated, userId, "RESTORE");
    return updated;
  }

  /** Author/admin preview — works for drafts and unpublished articles. */
  async getPreview(articleId: string, userId: string, userRole: string) {
    const article = requireActive(
      await this.prisma.article.findUnique({
        where: { id: articleId },
        include: this.articleInclude,
      }),
      "Article",
    );
    assertOwner(article.authorId, userId, userRole);
    return article;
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

    // Unlisted posts are reachable only by link and private posts only by
    // their author, so neither belongs in the public feed.
    if (userRole !== "ADMIN") where.visibility = "PUBLIC";

    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { content: { contains: query.search, mode: "insensitive" } },
      ];
    }
    // Events have their own listing (GET /events), so they are left out of the
    // article feed unless asked for with type=EVENT.
    where.type = query.type ?? { not: "EVENT" };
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

    if (data.slug && data.slug !== article.slug) {
      await this._assertSlugFree(data.slug, id);
    }

    const updated = await this.prisma.article.update({
      where: { id },
      data: {
        ...(data.type && { type: data.type }),
        ...(data.slug && { slug: data.slug }),
        seoTitle: data.seoTitle,
        metaDescription: data.metaDescription,
        focusKeyword: data.focusKeyword,
        ogImageKey: data.ogImageKey,
        ...(data.isFeatured !== undefined && {
          isFeatured: data.isFeatured,
          featuredAt: data.isFeatured
            ? (article.featuredAt ?? new Date())
            : null,
        }),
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
          data.status === PostStatus.PUBLISHED && !article.publishedAt
            ? new Date()
            : undefined,
        scheduledAt: data.scheduledAt,
      },
      include: this.articleInclude,
    });

    await this.redisService.del(`articles:detail:${id}`);
    await this.redisService.delPattern("articles:list:*");

    const justPublished =
      article.status !== PostStatus.PUBLISHED &&
      updated.status === PostStatus.PUBLISHED;
    await this._snapshot(
      updated,
      userId,
      justPublished
        ? "PUBLISH"
        : updated.status === PostStatus.SCHEDULED
          ? "SCHEDULE"
          : "SAVE",
    );

    if (justPublished) {
      await this._notifyIfPublished(updated);
      this._mentionsOnPublish(updated);
      if (data.notifyFollowers) await this._notifyFollowers(updated);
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

  async toggleEventRegistration(
    articleId: string,
    userId: string,
    input: {
      tierId?: string;
      walletAddress?: string;
      inviteToken?: string;
      source?: "LINK";
    } = {},
  ) {
    return this.events.register(articleId, userId, input);
  }

  /** Scheduled articles (including events) go live at their scheduled time. */
  @Cron(CronExpression.EVERY_MINUTE, { name: "article-scheduled-publish" })
  async publishDueArticles() {
    const due = await this.prisma.article.findMany({
      where: {
        status: PostStatus.SCHEDULED,
        deletedAt: null,
        scheduledAt: { lte: new Date() },
      },
      include: this.articleInclude,
    });
    for (const a of due) {
      const { count } = await this.prisma.article.updateMany({
        where: { id: a.id, status: PostStatus.SCHEDULED },
        data: { status: PostStatus.PUBLISHED, publishedAt: new Date() },
      });
      if (!count) continue;
      await this._notifyIfPublished({ ...a, status: PostStatus.PUBLISHED });
    }
    if (due.length) {
      await this.redisService.delPattern("articles:list:*");
    }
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

    return paginate(
      items.map((c) => ({
        ...this._maskAnonymous(c),
        replies: c.replies.map((r) => this._maskAnonymous(r)),
      })),
      total,
      query,
    );
  }

  async createComment(
    articleId: string,
    userId: string,
    body: string,
    parentId?: string,
    isAnonymous?: boolean,
  ) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, deletedAt: null },
    });
    if (!article) throw new NotFoundException("Article not found");

    const { decision, settings } = await this.commentSettings.evaluate(
      article,
      userId,
      { body, parentId, isAnonymous },
    );

    const comment = await this.prisma.articleComment.create({
      data: {
        articleId,
        userId,
        body,
        parentId,
        status: decision.status,
        isAnonymous: decision.isAnonymous,
        flagReason: decision.flagReason,
        moderatedAt: decision.status === "FLAGGED" ? new Date() : undefined,
      },
      include: { user: { include: { profile: true } } },
    });

    if (article.authorId !== userId) {
      const flagged = decision.status === "FLAGGED";
      if (flagged ? settings.notifyFlagged : settings.notifyNewComment) {
        const who = comment.isAnonymous
          ? "Someone"
          : (comment.user.profile?.displayName ?? "Someone");
        this.notificationsService
          .notify(
            article.authorId,
            flagged ? "COMMENT_FLAGGED" : "NEW_COMMENT_RECEIVED",
            flagged
              ? "Comment flagged for review"
              : "New comment on your article",
            flagged
              ? `A comment on "${article.title}" was flagged for review`
              : `${who} commented on "${article.title}"`,
            { articleId, commentId: comment.id },
            { email: settings.notifyEmail, inApp: settings.notifyDashboard },
          )
          .catch(() => {});
      }
    }

    if (decision.status === "APPROVED") {
      void this.mentions.notifyProjectMentions({
        text: body,
        authorId: userId,
        source: "COMMENT",
        title: article.title,
        link: { articleId, commentId: comment.id },
        anonymous: comment.isAnonymous,
      });
    }

    return this._maskAnonymous(comment);
  }

  /** Hides the commenter's identity from public responses. */
  private _maskAnonymous<T extends { isAnonymous?: boolean; user?: any }>(
    c: T,
  ): T {
    if (!c.isAnonymous) return c;
    return {
      ...c,
      user: {
        id: null,
        profile: {
          displayName: "Anonymous",
          firstName: null,
          lastName: null,
          username: null,
          avatarKey: null,
        },
      },
    };
  }

  async toggleCommentLike(
    articleId: string,
    commentId: string,
    userId: string,
  ) {
    const comment = await this.prisma.articleComment.findFirst({
      where: { id: commentId, articleId, deletedAt: null, status: "APPROVED" },
      include: { article: { select: { authorId: true } } },
    });
    if (!comment) throw new NotFoundException("Comment not found");

    const settings = await this.commentSettings.getOrCreate(
      comment.article.authorId,
    );
    if (!settings.allowReactions) {
      throw new ForbiddenException("Reactions are disabled");
    }

    const existing = await this.prisma.commentLike.findUnique({
      where: { commentId_userId: { commentId, userId } },
    });
    if (existing) {
      const [, updated] = await this.prisma.$transaction([
        this.prisma.commentLike.delete({ where: { id: existing.id } }),
        this.prisma.articleComment.update({
          where: { id: commentId },
          data: { likesCount: { decrement: 1 } },
          select: { likesCount: true },
        }),
      ]);
      return { liked: false, likesCount: updated.likesCount };
    }
    const [, updated] = await this.prisma.$transaction([
      this.prisma.commentLike.create({ data: { commentId, userId } }),
      this.prisma.articleComment.update({
        where: { id: commentId },
        data: { likesCount: { increment: 1 } },
        select: { likesCount: true },
      }),
    ]);
    return { liked: true, likesCount: updated.likesCount };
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
