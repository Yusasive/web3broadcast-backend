import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AccountStatus, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { EmailService } from "../email/email.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  AdminMessageFolder,
  AdminMessageRoleFilter,
  AdminMessagesQueryDto,
  ArchiveThreadDto,
  BroadcastDeliveryChannel,
  ComposeAdminMessageDto,
  CreateMessageTemplateDto,
  DraftKind,
  MessagePriority,
  MuteThreadDto,
  ReplyThreadDto,
  SaveMessageDraftDto,
  SendPlatformBroadcastDto,
  SendThreadWarningDto,
  UpdateMessageTemplateDto,
} from "./dto/admin-messages.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";

const DEFAULT_TEMPLATES: Array<{
  slug: string;
  name: string;
  icon: string;
  description: string;
  subject: string;
  body: string;
  tags: string[];
}> = [
  {
    slug: "welcome-message",
    name: "Welcome Message",
    icon: "👋",
    description:
      "Warm welcome message for newly registered users. Introduces the platform and key features.",
    subject: "Welcome to Web3Broadcast, {name}!",
    body: "Hi {name},\n\nWelcome to Web3Broadcast! Your {role} account is now active. Explore trending Web3 news, curated research, jobs, events, and ambassador programs tailored to your interests.\n\nBest regards,\nWeb3Broadcast Admin Team",
    tags: ["Onboarding", "Welcome", "All Roles"],
  },
  {
    slug: "verification-approved",
    name: "Verification Approved",
    icon: "✅",
    description:
      "Notify a user that their verification badge request has been approved and the badge is now active.",
    subject: "Your Web3Broadcast Verification Badge Is Active",
    body: "Hi {name},\n\nCongratulations! Your verification request has been approved as of {date}. Your verified badge is now live on your profile and publications.\n\nBest regards,\nWeb3Broadcast Admin Team",
    tags: ["Verification", "Badge", "Approved"],
  },
  {
    slug: "verification-denied",
    name: "Verification Denied",
    icon: "❌",
    description:
      "Inform a user that their badge request was denied with a constructive explanation.",
    subject: "Update on Your Verification Badge Request",
    body: "Hi {name},\n\nThank you for applying for a Web3Broadcast verification badge. After reviewing your submission, we are unable to approve your request at this time. Please review the eligibility checklist and feel free to reapply once all criteria are met.\n\nBest regards,\nWeb3Broadcast Admin Team",
    tags: ["Verification", "Badge", "Denied"],
  },
  {
    slug: "content-rejected",
    name: "Content Rejected",
    icon: "📄",
    description:
      "Notify a publisher or researcher that a submission was rejected with a reason and resubmission guidance.",
    subject: "Action Required: Your Recent Submission Needs Updates",
    body: "Hi {name},\n\nYour recent content submission did not pass our editorial moderation check. Please review our content guidelines, address the noted issues, and resubmit when ready.\n\nBest regards,\nWeb3Broadcast Editorial Team",
    tags: ["Content", "Moderation", "Publishers"],
  },
  {
    slug: "account-warning",
    name: "Account Warning",
    icon: "⚠️",
    description:
      "Send a formal warning to a user about a policy violation before taking further action.",
    subject: "Official Policy Warning — Web3Broadcast",
    body: "Hi {name},\n\nThis is a formal notice regarding a recent violation of our platform guidelines. Please ensure future activity adheres to our Terms of Service to avoid account restrictions.\n\nBest regards,\nWeb3Broadcast Trust & Safety",
    tags: ["Warning", "Policy", "Account"],
  },
  {
    slug: "account-frozen-notice",
    name: "Account Frozen Notice",
    icon: "❄️",
    description:
      "Notify a user that their account has been temporarily frozen and explain the reason.",
    subject: "Your Web3Broadcast Account Has Been Temporarily Frozen",
    body: "Hi {name},\n\nYour account was temporarily frozen on {date} pending a security or policy review. If you believe this was in error, please reply to this message or submit an account recovery request.\n\nBest regards,\nWeb3Broadcast Trust & Safety",
    tags: ["Account", "Freeze", "Notice"],
  },
  {
    slug: "feature-announcement",
    name: "Feature Announcement",
    icon: "🚀",
    description:
      "Announce a new platform feature or update to selected user roles.",
    subject: "New on Web3Broadcast — Platform Update",
    body: "Hello {name},\n\nWe are excited to roll out new Web3Broadcast features designed for {role} members. Log in today to explore the latest updates.\n\n— Web3Broadcast Admin Team",
    tags: ["Announcement", "Broadcast", "All Roles"],
  },
  {
    slug: "recovery-questionnaire",
    name: "Recovery Questionnaire",
    icon: "🔄",
    description:
      "Send the account recovery questionnaire to a user appealing account deletion.",
    subject: "Complete Your Account Recovery Questionnaire",
    body: "Hi {name},\n\nWe have received your account recovery request. Please complete the verification questionnaire using the link provided within 7 days so our team can review your appeal.\n\nBest regards,\nWeb3Broadcast Support Team",
    tags: ["Recovery", "Account", "Questionnaire"],
  },
];

@Injectable()
export class AdminMessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly emailService: EmailService,
  ) {}

  async getFolderCounts(adminId: string) {
    const [participations, sentCount, broadcastCount, draftsCount] =
      await Promise.all([
        this.prisma.conversationParticipant.findMany({
          where: { userId: adminId, deletedAt: null },
          select: {
            archivedAt: true,
            lastReadAt: true,
            conversation: {
              select: {
                messages: {
                  where: { deletedAt: null },
                  orderBy: { createdAt: "desc" },
                  take: 1,
                  select: { createdAt: true, senderId: true },
                },
              },
            },
          },
        }),
        this.prisma.message.count({
          where: { senderId: adminId, deletedAt: null },
        }),
        this.prisma.adminBroadcast.count(),
        this.prisma.adminMessageDraft.count({
          where: { authorId: adminId },
        }),
      ]);

    let inboxUnread = 0;
    let inboxTotal = 0;
    let archivedCount = 0;

    for (const p of participations) {
      if (p.archivedAt) {
        archivedCount += 1;
        continue;
      }
      inboxTotal += 1;
      const latest = p.conversation.messages[0];
      if (
        latest &&
        latest.senderId !== adminId &&
        (!p.lastReadAt || latest.createdAt > p.lastReadAt)
      ) {
        inboxUnread += 1;
      }
    }

    return {
      inboxUnread,
      inboxTotal,
      sent: sentCount,
      broadcast: broadcastCount,
      drafts: draftsCount,
      archived: archivedCount,
    };
  }

  async listMessages(query: AdminMessagesQueryDto, adminId: string) {
    const folder = query.folder ?? AdminMessageFolder.INBOX;
    const roleFilter = query.role ?? AdminMessageRoleFilter.ALL;
    const searchLower = query.search?.trim().toLowerCase() ?? "";
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const folders = await this.getFolderCounts(adminId);

    if (folder === AdminMessageFolder.SENT) {
      const sentMessages = await this.prisma.message.findMany({
        where: { senderId: adminId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 500,
        include: {
          conversation: {
            select: {
              id: true,
              subject: true,
              participants: {
                where: { userId: { not: adminId } },
                include: {
                  user: {
                    select: {
                      id: true,
                      email: true,
                      role: true,
                      status: true,
                      isVerified: true,
                      profile: {
                        select: {
                          firstName: true,
                          lastName: true,
                          displayName: true,
                          username: true,
                          avatarColor: true,
                          country: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      const items = sentMessages
        .map((m) => {
          const recipient = m.conversation.participants[0]?.user;
          if (!recipient) return null;
          const name = this.formatProfileName(
            recipient.profile,
            recipient.email,
          );
          const meta = this.asRecord(m.metadata);
          const subject =
            (typeof meta.subject === "string" && meta.subject) ||
            m.conversation.subject ||
            "Direct Message";
          return {
            id: m.id,
            conversationId: m.conversationId,
            recipient: {
              id: recipient.id,
              name,
              email: recipient.email,
              handle: recipient.profile?.username
                ? `@${recipient.profile.username}`
                : null,
              role: recipient.role,
              roleLabel: this.humanizeRole(recipient.role),
              initials: this.getInitials(name),
              avatarColor: recipient.profile?.avatarColor ?? null,
            },
            subject,
            preview: m.body.slice(0, 140),
            createdAt: m.createdAt.toISOString(),
            relativeTime: this.formatRelativeTime(m.createdAt),
          };
        })
        .filter((i): i is NonNullable<typeof i> => Boolean(i))
        .filter((i) => {
          if (
            roleFilter !== AdminMessageRoleFilter.ALL &&
            i.recipient.role !== roleFilter
          ) {
            return false;
          }
          if (!searchLower) return true;
          return (
            i.recipient.name.toLowerCase().includes(searchLower) ||
            i.recipient.email.toLowerCase().includes(searchLower) ||
            i.subject.toLowerCase().includes(searchLower) ||
            i.preview.toLowerCase().includes(searchLower)
          );
        });

      const total = items.length;
      return {
        folder,
        folders,
        data: items.slice((page - 1) * limit, page * limit),
        meta: {
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    }

    const isArchivedFolder = folder === AdminMessageFolder.ARCHIVED;
    const participations = await this.prisma.conversationParticipant.findMany({
      where: {
        userId: adminId,
        deletedAt: null,
        archivedAt: isArchivedFolder ? { not: null } : null,
      },
      orderBy: { conversation: { updatedAt: "desc" } },
      take: 500,
      include: {
        conversation: {
          include: {
            participants: {
              where: { userId: { not: adminId } },
              include: {
                user: {
                  select: {
                    id: true,
                    email: true,
                    role: true,
                    status: true,
                    isVerified: true,
                    profile: {
                      select: {
                        firstName: true,
                        lastName: true,
                        displayName: true,
                        username: true,
                        avatarColor: true,
                        country: true,
                      },
                    },
                  },
                },
              },
            },
            messages: {
              where: { deletedAt: null },
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                id: true,
                body: true,
                senderId: true,
                createdAt: true,
                metadata: true,
              },
            },
            _count: {
              select: { messages: true },
            },
          },
        },
      },
    });

    const threads = participations
      .map((p) => {
        const other = p.conversation.participants[0]?.user;
        if (!other) return null;
        const latest = p.conversation.messages[0];
        const name = this.formatProfileName(other.profile, other.email);
        const isUnread =
          Boolean(latest) &&
          latest.senderId !== adminId &&
          (!p.lastReadAt || latest.createdAt > p.lastReadAt);

        return {
          conversationId: p.conversationId,
          subject: p.conversation.subject ?? null,
          participant: {
            id: other.id,
            name,
            email: other.email,
            handle: other.profile?.username
              ? `@${other.profile.username}`
              : null,
            role: other.role,
            roleLabel: this.humanizeRole(other.role),
            status: other.status,
            isVerified: other.isVerified,
            country: other.profile?.country ?? null,
            initials: this.getInitials(name),
            avatarColor: other.profile?.avatarColor ?? null,
          },
          lastMessage: latest
            ? {
                id: latest.id,
                preview: latest.body.slice(0, 140),
                fromAdmin: latest.senderId === adminId,
                createdAt: latest.createdAt.toISOString(),
                relativeTime: this.formatRelativeTime(latest.createdAt),
              }
            : null,
          messageCount: p.conversation._count.messages,
          isUnread,
          isMuted: Boolean(p.mutedUntil && p.mutedUntil > new Date()),
          isArchived: Boolean(p.archivedAt),
          updatedAt: (
            latest?.createdAt ?? p.conversation.updatedAt
          ).toISOString(),
        };
      })
      .filter((t): t is NonNullable<typeof t> => Boolean(t))
      .filter((t) => {
        if (
          roleFilter !== AdminMessageRoleFilter.ALL &&
          t.participant.role !== roleFilter
        ) {
          return false;
        }
        if (!searchLower) return true;
        return (
          t.participant.name.toLowerCase().includes(searchLower) ||
          t.participant.email.toLowerCase().includes(searchLower) ||
          (t.participant.handle ?? "").toLowerCase().includes(searchLower) ||
          (t.subject ?? "").toLowerCase().includes(searchLower) ||
          (t.lastMessage?.preview ?? "").toLowerCase().includes(searchLower)
        );
      });

    const total = threads.length;
    return {
      folder,
      folders,
      data: threads.slice((page - 1) * limit, page * limit),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getThreadDetail(conversationId: string, adminId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                role: true,
                status: true,
                isVerified: true,
                badgeType: true,
                createdAt: true,
                profile: {
                  select: {
                    firstName: true,
                    lastName: true,
                    displayName: true,
                    username: true,
                    avatarKey: true,
                    avatarColor: true,
                    country: true,
                  },
                },
              },
            },
          },
        },
        messages: {
          where: { deletedAt: null },
          orderBy: { createdAt: "asc" },
          take: 200,
          include: {
            sender: {
              select: {
                id: true,
                email: true,
                role: true,
                profile: {
                  select: {
                    firstName: true,
                    lastName: true,
                    displayName: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!conversation) {
      throw new NotFoundException("Conversation not found");
    }

    const adminPart = conversation.participants.find(
      (p) => p.userId === adminId,
    );
    if (adminPart) {
      await this.prisma.conversationParticipant.update({
        where: { id: adminPart.id },
        data: { lastReadAt: new Date() },
      });
    }

    const otherUser =
      conversation.participants.find((p) => p.userId !== adminId)?.user ??
      conversation.participants[0]?.user;

    let userContext: Record<string, unknown> | null = null;
    if (otherUser) {
      const [articlesCount, sessionsCount, recentLikes] = await Promise.all([
        this.prisma.article.count({ where: { authorId: otherUser.id } }),
        this.prisma.session.count({ where: { userId: otherUser.id } }),
        this.prisma.articleLike.count({ where: { userId: otherUser.id } }),
      ]);
      const activityPct = Math.min(
        100,
        Math.max(
          10,
          Math.round(
            Math.min(articlesCount * 4, 50) +
              Math.min(sessionsCount * 5, 30) +
              Math.min(recentLikes * 2, 20),
          ),
        ),
      );
      const name = this.formatProfileName(otherUser.profile, otherUser.email);

      userContext = {
        id: otherUser.id,
        name,
        initials: this.getInitials(name),
        avatarColor: otherUser.profile?.avatarColor ?? null,
        role: otherUser.role,
        roleLabel: this.humanizeRole(otherUser.role),
        status: otherUser.status,
        country: otherUser.profile?.country ?? null,
        platformStats: {
          articlesCount,
          activityPct,
          sessionsCount,
          joinedAt: otherUser.createdAt.toISOString(),
        },
        accountInfo: {
          email: otherUser.email,
          handle: otherUser.profile?.username
            ? `@${otherUser.profile.username}`
            : null,
          country: otherUser.profile?.country ?? "Unknown",
          status: otherUser.status,
          isVerified: otherUser.isVerified,
          badgeLabel: otherUser.isVerified
            ? (otherUser.badgeType ?? "Verified")
            : "Unverified",
        },
      };
    }

    return {
      conversationId: conversation.id,
      subject: conversation.subject,
      isMuted: Boolean(
        adminPart?.mutedUntil && adminPart.mutedUntil > new Date(),
      ),
      isArchived: Boolean(adminPart?.archivedAt),
      messageCount: conversation.messages.length,
      userContext,
      messages: conversation.messages.map((m) => ({
        id: m.id,
        body: m.body,
        attachments: m.attachments,
        fromAdmin: m.sender.role === Role.ADMIN,
        sender: {
          id: m.sender.id,
          name: this.formatProfileName(m.sender.profile, m.sender.email),
          role: m.sender.role,
        },
        isRead: m.isRead,
        createdAt: m.createdAt.toISOString(),
        relativeTime: this.formatRelativeTime(m.createdAt),
      })),
    };
  }

  async replyToThread(
    conversationId: string,
    dto: ReplyThreadDto,
    adminId: string,
  ) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { participants: { select: { userId: true } } },
    });
    if (!conversation) {
      throw new NotFoundException("Conversation not found");
    }

    const hasAdmin = conversation.participants.some(
      (p) => p.userId === adminId,
    );
    if (!hasAdmin) {
      await this.prisma.conversationParticipant.create({
        data: { conversationId, userId: adminId, role: "ADMIN" },
      });
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: adminId,
        body: dto.body,
        attachments: (dto.attachments ?? []) as Prisma.InputJsonValue,
      },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    for (const p of conversation.participants) {
      if (p.userId === adminId) continue;
      await this.safeNotify(
        p.userId,
        "ADMIN_DIRECT_MESSAGE",
        "New message from Web3Broadcast Admin",
        dto.body.slice(0, 140),
        { conversationId, messageId: message.id },
      );
    }

    return {
      message: "Reply sent",
      data: {
        id: message.id,
        conversationId,
        body: message.body,
        attachments: message.attachments,
        createdAt: message.createdAt.toISOString(),
      },
    };
  }

  async muteThread(
    conversationId: string,
    dto: MuteThreadDto,
    adminId: string,
  ) {
    const participant = await this.ensureAdminParticipant(
      conversationId,
      adminId,
    );
    const shouldMute = dto.muted ?? true;
    const mutedUntil = shouldMute ? new Date("2099-12-31T23:59:59.000Z") : null;

    await this.prisma.conversationParticipant.update({
      where: { id: participant.id },
      data: { mutedUntil },
    });

    return {
      message: shouldMute ? "Thread Muted" : "Thread Unmuted",
      conversationId,
      isMuted: shouldMute,
    };
  }

  async archiveThread(
    conversationId: string,
    dto: ArchiveThreadDto,
    adminId: string,
  ) {
    const participant = await this.ensureAdminParticipant(
      conversationId,
      adminId,
    );
    const shouldArchive = dto.archived ?? true;

    await this.prisma.conversationParticipant.update({
      where: { id: participant.id },
      data: { archivedAt: shouldArchive ? new Date() : null },
    });

    return {
      message: shouldArchive ? "Thread Archived" : "Thread Moved to Inbox",
      conversationId,
      isArchived: shouldArchive,
    };
  }

  async deleteThread(conversationId: string, adminId: string) {
    const participant = await this.ensureAdminParticipant(
      conversationId,
      adminId,
    );
    await this.prisma.conversationParticipant.update({
      where: { id: participant.id },
      data: { deletedAt: new Date() },
    });

    return {
      message: "Thread deleted",
      conversationId,
    };
  }

  async sendThreadWarning(
    conversationId: string,
    dto: SendThreadWarningDto,
    adminId: string,
  ) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { participants: { select: { userId: true } } },
    });
    if (!conversation) {
      throw new NotFoundException("Conversation not found");
    }
    const targetUserId = conversation.participants.find(
      (p) => p.userId !== adminId,
    )?.userId;
    if (!targetUserId) {
      throw new BadRequestException("No target user found in this thread");
    }

    const warning = await this.prisma.authorWarning.create({
      data: {
        userId: targetUserId,
        issuedById: adminId,
        reason: dto.reason,
        message: dto.message,
      },
    });

    await this.prisma.message.create({
      data: {
        conversationId,
        senderId: adminId,
        body: `[Official Warning — ${dto.reason}]\n${dto.message}`,
        metadata: { kind: "WARNING", warningId: warning.id },
      },
    });

    await this.safeNotify(
      targetUserId,
      "ACCOUNT_WARNING",
      `Account Warning: ${dto.reason}`,
      dto.message,
      { warningId: warning.id, conversationId },
    );

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin.user_warned",
        targetType: "User",
        targetId: targetUserId,
        details: {
          reason: dto.reason,
          warningId: warning.id,
          conversationId,
        },
      },
    });

    return {
      message: "Warning sent to user",
      warningId: warning.id,
      userId: targetUserId,
    };
  }

  async searchRecipients(q: string) {
    const trimmed = q.trim();
    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        id: { not: SYSTEM_USER_ID },
        role: { not: Role.ADMIN },
        ...(trimmed
          ? {
              OR: [
                { email: { contains: trimmed, mode: "insensitive" } },
                {
                  profile: {
                    displayName: { contains: trimmed, mode: "insensitive" },
                  },
                },
                {
                  profile: {
                    username: {
                      contains: trimmed.replace(/^@/, ""),
                      mode: "insensitive",
                    },
                  },
                },
              ],
            }
          : {}),
      },
      take: 20,
      select: {
        id: true,
        email: true,
        role: true,
        profile: {
          select: {
            firstName: true,
            lastName: true,
            displayName: true,
            username: true,
            avatarColor: true,
          },
        },
      },
    });

    return {
      data: users.map((u) => {
        const name = this.formatProfileName(u.profile, u.email);
        return {
          id: u.id,
          name,
          email: u.email,
          handle: u.profile?.username ? `@${u.profile.username}` : null,
          role: u.role,
          roleLabel: this.humanizeRole(u.role),
          initials: this.getInitials(name),
          avatarColor: u.profile?.avatarColor ?? null,
        };
      }),
    };
  }

  async composeDirectMessage(dto: ComposeAdminMessageDto, adminId: string) {
    if (!dto.recipientIds || dto.recipientIds.length === 0) {
      throw new BadRequestException("At least one recipient is required");
    }

    const recipients = await this.prisma.user.findMany({
      where: { id: { in: dto.recipientIds }, deletedAt: null },
      select: { id: true, email: true },
    });
    if (recipients.length === 0) {
      throw new NotFoundException("No valid recipients found");
    }

    const priority = dto.priority ?? MessagePriority.NORMAL;
    const sentConversations: Array<{
      recipientId: string;
      conversationId: string;
      messageId: string;
    }> = [];

    for (const recipient of recipients) {
      const directKey = [adminId, recipient.id].sort().join(":");
      let conversation = await this.prisma.conversation.findUnique({
        where: { directKey },
      });

      if (!conversation) {
        conversation = await this.prisma.conversation.create({
          data: {
            directKey,
            subject: dto.subject,
            category: "ADMIN_DIRECT",
            createdById: adminId,
            participants: {
              create: [
                { userId: adminId, role: "ADMIN", lastReadAt: new Date() },
                { userId: recipient.id, role: "MEMBER" },
              ],
            },
          },
        });
      } else {
        await this.prisma.conversation.update({
          where: { id: conversation.id },
          data: { subject: dto.subject, updatedAt: new Date() },
        });
        await this.prisma.conversationParticipant.updateMany({
          where: { conversationId: conversation.id, userId: adminId },
          data: { deletedAt: null, archivedAt: null, lastReadAt: new Date() },
        });
      }

      const msg = await this.prisma.message.create({
        data: {
          conversationId: conversation.id,
          senderId: adminId,
          body: dto.body,
          attachments: (dto.attachments ?? []) as Prisma.InputJsonValue,
          metadata: { subject: dto.subject, priority },
        },
      });

      await this.safeNotify(
        recipient.id,
        "ADMIN_DIRECT_MESSAGE",
        dto.subject,
        dto.body.slice(0, 140),
        { conversationId: conversation.id, messageId: msg.id, priority },
      );

      sentConversations.push({
        recipientId: recipient.id,
        conversationId: conversation.id,
        messageId: msg.id,
      });
    }

    if (dto.draftId) {
      await this.prisma.adminMessageDraft
        .deleteMany({ where: { id: dto.draftId, authorId: adminId } })
        .catch(() => undefined);
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin.message_composed",
        targetType: "Message",
        targetId: sentConversations[0].messageId,
        details: {
          subject: dto.subject,
          priority,
          recipientCount: recipients.length,
        },
      },
    });

    return {
      message: `Message sent to ${recipients.length} recipient${recipients.length === 1 ? "" : "s"}`,
      sentCount: recipients.length,
      deliveries: sentConversations,
    };
  }

  async listDrafts(adminId: string) {
    const drafts = await this.prisma.adminMessageDraft.findMany({
      where: { authorId: adminId },
      orderBy: { updatedAt: "desc" },
      take: 100,
    });

    const allRecipientIds = Array.from(
      new Set(drafts.flatMap((d) => d.recipientIds)),
    );
    const users =
      allRecipientIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: allRecipientIds } },
            select: {
              id: true,
              email: true,
              profile: {
                select: {
                  firstName: true,
                  lastName: true,
                  displayName: true,
                  avatarColor: true,
                },
              },
            },
          })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    return {
      data: drafts.map((d) => {
        const recipients = d.recipientIds
          .map((rid) => userMap.get(rid))
          .filter((u): u is NonNullable<typeof u> => Boolean(u))
          .map((u) => {
            const name = this.formatProfileName(u.profile, u.email);
            return {
              id: u.id,
              name,
              email: u.email,
              initials: this.getInitials(name),
              avatarColor: u.profile?.avatarColor ?? null,
            };
          });
        return {
          ...d,
          recipients,
          preview: d.body.slice(0, 140),
        };
      }),
    };
  }

  async createDraft(dto: SaveMessageDraftDto, adminId: string) {
    const draft = await this.prisma.adminMessageDraft.create({
      data: {
        authorId: adminId,
        kind: dto.kind ?? DraftKind.DIRECT,
        recipientIds: dto.recipientIds ?? [],
        targetRoles: dto.targetRoles ?? [],
        subject: dto.subject ?? "",
        body: dto.body ?? "",
        priority: dto.priority ?? MessagePriority.NORMAL,
        deliveryChannel:
          dto.deliveryChannel ?? BroadcastDeliveryChannel.IN_PLATFORM_AND_EMAIL,
        attachments: (dto.attachments ?? []) as Prisma.InputJsonValue,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
      },
    });
    return { message: "Draft saved", data: draft };
  }

  async updateDraft(id: string, dto: SaveMessageDraftDto, adminId: string) {
    const existing = await this.prisma.adminMessageDraft.findFirst({
      where: { id, authorId: adminId },
    });
    if (!existing) {
      throw new NotFoundException("Draft not found");
    }

    const updated = await this.prisma.adminMessageDraft.update({
      where: { id },
      data: {
        kind: dto.kind ?? existing.kind,
        recipientIds: dto.recipientIds ?? existing.recipientIds,
        targetRoles: dto.targetRoles ?? existing.targetRoles,
        subject: dto.subject ?? existing.subject,
        body: dto.body ?? existing.body,
        priority: dto.priority ?? existing.priority,
        deliveryChannel: dto.deliveryChannel ?? existing.deliveryChannel,
        attachments:
          dto.attachments !== undefined
            ? (dto.attachments as Prisma.InputJsonValue)
            : (existing.attachments as Prisma.InputJsonValue),
        scheduledAt:
          dto.scheduledAt !== undefined
            ? dto.scheduledAt
              ? new Date(dto.scheduledAt)
              : null
            : existing.scheduledAt,
      },
    });

    return { message: "Draft updated", data: updated };
  }

  async deleteDraft(id: string, adminId: string) {
    const deleted = await this.prisma.adminMessageDraft.deleteMany({
      where: { id, authorId: adminId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException("Draft not found");
    }
    return { message: "Draft deleted", id };
  }

  async listBroadcasts() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalUsers,
      projectOwners,
      publishers,
      researchers,
      individuals,
      sentThisMonth,
      broadcasts,
    ] = await Promise.all([
      this.prisma.user.count({
        where: {
          deletedAt: null,
          status: AccountStatus.ACTIVE,
          id: { not: SYSTEM_USER_ID },
          role: { not: Role.ADMIN },
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          status: AccountStatus.ACTIVE,
          role: Role.PROJECT_OWNER,
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          status: AccountStatus.ACTIVE,
          role: Role.PUBLISHER,
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          status: AccountStatus.ACTIVE,
          role: Role.RESEARCHER,
        },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          status: AccountStatus.ACTIVE,
          role: Role.INDIVIDUAL,
        },
      }),
      this.prisma.adminBroadcast.count({
        where: { sentAt: { gte: startOfMonth } },
      }),
      this.prisma.adminBroadcast.findMany({
        orderBy: { sentAt: "desc" },
        take: 50,
      }),
    ]);

    const totalRecipients = broadcasts.reduce(
      (sum, b) => sum + b.recipientCount,
      0,
    );
    const totalOpened = broadcasts.reduce((sum, b) => sum + b.openedCount, 0);
    const totalClicked = broadcasts.reduce((sum, b) => sum + b.clickedCount, 0);

    const avgOpenRatePct =
      totalRecipients > 0
        ? Math.round((totalOpened / totalRecipients) * 100)
        : 0;
    const avgCtrPct =
      totalRecipients > 0
        ? Math.round((totalClicked / totalRecipients) * 100)
        : 0;

    return {
      summary: {
        totalUsers,
        sentThisMonth,
        avgOpenRatePct,
        avgCtrPct,
      },
      audienceCounts: {
        ALL: totalUsers,
        PROJECT_OWNER: projectOwners,
        PUBLISHER: publishers,
        RESEARCHER: researchers,
        INDIVIDUAL: individuals,
      },
      data: broadcasts.map((b) => ({
        ...b,
        preview: b.body.slice(0, 160),
        sentAt: b.sentAt.toISOString(),
        scheduledAt: b.scheduledAt?.toISOString() ?? null,
      })),
    };
  }

  async sendPlatformBroadcast(dto: SendPlatformBroadcastDto, adminId: string) {
    const channel =
      dto.deliveryChannel ?? BroadcastDeliveryChannel.IN_PLATFORM_AND_EMAIL;
    const normalizedRoles =
      dto.targetRoles.length === 0 || dto.targetRoles.includes("ALL")
        ? ["ALL"]
        : dto.targetRoles;

    const allowedRoles: string[] = [
      Role.PROJECT_OWNER,
      Role.PUBLISHER,
      Role.RESEARCHER,
      Role.INDIVIDUAL,
    ];
    const validRoleEnums = normalizedRoles.filter((r): r is Role =>
      allowedRoles.includes(r),
    );

    const userWhere: Prisma.UserWhereInput = {
      deletedAt: null,
      status: AccountStatus.ACTIVE,
      id: { not: SYSTEM_USER_ID },
      role:
        normalizedRoles.includes("ALL") || validRoleEnums.length === 0
          ? { not: Role.ADMIN }
          : { in: validRoleEnums },
    };

    const recipients = await this.prisma.user.findMany({
      where: userWhere,
      select: {
        id: true,
        email: true,
        profile: { select: { displayName: true, firstName: true } },
      },
    });

    const isScheduled =
      Boolean(dto.scheduledAt) && new Date(dto.scheduledAt!) > new Date();

    const broadcast = await this.prisma.adminBroadcast.create({
      data: {
        sentById: adminId,
        subject: dto.subject,
        body: dto.body,
        targetRoles: normalizedRoles,
        deliveryChannel: channel,
        status: isScheduled ? "SCHEDULED" : "SENT",
        recipientCount: recipients.length,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
      },
    });

    if (!isScheduled && recipients.length > 0) {
      if (channel !== BroadcastDeliveryChannel.EMAIL_ONLY) {
        await this.prisma.notification.createMany({
          data: recipients.map((u) => ({
            userId: u.id,
            type: "PLATFORM_BROADCAST",
            title: dto.subject,
            body: dto.body.slice(0, 300),
            data: { broadcastId: broadcast.id },
          })),
        });
      }

      if (channel !== BroadcastDeliveryChannel.IN_PLATFORM_ONLY) {
        for (const u of recipients.slice(0, 200)) {
          try {
            await this.emailService.sendNotificationEmail(
              u.email,
              u.profile?.displayName ?? u.profile?.firstName ?? "Member",
              dto.subject,
              dto.body,
            );
          } catch {
            // Continue delivering even if an individual email fails
          }
        }
      }
    }

    if (dto.draftId) {
      await this.prisma.adminMessageDraft
        .deleteMany({ where: { id: dto.draftId, authorId: adminId } })
        .catch(() => undefined);
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin.broadcast_sent",
        targetType: "AdminBroadcast",
        targetId: broadcast.id,
        details: {
          subject: dto.subject,
          targetRoles: normalizedRoles,
          deliveryChannel: channel,
          recipientCount: recipients.length,
          status: broadcast.status,
        },
      },
    });

    return {
      message: isScheduled
        ? `Broadcast scheduled for ${recipients.length.toLocaleString()} users`
        : `Broadcast sent to ${recipients.length.toLocaleString()} users`,
      recipientCount: recipients.length,
      data: broadcast,
    };
  }

  async listTemplates() {
    const count = await this.prisma.adminMessageTemplate.count();
    if (count === 0) {
      await this.prisma.adminMessageTemplate.createMany({
        data: DEFAULT_TEMPLATES,
        skipDuplicates: true,
      });
    }

    const templates = await this.prisma.adminMessageTemplate.findMany({
      orderBy: { createdAt: "asc" },
    });
    return { data: templates };
  }

  async createTemplate(dto: CreateMessageTemplateDto, adminId: string) {
    const slug = `${dto.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")}-${Date.now().toString(36)}`;

    const created = await this.prisma.adminMessageTemplate.create({
      data: {
        slug,
        name: dto.name,
        icon: dto.icon ?? "✉️",
        description: dto.description ?? "",
        subject: dto.subject,
        body: dto.body,
        tags: dto.tags ?? [],
        createdById: adminId,
        updatedById: adminId,
      },
    });

    return { message: "Template created", data: created };
  }

  async updateTemplate(
    id: string,
    dto: UpdateMessageTemplateDto,
    adminId: string,
  ) {
    const existing = await this.prisma.adminMessageTemplate.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Message template not found");
    }

    const updated = await this.prisma.adminMessageTemplate.update({
      where: { id },
      data: {
        name: dto.name ?? existing.name,
        icon: dto.icon ?? existing.icon,
        description: dto.description ?? existing.description,
        subject: dto.subject ?? existing.subject,
        body: dto.body ?? existing.body,
        tags: dto.tags ?? existing.tags,
        updatedById: adminId,
      },
    });

    return { message: "Template updated", data: updated };
  }

  async deleteTemplate(id: string) {
    const existing = await this.prisma.adminMessageTemplate.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Message template not found");
    }
    await this.prisma.adminMessageTemplate.delete({ where: { id } });
    return { message: "Template deleted", id };
  }

  private async ensureAdminParticipant(
    conversationId: string,
    adminId: string,
  ) {
    const existing = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId: adminId } },
    });
    if (existing) return existing;

    const convo = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true },
    });
    if (!convo) {
      throw new NotFoundException("Conversation not found");
    }

    return this.prisma.conversationParticipant.create({
      data: { conversationId, userId: adminId, role: "ADMIN" },
    });
  }

  private formatProfileName(
    profile: {
      firstName?: string | null;
      lastName?: string | null;
      displayName?: string | null;
    } | null,
    fallbackEmail: string,
  ): string {
    if (profile?.displayName?.trim()) return profile.displayName.trim();
    const full = [profile?.firstName, profile?.lastName]
      .filter((p) => Boolean(p && p.trim()))
      .join(" ")
      .trim();
    return full || fallbackEmail;
  }

  private humanizeRole(role: Role): string {
    switch (role) {
      case Role.PROJECT_OWNER:
        return "Project Owner";
      case Role.PUBLISHER:
        return "Publisher";
      case Role.RESEARCHER:
        return "Researcher";
      case Role.INDIVIDUAL:
        return "Individual";
      default:
        return "Admin";
    }
  }

  private getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "US";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  private formatRelativeTime(date: Date): string {
    const diffSec = Math.max(
      0,
      Math.floor((Date.now() - date.getTime()) / 1000),
    );
    if (diffSec < 60) return "Just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}min ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    return `${diffDays}d ago`;
  }

  private asRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }

  private async safeNotify(
    userId: string,
    type: string,
    title: string,
    body: string,
    data: Record<string, unknown>,
  ) {
    try {
      await this.notifications.create(userId, type, title, body, data);
    } catch {
      // Do not fail messaging actions if notification delivery errors
    }
  }
}
