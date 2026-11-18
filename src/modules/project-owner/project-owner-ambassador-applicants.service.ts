import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingService } from "../messaging/messaging.service";
import { EmailService } from "../email/email.service";
import {
  AmbassadorApplicantsQueryDto,
  EmailAmbassadorApplicantsDto,
} from "./dto/project-owner-ambassador-applicants.dto";

const REGIONS = [
  "AMERICAS",
  "AFRICA",
  "APAC",
  "EUROPE",
  "MENA",
  "GLOBAL",
] as const;
const NEW = ["pending"];
const IN_REVIEW = ["review", "shortlisted"];
const APPROVED = ["accepted", "selected"];

const STATUS_VIEW: Record<string, { key: string; label: string }> = {
  pending: { key: "NEW", label: "New" },
  review: { key: "IN_REVIEW", label: "In Review" },
  shortlisted: { key: "IN_REVIEW", label: "In Review" },
  accepted: { key: "APPROVED", label: "Approved" },
  selected: { key: "APPROVED", label: "Approved" },
  waitlisted: { key: "WAITLISTED", label: "Waitlisted" },
  rejected: { key: "REJECTED", label: "Rejected" },
  withdrawn: { key: "WITHDRAWN", label: "Withdrawn" },
};

const ACTION_LABEL: Record<string, string> = {
  APPLIED: "Applied",
  AUTO_REJECTED: "Auto-rejected",
  SCORED: "Scored",
  NOTE_ADDED: "Note added",
};

@Injectable()
export class ProjectOwnerAmbassadorApplicantsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private messaging: MessagingService,
    private email: EmailService,
  ) {}

  // ─── helpers ──────────────────────────────────────────────────────────────

  private view(status: string, withdrawnAt?: Date | null) {
    return (
      STATUS_VIEW[withdrawnAt ? "withdrawn" : status] ?? {
        key: status.toUpperCase(),
        label: status,
      }
    );
  }

  private statusWhere(status?: string): Prisma.AmbassadorApplicationWhereInput {
    switch (status) {
      case "new":
        return { status: { in: NEW } };
      case "in_review":
        return { status: { in: IN_REVIEW } };
      case "approved":
        return { status: { in: APPROVED }, removedAt: null };
      case "waitlisted":
        return { status: "waitlisted" };
      case "rejected":
        return { status: "rejected" };
      default:
        return {};
    }
  }

  private baseWhere(
    userId: string,
    q: Partial<AmbassadorApplicantsQueryDto>,
    opts: { ignoreRegion?: boolean; ignoreStatus?: boolean } = {},
  ): Prisma.AmbassadorApplicationWhereInput {
    const and: Prisma.AmbassadorApplicationWhereInput[] = [
      {
        program: {
          ownerId: userId,
          deletedAt: null,
          ...(q.programId && { id: q.programId }),
        },
      },
      { withdrawnAt: null },
    ];
    if (!opts.ignoreStatus && q.status) and.push(this.statusWhere(q.status));
    if (!opts.ignoreRegion && q.region) and.push({ region: q.region });
    if (q.search?.trim()) {
      const s = q.search.trim();
      and.push({
        OR: [
          { city: { contains: s, mode: "insensitive" } },
          { applicant: { email: { contains: s, mode: "insensitive" } } },
          { program: { title: { contains: s, mode: "insensitive" } } },
          {
            applicant: {
              profile: {
                OR: [
                  { firstName: { contains: s, mode: "insensitive" } },
                  { lastName: { contains: s, mode: "insensitive" } },
                  { username: { contains: s, mode: "insensitive" } },
                  { displayName: { contains: s, mode: "insensitive" } },
                ],
              },
            },
          },
        ],
      });
    }
    return { AND: and };
  }

  private include = {
    program: {
      select: {
        id: true,
        title: true,
        ownerId: true,
        enableDirectMessaging: true,
      },
    },
    applicant: {
      select: {
        id: true,
        email: true,
        profile: {
          select: {
            firstName: true,
            lastName: true,
            displayName: true,
            username: true,
            avatarKey: true,
          },
        },
      },
    },
  } satisfies Prisma.AmbassadorApplicationInclude;

  private name(a: any) {
    const p = a.applicant?.profile;
    return (
      p?.displayName ||
      `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
      p?.username ||
      null
    );
  }

  private location(a: {
    subRegion: string | null;
    region: string | null;
    city: string | null;
    country: string | null;
  }) {
    const area = a.subRegion ?? a.region;
    const place = [a.city, a.country].filter(Boolean).join(", ");
    return [area, place].filter(Boolean).join(" · ") || null;
  }

  private reach(a: any) {
    return {
      twitter: a.twitterFollowers,
      discord: a.discordMembers,
      telegram: a.telegramMembers,
      youtube: a.youtubeSubscribers,
    };
  }

  private card(a: any) {
    const v = this.view(a.status, a.withdrawnAt);
    return {
      applicationId: a.id,
      applicant: {
        id: a.applicant.id,
        name: this.name(a),
        email: a.applicant.email,
        avatarKey: a.applicant.profile?.avatarKey ?? null,
      },
      program: { id: a.program.id, title: a.program.title },
      status: v.key,
      statusLabel: v.label,
      unread: !a.viewedAt && a.status === "pending",
      score: a.score,
      region: a.region,
      location: this.location(a),
      reach: this.reach(a),
      platforms: a.platforms,
      appliedAt: a.createdAt,
    };
  }

  private async owned(id: string, userId: string) {
    const app = await this.prisma.ambassadorApplication.findFirst({
      where: { id, program: { ownerId: userId, deletedAt: null } },
      include: { ...this.include, program: true },
    });
    if (!app) throw new NotFoundException("Application not found");
    return app;
  }

  // ─── Page ─────────────────────────────────────────────────────────────────

  async overview(userId: string, q: AmbassadorApplicantsQueryDto) {
    // Stats and tabs follow the search; coverage ignores the region filter so the tiles stay stable.
    const statsBase = this.baseWhere(
      userId,
      { ...q, status: undefined },
      { ignoreStatus: true },
    );
    const [programs, byStatus, region, reachAgg, languagesRows] =
      await Promise.all([
        this.prisma.ambassadorProgram.findMany({
          where: { ownerId: userId, deletedAt: null },
          select: {
            id: true,
            title: true,
            _count: {
              select: { applications: { where: { withdrawnAt: null } } },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        this.prisma.ambassadorApplication.groupBy({
          by: ["status"],
          where: statsBase,
          _count: { _all: true },
        }),
        this.prisma.ambassadorApplication.groupBy({
          by: ["region"],
          where: this.baseWhere(userId, q, { ignoreRegion: true }),
          _count: { _all: true },
        }),
        this.prisma.ambassadorApplication.aggregate({
          where: this.baseWhere(userId, q),
          _sum: {
            twitterFollowers: true,
            discordMembers: true,
            telegramMembers: true,
            youtubeSubscribers: true,
          },
          _avg: { engagementRate: true },
        }),
        this.prisma.ambassadorApplication.findMany({
          where: this.baseWhere(userId, q),
          select: { languages: true },
          take: 5000,
        }),
      ]);

    const counts: Record<string, number> = {};
    for (const r of byStatus) counts[r.status] = r._count._all;
    const sum = (keys: string[]) =>
      keys.reduce((n, k) => n + (counts[k] ?? 0), 0);
    const total = Object.values(counts).reduce((n, v) => n + v, 0);
    const unread = await this.prisma.ambassadorApplication.count({
      where: { AND: [statsBase, { status: { in: NEW }, viewedAt: null }] },
    });

    const coverage = Object.fromEntries(REGIONS.map((r) => [r, 0])) as Record<
      string,
      number
    >;
    for (const r of region)
      if (r.region && r.region in coverage) coverage[r.region] = r._count._all;

    const languages = new Set(
      languagesRows.flatMap((l) =>
        l.languages.map((x) => x.trim().toLowerCase()),
      ),
    );
    const sums = reachAgg._sum;

    return {
      stats: {
        total,
        new: sum(NEW),
        // New applications nobody has opened yet.
        unread,
        inReview: sum(IN_REVIEW),
        approved: sum(APPROVED),
        waitlisted: counts.waitlisted ?? 0,
        rejected: counts.rejected ?? 0,
        programs: programs.filter((p) => p._count.applications > 0).length,
      },
      tabs: [
        { id: null, title: "All Programs", count: total },
        ...programs
          .filter((p) => p._count.applications > 0)
          .map((p) => ({
            id: p.id,
            title: p.title,
            count: p._count.applications,
          })),
      ],
      regionalCoverage: REGIONS.map((r) => ({ region: r, count: coverage[r] })),
      combinedReach: {
        twitter: sums.twitterFollowers ?? 0,
        discord: sums.discordMembers ?? 0,
        telegram: sums.telegramMembers ?? 0,
        youtube: sums.youtubeSubscribers ?? 0,
        avgEngagementRate: reachAgg._avg.engagementRate
          ? Number(reachAgg._avg.engagementRate)
          : null,
        languages: languages.size,
      },
    };
  }

  async list(userId: string, q: AmbassadorApplicantsQueryDto) {
    const { sort = "applied", page = 1, limit = 12 } = q;
    const where = this.baseWhere(userId, q);
    const orderBy: Prisma.AmbassadorApplicationOrderByWithRelationInput[] =
      sort === "score"
        ? [{ score: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]
        : sort === "name"
          ? [{ applicant: { profile: { firstName: "asc" } } }]
          : sort === "reach"
            ? [{ twitterFollowers: "desc" }, { createdAt: "desc" }]
            : [{ createdAt: "desc" }];
    const [items, total] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where,
        include: this.include,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.ambassadorApplication.count({ where }),
    ]);
    return {
      data: items.map((a) => this.card(a)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── Drawer ───────────────────────────────────────────────────────────────

  async detail(id: string, userId: string, markRead = true) {
    const a = await this.owned(id, userId);
    if (markRead && !a.viewedAt) {
      await this.prisma.ambassadorApplication.update({
        where: { id },
        data: { viewedAt: new Date() },
      });
      a.viewedAt = new Date();
    }
    const v = this.view(a.status, a.withdrawnAt);
    const reach = this.reach(a);
    const max = Math.max(...Object.values(reach), 1);
    const platformLabels: Record<string, string> = {
      twitter: "Twitter / X",
      discord: "Discord",
      telegram: "Telegram",
      youtube: "YouTube",
    };
    const stepper = [
      { key: "NEW", label: "New" },
      { key: "IN_REVIEW", label: "In Review" },
      { key: "APPROVED", label: "Approve" },
      { key: "REJECTED", label: "Rejected" },
      { key: "WAITLISTED", label: "Waitlisted" },
    ].map((s) => ({ ...s, current: s.key === v.key }));

    return {
      ...this.card(a),
      header: {
        programTitle: a.program.title,
        location: this.location(a),
        status: v.key,
        statusLabel: v.label,
        reach: this.reach(a),
      },
      overview: {
        about: a.about,
        languages: a.languages,
        platforms: a.platforms,
        score: a.score,
        scoreSource: a.scoreSource,
        scoreBreakdown: a.scoreBreakdown,
        stepper,
        applicationAnswers: a.formResponses,
      },
      reachAndPlatform: {
        platforms: Object.entries(reach).map(([k, value]) => ({
          platform: k,
          label: platformLabels[k],
          value,
          // Bar width relative to the applicant's biggest platform.
          percent: Math.round((value / max) * 100),
        })),
        languages: a.languages,
        engagementRate: a.engagementRate ? Number(a.engagementRate) : null,
        selfReported: true,
      },
      canMessage: a.program.enableDirectMessaging,
    };
  }

  async history(id: string, userId: string) {
    await this.owned(id, userId);
    const rows = await this.prisma.ambassadorApplicationActivity.findMany({
      where: { applicationId: id },
      orderBy: { createdAt: "asc" },
      include: {
        actor: {
          select: {
            profile: { select: { displayName: true, firstName: true } },
          },
        },
      },
    });
    return rows.map((r) => {
      const to = r.toStatus ? this.view(r.toStatus) : null;
      return {
        id: r.id,
        action: r.action,
        label:
          r.action === "STATUS_CHANGE"
            ? (to?.label ?? "Status updated")
            : (ACTION_LABEL[r.action] ?? r.action),
        fromStatus: r.fromStatus,
        toStatus: r.toStatus,
        note: r.note,
        actor: r.actor
          ? (r.actor.profile?.displayName ??
            r.actor.profile?.firstName ??
            "Unknown")
          : "System",
        createdAt: r.createdAt,
      };
    });
  }

  async notes(id: string, userId: string) {
    await this.owned(id, userId);
    const rows = await this.prisma.ambassadorApplicationNote.findMany({
      where: { applicationId: id },
      orderBy: { createdAt: "desc" },
      include: {
        author: {
          select: {
            profile: { select: { displayName: true, firstName: true } },
          },
        },
      },
    });
    return rows.map((n) => ({
      id: n.id,
      body: n.body,
      author:
        n.author.profile?.displayName ??
        n.author.profile?.firstName ??
        "Unknown",
      createdAt: n.createdAt,
    }));
  }

  async addNote(id: string, userId: string, body: string) {
    await this.owned(id, userId);
    const note = await this.prisma.ambassadorApplicationNote.create({
      data: { applicationId: id, authorId: userId, body },
    });
    await this.prisma.ambassadorApplicationActivity.create({
      data: { applicationId: id, actorId: userId, action: "NOTE_ADDED" },
    });
    return { id: note.id, body: note.body, createdAt: note.createdAt };
  }

  // ─── Status ───────────────────────────────────────────────────────────────

  async setStatus(
    id: string,
    userId: string,
    status: "pending" | "review" | "accepted" | "waitlisted" | "rejected",
    note?: string,
  ) {
    const app = await this.owned(id, userId);
    if (app.withdrawnAt)
      throw new BadRequestException("This application was withdrawn");
    if (app.status === status) return this.detail(id, userId);

    const accepting = status === "accepted";
    if (accepting && app.program.maxParticipants) {
      const taken = await this.prisma.ambassadorApplication.count({
        where: {
          programId: app.programId,
          id: { not: id },
          status: { in: APPROVED },
          removedAt: null,
          withdrawnAt: null,
        },
      });
      if (taken >= app.program.maxParticipants) {
        throw new ConflictException(
          "All ambassador slots are filled. Waitlist this applicant instead.",
        );
      }
    }

    await this.prisma.$transaction([
      this.prisma.ambassadorApplication.update({
        where: { id },
        data: {
          status,
          viewedAt: app.viewedAt ?? new Date(),
          acceptedAt: accepting ? (app.acceptedAt ?? new Date()) : null,
          removedAt: accepting ? null : app.removedAt,
        },
      }),
      this.prisma.ambassadorApplicationActivity.create({
        data: {
          applicationId: id,
          actorId: userId,
          action: "STATUS_CHANGE",
          fromStatus: app.status,
          toStatus: status,
          note,
        },
      }),
    ]);

    const type =
      status === "accepted"
        ? "APPLICATION_APPROVED"
        : status === "rejected"
          ? "APPLICATION_REJECTED"
          : status === "waitlisted"
            ? "APPLICATION_WAITLISTED"
            : null;
    if (type) {
      this.notifications
        .notify(
          app.applicantId,
          type,
          status === "accepted"
            ? `Your application to "${app.program.title}" was approved`
            : status === "waitlisted"
              ? `You're on the waitlist for "${app.program.title}"`
              : `Your application to "${app.program.title}" was not selected`,
          undefined,
          { programId: app.programId, applicationId: id },
        )
        .catch(() => {});
    }
    return this.detail(id, userId);
  }

  /** Marks applications as read (clears the unread dot) without opening them. */
  async markRead(userId: string, ids: string[]) {
    const { count } = await this.prisma.ambassadorApplication.updateMany({
      where: {
        id: { in: ids },
        viewedAt: null,
        program: { ownerId: userId, deletedAt: null },
      },
      data: { viewedAt: new Date() },
    });
    return { updated: count };
  }

  // ─── Message, email, export ───────────────────────────────────────────────

  async message(userId: string, applicationIds: string[], message: string) {
    const apps = await this.prisma.ambassadorApplication.findMany({
      where: {
        id: { in: applicationIds },
        program: { ownerId: userId, deletedAt: null },
        withdrawnAt: null,
      },
      include: {
        program: { select: { enableDirectMessaging: true, ownerId: true } },
      },
    });
    if (!apps.length) throw new BadRequestException("No recipients found");

    let sent = 0;
    const skipped: { applicationId: string; reason: string }[] = [];
    for (const a of apps) {
      if (!a.program.enableDirectMessaging) {
        skipped.push({ applicationId: a.id, reason: "MESSAGING_DISABLED" });
        continue;
      }
      let conversationId = a.conversationId;
      if (!conversationId) {
        const conv = await this.prisma.conversation.create({
          data: {
            participants: {
              createMany: {
                data: [
                  { userId: a.program.ownerId },
                  { userId: a.applicantId },
                ],
              },
            },
          },
        });
        conversationId = conv.id;
        await this.prisma.ambassadorApplication.update({
          where: { id: a.id },
          data: { conversationId },
        });
      }
      await this.messaging.sendMessage(conversationId, userId, message);
      sent++;
    }
    return { sent, skipped };
  }

  async emailAll(userId: string, dto: EmailAmbassadorApplicantsDto) {
    const where: Prisma.AmbassadorApplicationWhereInput = dto.applicationIds
      ?.length
      ? {
          id: { in: dto.applicationIds },
          program: { ownerId: userId, deletedAt: null },
          withdrawnAt: null,
        }
      : this.baseWhere(userId, {
          programId: dto.programId,
          status: dto.status,
        });
    const apps = await this.prisma.ambassadorApplication.findMany({
      where,
      include: this.include,
      take: 500,
    });
    if (!apps.length) throw new BadRequestException("No recipients found");
    const seen = new Set<string>();
    let queued = 0;
    for (const a of apps) {
      const to = a.applicant.email;
      if (!to || seen.has(to)) continue;
      seen.add(to);
      await this.email
        .sendNotificationEmail(
          to,
          this.name(a) ?? "there",
          dto.subject,
          dto.message,
        )
        .catch(() => {});
      queued++;
    }
    return { queued };
  }

  async exportCsv(userId: string, q: AmbassadorApplicantsQueryDto) {
    const items = await this.prisma.ambassadorApplication.findMany({
      where: this.baseWhere(userId, q),
      include: this.include,
      orderBy: { createdAt: "desc" },
      take: 20000,
    });
    const header = [
      "Name",
      "Email",
      "Program",
      "Status",
      "Score",
      "Region",
      "Location",
      "Twitter",
      "Discord",
      "Telegram",
      "YouTube",
      "Engagement %",
      "Languages",
      "Applied",
    ];
    const rows = items.map((a) => [
      this.name(a) ?? "",
      a.applicant.email,
      a.program.title,
      this.view(a.status, a.withdrawnAt).label,
      a.score != null ? String(a.score) : "",
      a.region ?? "",
      this.location(a) ?? "",
      String(a.twitterFollowers),
      String(a.discordMembers),
      String(a.telegramMembers),
      String(a.youtubeSubscribers),
      a.engagementRate != null ? String(a.engagementRate) : "",
      a.languages.join("; "),
      a.createdAt.toISOString(),
    ]);
    return [header, ...rows]
      .map((r) => r.map((c) => this.csvCell(c)).join(","))
      .join("\n");
  }

  /** Quotes cells and neutralises spreadsheet formula injection. */
  private csvCell(value: string): string {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }
}
