import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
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

@Injectable()
export class MessagingService {
  constructor(private prisma: PrismaService) {}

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
          },
        },
      },
      orderBy: { conversation: { updatedAt: "desc" } },
    });

    return participations.map((p: any) => ({
      conversationId: p.conversationId,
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

    return message;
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
    }

    if (!recipientId)
      throw new BadRequestException("Could not determine recipient");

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
