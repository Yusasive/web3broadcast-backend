import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";

const PROFILE = {
  displayName: true,
  firstName: true,
  lastName: true,
  username: true,
  avatarKey: true,
  publisherTitle: true,
} as const;

/** The Team screen: who has access to the project, with what role. */
@Injectable()
export class ProjectOwnerTeamService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private notifications: NotificationsService,
  ) {}

  private async project(userId: string, projectId?: string) {
    const p = await this.prisma.project.findFirst({
      where: projectId
        ? { id: projectId, ownerId: userId, deletedAt: null }
        : { ownerId: userId, deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, ownerId: true },
    });
    if (!p) throw new NotFoundException("You don't have a project yet");
    return p;
  }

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

  async list(userId: string, projectId?: string) {
    const project = await this.project(userId, projectId);
    const [owner, members, invites] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { id: true, profile: { select: PROFILE } },
      }),
      this.prisma.projectTeamMember.findMany({
        where: { projectId: project.id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          user: { select: { id: true, profile: { select: PROFILE } } },
        },
      }),
      this.prisma.projectTeamInvite.findMany({
        where: {
          projectId: project.id,
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    return {
      project: { id: project.id, name: project.name },
      owner: {
        userId: owner.id,
        name: this.name(owner.profile),
        title: owner.profile?.publisherTitle ?? null,
        avatarKey: owner.profile?.avatarKey ?? null,
        role: "OWNER",
      },
      members: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.name ?? this.name(m.user?.profile),
        title: m.title ?? m.user?.profile?.publisherTitle ?? null,
        avatarKey: m.avatarKey ?? m.user?.profile?.avatarKey ?? null,
        // null = shown on the public team section only, with no access to the dashboard
        role: m.accessRole,
      })),
      pendingInvites: invites.map((i) => ({
        id: i.id,
        email: i.email,
        userId: i.userId,
        name: i.name,
        role: i.accessRole ?? "EDITOR",
        expiresAt: i.expiresAt,
      })),
      roles: [
        { role: "ADMIN", description: "Manage all content" },
        { role: "EDITOR", description: "Create and edit" },
        { role: "VIEWER", description: "Read-only access" },
      ],
    };
  }

  async setRole(
    userId: string,
    memberId: string,
    accessRole: "ADMIN" | "EDITOR" | "VIEWER" | null,
    projectId?: string,
  ) {
    const project = await this.project(userId, projectId);
    const m = await this.prisma.projectTeamMember.findFirst({
      where: { id: memberId, projectId: project.id },
    });
    if (!m) throw new NotFoundException("Team member not found");
    if (accessRole && !m.userId)
      throw new BadRequestException(
        "Only people with an account can have dashboard access",
      );
    await this.prisma.projectTeamMember.update({
      where: { id: memberId },
      data: { accessRole },
    });
    if (m.userId && accessRole !== m.accessRole) {
      this.notifications
        .notify(
          m.userId,
          "PROJECT_TEAM_ROLE_CHANGED",
          "Your access changed",
          accessRole
            ? `You are now ${accessRole.toLowerCase()} on "${project.name}".`
            : `Your dashboard access to "${project.name}" was removed.`,
          { projectId: project.id },
        )
        .catch(() => {});
    }
    await this.redis.delPattern("projects:*");
    return this.list(userId, project.id);
  }

  /** Removes someone from the team: their dashboard access and their place on the public team section. */
  async remove(userId: string, memberId: string, projectId?: string) {
    const project = await this.project(userId, projectId);
    const m = await this.prisma.projectTeamMember.findFirst({
      where: { id: memberId, projectId: project.id },
    });
    if (!m) throw new NotFoundException("Team member not found");
    await this.prisma.projectTeamMember.delete({ where: { id: memberId } });
    if (m.userId && m.accessRole) {
      this.notifications
        .notify(
          m.userId,
          "PROJECT_TEAM_REMOVED",
          "Removed from a team",
          `You were removed from the team of "${project.name}".`,
          { projectId: project.id },
        )
        .catch(() => {});
    }
    await this.redis.delPattern("projects:*");
    return this.list(userId, project.id);
  }
}
