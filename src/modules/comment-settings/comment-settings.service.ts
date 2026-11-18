import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { CommentSettings, CommentStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  CommentOverridesQueryDto,
  UpdateCommentSettingsDto,
} from "./dto/comment-settings.dto";

const URL_PATTERN =
  /(?:https?:\/\/|www\.)[^\s<>"')]+|\b(?:bit\.ly|tinyurl\.com)\/\S+/gi;
const SPAM_KEYWORDS = [
  "free tokens",
  "airdrop now",
  "claim now",
  "click here",
  "guaranteed profit",
  "double your",
  "dm me",
];
const TRUSTED_APPROVED_COMMENTS = 3;

export type CommentDecision = {
  status: CommentStatus;
  flagReason?: string;
  isAnonymous: boolean;
};

type ArticleForComment = {
  id: string;
  authorId: string;
  commentsEnabled: boolean;
  allowCommentLinks: boolean;
  moderateBeforePublish: boolean;
  publishedAt: Date | null;
  createdAt: Date;
};

@Injectable()
export class CommentSettingsService {
  constructor(private prisma: PrismaService) {}

  // ─── Settings CRUD ────────────────────────────────────────────────────────

  /** Returns the owner's settings, creating the defaults row on first use. */
  async getOrCreate(userId: string): Promise<CommentSettings> {
    return this.prisma.commentSettings.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  async get(userId: string) {
    const settings = await this.getOrCreate(userId);
    return {
      settings,
      pendingReviewCount: await this.pendingCount(userId),
      summary: this.summarize(settings),
    };
  }

  async update(userId: string, dto: UpdateCommentSettingsDto) {
    await this.getOrCreate(userId);
    const settings = await this.prisma.commentSettings.update({
      where: { userId },
      data: dto,
    });
    return {
      settings,
      pendingReviewCount: await this.pendingCount(userId),
      summary: this.summarize(settings),
    };
  }

  pendingCount(userId: string) {
    return this.prisma.articleComment.count({
      where: {
        status: "PENDING",
        deletedAt: null,
        article: { authorId: userId, deletedAt: null },
      },
    });
  }

  /** Data for the "Current Settings" card in the live preview. */
  private summarize(s: CommentSettings) {
    return {
      status: s.commentsEnabled ? "ACTIVE" : "DISABLED",
      whoCanPost: s.whoCanComment,
      moderation: s.moderationEnabled ? "APPROVAL_REQUIRED" : "OFF",
      perArticleOverride: true,
    };
  }

  /** Per-article overrides table. */
  async listArticleOverrides(userId: string, query: CommentOverridesQueryDto) {
    const { page = 1, limit = 20 } = query;
    const where = { authorId: userId, deletedAt: null };

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        select: {
          id: true,
          title: true,
          slug: true,
          type: true,
          status: true,
          commentsEnabled: true,
          category: { select: { id: true, name: true } },
          _count: { select: { comments: { where: { deletedAt: null } } } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.article.count({ where }),
    ]);

    const pending = articles.length
      ? await this.prisma.articleComment.groupBy({
          by: ["articleId"],
          where: {
            articleId: { in: articles.map((a) => a.id) },
            status: "PENDING",
            deletedAt: null,
          },
          _count: { _all: true },
        })
      : [];
    const pendingByArticle = new Map(
      pending.map((p) => [p.articleId, p._count._all]),
    );

    return {
      data: articles.map((a) => ({
        id: a.id,
        title: a.title,
        slug: a.slug,
        type: a.type,
        status: a.status,
        category: a.category,
        commentsEnabled: a.commentsEnabled,
        commentsCount: a._count.comments,
        pendingCount: pendingByArticle.get(a.id) ?? 0,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Policy engine ────────────────────────────────────────────────────────

  /**
   * Applies the article owner's comment settings to a new comment. Throws if
   * the comment must be rejected outright; otherwise returns the status the
   * comment should be stored with.
   *
   * Precedence: the owner's global switch beats everything; an article that is
   * switched off stays closed even when the global switch is on.
   */
  async evaluate(
    article: ArticleForComment,
    userId: string,
    input: { body: string; parentId?: string; isAnonymous?: boolean },
  ): Promise<{ decision: CommentDecision; settings: CommentSettings }> {
    const settings = await this.getOrCreate(article.authorId);
    const isOwner = article.authorId === userId;

    if (!settings.commentsEnabled) {
      throw new ForbiddenException("Comments are disabled");
    }
    if (!article.commentsEnabled) {
      throw new ForbiddenException("Comments are disabled for this article");
    }
    if (settings.closeAfterDays) {
      const opened = article.publishedAt ?? article.createdAt;
      const closesAt =
        opened.getTime() + settings.closeAfterDays * 24 * 60 * 60 * 1000;
      if (Date.now() > closesAt) {
        throw new ForbiddenException("Comments are closed for this article");
      }
    }

    if (!isOwner) await this.assertAudience(settings, article.authorId, userId);

    if (
      settings.maxCommentLength > 0 &&
      input.body.length > settings.maxCommentLength
    ) {
      throw new BadRequestException(
        `Comment exceeds the ${settings.maxCommentLength} character limit`,
      );
    }
    if (input.isAnonymous && !settings.allowAnonymous) {
      throw new BadRequestException("Anonymous comments are not allowed");
    }

    if (input.parentId) {
      if (!settings.allowReplies) {
        throw new ForbiddenException("Replies are disabled");
      }
      const parent = await this.prisma.articleComment.findUnique({
        where: { id: input.parentId },
        select: { articleId: true, deletedAt: true },
      });
      if (!parent || parent.deletedAt || parent.articleId !== article.id) {
        throw new BadRequestException(
          "Parent comment not found on this article",
        );
      }
    }

    if (settings.cooldownSeconds > 0 && !isOwner) {
      const last = await this.prisma.articleComment.findFirst({
        where: { userId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      if (last) {
        const waitMs =
          settings.cooldownSeconds * 1000 -
          (Date.now() - last.createdAt.getTime());
        if (waitMs > 0) {
          throw new HttpException(
            `Please wait ${Math.ceil(waitMs / 1000)}s before commenting again`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
    }

    const decision = await this.classify(settings, article, userId, input);
    return { decision, settings };
  }

  private async assertAudience(
    settings: CommentSettings,
    ownerId: string,
    userId: string,
  ) {
    if (settings.whoCanComment === "REGISTERED") return;
    if (settings.whoCanComment === "VERIFIED") {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { isVerified: true },
      });
      if (!user?.isVerified) {
        throw new ForbiddenException("Only verified users can comment");
      }
      return;
    }
    const follows = await this.prisma.publisherFollower.findUnique({
      where: {
        publisherId_followerId: { publisherId: ownerId, followerId: userId },
      },
      select: { id: true },
    });
    if (!follows) {
      throw new ForbiddenException("Only followers can comment");
    }
  }

  private async classify(
    s: CommentSettings,
    article: ArticleForComment,
    userId: string,
    input: { body: string; isAnonymous?: boolean },
  ): Promise<CommentDecision> {
    const base = { isAnonymous: !!input.isAnonymous };
    const body = input.body;
    const lower = body.toLowerCase();
    const urls = body.match(URL_PATTERN) ?? [];
    const nonWhitelisted = urls.filter(
      (u) => !this.isAllowedDomain(u, s.allowedDomains),
    );

    // 1) Flag (spam) — strongest outcome.
    if (s.spamDetection) {
      if (nonWhitelisted.length > s.maxLinks) {
        return {
          ...base,
          status: "FLAGGED",
          flagReason: `Auto-flagged: more than ${s.maxLinks} links`,
        };
      }
      const keyword = SPAM_KEYWORDS.find((k) => lower.includes(k));
      if (keyword) {
        return {
          ...base,
          status: "FLAGGED",
          flagReason: `Auto-flagged: possible spam (matched "${keyword}")`,
        };
      }
      if (s.spamSensitivity === "HIGH") {
        const letters = body.replace(/[^a-z]/gi, "");
        const shouting =
          letters.length >= 20 &&
          body.replace(/[^A-Z]/g, "").length / letters.length > 0.7;
        if (shouting || /(.)\1{9,}/.test(body)) {
          return {
            ...base,
            status: "FLAGGED",
            flagReason: "Auto-flagged: possible spam (formatting)",
          };
        }
        if (nonWhitelisted.length > 0 && !article.allowCommentLinks) {
          return {
            ...base,
            status: "FLAGGED",
            flagReason: "Auto-flagged: possible spam (contains a link)",
          };
        }
      }
    }

    // 2) Hold for review — blocked words and links.
    const blocked = s.blockedWords.find(
      (w) => w && lower.includes(w.toLowerCase()),
    );
    if (blocked) {
      return {
        ...base,
        status: "PENDING",
        flagReason: `Held for review: contains blocked word "${blocked}"`,
      };
    }
    if (
      s.holdLinks &&
      nonWhitelisted.length > 0 &&
      !article.allowCommentLinks
    ) {
      return {
        ...base,
        status: "PENDING",
        flagReason: "Held for review: contains a link",
      };
    }

    // 3) General moderation queue, unless the author is a trusted commenter.
    if (article.authorId === userId) return { ...base, status: "APPROVED" };
    if (s.moderationEnabled || article.moderateBeforePublish) {
      if (
        s.autoApproveTrusted &&
        (await this.isTrusted(article.authorId, userId))
      ) {
        return { ...base, status: "APPROVED" };
      }
      return { ...base, status: "PENDING" };
    }
    return { ...base, status: "APPROVED" };
  }

  private async isTrusted(ownerId: string, userId: string) {
    const approved = await this.prisma.articleComment.count({
      where: {
        userId,
        status: "APPROVED",
        deletedAt: null,
        article: { authorId: ownerId },
      },
    });
    return approved >= TRUSTED_APPROVED_COMMENTS;
  }

  private isAllowedDomain(url: string, allowed: string[]) {
    if (!allowed.length) return false;
    try {
      const host = new URL(
        /^https?:\/\//i.test(url) ? url : `https://${url}`,
      ).hostname
        .replace(/^www\./, "")
        .toLowerCase();
      return allowed.some((d) => {
        const dom = d.replace(/^www\./, "").toLowerCase();
        return host === dom || host.endsWith(`.${dom}`);
      });
    } catch {
      return false;
    }
  }

  // ─── Auto-delete of old flagged comments ──────────────────────────────────

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: "comment-flagged-cleanup" })
  async purgeOldFlaggedComments() {
    const rows = await this.prisma.commentSettings.findMany({
      where: { autoDeleteFlaggedAfterDays: { not: null } },
      select: { userId: true, autoDeleteFlaggedAfterDays: true },
    });
    for (const r of rows) {
      const cutoff = new Date(
        Date.now() - r.autoDeleteFlaggedAfterDays! * 24 * 60 * 60 * 1000,
      );
      await this.prisma.articleComment.updateMany({
        where: {
          status: "FLAGGED",
          deletedAt: null,
          createdAt: { lt: cutoff },
          article: { authorId: r.userId },
        },
        data: { deletedAt: new Date() },
      });
    }
  }

  assertOwnerOrAdmin(ownerId: string, userId: string, role: string) {
    if (ownerId !== userId && role !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }
  }

  async requireComment(commentId: string) {
    const comment = await this.prisma.articleComment.findUnique({
      where: { id: commentId },
      include: { article: true },
    });
    if (!comment || comment.deletedAt) {
      throw new NotFoundException("Comment not found");
    }
    return comment;
  }
}
