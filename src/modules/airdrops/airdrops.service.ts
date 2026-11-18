import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { Airdrop, PostStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";
import {
  generateUniqueSlug,
  paginate,
  assertOwner,
  requireActive,
  requireExists,
} from "../../common/utils";
import {
  AirdropQueryDto,
  CreateAirdropDto,
  UpdateAirdropDto,
} from "./dto/airdrop.dto";
import { SubscribersService } from "../subscribers/subscribers.service";
import { NotificationsService } from "../notifications/notifications.service";
import { AirdropEligibilityService } from "./airdrop-eligibility.service";
import { createHmac } from "crypto";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class AirdropsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private subscribersService: SubscribersService,
    private notificationsService: NotificationsService,
    private eligibility: AirdropEligibilityService,
    private config: ConfigService,
  ) {}

  private readonly airdropInclude = {
    owner: { include: { profile: true } },
    tasks: true,
  } as const;

  private notifyOnPublish(entity: {
    title: string;
    description?: string | null;
    slug: string;
  }) {
    this.subscribersService
      .notifySubscribers(
        "airdrops",
        entity.title,
        (entity.description ?? "").slice(0, 200),
        `/airdrops/${entity.slug}`,
      )
      .catch(() => {});
  }

  private computeStatus(startDate: Date, endDate: Date | null): string {
    const now = new Date();
    if (startDate > now) return "upcoming";
    if (!endDate || endDate >= now) return "ongoing";
    return "ended";
  }

  /** Fields that must be filled before a campaign can be launched or scheduled. */
  private assertLaunchReady(a: {
    title?: string | null;
    description?: string | null;
    blockchain?: string | null;
    tokenName?: string | null;
    totalSupply?: unknown;
    startDate?: Date | null;
    endDate?: Date | null;
  }) {
    const missing: string[] = [];
    if (!a.title) missing.push("name");
    if (!a.description) missing.push("description");
    if (!a.blockchain) missing.push("network");
    if (!a.tokenName) missing.push("reward token");
    if (a.totalSupply == null) missing.push("allocation");
    if (!a.startDate || !a.endDate) missing.push("dates");
    if (missing.length) {
      throw new BadRequestException(
        `Campaign is not ready to launch. Missing: ${missing.join(", ")}`,
      );
    }
    if (a.endDate! <= a.startDate!) {
      throw new BadRequestException("End date must be after the start date");
    }
  }

  private async notifyFollowersOfLaunch(airdrop: Airdrop) {
    if (!airdrop.sendLaunchNotification) return;
    const followers = await this.prisma.publisherFollower.findMany({
      where: { publisherId: airdrop.ownerId },
      select: { followerId: true },
      take: 5000,
    });
    for (const f of followers) {
      this.notificationsService
        .notify(
          f.followerId,
          "AIRDROP_LAUNCHED",
          "New airdrop is live",
          `"${airdrop.title}" is now live`,
          { airdropId: airdrop.id, link: `/airdrops/${airdrop.slug}` },
        )
        .catch(() => {});
    }
  }

  /** Scheduled campaigns go live automatically at their scheduled time. */
  @Cron(CronExpression.EVERY_MINUTE, { name: "airdrop-scheduled-publish" })
  async publishDueAirdrops() {
    const due = await this.prisma.airdrop.findMany({
      where: {
        status: PostStatus.SCHEDULED,
        deletedAt: null,
        scheduledAt: { lte: new Date() },
      },
    });
    for (const a of due) {
      const { count } = await this.prisma.airdrop.updateMany({
        where: { id: a.id, status: PostStatus.SCHEDULED },
        data: { status: PostStatus.PUBLISHED, publishedAt: new Date() },
      });
      if (!count) continue; // another instance already published it
      const published = { ...a, status: PostStatus.PUBLISHED };
      this.notifyOnPublish(published);
      await this.notifyFollowersOfLaunch(published);
    }
    if (due.length) await this.redisService.delPattern("airdrops:*");
  }

  async create(ownerId: string, data: CreateAirdropDto) {
    const status = (data.status as PostStatus) ?? PostStatus.DRAFT;
    if (status === PostStatus.PUBLISHED || status === PostStatus.SCHEDULED) {
      this.assertLaunchReady(data);
    }
    const slug = await generateUniqueSlug(data.title, (s) =>
      this.prisma.airdrop.findUnique({ where: { slug: s } }),
    );

    const airdrop = await this.prisma.airdrop.create({
      data: {
        ownerId,
        title: data.title,
        slug,
        description: data.description ?? "",
        type: data.type,
        blockchain: data.blockchain,
        tokenName: data.tokenName,
        rewardAmount: data.rewardAmount,
        rewardType: data.rewardType,
        websiteUrl: data.websiteUrl,
        coverImageKey: data.coverImageKey,
        // Drafts may not have dates yet; the real dates are required to launch.
        startDate: data.startDate ?? data.scheduledAt ?? new Date(),
        endDate: data.endDate,
        totalSupply: data.totalSupply,
        perParticipantCap: data.perParticipantCap,
        maxParticipants: data.maxParticipants,
        requireWalletAddress: data.requireWalletAddress,
        requireSocialFollow: data.requireSocialFollow,
        category: data.category,
        icon: data.icon,
        distributionMethod: data.distributionMethod,
        minEntries: data.minEntries,
        oneEntryPerWallet: data.oneEntryPerWallet,
        requireKyc: data.requireKyc,
        geoRestricted: data.geoRestricted,
        restrictedRegions: data.restrictedRegions,
        showParticipantCount: data.showParticipantCount,
        allowParticipantMessaging: data.allowParticipantMessaging,
        sendLaunchNotification: data.sendLaunchNotification,
        autoCloseWhenFull: data.autoCloseWhenFull,
        featuredRequested: data.featuredRequested,
        snapshotAt: data.snapshotAt,
        chainId: data.chainId,
        tokenContract: data.tokenContract,
        tokenDecimals: data.tokenDecimals,
        stakingContract: data.stakingContract,
        referralBonus: data.referralBonus,
        referralBonusCap: data.referralBonusCap,
        status,
        publishedAt: status === PostStatus.PUBLISHED ? new Date() : null,
        scheduledAt:
          status === PostStatus.SCHEDULED
            ? (data.scheduledAt ?? data.startDate)
            : data.scheduledAt,
        tasks: data.tasks
          ? {
              createMany: {
                data: data.tasks.map((t, i) => ({
                  ...t,
                  sortOrder: t.sortOrder ?? i,
                })),
              },
            }
          : undefined,
      },
      include: {
        ...this.airdropInclude,
        _count: { select: { participants: true } },
      },
    });

    await this.redisService.delPattern("airdrops:*");
    if (status === PostStatus.PUBLISHED) {
      this.notifyOnPublish(airdrop);
      await this.notifyFollowersOfLaunch(airdrop);
    }

    return airdrop;
  }

  async findAll(query: AirdropQueryDto) {
    const cacheKey = `airdrops:list:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = {
      deletedAt: null,
      ...(query.publishStatus
        ? { status: query.publishStatus }
        : { status: "PUBLISHED" }),
    };
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }
    if (query.type) where.type = query.type;
    if (query.blockchain) where.blockchain = query.blockchain;

    const now = new Date();
    if (query.status === "ongoing") {
      where.startDate = { lte: now };
      where.OR = [{ endDate: { gte: now } }, { endDate: null }];
    } else if (query.status === "upcoming") {
      where.startDate = { gt: now };
    } else if (query.status === "ended") {
      where.endDate = { lt: now };
    }

    const [items, total] = await Promise.all([
      this.prisma.airdrop.findMany({
        where,
        include: {
          ...this.airdropInclude,
          _count: { select: { participants: true } },
        },
        orderBy: {
          [query.sort || "createdAt"]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.airdrop.count({ where }),
    ]);

    const enriched = items.map((a: any) => ({
      ...a,
      status: this.computeStatus(a.startDate, a.endDate),
    }));

    const result = paginate(enriched, total, query);
    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const airdrop = await this.prisma.airdrop.findUnique({
      where: { id, deletedAt: null },
      include: {
        ...this.airdropInclude,
        _count: { select: { participants: true } },
      },
    });
    if (!airdrop) throw new NotFoundException("Airdrop not found");
    return {
      ...airdrop,
      status: this.computeStatus(airdrop.startDate, airdrop.endDate),
    };
  }

  async update(
    id: string,
    userId: string,
    userRole: string,
    data: UpdateAirdropDto,
  ) {
    const airdrop = requireActive(
      await this.prisma.airdrop.findUnique({ where: { id } }),
      "Airdrop",
    );
    assertOwner(airdrop.ownerId, userId, userRole);

    // Only enforce launch readiness when moving into a live/scheduled state,
    // so older campaigns can still be edited.
    if (
      data.status &&
      data.status !== airdrop.status &&
      (data.status === PostStatus.PUBLISHED ||
        data.status === PostStatus.SCHEDULED)
    ) {
      this.assertLaunchReady({ ...airdrop, ...stripUndefined(data) });
    }

    const updated = await this.prisma.airdrop.update({
      where: { id },
      data: {
        ...data,
        publishedAt:
          data.status === PostStatus.PUBLISHED && !airdrop.publishedAt
            ? new Date()
            : undefined,
        scheduledAt:
          data.status === PostStatus.SCHEDULED
            ? (data.scheduledAt ?? data.startDate ?? airdrop.startDate)
            : data.scheduledAt,
        tasks: data.tasks
          ? {
              deleteMany: {},
              createMany: {
                data: data.tasks.map((t, i) => ({
                  ...t,
                  sortOrder: t.sortOrder ?? i,
                })),
              },
            }
          : undefined,
      },
      include: this.airdropInclude,
    });

    await this.redisService.delPattern("airdrops:*");

    if (
      airdrop.status !== PostStatus.PUBLISHED &&
      data.status === PostStatus.PUBLISHED
    ) {
      this.notifyOnPublish(updated);
      await this.notifyFollowersOfLaunch(updated);
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const airdrop = requireActive(
      await this.prisma.airdrop.findUnique({ where: { id } }),
      "Airdrop",
    );
    assertOwner(airdrop.ownerId, userId, userRole);

    await this.prisma.airdrop.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("airdrops:*");
    return { message: "Airdrop deleted" };
  }

  /** One-way hash of the network address, only used to spot many entries from one place. */
  private hashIp(ip?: string) {
    if (!ip) return undefined;
    const secret =
      this.config.get<string>("IP_HASH_SECRET") ??
      this.config.get<string>("JWT_ACCESS_SECRET") ??
      "airdrop";
    return createHmac("sha256", secret).update(ip).digest("hex").slice(0, 32);
  }

  async participate(
    airdropId: string,
    userId: string,
    walletAddress?: string,
    opts: { referralCode?: string; ip?: string } = {},
  ) {
    const airdrop = requireActive(
      await this.prisma.airdrop.findUnique({ where: { id: airdropId } }),
      "Airdrop",
    );
    if (airdrop.ownerId === userId) {
      throw new BadRequestException(
        "Project owners cannot participate in airdrops",
      );
    }
    if (airdrop.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException("This airdrop is not open for entries");
    }
    if (airdrop.pausedAt) {
      throw new BadRequestException("This airdrop is currently paused");
    }

    const timeline = this.computeStatus(airdrop.startDate, airdrop.endDate);
    if (timeline === "ended") {
      throw new BadRequestException("This airdrop has ended");
    }
    if (timeline === "upcoming") {
      throw new BadRequestException("This airdrop has not started yet");
    }

    const wallet = walletAddress?.trim() || undefined;
    if (airdrop.requireWalletAddress && !wallet) {
      throw new BadRequestException("A wallet address is required");
    }

    if (airdrop.geoRestricted && airdrop.restrictedRegions.length) {
      const profile = await this.prisma.userProfile.findUnique({
        where: { userId },
        select: { country: true },
      });
      const country = profile?.country?.trim().toLowerCase();
      if (
        country &&
        airdrop.restrictedRegions.some(
          (r) => r.trim().toLowerCase() === country,
        )
      ) {
        throw new BadRequestException(
          "This airdrop is not available in your region",
        );
      }
    }

    const existing = await this.prisma.airdropParticipant.findUnique({
      where: { airdropId_userId: { airdropId, userId } },
    });
    if (existing)
      throw new BadRequestException("You are already participating");

    if (airdrop.oneEntryPerWallet && wallet) {
      const walletTaken = await this.prisma.airdropParticipant.findFirst({
        where: {
          airdropId,
          walletAddress: { equals: wallet, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (walletTaken) {
        throw new BadRequestException(
          "This wallet address has already been used for this airdrop",
        );
      }
    }

    // A referral link only counts for new entries into this same campaign, never for your own code.
    let referredById: string | undefined;
    if (opts.referralCode?.trim()) {
      const referrer = await this.prisma.airdropParticipant.findFirst({
        where: {
          airdropId,
          referralCode: opts.referralCode.trim().toUpperCase(),
        },
        select: { id: true, userId: true },
      });
      if (referrer && referrer.userId !== userId) referredById = referrer.id;
    }

    // Capacity is checked in the same transaction as the insert so concurrent
    // entries cannot overshoot the limit.
    const participant = await this.prisma.$transaction(async (tx) => {
      if (airdrop.maxParticipants && airdrop.autoCloseWhenFull) {
        const count = await tx.airdropParticipant.count({
          where: { airdropId },
        });
        if (count >= airdrop.maxParticipants) {
          throw new BadRequestException("This airdrop is full");
        }
      }
      return tx.airdropParticipant.create({
        data: {
          airdropId,
          userId,
          walletAddress: wallet,
          status: "PENDING",
          referredById,
          ipHash: this.hashIp(opts.ip),
        },
      });
    });

    // Tasks the platform can verify on its own are marked done right away.
    const tasks = await this.prisma.airdropTask.findMany({
      where: { airdropId },
      select: { id: true, type: true },
    });
    await this.eligibility.log(participant.id, "JOINED", {
      toStatus: "PENDING",
    });
    if (wallet) {
      const auto = tasks.filter((t) => t.type === "CONNECT_WALLET");
      if (auto.length) {
        await this.prisma.airdropTaskCompletion.createMany({
          data: auto.map((t) => ({
            participantId: participant.id,
            taskId: t.id,
            verified: true,
            source: "AUTO",
            verifiedAt: new Date(),
          })),
          skipDuplicates: true,
        });
      }
    }
    // With no required tasks and no KYC step the participant is eligible straight away.
    await this.eligibility.recompute(participant.id);
    await this.eligibility.assessRisk(participant.id);
    // Wallet facts (age, activity, balance) are fetched in the background when a provider is configured.
    this.eligibility.refreshOnchain(participant.id, true).catch(() => {});

    this.prisma.notification
      .create({
        data: {
          userId: airdrop.ownerId,
          type: "NEW_AIRDROP_PARTICIPANT",
          title: "New airdrop participant",
          body: `Someone joined "${airdrop.title}"`,
          data: { airdropId, participantId: participant.id },
        },
      })
      .catch(() => {});

    return participant;
  }

  /** A participant reports a task as done; the organiser verifies it before it counts. */
  async submitTask(
    airdropId: string,
    taskId: string,
    userId: string,
    proof?: string,
  ) {
    const participant = await this.prisma.airdropParticipant.findUnique({
      where: { airdropId_userId: { airdropId, userId } },
      include: {
        airdrop: { select: { status: true, endDate: true, pausedAt: true } },
      },
    });
    if (!participant) throw new NotFoundException("Join the airdrop first");
    if (
      participant.status === "DISQUALIFIED" ||
      participant.status === "CLAIMED"
    ) {
      throw new BadRequestException("This entry can no longer be changed");
    }
    const task = await this.prisma.airdropTask.findFirst({
      where: { id: taskId, airdropId },
    });
    if (!task) throw new NotFoundException("Task not found");
    if (
      participant.airdrop.endDate &&
      participant.airdrop.endDate < new Date()
    ) {
      throw new BadRequestException("This airdrop has ended");
    }

    const existing = await this.prisma.airdropTaskCompletion.findUnique({
      where: {
        participantId_taskId: { participantId: participant.id, taskId },
      },
    });
    if (existing?.verified) return { status: "VERIFIED" };

    await this.prisma.airdropTaskCompletion.upsert({
      where: {
        participantId_taskId: { participantId: participant.id, taskId },
      },
      update: { proof: proof?.slice(0, 500) },
      create: {
        participantId: participant.id,
        taskId,
        proof: proof?.slice(0, 500),
        source: "SELF",
      },
    });
    await this.eligibility.log(participant.id, "TASK_SUBMITTED", {
      note: task.title,
    });
    return { status: "PENDING_VERIFICATION" };
  }

  /** The signed-in participant's own task progress. */
  async myProgress(airdropId: string, userId: string) {
    const participant = await this.prisma.airdropParticipant.findUnique({
      where: { airdropId_userId: { airdropId, userId } },
      include: { completions: true },
    });
    const tasks = await this.prisma.airdropTask.findMany({
      where: { airdropId },
      orderBy: { sortOrder: "asc" },
    });
    const byTask = new Map(
      (participant?.completions ?? []).map((c) => [c.taskId, c]),
    );
    const verified = new Set(
      (participant?.completions ?? [])
        .filter((c) => c.verified)
        .map((c) => c.taskId),
    );
    const { score, done, total } = this.eligibility.scoreOf(tasks, verified);
    const referral = participant
      ? {
          code: participant.referralCode,
          qualified: await this.eligibility.qualifiedReferrals(participant.id),
        }
      : null;
    return {
      joined: !!participant,
      referral,
      status: participant?.status ?? null,
      score,
      tasksDone: done,
      tasksTotal: total,
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        url: t.url,
        type: t.type,
        points: t.points,
        isRequired: t.isRequired,
        state: byTask.get(t.id)
          ? byTask.get(t.id)!.verified
            ? "VERIFIED"
            : "PENDING_VERIFICATION"
          : "TODO",
      })),
    };
  }

  async getParticipants(
    airdropId: string,
    userId: string,
    userRole: string,
    query: PaginationQueryDto,
  ) {
    const airdrop = requireExists(
      await this.prisma.airdrop.findUnique({ where: { id: airdropId } }),
      "Airdrop",
    );
    assertOwner(airdrop.ownerId, userId, userRole);

    const [items, total] = await Promise.all([
      this.prisma.airdropParticipant.findMany({
        where: { airdropId },
        include: { user: { include: { profile: true } } },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.airdropParticipant.count({ where: { airdropId } }),
    ]);

    return paginate(items, total, query);
  }
}

function stripUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined),
  ) as Partial<T>;
}
