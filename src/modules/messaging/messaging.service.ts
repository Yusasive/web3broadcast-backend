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

// Fixed UUID for the platform's automated "System" sender — never a real
// registrant, so conversations with it can be reliably identified and reused.
const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
const SYSTEM_USER_EMAIL = "system@web3broadcast.internal";

@Injectable()
export class MessagingService {
  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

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

  // Sends an automated one-way notification from the platform's "System"
  // sender, reusing a single persistent thread per recipient.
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

  // ─── Editorial review (article-linked conversation) ─────────────────────────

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

  // ─── Account support (verification-request-linked conversation) ─────────────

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
      where: { userId },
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

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: {
        subject: true,
        category: true,
        article: { select: { id: true, title: true, slug: true } },
        verificationRequest: { select: { id: true, status: true } },
      },
    });

    const [items, total] = await Promise.all([
      this.prisma.message.findMany({
        where: { conversationId },
        include: { sender: { include: { profile: true } } },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.message.count({ where: { conversationId } }),
    ]);

    // Mark messages as read
    await this.prisma.message.updateMany({
      where: { conversationId, senderId: { not: userId }, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return {
      conversation: {
        subject: conversation?.subject ?? null,
        category: conversation?.category ?? null,
        linkedArticle: conversation?.article ?? null,
        verificationStatus: conversation?.verificationRequest?.status ?? null,
      },
      data: items.reverse(),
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
  ) {
    const participant = await this.prisma.conversationParticipant.findFirst({
      where: { conversationId, userId: senderId },
    });
    if (!participant) throw new ForbiddenException("Not a participant");

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId,
        body: sanitize(body),
        attachments: (attachments ?? []) as any,
      },
      include: { sender: { include: { profile: true } } },
    });

    // Update conversation timestamp
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    this._notifyOtherParticipants(conversationId, senderId, message).catch(
      () => {},
    );

    return message;
  }

  // Notifies every other participant of a new message, choosing
  // NEW_INTERNAL_MESSAGES for the conversation's first message and
  // MESSAGE_REPLIES for every message after that.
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
        select: { userId: true },
      }),
      this.prisma.message.count({
        where: { conversationId, id: { not: message.id } },
      }),
    ]);

    const type =
      priorMessageCount === 0 ? "NEW_INTERNAL_MESSAGES" : "MESSAGE_REPLIES";
    const senderName = message.sender.profile?.displayName ?? "Someone";
    const preview =
      message.body.length > 140
        ? `${message.body.slice(0, 140)}…`
        : message.body;

    await Promise.all(
      otherParticipants.map((p) =>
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

  async getUnreadCount(userId: string) {
    const count = await this.prisma.message.count({
      where: {
        isRead: false,
        senderId: { not: userId },
        conversation: {
          participants: { some: { userId } },
        },
      },
    });
    return { unreadCount: count };
  }

  // ─── Compose: search recipient contexts ─────────────────────────────────────
  // Returns activities (jobs, airdrops, ambassador programs) the user participated
  // in, so they can pick one as the context/recipient for a new message.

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

  // ─── Compose and send a new contextual message ───────────────────────────────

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

  // ─── Drafts ──────────────────────────────────────────────────────────────────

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
