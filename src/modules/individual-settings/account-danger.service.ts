import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { NotificationsService } from "../notifications/notifications.service";
import { StorageService } from "../storage/storage.service";
import { createZip } from "./zip.util";

const DAY = 86_400_000;
const GRACE_DAYS = 30;
const EXPORT_LINK_DAYS = 7;
const ROW_CAP = 50_000;

/** Export, deactivate and delete the account. */
@Injectable()
export class AccountDangerService {
  private readonly log = new Logger(AccountDangerService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private email: EmailService,
    private notifications: NotificationsService,
    private storage: StorageService,
  ) {}

  private async verify(
    userId: string,
    confirmWord: string,
    typed: string,
    password: string,
  ) {
    if (typed.trim() !== confirmWord)
      throw new BadRequestException(`Type ${confirmWord} to confirm`);
    const u = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        role: true,
        passwordHash: true,
        profile: { select: { firstName: true } },
      },
    });
    if (!u) throw new NotFoundException("User not found");
    if (!(await bcrypt.compare(password, u.passwordHash)))
      throw new ForbiddenException("Incorrect password");
    if (u.role === "ADMIN")
      throw new ForbiddenException("Admin accounts can't be changed here");
    return u;
  }

  /** Signs the person out everywhere and makes their access tokens stop working. */
  private async endAllSessions(userId: string) {
    const rows = await this.prisma.session.findMany({
      where: { userId },
      select: { jti: true },
    });
    await this.prisma.session.deleteMany({ where: { userId } });
    await Promise.all(
      rows
        .filter((r) => r.jti)
        .map((r) => this.redis.blacklistToken(r.jti!, 3600)),
    );
  }

  // ─── Deactivate ───────────────────────────────────────────────────────────

  /** Hides the account and the project, and keeps all data. Signing in again brings everything back. */
  async deactivate(userId: string, dto: { confirm: string; password: string }) {
    const u = await this.verify(
      userId,
      "DEACTIVATE",
      dto.confirm,
      dto.password,
    );

    const projects = await this.prisma.project.findMany({
      where: { ownerId: userId, deletedAt: null },
      select: { id: true, visibility: true },
    });
    const snapshot = Object.fromEntries(
      projects.map((p) => [p.id, p.visibility]),
    );
    await this.prisma.$transaction([
      this.prisma.project.updateMany({
        where: { ownerId: userId, deletedAt: null },
        data: { visibility: "PRIVATE" },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          status: "DEACTIVATED",
          deactivatedAt: new Date(),
          deactivationSnapshot: snapshot,
        },
      }),
    ]);
    await this.endAllSessions(userId);
    await this.redis.delPattern("projects:*");
    this.email
      .sendNotificationEmail(
        u.email,
        u.profile?.firstName ?? "there",
        "Your account was deactivated",
        "Your account and project are hidden and your data is kept. Sign in any time to reactivate.",
      )
      .catch(() => {});
    return {
      deactivated: true,
      reactivation: "Sign in again to reactivate your account.",
    };
  }

  // ─── Delete ───────────────────────────────────────────────────────────────

  /**
   * Schedules permanent deletion. For 30 days the account and its content are hidden and signing in
   * cancels the deletion; after that the account is anonymised and the content is erased.
   */
  async deleteAccount(
    userId: string,
    dto: { confirm: string; password: string; reason?: string },
  ) {
    const u = await this.verify(userId, "DELETE", dto.confirm, dto.password);
    const batch = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { status: "DEACTIVATED", deletedAt: batch },
      });
      // Everything goes away together under one timestamp, so signing in again can restore exactly it.
      const live = { deletedAt: null };
      await tx.project.updateMany({
        where: { ownerId: userId, ...live },
        data: { deletedAt: batch },
      });
      await tx.article.updateMany({
        where: { authorId: userId, ...live },
        data: { deletedAt: batch },
      });
      await tx.airdrop.updateMany({
        where: { ownerId: userId, ...live },
        data: { deletedAt: batch },
      });
      await tx.jobPost.updateMany({
        where: { ownerId: userId, ...live },
        data: { deletedAt: batch },
      });
      await tx.ambassadorProgram.updateMany({
        where: { ownerId: userId, ...live },
        data: { deletedAt: batch },
      });
      await tx.projectTransfer.updateMany({
        where: { fromUserId: userId, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: batch },
      });
      await tx.projectTeamInvite.updateMany({
        where: { invitedById: userId, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: batch },
      });
      // Team access this person had elsewhere ends immediately.
      await tx.projectTeamMember.updateMany({
        where: { userId },
        data: { accessRole: null },
      });
    });
    await this.endAllSessions(userId);
    await this.prisma.auditLog
      .create({
        data: {
          actorId: userId,
          action: "ACCOUNT_DELETION_SCHEDULED",
          targetType: "USER",
          targetId: userId,
          details: { reason: dto.reason ?? null } as any,
        },
      })
      .catch(() => {});
    for (const k of ["projects", "articles", "airdrops", "jobs", "ambassador"])
      await this.redis.delPattern(`${k}:*`);

    const purgeOn = new Date(batch.getTime() + GRACE_DAYS * DAY);
    this.email
      .sendNotificationEmail(
        u.email,
        u.profile?.firstName ?? "there",
        "Your account will be deleted",
        `Your account and data are scheduled for permanent deletion on ${purgeOn.toISOString().slice(0, 10)}. Sign in before then to cancel.`,
      )
      .catch(() => {});
    return {
      scheduled: true,
      permanentlyDeletedOn: purgeOn,
      cancel: "Sign in again before that date to cancel.",
    };
  }

  /** After the grace period: erase personal data and anonymise the account. */
  @Cron(CronExpression.EVERY_DAY_AT_5AM, { name: "account-purge" })
  async purgeDeletedAccounts() {
    const due = await this.prisma.user.findMany({
      where: {
        deletedAt: { not: null, lt: new Date(Date.now() - GRACE_DAYS * DAY) },
        purgedAt: null,
      },
      select: { id: true },
      take: 50,
    });
    for (const { id } of due) {
      try {
        await this.anonymise(id);
      } catch (e) {
        this.log.error(
          `Failed to purge account ${id}: ${(e as Error).message}`,
        );
      }
    }
  }

  private async anonymise(userId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.session.deleteMany({ where: { userId } });
      await tx.walletConnection.deleteMany({ where: { userId } });
      await tx.oAuthAccount.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.userSettings.deleteMany({ where: { userId } });
      await tx.messageDraft.deleteMany({ where: { senderId: userId } });
      await tx.userBlock.deleteMany({
        where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      });
      await tx.savedItem.deleteMany({ where: { userId } });
      await tx.dataExport.deleteMany({ where: { userId } });
      await tx.userProfile.updateMany({
        where: { userId },
        data: {
          firstName: null,
          lastName: null,
          username: null,
          displayName: "Deleted user",
          avatarKey: null,
          avatarColor: null,
          bio: null,
          location: null,
          country: null,
          phone: null,
          telegram: null,
          twitter: null,
          linkedin: null,
          website: null,
          discord: null,
          github: null,
          medium: null,
          projectWebsite: null,
          publisherTitle: null,
          tagline: null,
          expertiseFocus: [],
        },
      });
      await tx.user.update({
        where: { id: userId },
        data: {
          email: `purged_${userId}@deleted.invalid`,
          originalEmail: null,
          passwordHash: await bcrypt.hash(randomBytes(24).toString("hex"), 10),
          totpSecret: null,
          totpEnabled: false,
          emailOtpEnabled: false,
          purgedAt: new Date(),
        },
      });
    });
    this.log.log(`Account ${userId} anonymised`);
  }

  // ─── Export ───────────────────────────────────────────────────────────────

  async requestExport(userId: string) {
    const recent = await this.prisma.dataExport.findFirst({
      where: {
        userId,
        createdAt: { gt: new Date(Date.now() - DAY) },
        status: { in: ["PENDING", "READY"] },
      },
      orderBy: { createdAt: "desc" },
    });
    if (recent) {
      throw new HttpException(
        "You already requested an export in the last 24 hours.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const row = await this.prisma.dataExport.create({ data: { userId } });
    // Build in the background; the person is notified when it's ready.
    setImmediate(() =>
      this.build(row.id).catch((e) =>
        this.log.error(`Export ${row.id} failed: ${e.message}`),
      ),
    );
    return { id: row.id, status: "PENDING" };
  }

  async listExports(userId: string) {
    const rows = await this.prisma.dataExport.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    return rows.map((r) => ({
      id: r.id,
      status:
        r.status === "READY" && r.expiresAt && r.expiresAt < new Date()
          ? "EXPIRED"
          : r.status,
      sizeBytes: r.sizeBytes,
      createdAt: r.createdAt,
      completedAt: r.completedAt,
      expiresAt: r.expiresAt,
    }));
  }

  async downloadExport(userId: string, id: string) {
    const r = await this.prisma.dataExport.findFirst({ where: { id, userId } });
    if (!r) throw new NotFoundException("Export not found");
    if (r.status !== "READY" || !r.fileKey)
      throw new ConflictException("This export isn't ready");
    if (r.expiresAt && r.expiresAt < new Date())
      throw new ConflictException(
        "This export has expired. Request a new one.",
      );
    return {
      url: await this.storage.getPresignedDownloadUrl(r.fileKey, 600),
      expiresInSeconds: 600,
    };
  }

  private json(v: unknown) {
    return Buffer.from(JSON.stringify(v, null, 2), "utf8");
  }

  private async build(exportId: string) {
    const row = await this.prisma.dataExport.findUniqueOrThrow({
      where: { id: exportId },
    });
    const userId = row.userId;
    try {
      const take = ROW_CAP;
      const mine = { ownerId: userId } as const;
      const [
        user,
        wallets,
        oauth,
        prefs,
        projects,
        articles,
        comments,
        airdrops,
        jobs,
        programs,
        convs,
        notifs,
      ] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: userId },
          omit: { passwordHash: true, totpSecret: true },
          include: { profile: true, settings: true },
        }),
        this.prisma.walletConnection.findMany({
          where: { userId },
          select: {
            walletAddress: true,
            walletType: true,
            chainId: true,
            isPrimary: true,
            connectedAt: true,
          },
        }),
        this.prisma.oAuthAccount.findMany({
          where: { userId },
          select: { provider: true, username: true, createdAt: true },
        }),
        this.prisma.notificationPreference.findMany({ where: { userId } }),
        this.prisma.project.findMany({
          where: { ...mine },
          include: {
            roadmapItems: true,
            audits: true,
            teamMembers: true,
            investorEntries: true,
            updates: true,
          },
          take: 100,
        }),
        this.prisma.article.findMany({
          where: { authorId: userId },
          include: {
            eventProfile: true,
            ticketTiers: true,
            revisions: { select: { id: true, action: true, createdAt: true } },
          },
          take,
        }),
        this.prisma.articleComment.findMany({ where: { userId }, take }),
        this.prisma.airdrop.findMany({
          where: { ...mine },
          include: {
            tasks: true,
            participants: {
              select: {
                id: true,
                walletAddress: true,
                status: true,
                createdAt: true,
                user: {
                  select: {
                    email: true,
                    profile: { select: { displayName: true, username: true } },
                  },
                },
              },
            },
          },
          take: 500,
        }),
        this.prisma.jobPost.findMany({
          where: { ...mine },
          include: {
            applications: {
              select: {
                id: true,
                currentStage: true,
                status: true,
                matchScore: true,
                createdAt: true,
                applicant: {
                  select: {
                    email: true,
                    profile: { select: { displayName: true, username: true } },
                  },
                },
              },
            },
          },
          take: 500,
        }),
        this.prisma.ambassadorProgram.findMany({
          where: { ...mine },
          include: {
            applications: {
              select: {
                id: true,
                status: true,
                score: true,
                region: true,
                createdAt: true,
                applicant: {
                  select: {
                    email: true,
                    profile: { select: { displayName: true, username: true } },
                  },
                },
              },
            },
          },
          take: 500,
        }),
        this.prisma.conversationParticipant.findMany({
          where: { userId },
          select: {
            conversation: {
              select: {
                id: true,
                subject: true,
                category: true,
                title: true,
                isGroup: true,
                createdAt: true,
                messages: {
                  where: { deletedAt: null },
                  orderBy: { createdAt: "asc" },
                  select: {
                    id: true,
                    senderId: true,
                    body: true,
                    kind: true,
                    attachments: true,
                    createdAt: true,
                  },
                  take: 5000,
                },
              },
            },
          },
          take: 500,
        }),
        this.prisma.notification.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          take: 2000,
        }),
      ]);

      const registrations = await this.prisma.eventRegistration.findMany({
        where: { article: { authorId: userId, type: "EVENT" } },
        select: {
          id: true,
          status: true,
          ticketCode: true,
          checkedInAt: true,
          createdAt: true,
          article: { select: { title: true } },
          user: {
            select: {
              email: true,
              profile: { select: { displayName: true, username: true } },
            },
          },
        },
        take,
      });

      const files = [
        {
          name: "README.txt",
          data: Buffer.from(
            `Web3Broadcast data export\nCreated: ${new Date().toISOString()}\n\nEach file is JSON. Passwords, authentication secrets and other people's private account data are not included. Lists are capped at ${ROW_CAP} rows.\n`,
            "utf8",
          ),
        },
        { name: "account/profile.json", data: this.json(user) },
        { name: "account/wallets.json", data: this.json(wallets) },
        { name: "account/connected-accounts.json", data: this.json(oauth) },
        {
          name: "account/notification-preferences.json",
          data: this.json(prefs),
        },
        { name: "projects.json", data: this.json(projects) },
        { name: "articles-and-events.json", data: this.json(articles) },
        { name: "event-registrations.json", data: this.json(registrations) },
        { name: "comments.json", data: this.json(comments) },
        { name: "airdrops.json", data: this.json(airdrops) },
        { name: "jobs.json", data: this.json(jobs) },
        { name: "ambassador-programs.json", data: this.json(programs) },
        {
          name: "messages.json",
          data: this.json(convs.map((c) => c.conversation)),
        },
        { name: "notifications.json", data: this.json(notifs) },
      ];
      const zip = createZip(files);
      const key = `exports/${userId}/${exportId}.zip`;
      await this.storage.uploadBuffer(key, zip, "application/zip");
      await this.prisma.dataExport.update({
        where: { id: exportId },
        data: {
          status: "READY",
          fileKey: key,
          sizeBytes: zip.length,
          completedAt: new Date(),
          expiresAt: new Date(Date.now() + EXPORT_LINK_DAYS * DAY),
        },
      });
      this.notifications
        .notify(
          userId,
          "DATA_EXPORT_READY",
          "Your data export is ready",
          `Download it within ${EXPORT_LINK_DAYS} days from Settings.`,
        )
        .catch(() => {});
    } catch (e) {
      await this.prisma.dataExport.update({
        where: { id: exportId },
        data: { status: "FAILED", error: (e as Error).message.slice(0, 300) },
      });
      throw e;
    }
  }

  /** Exports stuck for too long are marked failed, and old files are removed. */
  @Cron(CronExpression.EVERY_HOUR, { name: "data-export-cleanup" })
  async cleanupExports() {
    await this.prisma.dataExport.updateMany({
      where: {
        status: "PENDING",
        createdAt: { lt: new Date(Date.now() - 30 * 60_000) },
      },
      data: { status: "FAILED", error: "Timed out" },
    });
    const old = await this.prisma.dataExport.findMany({
      where: { status: "READY", expiresAt: { lt: new Date() } },
      take: 100,
    });
    for (const r of old) {
      if (r.fileKey) await this.storage.deleteFile(r.fileKey).catch(() => {});
      await this.prisma.dataExport.update({
        where: { id: r.id },
        data: { status: "EXPIRED", fileKey: null },
      });
    }
  }
}
