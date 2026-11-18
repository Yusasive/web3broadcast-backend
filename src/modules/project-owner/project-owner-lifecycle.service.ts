import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Cron, CronExpression } from "@nestjs/schedule";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { EmailService } from "../email/email.service";
import {
  InviteTeamMemberDto,
  TransferProjectDto,
} from "./dto/project-owner-project.dto";

const DAY = 86_400_000;
const TRANSFER_TTL_DAYS = 7;
const INVITE_TTL_DAYS = 14;
const RESTORE_WINDOW_DAYS = 30;
const MAX_PENDING_INVITES = 50;
const MAX_NEW_INVITES_PER_DAY = 20;

@Injectable()
export class ProjectOwnerLifecycleService {
  private readonly log = new Logger(ProjectOwnerLifecycleService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private notifications: NotificationsService,
    private email: EmailService,
    private config: ConfigService,
  ) {}

  // ─── shared ───────────────────────────────────────────────────────────────

  private frontend() {
    return this.config
      .get<string>("FRONTEND_URL", "http://localhost:5173")
      .replace(/\/$/, "");
  }

  private async ownedProject(userId: string, role: string, projectId?: string) {
    const project = await this.prisma.project.findFirst({
      where: projectId
        ? { id: projectId, deletedAt: null }
        : { ownerId: userId, deletedAt: null },
      orderBy: { createdAt: "asc" },
    });
    if (!project) throw new NotFoundException("You don't have a project yet");
    if (project.ownerId !== userId && role !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }
    return project;
  }

  /** Re-authentication for destructive actions. */
  private async assertPassword(userId: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    const ok = !!user && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) throw new ForbiddenException("Incorrect password");
  }

  private assertConfirmName(project: { name: string }, typed: string) {
    if (typed.trim() !== project.name) {
      throw new BadRequestException(
        "The name you typed doesn't match the project name",
      );
    }
  }

  private async audit(
    actorId: string,
    action: string,
    projectId: string,
    details: object,
  ) {
    await this.prisma.auditLog
      .create({
        data: {
          actorId,
          action,
          targetType: "PROJECT",
          targetId: projectId,
          details: details as any,
        },
      })
      .catch(() => {});
  }

  private async projectCount(ownerId: string) {
    return this.prisma.project.count({ where: { ownerId, deletedAt: null } });
  }

  private async assertSingleProject(ownerId: string, what: string) {
    if ((await this.projectCount(ownerId)) !== 1) {
      throw new BadRequestException(
        `${what} is only available when this is your only project, because your content isn't tied to a single project`,
      );
    }
  }

  // ─── Transfer ownership ───────────────────────────────────────────────────

  async initiateTransfer(
    userId: string,
    role: string,
    dto: TransferProjectDto,
    projectId?: string,
  ) {
    const project = await this.ownedProject(userId, role, projectId);
    this.assertConfirmName(project, dto.confirmName);
    await this.assertPassword(userId, dto.password);
    if (dto.includeContent)
      await this.assertSingleProject(
        project.ownerId,
        "Transferring your content",
      );

    const handle = dto.recipient.trim().replace(/^@/, "");
    const recipient = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { email: { equals: handle, mode: "insensitive" } },
          {
            profile: {
              is: { username: { equals: handle, mode: "insensitive" } },
            },
          },
        ],
      },
      select: { id: true, role: true, status: true },
    });
    // One generic message so this can't be used to probe which accounts exist.
    const invalid =
      "That account can't receive a project. It must be an active project-owner account.";
    if (!recipient || recipient.id === project.ownerId)
      throw new BadRequestException(invalid);
    if (recipient.status !== "ACTIVE") throw new BadRequestException(invalid);
    // A project-owner account, or one of this project's team members (who is promoted on accepting).
    if (recipient.role !== "PROJECT_OWNER") {
      const onTeam = await this.prisma.projectTeamMember.findFirst({
        where: {
          projectId: project.id,
          userId: recipient.id,
          accessRole: { not: null },
        },
        select: { id: true },
      });
      if (!onTeam || !["INDIVIDUAL", "PUBLISHER"].includes(recipient.role)) {
        throw new BadRequestException(invalid);
      }
    }

    await this.expireStale();
    const open = await this.prisma.projectTransfer.findFirst({
      where: { projectId: project.id, status: "PENDING" },
    });
    if (open)
      throw new ConflictException(
        "This project already has a pending transfer. Cancel it first.",
      );

    const transfer = await this.prisma.projectTransfer.create({
      data: {
        projectId: project.id,
        fromUserId: project.ownerId,
        toUserId: recipient.id,
        includeContent: !!dto.includeContent,
        expiresAt: new Date(Date.now() + TRANSFER_TTL_DAYS * DAY),
      },
    });
    await this.audit(userId, "PROJECT_TRANSFER_REQUESTED", project.id, {
      transferId: transfer.id,
      toUserId: recipient.id,
      includeContent: transfer.includeContent,
    });
    this.notifications
      .notify(
        recipient.id,
        "PROJECT_TRANSFER_REQUEST",
        "Project ownership transfer",
        `You've been asked to take over "${project.name}"${dto.includeContent ? " and its content" : ""}. Review and accept within ${TRANSFER_TTL_DAYS} days.`,
        {
          transferId: transfer.id,
          link: `/project-invitations/transfers/${transfer.id}`,
        },
      )
      .catch(() => {});
    return this.transferView(transfer.id, userId);
  }

  private async transferView(id: string, viewerId: string) {
    const t = await this.prisma.projectTransfer.findUniqueOrThrow({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            slug: true,
            logoKey: true,
            logoEmoji: true,
          },
        },
        fromUser: {
          select: {
            id: true,
            profile: { select: { displayName: true, username: true } },
          },
        },
        toUser: {
          select: {
            id: true,
            profile: { select: { displayName: true, username: true } },
          },
        },
      },
    });
    if (t.fromUserId !== viewerId && t.toUserId !== viewerId) {
      throw new NotFoundException("Transfer not found");
    }
    return {
      id: t.id,
      status:
        t.expiresAt < new Date() && t.status === "PENDING"
          ? "EXPIRED"
          : t.status,
      project: t.project,
      from: {
        id: t.fromUser.id,
        name: t.fromUser.profile?.displayName,
        username: t.fromUser.profile?.username,
      },
      to: {
        id: t.toUser.id,
        name: t.toUser.profile?.displayName,
        username: t.toUser.profile?.username,
      },
      includeContent: t.includeContent,
      expiresAt: t.expiresAt,
      createdAt: t.createdAt,
      respondedAt: t.respondedAt,
    };
  }

  async getTransfer(id: string, userId: string) {
    return this.transferView(id, userId);
  }

  async pendingTransferForProject(
    userId: string,
    role: string,
    projectId?: string,
  ) {
    const project = await this.ownedProject(userId, role, projectId);
    const t = await this.prisma.projectTransfer.findFirst({
      where: {
        projectId: project.id,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    return t ? this.transferView(t.id, userId) : null;
  }

  async cancelTransfer(id: string, userId: string) {
    const { count } = await this.prisma.projectTransfer.updateMany({
      where: { id, fromUserId: userId, status: "PENDING" },
      data: { status: "CANCELLED", respondedAt: new Date() },
    });
    if (!count) throw new NotFoundException("No pending transfer found");
    return { status: "CANCELLED" };
  }

  async declineTransfer(id: string, userId: string) {
    const t = await this.prisma.projectTransfer.findFirst({
      where: { id, toUserId: userId, status: "PENDING" },
      include: { project: { select: { id: true, name: true } } },
    });
    if (!t) throw new NotFoundException("No pending transfer found");
    await this.prisma.projectTransfer.update({
      where: { id },
      data: { status: "DECLINED", respondedAt: new Date() },
    });
    this.notifications
      .notify(
        t.fromUserId,
        "PROJECT_TRANSFER_DECLINED",
        "Transfer declined",
        `The transfer of "${t.project.name}" was declined.`,
        {
          projectId: t.projectId,
        },
      )
      .catch(() => {});
    return { status: "DECLINED" };
  }

  async acceptTransfer(id: string, userId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const t = await tx.projectTransfer.findFirst({
        where: { id, toUserId: userId, status: "PENDING" },
        include: { project: true },
      });
      if (!t) throw new NotFoundException("No pending transfer found");
      if (t.expiresAt < new Date())
        throw new BadRequestException("This transfer has expired");

      // The sender must still own a live project, and the recipient must still qualify.
      if (t.project.ownerId !== t.fromUserId || t.project.deletedAt) {
        throw new BadRequestException(
          "This project is no longer available to transfer",
        );
      }
      const me = await tx.user.findUnique({
        where: { id: userId },
        select: { role: true, status: true },
      });
      if (me?.status !== "ACTIVE") {
        throw new ForbiddenException("Your account isn't active");
      }
      if (me.role !== "PROJECT_OWNER") {
        // Team members take over by becoming project owners.
        const onTeam = await tx.projectTeamMember.findFirst({
          where: { projectId: t.projectId, userId, accessRole: { not: null } },
          select: { id: true },
        });
        if (!onTeam || !["INDIVIDUAL", "PUBLISHER"].includes(me.role)) {
          throw new ForbiddenException(
            "Only a project-owner account or a team member can accept",
          );
        }
        await tx.user.update({
          where: { id: userId },
          data: { role: "PROJECT_OWNER" },
        });
      }

      // Claim the transfer first so a double-click can't run it twice.
      const claimed = await tx.projectTransfer.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "ACCEPTED", respondedAt: new Date() },
      });
      if (!claimed.count)
        throw new ConflictException("This transfer was already handled");

      await tx.project.update({
        where: { id: t.projectId },
        data: { ownerId: userId },
      });
      // The new owner no longer needs a team seat for this project.
      await tx.projectTeamMember.deleteMany({
        where: { projectId: t.projectId, userId },
      });

      const moved = { articles: 0, airdrops: 0, programs: 0, jobs: 0 };
      if (t.includeContent) {
        const stillOnly =
          (await tx.project.count({
            where: { ownerId: t.fromUserId, deletedAt: null },
          })) === 0;
        // After moving the project the sender has 0 left, which means it was their only one.
        if (!stillOnly)
          throw new BadRequestException(
            "The sender now owns other projects; content can't be moved",
          );
        const from = t.fromUserId;
        const jobs = await tx.jobPost.findMany({
          where: { ownerId: from },
          select: { id: true },
        });
        const programs = await tx.ambassadorProgram.findMany({
          where: { ownerId: from },
          select: { id: true },
        });
        const articles = await tx.article.findMany({
          where: { authorId: from, conversationId: { not: null } },
          select: { conversationId: true },
        });
        const convIds = [
          ...(
            await tx.jobApplication.findMany({
              where: {
                jobId: { in: jobs.map((j) => j.id) },
                conversationId: { not: null },
              },
              select: { conversationId: true },
            })
          ).map((a) => a.conversationId!),
          ...(
            await tx.ambassadorApplication.findMany({
              where: {
                programId: { in: programs.map((p) => p.id) },
                conversationId: { not: null },
              },
              select: { conversationId: true },
            })
          ).map((a) => a.conversationId!),
          ...articles.map((a) => a.conversationId!),
        ];

        moved.jobs = (
          await tx.jobPost.updateMany({
            where: { ownerId: from },
            data: { ownerId: userId },
          })
        ).count;
        moved.programs = (
          await tx.ambassadorProgram.updateMany({
            where: { ownerId: from },
            data: { ownerId: userId },
          })
        ).count;
        moved.airdrops = (
          await tx.airdrop.updateMany({
            where: { ownerId: from },
            data: { ownerId: userId },
          })
        ).count;
        moved.articles = (
          await tx.article.updateMany({
            where: { authorId: from },
            data: { authorId: userId },
          })
        ).count;

        // Conversations with applicants / attendees follow the new owner.
        if (convIds.length) {
          const alreadyThere = await tx.conversationParticipant.findMany({
            where: { conversationId: { in: convIds }, userId },
            select: { conversationId: true },
          });
          const skip = alreadyThere.map((c) => c.conversationId);
          if (skip.length) {
            await tx.conversationParticipant.deleteMany({
              where: { conversationId: { in: skip }, userId: from },
            });
          }
          await tx.conversationParticipant.updateMany({
            where: {
              conversationId: { in: convIds, notIn: skip },
              userId: from,
            },
            data: { userId },
          });
        }
      }
      return { t, moved };
    });

    await this.audit(userId, "PROJECT_TRANSFER_ACCEPTED", result.t.projectId, {
      transferId: id,
      fromUserId: result.t.fromUserId,
      moved: result.moved,
    });
    await this.redis.delPattern("projects:*");
    await this.redis.delPattern("articles:*");
    await this.redis.delPattern("airdrops:*");
    await this.redis.delPattern("jobs:*");
    await this.redis.delPattern("ambassador:*");
    this.notifications
      .notify(
        result.t.fromUserId,
        "PROJECT_TRANSFER_ACCEPTED",
        "Transfer completed",
        `"${result.t.project.name}" now belongs to its new owner.`,
        { projectId: result.t.projectId },
      )
      .catch(() => {});
    return {
      status: "ACCEPTED",
      projectId: result.t.projectId,
      moved: result.moved,
    };
  }

  // ─── Delete / restore ─────────────────────────────────────────────────────

  /** What "delete everything" would remove, for the warning dialog. */
  async deletionPreview(userId: string, role: string, projectId?: string) {
    const p = await this.ownedProject(userId, role, projectId);
    const o = p.ownerId;
    const [
      articles,
      events,
      airdrops,
      programs,
      jobs,
      jobApplicants,
      programApplicants,
      airdropParticipants,
      registrations,
      projects,
    ] = await Promise.all([
      this.prisma.article.count({
        where: { authorId: o, deletedAt: null, type: { not: "EVENT" } },
      }),
      this.prisma.article.count({
        where: { authorId: o, deletedAt: null, type: "EVENT" },
      }),
      this.prisma.airdrop.count({ where: { ownerId: o, deletedAt: null } }),
      this.prisma.ambassadorProgram.count({
        where: { ownerId: o, deletedAt: null },
      }),
      this.prisma.jobPost.count({ where: { ownerId: o, deletedAt: null } }),
      this.prisma.jobApplication.count({
        where: { job: { ownerId: o, deletedAt: null } },
      }),
      this.prisma.ambassadorApplication.count({
        where: { program: { ownerId: o, deletedAt: null } },
      }),
      this.prisma.airdropParticipant.count({
        where: { airdrop: { ownerId: o, deletedAt: null } },
      }),
      this.prisma.eventRegistration.count({
        where: { article: { authorId: o, type: "EVENT", deletedAt: null } },
      }),
      this.projectCount(o),
    ]);
    return {
      project: { id: p.id, name: p.name },
      canDeleteContent: projects === 1,
      reason:
        projects === 1
          ? null
          : "You own more than one project, and your content isn't tied to a single project.",
      content: {
        articles,
        events,
        airdrops,
        ambassadorPrograms: programs,
        jobs,
      },
      applicantData: {
        jobApplications: jobApplicants,
        ambassadorApplications: programApplicants,
        airdropParticipants,
        eventRegistrations: registrations,
      },
      restoreWindowDays: RESTORE_WINDOW_DAYS,
    };
  }

  async deleteProject(
    userId: string,
    role: string,
    dto: { confirmName: string; password: string; deleteContent?: boolean },
    projectId?: string,
  ) {
    const project = await this.ownedProject(userId, role, projectId);
    this.assertConfirmName(project, dto.confirmName);
    await this.assertPassword(userId, dto.password);
    if (dto.deleteContent)
      await this.assertSingleProject(project.ownerId, "Deleting your content");

    const batch = new Date();
    const o = project.ownerId;
    const counts = await this.prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: project.id },
        data: { deletedAt: batch },
      });
      await tx.projectTransfer.updateMany({
        where: { projectId: project.id, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: batch },
      });
      await tx.projectTeamInvite.updateMany({
        where: { projectId: project.id, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: batch },
      });
      if (!dto.deleteContent) return null;
      // Soft delete with the same timestamp as the project, so restore can find exactly these rows.
      const live = { deletedAt: null };
      return {
        articles: (
          await tx.article.updateMany({
            where: { authorId: o, ...live },
            data: { deletedAt: batch },
          })
        ).count,
        airdrops: (
          await tx.airdrop.updateMany({
            where: { ownerId: o, ...live },
            data: { deletedAt: batch },
          })
        ).count,
        programs: (
          await tx.ambassadorProgram.updateMany({
            where: { ownerId: o, ...live },
            data: { deletedAt: batch },
          })
        ).count,
        jobs: (
          await tx.jobPost.updateMany({
            where: { ownerId: o, ...live },
            data: { deletedAt: batch },
          })
        ).count,
      };
    });
    await this.audit(userId, "PROJECT_DELETED", project.id, {
      deleteContent: !!dto.deleteContent,
      counts,
    });
    for (const k of [
      "projects",
      "articles",
      "airdrops",
      "jobs",
      "ambassador",
    ]) {
      await this.redis.delPattern(`${k}:*`);
    }
    return {
      message: "Project deleted",
      deletedContent: counts,
      restorableUntil: new Date(batch.getTime() + RESTORE_WINDOW_DAYS * DAY),
    };
  }

  async restoreProject(userId: string, role: string, projectId?: string) {
    const project = await this.prisma.project.findFirst({
      where: {
        ...(projectId ? { id: projectId } : { ownerId: userId }),
        deletedAt: {
          not: null,
          gte: new Date(Date.now() - RESTORE_WINDOW_DAYS * DAY),
        },
      },
      orderBy: { deletedAt: "desc" },
    });
    if (!project)
      throw new NotFoundException("No recently deleted project to restore");
    if (project.ownerId !== userId && role !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");

    const batch = project.deletedAt!;
    const o = project.ownerId;
    const restored = await this.prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: project.id },
        data: { deletedAt: null },
      });
      return {
        articles: (
          await tx.article.updateMany({
            where: { authorId: o, deletedAt: batch },
            data: { deletedAt: null },
          })
        ).count,
        airdrops: (
          await tx.airdrop.updateMany({
            where: { ownerId: o, deletedAt: batch },
            data: { deletedAt: null },
          })
        ).count,
        programs: (
          await tx.ambassadorProgram.updateMany({
            where: { ownerId: o, deletedAt: batch },
            data: { deletedAt: null },
          })
        ).count,
        jobs: (
          await tx.jobPost.updateMany({
            where: { ownerId: o, deletedAt: batch },
            data: { deletedAt: null },
          })
        ).count,
      };
    });
    await this.audit(userId, "PROJECT_RESTORED", project.id, { restored });
    for (const k of [
      "projects",
      "articles",
      "airdrops",
      "jobs",
      "ambassador",
    ]) {
      await this.redis.delPattern(`${k}:*`);
    }
    return { projectId: project.id, restored };
  }

  /** After the restore window, deleted projects and the content deleted with them are removed for good. */
  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: "project-purge" })
  async purgeDeletedProjects() {
    const cutoff = new Date(Date.now() - RESTORE_WINDOW_DAYS * DAY);
    const old = await this.prisma.project.findMany({
      where: { deletedAt: { not: null, lt: cutoff } },
      select: { id: true, ownerId: true, deletedAt: true },
      take: 50,
    });
    for (const p of old) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const batch = p.deletedAt!;
          await tx.article.deleteMany({
            where: { authorId: p.ownerId, deletedAt: batch },
          });
          await tx.airdrop.deleteMany({
            where: { ownerId: p.ownerId, deletedAt: batch },
          });
          await tx.ambassadorProgram.deleteMany({
            where: { ownerId: p.ownerId, deletedAt: batch },
          });
          await tx.jobPost.deleteMany({
            where: { ownerId: p.ownerId, deletedAt: batch },
          });
          await tx.project.delete({ where: { id: p.id } });
        });
      } catch (err) {
        this.log.error(
          `Failed to purge project ${p.id}: ${(err as Error).message}`,
        );
      }
    }
  }

  // ─── Team invitations ─────────────────────────────────────────────────────

  async inviteTeamMember(
    userId: string,
    role: string,
    dto: InviteTeamMemberDto,
    projectId?: string,
  ) {
    const project = await this.ownedProject(userId, role, projectId);
    if (!dto.userId && !dto.username && !dto.email) {
      throw new BadRequestException("Provide a userId, username or email");
    }
    await this.expireStale();

    const [pending, today] = await Promise.all([
      this.prisma.projectTeamInvite.count({
        where: { projectId: project.id, status: "PENDING" },
      }),
      this.prisma.projectTeamInvite.count({
        where: {
          invitedById: userId,
          createdAt: { gte: new Date(Date.now() - DAY) },
        },
      }),
    ]);
    if (pending >= MAX_PENDING_INVITES)
      throw new BadRequestException("Too many pending invitations");
    if (today >= MAX_NEW_INVITES_PER_DAY)
      throw new BadRequestException("Daily invitation limit reached");

    const email = dto.email?.trim().toLowerCase();
    const username = dto.username?.trim().replace(/^@/, "");
    const user = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        OR: [
          ...(dto.userId ? [{ id: dto.userId }] : []),
          ...(username
            ? [
                {
                  profile: {
                    is: {
                      username: {
                        equals: username,
                        mode: "insensitive" as const,
                      },
                    },
                  },
                },
              ]
            : []),
          ...(email
            ? [{ email: { equals: email, mode: "insensitive" as const } }]
            : []),
        ],
      },
      select: {
        id: true,
        email: true,
        profile: { select: { displayName: true, firstName: true } },
      },
    });

    if (user) {
      if (user.id === userId)
        throw new BadRequestException("You can't invite yourself");
      // Someone listed on the team page without access can still be invited.
      const member = await this.prisma.projectTeamMember.findFirst({
        where: {
          projectId: project.id,
          userId: user.id,
          accessRole: { not: null },
        },
      });
      if (member)
        throw new ConflictException("This person is already on the team");
    } else if (!email) {
      throw new BadRequestException(
        "No matching account found. Invite them by email instead.",
      );
    }

    const dup = await this.prisma.projectTeamInvite.findFirst({
      where: {
        projectId: project.id,
        status: "PENDING",
        OR: [
          ...(user ? [{ userId: user.id }] : []),
          ...(email ? [{ email }] : []),
        ],
      },
    });
    if (dup)
      throw new ConflictException(
        "This person already has a pending invitation",
      );

    const invite = await this.prisma.projectTeamInvite.create({
      data: {
        projectId: project.id,
        invitedById: userId,
        userId: user?.id,
        email: user ? undefined : email,
        name: dto.name ?? user?.profile?.displayName ?? undefined,
        title: dto.title,
        accessRole: dto.accessRole ?? "EDITOR",
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * DAY),
      },
    });

    const link = `${this.frontend()}/project-invitations/team/${invite.token}`;
    const text = `You've been invited to join the team of "${project.name}"${dto.title ? ` as ${dto.title}` : ""}.`;
    if (user) {
      this.notifications
        .notify(user.id, "PROJECT_TEAM_INVITE", "Team invitation", text, {
          link: `/project-invitations/team/${invite.token}`,
        })
        .catch(() => {});
    } else {
      await this.email
        .sendNotificationEmail(
          email!,
          dto.name ?? "there",
          `You're invited to join ${project.name}`,
          text,
          link,
        )
        .catch(() => {});
    }
    return this.inviteRow(invite);
  }

  private inviteRow(i: {
    id: string;
    email: string | null;
    userId: string | null;
    name: string | null;
    title: string | null;
    status: string;
    expiresAt: Date;
    createdAt: Date;
  }) {
    return {
      id: i.id,
      email: i.email,
      userId: i.userId,
      name: i.name,
      title: i.title,
      status:
        i.status === "PENDING" && i.expiresAt < new Date()
          ? "EXPIRED"
          : i.status,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
    };
  }

  async listTeamInvites(userId: string, role: string, projectId?: string) {
    const project = await this.ownedProject(userId, role, projectId);
    const rows = await this.prisma.projectTeamInvite.findMany({
      where: {
        projectId: project.id,
        status: { in: ["PENDING", "DECLINED", "EXPIRED"] },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map((r) => this.inviteRow(r));
  }

  async cancelTeamInvite(
    userId: string,
    role: string,
    inviteId: string,
    projectId?: string,
  ) {
    const project = await this.ownedProject(userId, role, projectId);
    const { count } = await this.prisma.projectTeamInvite.updateMany({
      where: { id: inviteId, projectId: project.id, status: "PENDING" },
      data: { status: "CANCELLED", respondedAt: new Date() },
    });
    if (!count) throw new NotFoundException("No pending invitation found");
    return { status: "CANCELLED" };
  }

  /** Public preview of an invitation link (no account needed). */
  async previewTeamInvite(token: string) {
    const i = await this.prisma.projectTeamInvite.findUnique({
      where: { token },
      include: {
        project: {
          select: { name: true, slug: true, logoKey: true, logoEmoji: true },
        },
        invitedBy: { select: { profile: { select: { displayName: true } } } },
      },
    });
    if (!i) throw new NotFoundException("Invitation not found");
    return {
      status:
        i.status === "PENDING" && i.expiresAt < new Date()
          ? "EXPIRED"
          : i.status,
      project: i.project,
      title: i.title,
      invitedBy: i.invitedBy.profile?.displayName ?? null,
      expiresAt: i.expiresAt,
    };
  }

  private async pendingInviteFor(token: string, userId: string) {
    const [i, me] = await Promise.all([
      this.prisma.projectTeamInvite.findUnique({
        where: { token },
        include: { project: true },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      }),
    ]);
    if (!i || i.status !== "PENDING")
      throw new NotFoundException("Invitation not found or already handled");
    if (i.expiresAt < new Date())
      throw new BadRequestException("This invitation has expired");
    // The invitation is personal: it only works for the invited account / email.
    const mine =
      (i.userId && i.userId === userId) ||
      (i.email &&
        me?.email &&
        i.email.toLowerCase() === me.email.toLowerCase());
    if (!mine)
      throw new ForbiddenException(
        "This invitation was sent to a different account",
      );
    return i;
  }

  async acceptTeamInvite(token: string, userId: string) {
    const i = await this.pendingInviteFor(token, userId);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.projectTeamInvite.updateMany({
        where: { id: i.id, status: "PENDING" },
        data: { status: "ACCEPTED", respondedAt: new Date(), userId },
      });
      if (!claimed.count)
        throw new ConflictException("This invitation was already handled");
      const exists = await tx.projectTeamMember.findFirst({
        where: { projectId: i.projectId, userId },
      });
      if (exists) {
        // Already listed on the team page: the invitation just grants access.
        await tx.projectTeamMember.update({
          where: { id: exists.id },
          data: { accessRole: i.accessRole ?? "EDITOR" },
        });
        return;
      }
      const last = await tx.projectTeamMember.aggregate({
        where: { projectId: i.projectId },
        _max: { sortOrder: true },
      });
      await tx.projectTeamMember.create({
        data: {
          projectId: i.projectId,
          userId,
          name: i.name,
          title: i.title,
          accessRole: i.accessRole ?? "EDITOR",
          sortOrder: (last._max.sortOrder ?? -1) + 1,
        },
      });
    });
    await this.redis.delPattern("projects:*");
    this.notifications
      .notify(
        i.invitedById,
        "PROJECT_TEAM_INVITE_ACCEPTED",
        "Invitation accepted",
        `Someone joined the team of "${i.project.name}".`,
        {
          projectId: i.projectId,
        },
      )
      .catch(() => {});
    return { status: "ACCEPTED", projectSlug: i.project.slug };
  }

  async declineTeamInvite(token: string, userId: string) {
    const i = await this.pendingInviteFor(token, userId);
    await this.prisma.projectTeamInvite.update({
      where: { id: i.id },
      data: { status: "DECLINED", respondedAt: new Date() },
    });
    return { status: "DECLINED" };
  }

  /** Invitations and transfers waiting for the signed-in user. */
  async mine(userId: string) {
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    const now = new Date();
    const [invites, transfers] = await Promise.all([
      this.prisma.projectTeamInvite.findMany({
        where: {
          status: "PENDING",
          expiresAt: { gt: now },
          OR: [
            { userId },
            ...(me?.email
              ? [{ email: { equals: me.email, mode: "insensitive" as const } }]
              : []),
          ],
        },
        include: { project: { select: { name: true, slug: true } } },
      }),
      this.prisma.projectTransfer.findMany({
        where: { toUserId: userId, status: "PENDING", expiresAt: { gt: now } },
        include: { project: { select: { name: true, slug: true } } },
      }),
    ]);
    return {
      teamInvites: invites.map((i) => ({
        token: i.token,
        project: i.project,
        title: i.title,
        expiresAt: i.expiresAt,
      })),
      transfers: transfers.map((t) => ({
        id: t.id,
        project: t.project,
        includeContent: t.includeContent,
        expiresAt: t.expiresAt,
      })),
    };
  }

  // ─── Expiry ───────────────────────────────────────────────────────────────

  private async expireStale() {
    const now = new Date();
    await this.prisma.projectTransfer.updateMany({
      where: { status: "PENDING", expiresAt: { lt: now } },
      data: { status: "EXPIRED" },
    });
    await this.prisma.projectTeamInvite.updateMany({
      where: { status: "PENDING", expiresAt: { lt: now } },
      data: { status: "EXPIRED" },
    });
  }

  @Cron(CronExpression.EVERY_HOUR, { name: "project-requests-expiry" })
  async expireJob() {
    await this.expireStale();
  }
}
