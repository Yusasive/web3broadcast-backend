import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingService } from "./messaging.service";
import { MessagingSafetyService } from "./messaging-safety.service";
import { PresenceService } from "./presence.service";
import { CreateGroupDto, UpdateGroupDto } from "./dto/inbox.dto";

const MAX_MEMBERS = 50;
const DAY = 86_400_000;
const NEW_CONVERSATIONS_PER_DAY = 20;

type Member = { userId: string; role: string };

@Injectable()
export class MessagingGroupsService {
  constructor(
    private prisma: PrismaService,
    private messaging: MessagingService,
    private safety: MessagingSafetyService,
    private presence: PresenceService,
    private notifications: NotificationsService,
  ) {}

  // ─── helpers ──────────────────────────────────────────────────────────────

  private async groupFor(conversationId: string, userId: string) {
    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { participants: { select: { userId: true, role: true } } },
    });
    const me = conv?.participants.find((p) => p.userId === userId);
    if (!conv || !conv.isGroup || !me)
      throw new NotFoundException("Group not found");
    return { conv, me, members: conv.participants as Member[] };
  }

  private canManage(role: string) {
    return role === "OWNER" || role === "ADMIN";
  }

  private async nameOf(userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        profile: {
          select: { displayName: true, firstName: true, username: true },
        },
      },
    });
    return (
      u?.profile?.displayName ??
      u?.profile?.firstName ??
      u?.profile?.username ??
      "Someone"
    );
  }

  /** A group event shown in the chat ("Alex added Joy"). */
  private async post(
    conversationId: string,
    actorId: string,
    text: string,
    metadata: Record<string, unknown>,
  ) {
    await this.messaging.sendMessage(conversationId, actorId, text, undefined, {
      kind: "SYSTEM",
      metadata,
      system: true,
    });
  }

  // ─── Create ───────────────────────────────────────────────────────────────

  async create(userId: string, dto: CreateGroupDto) {
    await this.safety.assertNotRestricted(userId);
    const ids = [...new Set(dto.memberIds)].filter((i) => i !== userId);
    const allowed = await this.safety.messageable(userId, ids);
    if (!allowed.length)
      throw new BadRequestException("None of these people can be added");
    if (allowed.length + 1 > MAX_MEMBERS)
      throw new BadRequestException(
        `Groups can have up to ${MAX_MEMBERS} members`,
      );

    const today = await this.prisma.conversation.count({
      where: {
        createdById: userId,
        createdAt: { gte: new Date(Date.now() - DAY) },
        category: { in: ["DIRECT", "GROUP"] },
      },
    });
    if (today >= NEW_CONVERSATIONS_PER_DAY)
      throw new BadRequestException(
        "Daily limit for starting new conversations reached",
      );

    const conv = await this.prisma.conversation.create({
      data: {
        isGroup: true,
        category: "GROUP",
        title: dto.title.trim(),
        avatarKey: dto.avatarKey,
        createdById: userId,
        participants: {
          createMany: {
            data: [
              { userId, role: "OWNER" },
              ...allowed.map((id) => ({ userId: id, role: "MEMBER" })),
            ],
          },
        },
      },
    });
    await this.post(
      conv.id,
      userId,
      `${await this.nameOf(userId)} created the group`,
      { event: "GROUP_CREATED" },
    );
    if (dto.body?.trim())
      await this.messaging.sendMessage(conv.id, userId, dto.body);

    for (const id of allowed) {
      this.notifications
        .notify(
          id,
          "GROUP_ADDED",
          "Added to a group",
          `${await this.nameOf(userId)} added you to "${dto.title}"`,
          { conversationId: conv.id },
        )
        .catch(() => {});
    }
    return {
      conversationId: conv.id,
      members: allowed.length + 1,
      skipped: ids.filter((i) => !allowed.includes(i)),
    };
  }

  // ─── Members ──────────────────────────────────────────────────────────────

  async members(conversationId: string, userId: string) {
    const { conv } = await this.groupFor(conversationId, userId);
    const rows = await this.prisma.conversationParticipant.findMany({
      where: { conversationId },
      orderBy: { joinedAt: "asc" },
      include: {
        user: {
          select: {
            id: true,
            lastSeenAt: true,
            settings: { select: { showOnlineStatus: true } },
            profile: {
              select: {
                displayName: true,
                firstName: true,
                lastName: true,
                username: true,
                avatarKey: true,
                publisherTitle: true,
              },
            },
          },
        },
      },
    });
    const online = await this.presence.onlineSet(rows.map((r) => r.userId));
    return {
      title: conv.title,
      avatarKey: conv.avatarKey,
      members: rows.map((r) => {
        const pr = r.user.profile;
        const hidden = r.user.settings?.showOnlineStatus === false;
        return {
          id: r.userId,
          name:
            pr?.displayName ||
            `${pr?.firstName ?? ""} ${pr?.lastName ?? ""}`.trim() ||
            pr?.username ||
            null,
          username: pr?.username ?? null,
          avatarKey: pr?.avatarKey ?? null,
          headline: pr?.publisherTitle ?? null,
          role: r.role,
          online: hidden ? null : online.has(r.userId),
          joinedAt: r.joinedAt,
        };
      }),
    };
  }

  async update(conversationId: string, userId: string, dto: UpdateGroupDto) {
    const { me } = await this.groupFor(conversationId, userId);
    if (!this.canManage(me.role))
      throw new ForbiddenException("Only group admins can change this");
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        ...(dto.title?.trim() && { title: dto.title.trim() }),
        ...(dto.avatarKey !== undefined && { avatarKey: dto.avatarKey }),
      },
    });
    if (dto.title?.trim()) {
      await this.post(
        conversationId,
        userId,
        `${await this.nameOf(userId)} renamed the group to "${dto.title.trim()}"`,
        { event: "GROUP_RENAMED" },
      );
    }
    return this.members(conversationId, userId);
  }

  async addMembers(
    conversationId: string,
    userId: string,
    memberIds: string[],
  ) {
    const { conv, me, members } = await this.groupFor(conversationId, userId);
    if (!this.canManage(me.role))
      throw new ForbiddenException("Only group admins can add people");
    const current = new Set(members.map((m) => m.userId));
    const fresh = [...new Set(memberIds)].filter((i) => !current.has(i));
    if (current.size + fresh.length > MAX_MEMBERS)
      throw new BadRequestException(
        `Groups can have up to ${MAX_MEMBERS} members`,
      );
    const allowed = await this.safety.messageable(userId, fresh);
    if (!allowed.length)
      throw new BadRequestException("None of these people can be added");

    await this.prisma.conversationParticipant.createMany({
      data: allowed.map((id) => ({
        conversationId,
        userId: id,
        role: "MEMBER",
      })),
      skipDuplicates: true,
    });
    const names = await Promise.all(allowed.map((id) => this.nameOf(id)));
    await this.post(
      conversationId,
      userId,
      `${await this.nameOf(userId)} added ${names.join(", ")}`,
      { event: "MEMBERS_ADDED", userIds: allowed },
    );
    for (const id of allowed) {
      this.notifications
        .notify(
          id,
          "GROUP_ADDED",
          "Added to a group",
          `You were added to "${conv.title}"`,
          { conversationId },
        )
        .catch(() => {});
    }
    return {
      added: allowed.length,
      skipped: fresh.filter((i) => !allowed.includes(i)),
    };
  }

  async removeMember(conversationId: string, userId: string, targetId: string) {
    const { me, members } = await this.groupFor(conversationId, userId);
    const target = members.find((m) => m.userId === targetId);
    if (!target) throw new NotFoundException("That person isn't in the group");
    if (targetId === userId) return this.leave(conversationId, userId);
    if (!this.canManage(me.role))
      throw new ForbiddenException("Only group admins can remove people");
    // Admins can remove members; only the owner can remove another admin.
    if (
      target.role === "OWNER" ||
      (target.role === "ADMIN" && me.role !== "OWNER")
    ) {
      throw new ForbiddenException("You can't remove this person");
    }
    await this.prisma.conversationParticipant.deleteMany({
      where: { conversationId, userId: targetId },
    });
    await this.post(
      conversationId,
      userId,
      `${await this.nameOf(userId)} removed ${await this.nameOf(targetId)}`,
      { event: "MEMBER_REMOVED", userId: targetId },
    );
    return { removed: true };
  }

  async leave(conversationId: string, userId: string) {
    const { me, members } = await this.groupFor(conversationId, userId);
    const rest = members.filter((m) => m.userId !== userId);
    await this.post(
      conversationId,
      userId,
      `${await this.nameOf(userId)} left`,
      { event: "MEMBER_LEFT", userId },
    );
    await this.prisma.conversationParticipant.deleteMany({
      where: { conversationId, userId },
    });

    if (!rest.length) {
      await this.prisma.conversation
        .delete({ where: { id: conversationId } })
        .catch(() => {});
      return { left: true, groupDeleted: true };
    }
    // Ownership passes to the longest-standing admin, else the longest-standing member.
    if (me.role === "OWNER") {
      const next = await this.prisma.conversationParticipant.findFirst({
        where: { conversationId },
        orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
      });
      if (next)
        await this.prisma.conversationParticipant.update({
          where: { id: next.id },
          data: { role: "OWNER" },
        });
    }
    return { left: true, groupDeleted: false };
  }

  async setRole(
    conversationId: string,
    userId: string,
    targetId: string,
    role: "ADMIN" | "MEMBER",
  ) {
    const { me, members } = await this.groupFor(conversationId, userId);
    if (me.role !== "OWNER")
      throw new ForbiddenException("Only the owner can change roles");
    const target = members.find((m) => m.userId === targetId);
    if (!target || target.role === "OWNER")
      throw new BadRequestException("Can't change this person's role");
    await this.prisma.conversationParticipant.updateMany({
      where: { conversationId, userId: targetId },
      data: { role },
    });
    return { userId: targetId, role };
  }

  /** Who has read a message you sent. */
  async seenBy(conversationId: string, messageId: string, userId: string) {
    await this.groupFor(conversationId, userId);
    const m = await this.prisma.message.findFirst({
      where: { id: messageId, conversationId },
      select: { senderId: true, createdAt: true },
    });
    if (!m) throw new NotFoundException("Message not found");
    if (m.senderId !== userId)
      throw new ForbiddenException(
        "You can only see who read your own messages",
      );
    const rows = await this.prisma.conversationParticipant.findMany({
      where: {
        conversationId,
        userId: { not: userId },
        lastReadAt: { gte: m.createdAt },
      },
      include: {
        user: {
          select: {
            id: true,
            profile: {
              select: { displayName: true, firstName: true, avatarKey: true },
            },
          },
        },
      },
    });
    const total = await this.prisma.conversationParticipant.count({
      where: { conversationId, userId: { not: userId } },
    });
    return {
      seenCount: rows.length,
      total,
      seenBy: rows.map((r) => ({
        id: r.userId,
        name: r.user.profile?.displayName ?? r.user.profile?.firstName ?? null,
        avatarKey: r.user.profile?.avatarKey ?? null,
        readAt: r.lastReadAt,
      })),
    };
  }
}
