import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingService } from "./messaging.service";
import { PresenceService } from "./presence.service";
import { MessagingSafetyService } from "./messaging-safety.service";
import { plainText } from "./rich-text.util";
import {
  AttachmentDto,
  ConversationSettingsDto,
  InboxQueryDto,
  ScheduleCallDto,
} from "./dto/inbox.dto";

const DAY = 86_400_000;
const NEW_DIRECT_CONVERSATIONS_PER_DAY = 20;

const CATEGORY_LABEL: Record<string, string> = {
  AMBASSADOR: "Ambassador Program",
  AIRDROP: "Airdrop",
  EVENT: "Event Invite",
  JOB: "Job",
  DIRECT: "Direct",
  SUPPORT: "Support",
  RESEARCH: "Research",
  TECHNICAL: "Technical",
  VERIFICATION: "Support",
};

const ROLE_LABEL: Record<string, string> = {
  PROJECT_OWNER: "Project Owner",
  PUBLISHER: "Publisher",
  INDIVIDUAL: "Member",
  RESEARCHER: "Researcher",
  ADMIN: "Admin",
};

const MUTE_MS: Record<string, number | null> = {
  "1h": 3_600_000,
  "8h": 8 * 3_600_000,
  "24h": DAY,
  "1w": 7 * DAY,
};

const PROFILE_SELECT = {
  firstName: true,
  lastName: true,
  displayName: true,
  username: true,
  avatarKey: true,
  location: true,
  country: true,
  tagline: true,
  publisherTitle: true,
  expertiseFocus: true,
} as const;

@Injectable()
export class MessagingInboxService {
  constructor(
    private prisma: PrismaService,
    private messaging: MessagingService,
    private presence: PresenceService,
    private notifications: NotificationsService,
    private safety: MessagingSafetyService,
  ) {}

  // ─── helpers ──────────────────────────────────────────────────────────────

  private name(
    p?: {
      displayName?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      username?: string | null;
    } | null,
  ) {
    return (
      p?.displayName ||
      `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
      p?.username ||
      null
    );
  }

  private label(category: string | null) {
    if (!category) return null;
    return CATEGORY_LABEL[category.toUpperCase()] ?? category;
  }

  private async participant(conversationId: string, userId: string) {
    const p = await this.prisma.conversationParticipant.findFirst({
      where: { conversationId, userId },
    });
    if (!p) throw new ForbiddenException("Not a participant");
    return p;
  }

  private preview(
    m: {
      body: string;
      kind: string;
      attachments: unknown;
      deletedAt?: Date | null;
      metadata?: unknown;
    } | null,
  ) {
    if (!m) return "";
    if (m.deletedAt) return "This message was deleted";
    if (m.kind === "CALL_LOG") {
      const meta = (m.metadata ?? {}) as {
        status?: string;
        kind?: string;
        durationSec?: number | null;
      };
      const what = meta.kind === "VIDEO" ? "Video call" : "Voice call";
      if (meta.status === "ENDED") {
        const d = meta.durationSec ?? 0;
        return `📞 ${what} · ${Math.floor(d / 60)}:${String(d % 60).padStart(2, "0")}`;
      }
      return meta.status === "DECLINED"
        ? `📞 ${what} declined`
        : `📞 Missed ${what.toLowerCase()}`;
    }
    if (m.kind === "CALL") return "📅 Call scheduled";
    const text = plainText(m.body ?? "").trim();
    if (text) return text.length > 120 ? `${text.slice(0, 120)}…` : text;
    const a = Array.isArray(m.attachments)
      ? (m.attachments as { contentType?: string; fileName?: string }[])
      : [];
    if (!a.length) return "";
    const t = a[0].contentType ?? "";
    return t.startsWith("image/")
      ? "📷 Photo"
      : t.startsWith("audio/")
        ? "🎤 Voice message"
        : `📎 ${a[0].fileName ?? "File"}`;
  }

  /** Online status, honouring the person's privacy setting. */
  private presenceOf(
    user: {
      id: string;
      lastSeenAt: Date | null;
      settings: { showOnlineStatus: boolean } | null;
    },
    online: Set<string>,
  ) {
    if (user.settings && user.settings.showOnlineStatus === false) {
      return {
        online: null as boolean | null,
        lastSeenAt: null as Date | null,
      };
    }
    return { online: online.has(user.id), lastSeenAt: user.lastSeenAt };
  }

  private partnerSelect = {
    id: true,
    role: true,
    lastSeenAt: true,
    createdAt: true,
    settings: {
      select: {
        showOnlineStatus: true,
        shareContactDetails: true,
        publicProfile: true,
        displayWallet: true,
        showLocation: true,
      },
    },
    profile: { select: PROFILE_SELECT },
  } satisfies Prisma.UserSelect;

  // ─── Conversation list ────────────────────────────────────────────────────

  async inbox(userId: string, q: InboxQueryDto) {
    const {
      filter = "all",
      search,
      archived = false,
      page = 1,
      limit = 30,
    } = q;

    const base: Prisma.ConversationParticipantWhereInput = {
      userId,
      deletedAt: null,
      archivedAt: archived ? { not: null } : null,
    };
    // Unread comes from each person's read position, so it also works for group chats.
    const unreadPerConv = await this.messaging.unreadByConversation(userId);
    const unreadIds = [...unreadPerConv.keys()];
    const unread: Prisma.ConversationParticipantWhereInput = {
      conversationId: { in: unreadIds },
    };

    const and: Prisma.ConversationParticipantWhereInput[] = [base];
    if (filter === "unread") and.push(unread);
    if (filter === "starred") and.push({ starredAt: { not: null } });
    if (search?.trim()) {
      const s = search.trim().replace(/^@/, "");
      and.push({
        conversation: {
          OR: [
            { subject: { contains: s, mode: "insensitive" } },
            { title: { contains: s, mode: "insensitive" } },
            {
              participants: {
                some: {
                  userId: { not: userId },
                  user: {
                    profile: {
                      OR: [
                        { firstName: { contains: s, mode: "insensitive" } },
                        { lastName: { contains: s, mode: "insensitive" } },
                        { displayName: { contains: s, mode: "insensitive" } },
                        { username: { contains: s, mode: "insensitive" } },
                      ],
                    },
                  },
                },
              },
            },
            {
              messages: {
                some: {
                  body: { contains: s, mode: "insensitive" },
                  deletedAt: null,
                  hiddenFor: { none: { userId } },
                },
              },
            },
          ],
        },
      });
    }

    const [rows, total, allCount, unreadCount, starredCount] =
      await Promise.all([
        this.prisma.conversationParticipant.findMany({
          where: { AND: and },
          include: {
            conversation: {
              include: {
                participants: {
                  where: { userId: { not: userId } },
                  include: { user: { select: this.partnerSelect } },
                  orderBy: { joinedAt: "asc" },
                  take: 4,
                },
                _count: { select: { participants: true } },
                messages: {
                  where: { hiddenFor: { none: { userId } } },
                  orderBy: { createdAt: "desc" },
                  take: 1,
                },
              },
            },
          },
          orderBy: { conversation: { updatedAt: "desc" } },
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.conversationParticipant.count({ where: { AND: and } }),
        this.prisma.conversationParticipant.count({
          where: { ...base, archivedAt: null },
        }),
        this.prisma.conversationParticipant.count({
          where: { AND: [{ ...base, archivedAt: null }, unread] },
        }),
        this.prisma.conversationParticipant.count({
          where: { ...base, archivedAt: null, starredAt: { not: null } },
        }),
      ]);

    const direct = rows.filter((r) => !r.conversation.isGroup);
    const partnerIds = direct
      .map((r) => r.conversation.participants[0]?.user.id)
      .filter(Boolean) as string[];
    const [online, blockedAny, blockedByMe] = await Promise.all([
      this.presence.onlineSet(partnerIds),
      this.safety.blockedEitherWay(userId),
      this.safety.blockedByMe(userId),
    ]);
    const now = new Date();

    return {
      counts: { all: allCount, unread: unreadCount, starred: starredCount },
      data: rows.map((r) => {
        const conv = r.conversation;
        const last = conv.messages[0] ?? null;
        const partner = conv.isGroup ? undefined : conv.participants[0]?.user;
        const pr = partner?.profile;
        return {
          conversationId: r.conversationId,
          isGroup: conv.isGroup,
          partner: partner
            ? {
                id: partner.id,
                name: this.name(pr),
                username: pr?.username ?? null,
                avatarKey: pr?.avatarKey ?? null,
                // Nobody sees presence across a block.
                ...(blockedAny.has(partner.id)
                  ? { online: null, lastSeenAt: null }
                  : this.presenceOf(partner, online)),
                blockedByMe: blockedByMe.has(partner.id),
              }
            : null,
          group: conv.isGroup
            ? {
                title: conv.title,
                avatarKey: conv.avatarKey,
                memberCount: conv._count.participants,
                preview: conv.participants.map((p) => ({
                  id: p.user.id,
                  name: this.name(p.user.profile),
                  avatarKey: p.user.profile?.avatarKey ?? null,
                })),
              }
            : null,
          subject: conv.subject,
          category: conv.category,
          categoryLabel: this.label(conv.category),
          starred: !!r.starredAt,
          muted: !!r.mutedUntil && r.mutedUntil > now,
          archived: !!r.archivedAt,
          unreadCount: unreadPerConv.get(r.conversationId) ?? 0,
          lastMessage: last
            ? {
                id: last.id,
                preview: this.preview(last),
                senderId: last.senderId,
                isMine: last.senderId === userId,
                kind: last.kind,
                createdAt: last.createdAt,
              }
            : null,
          updatedAt: conv.updatedAt,
        };
      }),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Conversation panel (header + right column) ───────────────────────────

  private async canSeeContact(
    viewerId: string,
    target: { id: string; settings: { shareContactDetails: boolean } | null },
  ) {
    if (viewerId === target.id) return true;
    if (target.settings?.shareContactDetails) return true;
    return this.safety.isMyContact(viewerId, target.id);
  }

  async panel(conversationId: string, userId: string) {
    const me = await this.participant(conversationId, userId);
    const conv = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
      include: {
        participants: {
          where: { userId: { not: userId } },
          include: { user: { select: { ...this.partnerSelect, email: true } } },
          orderBy: { joinedAt: "asc" },
        },
      },
    });

    const pinned = conv.pinnedMessageId
      ? await this.prisma.message.findFirst({
          where: { id: conv.pinnedMessageId, conversationId, deletedAt: null },
          select: { id: true, body: true, senderId: true, createdAt: true },
        })
      : null;
    const now = new Date();
    const settings = {
      starred: !!me.starredAt,
      muted: !!me.mutedUntil && me.mutedUntil > now,
      mutedUntil: me.mutedUntil,
      archived: !!me.archivedAt,
    };
    const sharedFiles = await this.files(conversationId, userId, 10);

    if (conv.isGroup) {
      const everyone = [
        ...conv.participants.map((p) => p.user),
        ...(await this.prisma.user.findMany({
          where: { id: userId },
          select: this.partnerSelect,
        })),
      ];
      const online = await this.presence.onlineSet(everyone.map((u) => u.id));
      return {
        conversationId,
        isGroup: true,
        category: conv.category,
        categoryLabel: this.label(conv.category),
        group: {
          title: conv.title,
          avatarKey: conv.avatarKey,
          myRole: me.role,
          memberCount: everyone.length,
          members: conv.participants.map((p) => ({
            id: p.user.id,
            name: this.name(p.user.profile),
            username: p.user.profile?.username ?? null,
            avatarKey: p.user.profile?.avatarKey ?? null,
            role: p.role,
            ...this.presenceOf(p.user, online),
          })),
        },
        pinned,
        settings,
        sharedFiles,
      };
    }

    const partner = conv.participants[0]?.user;
    if (!partner)
      throw new NotFoundException("This conversation has no other participant");
    const pr = partner.profile;
    const [showContact, rel, online, blockedAny, blockedByMe] =
      await Promise.all([
        this.canSeeContact(userId, partner),
        this.relationshipTags(userId, partner.id, me.starredAt, me.tags),
        this.presence.onlineSet([partner.id]),
        this.safety.blockedEitherWay(userId),
        this.safety.blockedByMe(userId),
      ]);

    return {
      conversationId,
      isGroup: false,
      category: conv.category,
      categoryLabel: this.label(conv.category),
      subject: conv.subject,
      partner: {
        id: partner.id,
        name: this.name(pr),
        username: pr?.username ?? null,
        avatarKey: pr?.avatarKey ?? null,
        email: showContact ? partner.email : null,
        role:
          pr?.publisherTitle ?? pr?.tagline ?? ROLE_LABEL[partner.role] ?? null,
        // Location is hidden when the person turned it off, unless you're their organiser.
        location:
          partner.settings?.showLocation === false && !showContact
            ? null
            : [pr?.location, pr?.country].filter(Boolean).join(", ") || null,
        joined: partner.createdAt,
        tags: [
          ...rel.slice(0, 2),
          ...(pr?.expertiseFocus ?? []).slice(0, 2),
        ].slice(0, 4),
        ...(blockedAny.has(partner.id)
          ? { online: null, lastSeenAt: null }
          : this.presenceOf(partner, online)),
        blockedByMe: blockedByMe.has(partner.id),
      },
      pinned,
      settings,
      sharedFiles,
    };
  }

  async files(conversationId: string, userId: string, limit = 50) {
    const me = await this.participant(conversationId, userId);
    const msgs = await this.prisma.message.findMany({
      where: {
        conversationId,
        deletedAt: null,
        hiddenFor: { none: { userId } },
        NOT: { attachments: { equals: [] } },
        ...(me.clearedAt && { createdAt: { gt: me.clearedAt } }),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, senderId: true, createdAt: true, attachments: true },
    });
    const out: unknown[] = [];
    for (const m of msgs) {
      for (const a of (Array.isArray(m.attachments)
        ? m.attachments
        : []) as unknown as AttachmentDto[]) {
        out.push({
          ...a,
          messageId: m.id,
          sentById: m.senderId,
          sentAt: m.createdAt,
        });
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  async searchInConversation(
    conversationId: string,
    userId: string,
    q: string,
  ) {
    const me = await this.participant(conversationId, userId);
    const term = q.trim();
    if (term.length < 2)
      throw new BadRequestException("Type at least 2 characters");
    const rows = await this.prisma.message.findMany({
      where: {
        conversationId,
        deletedAt: null,
        hiddenFor: { none: { userId } },
        body: { contains: term, mode: "insensitive" },
        ...(me.clearedAt && { createdAt: { gt: me.clearedAt } }),
      },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, body: true, senderId: true, createdAt: true },
    });
    return rows.map((r) => ({ ...r, isMine: r.senderId === userId }));
  }

  // ─── Per-user conversation settings ───────────────────────────────────────

  async updateSettings(
    conversationId: string,
    userId: string,
    dto: ConversationSettingsDto,
  ) {
    await this.participant(conversationId, userId);
    const data: Prisma.ConversationParticipantUpdateInput = {};
    if (dto.starred !== undefined)
      data.starredAt = dto.starred ? new Date() : null;
    if (dto.archived !== undefined)
      data.archivedAt = dto.archived ? new Date() : null;
    if (dto.mute !== undefined) {
      data.mutedUntil =
        dto.mute === "off"
          ? null
          : dto.mute === "forever"
            ? new Date("2999-01-01T00:00:00Z")
            : new Date(Date.now() + MUTE_MS[dto.mute]!);
    }
    await this.prisma.conversationParticipant.updateMany({
      where: { conversationId, userId },
      data: data as Prisma.ConversationParticipantUpdateManyMutationInput,
    });
    const me = await this.participant(conversationId, userId);
    const now = new Date();
    return {
      starred: !!me.starredAt,
      muted: !!me.mutedUntil && me.mutedUntil > now,
      mutedUntil: me.mutedUntil,
      archived: !!me.archivedAt,
    };
  }

  /** "Delete conversation" removes it for you only; the other person keeps their copy. */
  async deleteForMe(conversationId: string, userId: string) {
    await this.participant(conversationId, userId);
    const now = new Date();
    await this.prisma.conversationParticipant.updateMany({
      where: { conversationId, userId },
      data: {
        deletedAt: now,
        clearedAt: now,
        archivedAt: null,
        starredAt: null,
      },
    });
    await this.prisma.message.updateMany({
      where: { conversationId, senderId: { not: userId }, isRead: false },
      data: { isRead: true, readAt: now },
    });
    return { deleted: true };
  }

  async setTags(conversationId: string, userId: string, tags: string[]) {
    await this.participant(conversationId, userId);
    const clean = [...new Set(tags.map((t) => t.trim()).filter(Boolean))].slice(
      0,
      10,
    );
    await this.prisma.conversationParticipant.updateMany({
      where: { conversationId, userId },
      data: { tags: clean },
    });
    return { tags: clean };
  }

  async markRead(conversationId: string, userId: string) {
    await this.participant(conversationId, userId);
    const readAt = new Date();
    const { count } = await this.prisma.message.updateMany({
      where: { conversationId, senderId: { not: userId }, isRead: false },
      data: { isRead: true, readAt },
    });
    return { marked: count, readAt };
  }

  // ─── Pins, reactions, calls ───────────────────────────────────────────────

  async pin(conversationId: string, userId: string, messageId: string) {
    await this.participant(conversationId, userId);
    const m = await this.prisma.message.findFirst({
      where: { id: messageId, conversationId },
      select: { id: true },
    });
    if (!m)
      throw new NotFoundException("Message not found in this conversation");
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        pinnedMessageId: messageId,
        pinnedById: userId,
        pinnedAt: new Date(),
      },
    });
    return { pinnedMessageId: messageId };
  }

  async unpin(conversationId: string, userId: string) {
    await this.participant(conversationId, userId);
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { pinnedMessageId: null, pinnedById: null, pinnedAt: null },
    });
    return { pinnedMessageId: null };
  }

  async toggleReaction(
    conversationId: string,
    messageId: string,
    userId: string,
    emoji: string,
  ) {
    await this.participant(conversationId, userId);
    const m = await this.prisma.message.findFirst({
      where: { id: messageId, conversationId },
      select: { id: true, senderId: true },
    });
    if (!m)
      throw new NotFoundException("Message not found in this conversation");

    const existing = await this.prisma.messageReaction.findUnique({
      where: { messageId_userId_emoji: { messageId, userId, emoji } },
    });
    if (existing) {
      await this.prisma.messageReaction.delete({ where: { id: existing.id } });
    } else {
      const kinds = await this.prisma.messageReaction.groupBy({
        by: ["emoji"],
        where: { messageId },
      });
      if (kinds.length >= 12 && !kinds.some((k) => k.emoji === emoji)) {
        throw new BadRequestException(
          "Too many different reactions on this message",
        );
      }
      await this.prisma.messageReaction.create({
        data: { messageId, userId, emoji },
      });
      if (m.senderId !== userId) {
        const who = await this.prisma.user.findUnique({
          where: { id: userId },
          select: {
            profile: { select: { displayName: true, firstName: true } },
          },
        });
        this.notifications
          .notify(
            m.senderId,
            "MESSAGE_REACTION",
            "New reaction",
            `${who?.profile?.displayName ?? who?.profile?.firstName ?? "Someone"} reacted ${emoji} to your message`,
            { conversationId },
          )
          .catch(() => {});
      }
    }
    return this.reactionsOf(messageId, userId);
  }

  async reactionsOf(messageId: string, viewerId: string) {
    const rows = await this.prisma.messageReaction.findMany({
      where: { messageId },
      select: { emoji: true, userId: true },
    });
    const map = new Map<string, { count: number; reacted: boolean }>();
    for (const r of rows) {
      const cur = map.get(r.emoji) ?? { count: 0, reacted: false };
      cur.count++;
      if (r.userId === viewerId) cur.reacted = true;
      map.set(r.emoji, cur);
    }
    return {
      messageId,
      reactions: [...map.entries()].map(([emoji, v]) => ({ emoji, ...v })),
    };
  }

  /** Posts a "call scheduled" message and tells the other person. Calls themselves happen on your own meeting link. */
  async scheduleCall(
    conversationId: string,
    userId: string,
    dto: ScheduleCallDto,
  ) {
    await this.participant(conversationId, userId);
    if (dto.scheduledAt.getTime() <= Date.now())
      throw new BadRequestException("Choose a time in the future");
    const message = await this.messaging.sendMessage(
      conversationId,
      userId,
      dto.note ?? "",
      undefined,
      {
        kind: "CALL",
        metadata: {
          scheduledAt: dto.scheduledAt.toISOString(),
          link: dto.link ?? null,
          note: dto.note ?? null,
        },
      },
    );
    return message;
  }

  // ─── Contact profile ("View Profile") ─────────────────────────────────────

  private async relationshipTags(
    viewerId: string,
    targetId: string,
    starredAt: Date | null,
    custom: string[],
  ) {
    const tags: string[] = [];
    const [amb, events, job, air, team, recent] = await Promise.all([
      this.prisma.ambassadorApplication.findFirst({
        where: {
          applicantId: targetId,
          status: { in: ["accepted", "selected"] },
          removedAt: null,
          program: { ownerId: viewerId },
        },
        select: { subRegion: true },
      }),
      this.prisma.eventRegistration.findMany({
        where: {
          userId: targetId,
          status: { in: ["CONFIRMED", "PENDING"] },
          article: { authorId: viewerId, type: "EVENT" },
        },
        select: {
          article: {
            select: { eventProfile: { select: { eventKind: true } } },
          },
        },
        take: 5,
      }),
      this.prisma.jobApplication.findFirst({
        where: { applicantId: targetId, job: { ownerId: viewerId } },
        select: { id: true },
      }),
      this.prisma.airdropParticipant.findFirst({
        where: { userId: targetId, airdrop: { ownerId: viewerId } },
        select: { id: true },
      }),
      this.prisma.projectTeamMember.findFirst({
        where: { userId: targetId, project: { ownerId: viewerId } },
        select: { id: true },
      }),
      this.prisma.message.count({
        where: {
          senderId: targetId,
          createdAt: { gte: new Date(Date.now() - 14 * DAY) },
          conversation: { participants: { some: { userId: viewerId } } },
        },
      }),
    ]);
    if (amb)
      tags.push(amb.subRegion ? `${amb.subRegion} Ambassador` : "Ambassador");
    if (team) tags.push("Team");
    const kinds = new Set(
      events
        .map((e) => e.article.eventProfile?.eventKind)
        .filter(Boolean) as string[],
    );
    for (const k of kinds)
      tags.push(
        `${k === "AMA" ? "AMA" : k.charAt(0) + k.slice(1).toLowerCase()} Attendee`,
      );
    if (job) tags.push("Job Applicant");
    if (air) tags.push("Airdrop Participant");
    if (starredAt) tags.push("Key Contact");
    if (recent >= 3) tags.push("Active Correspondent");
    return [...tags, ...custom];
  }

  async contactProfile(viewerId: string, targetId: string) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetId, deletedAt: null },
      select: {
        ...this.partnerSelect,
        email: true,
        walletConnections: {
          where: { isPrimary: true },
          select: { walletAddress: true },
          take: 1,
        },
        profile: {
          select: {
            ...PROFILE_SELECT,
            bio: true,
            phone: true,
            website: true,
            telegram: true,
            twitter: true,
            github: true,
            linkedin: true,
            discord: true,
          },
        },
      },
    });
    if (!target) throw new NotFoundException("Person not found");

    // A block hides both people from each other.
    if (
      viewerId !== targetId &&
      (await this.safety.isBlockedEitherWay(viewerId, targetId))
    ) {
      throw new NotFoundException("Person not found");
    }
    const online = await this.presence.onlineSet([targetId]);
    const shared = await this.prisma.conversationParticipant.findFirst({
      where: {
        userId: viewerId,
        conversation: { participants: { some: { userId: targetId } } },
      },
    });
    const isPublic = target.settings?.publicProfile !== false;
    if (viewerId !== targetId && !shared && !isPublic)
      throw new NotFoundException("Person not found");

    const showContact = await this.canSeeContact(viewerId, target);
    const showWallet = showContact || target.settings?.displayWallet === true;
    const pr = target.profile;
    const me = shared ?? null;

    // Reach figures the person gave when applying to one of the viewer's programs.
    const reach = await this.prisma.ambassadorApplication.findFirst({
      where: { applicantId: targetId, program: { ownerId: viewerId } },
      orderBy: { createdAt: "desc" },
      select: {
        twitterFollowers: true,
        telegramMembers: true,
        discordMembers: true,
        youtubeSubscribers: true,
      },
    });

    // People both of you talk to.
    const viewerPartners = await this.prisma.conversationParticipant.findMany({
      where: {
        conversation: { participants: { some: { userId: viewerId } } },
        userId: { notIn: [viewerId, targetId] },
      },
      select: { userId: true },
      take: 500,
    });
    const mutualIds = viewerPartners.length
      ? (
          await this.prisma.conversationParticipant.findMany({
            where: {
              userId: { in: [...new Set(viewerPartners.map((v) => v.userId))] },
              conversation: { participants: { some: { userId: targetId } } },
            },
            select: { userId: true },
            take: 6,
          })
        ).map((m) => m.userId)
      : [];
    const mutualUsers = mutualIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: mutualIds } },
          select: { id: true, role: true, profile: { select: PROFILE_SELECT } },
        })
      : [];

    return {
      id: target.id,
      name: this.name(pr),
      username: pr?.username ?? null,
      avatarKey: pr?.avatarKey ?? null,
      headline:
        pr?.publisherTitle ?? pr?.tagline ?? ROLE_LABEL[target.role] ?? null,
      location:
        target.settings?.showLocation === false && !showContact
          ? null
          : [pr?.location, pr?.country].filter(Boolean).join(", ") || null,
      memberSince: target.createdAt,
      ...this.presenceOf(target, online),
      about: pr?.bio ?? null,
      skills: pr?.expertiseFocus ?? [],
      details: {
        handle: pr?.username ? `@${pr.username}` : null,
        email: showContact ? target.email : null,
        phone: showContact ? (pr?.phone ?? null) : null,
        website: pr?.website ?? null,
        telegram: pr?.telegram ?? null,
        wallet: showWallet
          ? (target.walletConnections[0]?.walletAddress ?? null)
          : null,
      },
      contactDetailsShared: showContact,
      social: {
        twitter: pr?.twitter
          ? { handle: pr.twitter, followers: reach?.twitterFollowers ?? null }
          : null,
        telegram: pr?.telegram
          ? { handle: pr.telegram, members: reach?.telegramMembers ?? null }
          : null,
        github: pr?.github ? { handle: pr.github } : null,
        discord: pr?.discord
          ? { handle: pr.discord, members: reach?.discordMembers ?? null }
          : null,
        linkedin: pr?.linkedin ? { handle: pr.linkedin } : null,
      },
      mutualConnections: mutualUsers.map((u) => ({
        id: u.id,
        name: this.name(u.profile),
        title: u.profile?.publisherTitle ?? ROLE_LABEL[u.role] ?? null,
        avatarKey: u.profile?.avatarKey ?? null,
      })),
      relationshipTags:
        viewerId === targetId
          ? []
          : await this.relationshipTags(
              viewerId,
              targetId,
              me?.starredAt ?? null,
              me?.tags ?? [],
            ),
      conversationId: shared?.conversationId ?? null,
    };
  }

  // ─── New message ──────────────────────────────────────────────────────────

  /** You can write to people with a public profile, people you share a conversation with, and your own applicants. */
  private allowedRecipients(senderId: string, ids: string[]) {
    return this.safety.messageable(senderId, ids);
  }

  async searchRecipients(userId: string, q: string) {
    const term = q.trim().replace(/^@/, "");
    if (term.length < 2) return [];
    const users = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        deletedAt: null,
        status: "ACTIVE",
        profile: {
          is: {
            username: { not: null },
            OR: [
              { username: { contains: term, mode: "insensitive" } },
              { displayName: { contains: term, mode: "insensitive" } },
              { firstName: { contains: term, mode: "insensitive" } },
              { lastName: { contains: term, mode: "insensitive" } },
            ],
          },
        },
      },
      select: { id: true, role: true, profile: { select: PROFILE_SELECT } },
      take: 30,
    });
    const allowed = new Set(
      await this.allowedRecipients(
        userId,
        users.map((u) => u.id),
      ),
    );
    return users
      .filter((u) => allowed.has(u.id))
      .slice(0, 10)
      .map((u) => ({
        id: u.id,
        name: this.name(u.profile),
        username: u.profile?.username ?? null,
        avatarKey: u.profile?.avatarKey ?? null,
        headline: u.profile?.publisherTitle ?? ROLE_LABEL[u.role] ?? null,
      }));
  }

  private directKey(a: string, b: string) {
    return [a, b].sort().join(":");
  }

  async startDirect(
    userId: string,
    recipientIds: string[],
    body: string,
    attachments?: AttachmentDto[],
  ) {
    await this.safety.assertNotRestricted(userId);
    const ids = [...new Set(recipientIds)].filter((i) => i !== userId);
    if (!ids.length)
      throw new BadRequestException("Choose at least one recipient");
    const allowed = await this.allowedRecipients(userId, ids);
    const denied = ids.filter((i) => !allowed.includes(i));
    if (!allowed.length)
      throw new ForbiddenException("You can't message these people");

    // New conversations are limited per day so the inbox can't be used for bulk unsolicited messages.
    const existing = await this.prisma.conversation.findMany({
      where: {
        directKey: { in: allowed.map((i) => this.directKey(userId, i)) },
      },
      select: { directKey: true, id: true },
    });
    const have = new Map(existing.map((e) => [e.directKey!, e.id]));
    const fresh = allowed.filter((i) => !have.has(this.directKey(userId, i)));
    const today = await this.prisma.conversation.count({
      where: {
        createdById: userId,
        category: "DIRECT",
        createdAt: { gte: new Date(Date.now() - DAY) },
      },
    });
    if (today + fresh.length > NEW_DIRECT_CONVERSATIONS_PER_DAY) {
      throw new BadRequestException(
        "Daily limit for starting new conversations reached",
      );
    }

    const results: {
      recipientId: string;
      conversationId: string;
      messageId: string;
    }[] = [];
    for (const rid of allowed) {
      const key = this.directKey(userId, rid);
      let conversationId = have.get(key);
      if (!conversationId) {
        try {
          const conv = await this.prisma.conversation.create({
            data: {
              category: "DIRECT",
              directKey: key,
              createdById: userId,
              participants: {
                createMany: { data: [{ userId }, { userId: rid }] },
              },
            },
          });
          conversationId = conv.id;
        } catch (e) {
          // Two people started the same conversation at once; use the one that won.
          if ((e as { code?: string }).code !== "P2002") throw e;
          conversationId = (
            await this.prisma.conversation.findUniqueOrThrow({
              where: { directKey: key },
            })
          ).id;
        }
      }
      const message = await this.messaging.sendMessage(
        conversationId,
        userId,
        body,
        attachments as any,
      );
      results.push({ recipientId: rid, conversationId, messageId: message.id });
    }
    return { sent: results.length, results, skipped: denied };
  }
}
