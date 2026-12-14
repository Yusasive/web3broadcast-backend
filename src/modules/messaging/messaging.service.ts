import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PaginationQueryDto } from "../../common/dto";
import { JSDOM } from "jsdom";
import { MessagingSafetyService } from "./messaging-safety.service";
import { StorageService } from "../storage/storage.service";
import { plainText, renderMessageHtml } from "./rich-text.util";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const createDOMPurify = require("dompurify");
const { window } = new JSDOM("");
const purify = createDOMPurify(window as any);

function sanitize(input: string): string {
  return purify.sanitize(input, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
}

export interface MessageAttachment {
  key: string;
  fileName: string;
  contentType: string;
  size: number;
}

const MAX_BODY_CHARS = 4000;

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
const SYSTEM_USER_EMAIL = "system@web3broadcast.internal";

@Injectable()
export class MessagingService {
  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
    private safety: MessagingSafetyService,
    private storage: StorageService,
  ) {}

  /**
   * Checks a message the same way whichever way it arrives (REST, inbox, WebSocket): text size, attachment
   * count and shape, and that every attachment is a file the sender uploaded themselves.
   */
  private validateOutgoing(
    senderId: string,
    body: unknown,
    attachments: unknown,
  ): MessageAttachment[] {
    if (body !== undefined && body !== null && typeof body !== "string")
      throw new BadRequestException("body must be text");
    if (typeof body === "string" && body.length > MAX_BODY_CHARS)
      throw new BadRequestException(
        `A message can be at most ${MAX_BODY_CHARS} characters`,
      );
    if (attachments === undefined || attachments === null) return [];
    if (!Array.isArray(attachments))
      throw new BadRequestException("attachments must be a list");
    if (attachments.length > 10)
      throw new BadRequestException("At most 10 attachments per message");
    return attachments.map((a) => {
      const x = (a ?? {}) as Record<string, unknown>;
      const ok =
        typeof x.key === "string" &&
        x.key.length <= 300 &&
        typeof x.fileName === "string" &&
        x.fileName.length <= 200 &&
        typeof x.contentType === "string" &&
        x.contentType.length <= 100 &&
        Number.isInteger(x.size) &&
        (x.size as number) >= 0 &&
        (x.size as number) <= 100_000_000;
      if (!ok) throw new BadRequestException("Invalid attachment");
      if (!this.storage.isOwnedKey(x.key as string, senderId))
        throw new BadRequestException("Attachments must be files you uploaded");
      // Keep only known fields; nothing else from the client is stored.
      return {
        key: x.key as string,
        fileName: sanitize(x.fileName as string),
        contentType: x.contentType as string,
        size: x.size as number,
      };
    });
  }

  private async _ensureSystemUser(): Promise<string> {
    await this.prisma.user.upsert({
      where: { id: SYSTEM_USER_ID },
      update: {},
      create: {
        id: SYSTEM_USER_ID,
        email: SYSTEM_USER_EMAIL,
        passwordHash: "",
        role: "ADMIN",
        status: "ACTIVE",
        isVerified: true,
        profile: {
          create: { displayName: "System", username: "system" },
        },
      },
    });
    return SYSTEM_USER_ID;
  }

  async sendSystemMessage(recipientId: string, subject: string, body: string) {
    const systemUserId = await this._ensureSystemUser();

    let conversation = await this.prisma.conversation.findFirst({
      where: {
        category: "SYSTEM_NOTIFICATION",
        participants: {
          every: { userId: { in: [systemUserId, recipientId] } },
        },
      },
      include: { participants: true },
    });

    if (!conversation || conversation.participants.length !== 2) {
      conversation = await this.prisma.conversation.create({
        data: {
          category: "SYSTEM_NOTIFICATION",
          subject,
          participants: {
            createMany: {
              data: [{ userId: systemUserId }, { userId: recipientId }],
            },
          },
        },
        include: { participants: true },
      });
    } else {
      // Keep the thread's subject fresh to the latest event, like the UI preview shows.
      await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: { subject },
      });
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: systemUserId,
        body: sanitize(body),
      },
      include: { sender: { include: { profile: true } } },
    });

    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    return message;
  }

  async postArticleReviewMessage(
    articleId: string,
    editorId: string,
    body: string,
  ) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { id: true, title: true, authorId: true, conversationId: true },
    });
    if (!article) throw new NotFoundException("Article not found");

    let conversationId = article.conversationId;
    if (!conversationId) {
      const conversation = await this.prisma.conversation.create({
        data: {
          subject: `Article Review: ${article.title}`,
          category: "EDITORIAL_REVIEW",
          participants: {
            createMany: {
              data: [
                { userId: editorId },
                ...(article.authorId !== editorId
                  ? [{ userId: article.authorId }]
                  : []),
              ],
            },
          },
        },
      });
      conversationId = conversation.id;
      await this.prisma.article.update({
        where: { id: articleId },
        data: { conversationId },
      });
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: editorId,
        body: sanitize(body),
      },
      include: { sender: { include: { profile: true } } },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    this._notifyOtherParticipants(conversationId, editorId, message).catch(
      () => {},
    );

    return { conversationId, message };
  }

  async postVerificationMessage(
    verificationRequestId: string,
    adminId: string,
    body: string,
  ) {
    const request = await this.prisma.verificationRequest.findUnique({
      where: { id: verificationRequestId },
      select: { id: true, userId: true, conversationId: true },
    });
    if (!request) throw new NotFoundException("Verification request not found");

    let conversationId = request.conversationId;
    if (!conversationId) {
      const conversation = await this.prisma.conversation.create({
        data: {
          subject: "Account Verification",
          category: "ACCOUNT_SUPPORT",
          participants: {
            createMany: {
              data: [
                { userId: adminId },
                ...(request.userId !== adminId
                  ? [{ userId: request.userId }]
                  : []),
              ],
            },
          },
        },
      });
      conversationId = conversation.id;
      await this.prisma.verificationRequest.update({
        where: { id: verificationRequestId },
        data: { conversationId },
      });
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: adminId,
        body: sanitize(body),
      },
      include: { sender: { include: { profile: true } } },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    this._notifyOtherParticipants(conversationId, adminId, message).catch(
      () => {},
    );

    return { conversationId, message };
  }

  async assertParticipant(
    conversationId: string,
    userId: string,
  ): Promise<void> {
    const participant = await this.prisma.conversationParticipant.findFirst({
      where: { conversationId, userId },
    });
    if (!participant) throw new ForbiddenException("Not a participant");
  }

  async getConversations(userId: string) {
    const participations = await this.prisma.conversationParticipant.findMany({
      where: { userId, deletedAt: null, archivedAt: null },
      include: {
        conversation: {
          include: {
            participants: { include: { user: { include: { profile: true } } } },
            messages: { orderBy: { createdAt: "desc" }, take: 1 },
            article: { select: { id: true, title: true, slug: true } },
            verificationRequest: { select: { id: true, status: true } },
          },
        },
      },
      orderBy: { conversation: { updatedAt: "desc" } },
    });

    return participations.map((p: any) => ({
      conversationId: p.conversationId,
      subject: p.conversation.subject,
      category: p.conversation.category,
      linkedArticle: p.conversation.article
        ? {
            id: p.conversation.article.id,
            title: p.conversation.article.title,
            slug: p.conversation.article.slug,
          }
        : null,
      verificationStatus: p.conversation.verificationRequest?.status ?? null,
      participants: p.conversation.participants
        .filter((part: any) => part.userId !== userId)
        .map((part: any) => ({
          id: part.user.id,
          displayName: part.user.profile?.displayName,
          avatarKey: part.user.profile?.avatarKey,
        })),
      lastMessage: p.conversation.messages[0] || null,
      updatedAt: p.conversation.updatedAt,
    }));
  }

  async getMessages(
    conversationId: string,
    userId: string,
    query: PaginationQueryDto,
  ) {
    // Verify participation
    const participant = await this.prisma.conversationParticipant.findFirst({
      where: { conversationId, userId },
    });
    if (!participant) throw new ForbiddenException("Not a participant");

    const cleared = participant.clearedAt ?? undefined;
    const visible = {
      conversationId,
      ...(cleared && { createdAt: { gt: cleared } }),
      // Messages the reader deleted "for me" stay hidden.
      hiddenFor: { none: { userId } },
    };
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: {
        subject: true,
        category: true,
        pinnedMessageId: true,
        pinnedAt: true,
        article: { select: { id: true, title: true, slug: true } },
        verificationRequest: { select: { id: true, status: true } },
      },
    });

    const [items, total] = await Promise.all([
      this.prisma.message.findMany({
        where: visible,
        include: {
          sender: { include: { profile: true } },
          reactions: { select: { emoji: true, userId: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.message.count({ where: visible }),
    ]);

    const pinned = conversation?.pinnedMessageId
      ? await this.prisma.message.findFirst({
          where: { id: conversation.pinnedMessageId, conversationId },
          select: { id: true, body: true, senderId: true, createdAt: true },
        })
      : null;

    // Mark messages as read
    const readAt = new Date();
    await this.prisma.message.updateMany({
      where: { conversationId, senderId: { not: userId }, isRead: false },
      data: { isRead: true, readAt },
    });
    await this.prisma.conversationParticipant.updateMany({
      where: { conversationId, userId },
      data: { lastReadAt: readAt },
    });

    return {
      conversation: {
        subject: conversation?.subject ?? null,
        category: conversation?.category ?? null,
        linkedArticle: conversation?.article ?? null,
        verificationStatus: conversation?.verificationRequest?.status ?? null,
        pinned,
      },
      data: items.reverse().map((m) => {
        // Reactions grouped by emoji, with whether the reader used each one.
        const byEmoji = new Map<string, { count: number; reacted: boolean }>();
        for (const r of m.reactions) {
          const cur = byEmoji.get(r.emoji) ?? { count: 0, reacted: false };
          cur.count++;
          if (r.userId === userId) cur.reacted = true;
          byEmoji.set(r.emoji, cur);
        }
        const { reactions: _raw, ...rest } = m;
        void _raw;
        return {
          ...rest,
          reactions: [...byEmoji.entries()].map(([emoji, v]) => ({
            emoji,
            ...v,
          })),
        };
      }),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 25)),
      },
    };
  }

  async sendMessage(
    conversationId: string,
    senderId: string,
    body: string,
    attachments?: MessageAttachment[],
    opts: {
      kind?: string;
      metadata?: Record<string, unknown>;
      /** Automatic messages (call logs, group events): no sending limits and no notification. */
      system?: boolean;
    } = {},
  ) {
    const participant = await this.prisma.conversationParticipant.findFirst({
      where: { conversationId, userId: senderId },
    });
    if (!participant) throw new ForbiddenException("Not a participant");
    if (!opts.system) await this.safety.assertCanSend(senderId, conversationId);

    if (!opts.system) {
      attachments = this.validateOutgoing(senderId, body, attachments);
    }
    const clean = sanitize(body ?? "");
    if (!opts.system && !clean.trim() && !(attachments && attachments.length)) {
      throw new BadRequestException("A message needs text or an attachment");
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId,
        body: clean,
        attachments: (attachments ?? []) as any,
        kind: opts.kind ?? "TEXT",
        metadata: (opts.metadata ?? undefined) as any,
      },
      include: { sender: { include: { profile: true } } },
    });

    // Update conversation timestamp
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });
    // A new message brings a deleted or archived conversation back for the other people.
    await this.prisma.conversationParticipant.updateMany({
      where: {
        conversationId,
        userId: { not: senderId },
        OR: [{ deletedAt: { not: null } }, { archivedAt: { not: null } }],
      },
      data: { deletedAt: null, archivedAt: null },
    });

    // The sender has now seen everything up to this message.
    await this.prisma.conversationParticipant.updateMany({
      where: { conversationId, userId: senderId },
      data: { lastReadAt: message.createdAt },
    });

    if (!opts.system) {
      this._notifyOtherParticipants(conversationId, senderId, message).catch(
        () => {},
      );
    }

    return { ...message, bodyHtml: renderMessageHtml(message.body) };
  }

  private async _notifyOtherParticipants(
    conversationId: string,
    senderId: string,
    message: {
      id: string;
      body: string;
      sender: { profile?: { displayName?: string | null } | null };
    },
  ) {
    const [otherParticipants, priorMessageCount] = await Promise.all([
      this.prisma.conversationParticipant.findMany({
        where: { conversationId, userId: { not: senderId } },
        select: { userId: true, mutedUntil: true },
      }),
      this.prisma.message.count({
        where: { conversationId, id: { not: message.id } },
      }),
    ]);

    const type =
      priorMessageCount === 0 ? "NEW_INTERNAL_MESSAGES" : "MESSAGE_REPLIES";
    const senderName = message.sender.profile?.displayName ?? "Someone";
    const text = plainText(message.body);
    const preview = text.length > 140 ? `${text.slice(0, 140)}…` : text;

    const now = new Date();
    await Promise.all(
      // People who muted the conversation are not notified (they still see it unread).
      otherParticipants
        .filter((p) => !p.mutedUntil || p.mutedUntil < now)
        .map((p) =>
          this.notificationsService
            .notify(
              p.userId,
              type,
              type === "NEW_INTERNAL_MESSAGES" ? "New message" : "New reply",
              `${senderName}: ${preview}`,
              { conversationId },
            )
            .catch(() => {}),
        ),
    );
  }

  private static readonly EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

  /** Edit your own text message within 24 hours. Earlier versions are kept for moderation. */
  async editMessage(
    conversationId: string,
    messageId: string,
    userId: string,
    body: string,
  ) {
    await this.assertParticipant(conversationId, userId);
    const m = await this.prisma.message.findFirst({
      where: { id: messageId, conversationId },
    });
    if (!m) throw new NotFoundException("Message not found");
    if (m.senderId !== userId)
      throw new ForbiddenException("You can only edit your own messages");
    if (m.kind !== "TEXT" || m.deletedAt)
      throw new BadRequestException("This message can't be edited");
    if (Date.now() - m.createdAt.getTime() > MessagingService.EDIT_WINDOW_MS) {
      throw new BadRequestException(
        "Messages can only be edited within 24 hours",
      );
    }
    const clean = sanitize(body ?? "");
    const hasFiles =
      Array.isArray(m.attachments) && (m.attachments as unknown[]).length > 0;
    if (!clean.trim() && !hasFiles)
      throw new BadRequestException("A message needs text or an attachment");
    if (clean === m.body)
      return {
        ...m,
        bodyHtml: renderMessageHtml(m.body),
        edited: !!m.editedAt,
      };

    const [, updated] = await this.prisma.$transaction([
      this.prisma.messageEdit.create({
        data: {
          messageId,
          body: m.body,
          attachments: m.attachments as any,
          reason: "EDIT",
        },
      }),
      this.prisma.message.update({
        where: { id: messageId },
        data: { body: clean, editedAt: new Date() },
      }),
    ]);
    return {
      ...updated,
      bodyHtml: renderMessageHtml(updated.body),
      edited: true,
    };
  }

  async deleteMessage(
    conversationId: string,
    messageId: string,
    userId: string,
    scope: "me" | "everyone",
  ) {
    const me = await this.prisma.conversationParticipant.findFirst({
      where: { conversationId, userId },
    });
    if (!me) throw new ForbiddenException("Not a participant");
    const m = await this.prisma.message.findFirst({
      where: { id: messageId, conversationId },
    });
    if (!m) throw new NotFoundException("Message not found");

    if (scope === "me") {
      await this.prisma.messageHidden.upsert({
        where: { messageId_userId: { messageId, userId } },
        update: {},
        create: { messageId, userId },
      });
      return { deleted: true, scope };
    }

    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { isGroup: true, pinnedMessageId: true },
    });
    const moderates =
      !!conv?.isGroup && (me.role === "OWNER" || me.role === "ADMIN");
    if (m.senderId !== userId && !moderates)
      throw new ForbiddenException("You can only delete your own messages");
    if (m.deletedAt) return { deleted: true, scope };

    await this.prisma.$transaction([
      this.prisma.messageEdit.create({
        data: {
          messageId,
          body: m.body,
          attachments: m.attachments as any,
          reason: "DELETE",
        },
      }),
      this.prisma.message.update({
        where: { id: messageId },
        data: { deletedAt: new Date(), body: "", attachments: [] },
      }),
      this.prisma.messageReaction.deleteMany({ where: { messageId } }),
      ...(conv?.pinnedMessageId === messageId
        ? [
            this.prisma.conversation.update({
              where: { id: conversationId },
              data: { pinnedMessageId: null, pinnedById: null, pinnedAt: null },
            }),
          ]
        : []),
    ]);
    return { deleted: true, scope };
  }

  async unreadByConversation(userId: string, conversationIds?: string[]) {
    const rows = await this.prisma.$queryRaw<
      { conversation_id: string; n: bigint }[]
    >`
      SELECT m.conversation_id, COUNT(*)::bigint AS n
      FROM messages m
      JOIN conversation_participants p
        ON p.conversation_id = m.conversation_id AND p.user_id = ${userId}::uuid
      WHERE m.sender_id <> ${userId}::uuid
        AND m.deleted_at IS NULL
        AND m.kind NOT IN ('SYSTEM')
        AND m.created_at > COALESCE(p.last_read_at, p.joined_at)
        AND (p.cleared_at IS NULL OR m.created_at > p.cleared_at)
        AND (${conversationIds ?? null}::uuid[] IS NULL OR m.conversation_id = ANY(${conversationIds ?? []}::uuid[]))
        AND NOT EXISTS (
          SELECT 1 FROM user_blocks b
          WHERE (b.blocker_id = ${userId}::uuid AND b.blocked_id = m.sender_id)
        )
      GROUP BY m.conversation_id`;
    return new Map(rows.map((r) => [r.conversation_id, Number(r.n)]));
  }

  async getUnreadCount(userId: string) {
    const per = await this.unreadByConversation(userId);
    let total = 0;
    for (const n of per.values()) total += n;
    return { unreadCount: total, unreadConversations: per.size };
  }

  async searchRecipientContexts(userId: string, search?: string) {
    const [jobApps, airdropParts, ambassadorApps] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where: { applicantId: userId },
        include: {
          job: {
            include: { owner: { include: { profile: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      this.prisma.airdropParticipant.findMany({
        where: { userId },
        include: {
          airdrop: {
            include: { owner: { include: { profile: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      this.prisma.ambassadorApplication.findMany({
        where: { applicantId: userId },
        include: {
          program: {
            include: { owner: { include: { profile: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    const results: any[] = [
      ...jobApps.map((a) => ({
        contextType: "JOB",
        contextId: a.jobId,
        contextTitle: a.job.title,
        contextSubtitle: a.job.company,
        recipientId: a.job.ownerId,
        recipientName:
          a.job.owner.profile?.displayName ??
          `${a.job.owner.profile?.firstName ?? ""} ${a.job.owner.profile?.lastName ?? ""}`.trim(),
        conversationId: a.conversationId,
      })),
      ...airdropParts.map((p) => ({
        contextType: "AIRDROP",
        contextId: p.airdropId,
        contextTitle: p.airdrop.title,
        contextSubtitle: p.airdrop.type,
        recipientId: p.airdrop.ownerId,
        recipientName:
          p.airdrop.owner.profile?.displayName ??
          `${p.airdrop.owner.profile?.firstName ?? ""} ${p.airdrop.owner.profile?.lastName ?? ""}`.trim(),
        conversationId: null,
      })),
      ...ambassadorApps.map((a) => ({
        contextType: "AMBASSADOR",
        contextId: a.programId,
        contextTitle: a.program.title,
        contextSubtitle: "Ambassador Program",
        recipientId: a.program.ownerId,
        recipientName:
          a.program.owner.profile?.displayName ??
          `${a.program.owner.profile?.firstName ?? ""} ${a.program.owner.profile?.lastName ?? ""}`.trim(),
        conversationId: a.conversationId,
      })),
    ];

    if (search) {
      const q = search.toLowerCase();
      return results.filter(
        (r) =>
          r.contextTitle.toLowerCase().includes(q) ||
          r.contextSubtitle?.toLowerCase().includes(q) ||
          r.recipientName?.toLowerCase().includes(q),
      );
    }

    return results;
  }

  async composeAndSend(
    senderId: string,
    contextType: string,
    contextId: string,
    subject: string,
    category: string,
    body: string,
    attachments?: MessageAttachment[],
  ) {
    // Find or create a conversation based on context
    let conversationId: string | null = null;
    let recipientId: string | null = null;

    if (contextType === "JOB") {
      const app = await this.prisma.jobApplication.findFirst({
        where: { applicantId: senderId, jobId: contextId },
        include: { job: true },
      });
      if (!app)
        throw new NotFoundException(
          "No job application found for this context",
        );
      conversationId = app.conversationId;
      recipientId = app.job.ownerId;
    } else if (contextType === "AMBASSADOR") {
      const app = await this.prisma.ambassadorApplication.findFirst({
        where: { applicantId: senderId, programId: contextId },
        include: { program: true },
      });
      if (!app)
        throw new NotFoundException(
          "No ambassador application found for this context",
        );
      conversationId = app.conversationId;
      recipientId = app.program.ownerId;
    } else if (contextType === "AIRDROP") {
      const participation = await this.prisma.airdropParticipant.findFirst({
        where: { userId: senderId, airdropId: contextId },
        include: { airdrop: true },
      });
      if (!participation)
        throw new NotFoundException(
          "No airdrop participation found for this context",
        );
      recipientId = participation.airdrop.ownerId;
    } else if (contextType === "PROJECT") {
      // Direct outreach — no prior participation required, just a published project to message.
      const project = await this.prisma.project.findFirst({
        where: { id: contextId, deletedAt: null, status: "PUBLISHED" },
      });
      if (!project) throw new NotFoundException("Project not found");
      recipientId = project.ownerId;
    }

    if (!recipientId)
      throw new BadRequestException("Could not determine recipient");
    if (recipientId === senderId) {
      throw new BadRequestException("You cannot message yourself");
    }

    // Create conversation if it doesn't exist yet
    if (!conversationId) {
      const existing = await this.prisma.conversation.findFirst({
        where: {
          isGroup: false,
          participants: {
            every: { userId: { in: [senderId, recipientId] } },
          },
        },
        include: { participants: true },
      });

      if (existing && existing.participants.length === 2) {
        conversationId = existing.id;
      } else {
        const conv = await this.prisma.conversation.create({
          data: {
            participants: {
              createMany: {
                data: [{ userId: senderId }, { userId: recipientId }],
              },
            },
          },
        });
        conversationId = conv.id;
      }
    }

    const cleanSubject = sanitize(subject ?? "");
    const cleanCategory = sanitize(category ?? "Inquiry");
    const cleanBody = sanitize(body ?? "");
    const parts = cleanSubject
      ? ["[", cleanCategory, "] ", cleanSubject, "\n\n", cleanBody]
      : [cleanBody];
    const messageBody: string = sanitize(Array.from(parts).join(""));

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId,
        body: messageBody,
        attachments: (attachments ?? []) as any,
      },
      include: { sender: { include: { profile: true } } },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    return { conversationId, message };
  }

  async saveDraft(
    senderId: string,
    dto: {
      contextType?: string;
      contextId?: string;
      recipientId?: string;
      subject?: string;
      category?: string;
      body?: string;
    },
  ) {
    return this.prisma.messageDraft.create({
      data: {
        senderId,
        contextType: dto.contextType,
        contextId: dto.contextId,
        recipientId: dto.recipientId,
        subject: dto.subject ? sanitize(dto.subject) : undefined,
        category: dto.category ? sanitize(dto.category) : undefined,
        body: dto.body ? sanitize(dto.body) : "",
      },
    });
  }

  async updateDraft(draftId: string, senderId: string, dto: any) {
    const draft = await this.prisma.messageDraft.findUnique({
      where: { id: draftId },
    });
    if (!draft || draft.senderId !== senderId || draft.deletedAt) {
      throw new NotFoundException("Draft not found");
    }

    return this.prisma.messageDraft.update({
      where: { id: draftId },
      data: {
        contextType: dto.contextType ?? draft.contextType,
        contextId: dto.contextId ?? draft.contextId,
        recipientId: dto.recipientId ?? draft.recipientId,
        subject: sanitize(dto.subject ?? draft.subject ?? ""),
        category: sanitize(dto.category ?? draft.category ?? ""),
        body: sanitize(dto.body ?? draft.body ?? ""),
      },
    });
  }

  async getDrafts(senderId: string, query: PaginationQueryDto) {
    const where = { senderId, deletedAt: null };
    const [items, total] = await Promise.all([
      this.prisma.messageDraft.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.messageDraft.count({ where }),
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

  async deleteDraft(draftId: string, senderId: string) {
    const draft = await this.prisma.messageDraft.findUnique({
      where: { id: draftId },
    });
    if (!draft || draft.senderId !== senderId || draft.deletedAt) {
      throw new NotFoundException("Draft not found");
    }

    await this.prisma.messageDraft.update({
      where: { id: draftId },
      data: { deletedAt: new Date() },
    });
    return { message: "Draft deleted" };
  }
}
