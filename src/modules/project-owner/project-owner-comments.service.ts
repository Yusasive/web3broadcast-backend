import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { CommentsQueryDto, FlagCommentDto } from "./dto/project-owner.dto";

@Injectable()
export class ProjectOwnerCommentsService {
  constructor(private prisma: PrismaService) {}

  async getComments(userId: string, query: CommentsQueryDto) {
    const { status, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: any = {
      article: { authorId: userId, deletedAt: null },
      deletedAt: null,
    };
    if (status) where.status = status;

    const [comments, total] = await Promise.all([
      this.prisma.articleComment.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  username: true,
                  avatarKey: true,
                },
              },
            },
          },
          article: { select: { id: true, title: true, slug: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.articleComment.count({ where }),
    ]);

    return {
      data: comments,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async approveComment(commentId: string, userId: string) {
    const comment = await this._getOwnedComment(commentId, userId);
    return this.prisma.articleComment.update({
      where: { id: comment.id },
      data: {
        status: "APPROVED",
        moderatedAt: new Date(),
        moderatedById: userId,
      },
    });
  }

  async flagComment(commentId: string, userId: string, dto: FlagCommentDto) {
    const comment = await this._getOwnedComment(commentId, userId);
    return this.prisma.articleComment.update({
      where: { id: comment.id },
      data: {
        status: "FLAGGED",
        flagReason: dto.reason ?? null,
        moderatedAt: new Date(),
        moderatedById: userId,
      },
    });
  }

  async markCommentSpam(commentId: string, userId: string) {
    const comment = await this._getOwnedComment(commentId, userId);
    return this.prisma.articleComment.update({
      where: { id: comment.id },
      data: {
        status: "SPAM",
        moderatedAt: new Date(),
        moderatedById: userId,
      },
    });
  }

  async deleteComment(commentId: string, userId: string) {
    const comment = await this._getOwnedComment(commentId, userId);
    await this.prisma.articleComment.update({
      where: { id: comment.id },
      data: { deletedAt: new Date() },
    });
    return { message: "Comment deleted" };
  }

  private async _getOwnedComment(commentId: string, userId: string) {
    const comment = await this.prisma.articleComment.findFirst({
      where: {
        id: commentId,
        deletedAt: null,
        article: { authorId: userId, deletedAt: null },
      },
    });
    if (!comment) {
      throw new NotFoundException("Comment not found or not on your article");
    }
    return comment;
  }
}
