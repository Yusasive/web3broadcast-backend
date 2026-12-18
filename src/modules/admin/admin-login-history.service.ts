import { createHash, randomBytes } from "crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AccountStatus, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { NotificationsService } from "../notifications/notifications.service";
import { escapeCsvCell } from "../../common/utils/csv.util";
import { IpBlocklistService } from "../../common/security/ip-blocklist.service";
import {
  revokeAllSessions,
  revokeSessionTokens,
} from "../../common/auth/session-revocation";
import {
  AdminLoginHistoryQueryDto,
  BlockIpDto,
  FlagSessionDto,
  IpBlockDuration,
  IpBlockScope,
  LoginHistoryRange,
  LoginHistorySort,
  LoginHistoryStatus,
  ResetAdmin2faDto,
  RevokeAllSessionsDto,
  TerminateSessionDto,
} from "./dto/admin-login-history.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";

const USER_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      role: true,
      totpEnabled: true,
      emailOtpEnabled: true,
      preferredMfaMethod: true,
      profile: {
        select: {
          firstName: true,
          lastName: true,
          displayName: true,
          avatarKey: true,
          avatarColor: true,
        },
      },
      adminAccessProfile: {
        select: {
          isSuperAdmin: true,
          roleTemplate: true,
        },
      },
    },
  },
} satisfies Prisma.AdminLoginEventInclude;

type RawLoginEvent = Prisma.AdminLoginEventGetPayload<{
  include: typeof USER_INCLUDE;
}>;

export interface EnrichedLoginSession {
  id: string;
  sessionId: string | null;
  sessionCode: string;
  sessionTokenId: string;
  status: string;
  admin: {
    id: string;
    name: string;
    email: string;
    initials: string;
    roleLabel: string;
    avatarKey: string | null;
    avatarColor: string | null;
  };
  ipAddress: string | null;
  country: string | null;
  countryCode: string | null;
  city: string | null;
  location: string;
  browser: string;
  os: string;
  deviceName: string;
  deviceType: string;
  browserAndOs: string;
  isNewLocation: boolean;
  isSuspicious: boolean;
  mfaMethod: string | null;
  mfaVerified: boolean;
  riskScore: number;
  riskLevel: "Low Risk" | "Medium Risk" | "High Risk";
  loginAt: string;
  logoutAt: string | null;
  isOngoing: boolean;
  durationSeconds: number;
  durationFormatted: string;
  endedReason: string | null;
  endedNote: string | null;
  flagged: boolean;
  flagReason: string | null;
  flagNote: string | null;
  flaggedAt: string | null;
  dateGroupKey: string;
}

@Injectable()
export class AdminLoginHistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly emailService: EmailService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly ipBlocklist: IpBlocklistService,
  ) {}

  async getSummary() {
    await this.syncLiveAdminSessions();

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const [
      activeSessions,
      totalActiveAdmins,
      suspiciousAttempts,
      last30dEvents,
      prior30dEvents,
    ] = await Promise.all([
      this.prisma.adminLoginEvent.count({
        where: { status: LoginHistoryStatus.ACTIVE },
      }),
      this.prisma.user.count({
        where: {
          role: Role.ADMIN,
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          id: { not: SYSTEM_USER_ID },
        },
      }),
      this.prisma.adminLoginEvent.count({
        where: {
          OR: [
            { isSuspicious: true },
            { flagged: true },
            { status: LoginHistoryStatus.SUSPICIOUS },
          ],
        },
      }),
      this.prisma.adminLoginEvent.findMany({
        where: { loginAt: { gte: thirtyDaysAgo } },
        select: {
          countryCode: true,
          country: true,
          loginAt: true,
          logoutAt: true,
          status: true,
        },
      }),
      this.prisma.adminLoginEvent.findMany({
        where: { loginAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo } },
        select: {
          loginAt: true,
          logoutAt: true,
          status: true,
        },
      }),
    ]);

    const countrySet = new Set<string>();
    for (const ev of last30dEvents) {
      if (ev.countryCode) countrySet.add(ev.countryCode.toUpperCase());
      else if (ev.country) countrySet.add(ev.country.slice(0, 2).toUpperCase());
    }

    const logins30d = last30dEvents.length;
    const prior30dCount = prior30dEvents.length;
    const loginsChangePct =
      prior30dCount === 0
        ? logins30d > 0
          ? 100
          : 0
        : Math.round(((logins30d - prior30dCount) / prior30dCount) * 100);

    const avgSessionSeconds = this.computeAvgDurationSeconds(
      last30dEvents,
      now,
    );
    const priorAvgSeconds = this.computeAvgDurationSeconds(prior30dEvents, now);
    const avgDeltaMinutes = Math.round(
      (avgSessionSeconds - priorAvgSeconds) / 60,
    );

    return {
      activeSessions,
      totalActiveAdmins,
      allAdminsOnline:
        totalActiveAdmins > 0 && activeSessions >= totalActiveAdmins,
      suspiciousAttempts,
      countriesCount: countrySet.size,
      countryCodes: Array.from(countrySet).slice(0, 8),
      logins30d,
      loginsChangePctVsPriorMonth: loginsChangePct,
      avgSessionDurationSeconds: avgSessionSeconds,
      avgSessionDurationFormatted: this.formatDuration(avgSessionSeconds),
      avgSessionDeltaMinutes: avgDeltaMinutes,
    };
  }

  async getLoginHistory(query: Partial<AdminLoginHistoryQueryDto>) {
    await this.syncLiveAdminSessions();

    const range = query.range ?? LoginHistoryRange.LAST_7D;
    const statusFilter = query.status ?? LoginHistoryStatus.ALL;
    const sortBy = query.sortBy ?? LoginHistorySort.NEWEST;
    const rangeStart = this.getRangeStart(range);

    const where: Prisma.AdminLoginEventWhereInput = {};
    if (rangeStart) {
      where.loginAt = { gte: rangeStart };
    }

    const [allInRange, summary, admins] = await Promise.all([
      this.prisma.adminLoginEvent.findMany({
        where,
        orderBy: { loginAt: "desc" },
        take: 1000,
        include: USER_INCLUDE,
      }),
      this.getSummary(),
      this.prisma.user.findMany({
        where: {
          role: Role.ADMIN,
          deletedAt: null,
          id: { not: SYSTEM_USER_ID },
        },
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
          adminAccessProfile: {
            select: { isSuperAdmin: true, roleTemplate: true },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const enrichedAll = allInRange.map((ev) => this.enrichEvent(ev));

    const countByAdmin = new Map<string, number>();
    for (const ev of enrichedAll) {
      countByAdmin.set(ev.admin.id, (countByAdmin.get(ev.admin.id) ?? 0) + 1);
    }

    const adminScoped =
      query.adminId && query.adminId !== "all"
        ? enrichedAll.filter((e) => e.admin.id === query.adminId)
        : enrichedAll;

    const searchLower = query.search?.trim().toLowerCase() ?? "";
    const searched = searchLower
      ? adminScoped.filter(
          (e) =>
            e.sessionCode.toLowerCase().includes(searchLower) ||
            e.sessionTokenId.toLowerCase().includes(searchLower) ||
            e.admin.name.toLowerCase().includes(searchLower) ||
            e.admin.email.toLowerCase().includes(searchLower) ||
            (e.ipAddress ?? "").toLowerCase().includes(searchLower) ||
            e.location.toLowerCase().includes(searchLower) ||
            e.browserAndOs.toLowerCase().includes(searchLower) ||
            e.deviceName.toLowerCase().includes(searchLower),
        )
      : adminScoped;

    const statusCounts: Record<string, number> = {
      ALL: searched.length,
      ACTIVE: 0,
      ENDED: 0,
      FAILED: 0,
      SUSPICIOUS: 0,
      FORCE_ENDED: 0,
    };
    for (const item of searched) {
      statusCounts[item.status] = (statusCounts[item.status] ?? 0) + 1;
      if (
        item.status !== LoginHistoryStatus.SUSPICIOUS &&
        (item.isSuspicious || item.flagged)
      ) {
        statusCounts.SUSPICIOUS += 1;
      }
    }

    const filtered = searched.filter((item) => {
      if (statusFilter === LoginHistoryStatus.ALL) return true;
      if (statusFilter === LoginHistoryStatus.SUSPICIOUS) {
        return (
          item.status === LoginHistoryStatus.SUSPICIOUS ||
          item.isSuspicious ||
          item.flagged
        );
      }
      return item.status === statusFilter;
    });

    filtered.sort((a, b) => {
      if (sortBy === LoginHistorySort.OLDEST) {
        return new Date(a.loginAt).getTime() - new Date(b.loginAt).getTime();
      }
      if (sortBy === LoginHistorySort.HIGHEST_RISK) {
        return b.riskScore - a.riskScore;
      }
      if (sortBy === LoginHistorySort.LONGEST_DURATION) {
        return b.durationSeconds - a.durationSeconds;
      }
      return new Date(b.loginAt).getTime() - new Date(a.loginAt).getTime();
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const paged = filtered.slice((page - 1) * limit, page * limit);

    return {
      summary,
      statusCounts,
      adminPills: admins.map((a) => {
        const name = this.formatProfileName(a.profile, a.email);
        return {
          id: a.id,
          name,
          initials: this.getInitials(name),
          avatarColor: a.profile?.avatarColor ?? null,
          sessionCount: countByAdmin.get(a.id) ?? 0,
        };
      }),
      data: paged,
      meta: {
        total,
        page,
        limit,
        totalPages,
        range,
      },
    };
  }

  async getSessionDetail(id: string) {
    await this.syncLiveAdminSessions();

    const record = await this.prisma.adminLoginEvent.findUnique({
      where: { id },
      include: USER_INCLUDE,
    });
    if (!record) {
      throw new NotFoundException("Login session not found");
    }

    const session = this.enrichEvent(record);

    const [priorEvents, auditLogs, activeIpBlock] = await Promise.all([
      this.prisma.adminLoginEvent.findMany({
        where: {
          userId: record.userId,
          id: { not: record.id },
          loginAt: { lt: record.loginAt },
        },
        select: {
          ipAddress: true,
          deviceName: true,
          city: true,
          country: true,
        },
        take: 50,
      }),
      this.prisma.auditLog.findMany({
        where: {
          actorId: record.userId,
          createdAt: {
            gte: record.loginAt,
            lte: record.logoutAt ?? new Date(),
          },
        },
        orderBy: { createdAt: "asc" },
        take: 25,
        select: {
          id: true,
          action: true,
          targetType: true,
          targetId: true,
          details: true,
          createdAt: true,
        },
      }),
      record.ipAddress
        ? this.prisma.blockedIp.findFirst({
            where: {
              ipAddress: record.ipAddress,
              unblockedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
          })
        : Promise.resolve(null),
    ]);

    const knownIp =
      Boolean(record.ipAddress) &&
      priorEvents.some((p) => p.ipAddress === record.ipAddress);
    const recognisedDevice =
      Boolean(record.deviceName) &&
      priorEvents.some((p) => p.deviceName === record.deviceName);
    const locationMatches = !record.isNewLocation;
    const loginHour = record.loginAt.getHours();
    const isStandardTime = loginHour >= 6 && loginHour < 23;

    const riskChecks = [
      {
        label: "Known IP address",
        status: knownIp || priorEvents.length === 0 ? "Trusted" : "New IP",
        passed: knownIp || priorEvents.length === 0,
      },
      {
        label: "Recognised device",
        status:
          recognisedDevice || priorEvents.length === 0
            ? "Trusted"
            : "New Device",
        passed: recognisedDevice || priorEvents.length === 0,
      },
      {
        label: "Location matches history",
        status: locationMatches
          ? (record.city ?? record.country ?? "Matched")
          : "New Location",
        passed: locationMatches,
      },
      {
        label: "Standard login time",
        status: record.loginAt.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
        }),
        passed: isStandardTime,
      },
      {
        label: "2FA verified",
        status: record.mfaVerified
          ? (record.mfaMethod ?? "TOTP")
          : "Unverified",
        passed: record.mfaVerified,
      },
    ];

    const activityTimeline = [
      {
        id: `login-${record.id}`,
        label:
          record.status === LoginHistoryStatus.FAILED
            ? "Login attempt blocked / failed"
            : `Login successful${record.mfaVerified ? ` — 2FA verified (${record.mfaMethod ?? "TOTP"})` : ""}`,
        timestamp: record.loginAt.toISOString(),
        type:
          record.status === LoginHistoryStatus.FAILED ? "danger" : "success",
      },
      ...auditLogs.map((log) => ({
        id: log.id,
        label: this.humanizeAuditAction(log.action, log.targetType),
        timestamp: log.createdAt.toISOString(),
        type: "info",
      })),
    ];

    return {
      ...session,
      isIpBlocked: Boolean(activeIpBlock),
      securityRiskAnalysis: {
        riskScore: session.riskScore,
        riskLevel: session.riskLevel,
        checks: riskChecks,
      },
      sessionActivityTimeline: activityTimeline,
    };
  }

  async terminateSession(
    id: string,
    dto: TerminateSessionDto,
    actorId: string,
  ) {
    const record = await this.prisma.adminLoginEvent.findUnique({
      where: { id },
      include: USER_INCLUDE,
    });
    if (!record) {
      throw new NotFoundException("Login session not found");
    }

    if (record.sessionId) {
      const liveSession = await this.prisma.session.findUnique({
        where: { id: record.sessionId },
        select: { id: true, jti: true },
      });
      if (liveSession) {
        await this.prisma.session.delete({ where: { id: liveSession.id } });
        await revokeSessionTokens(
          this.redis,
          [liveSession],
          "ADMIN_TERMINATED",
        );
      }
    }

    const now = new Date();
    const updated = await this.prisma.adminLoginEvent.update({
      where: { id },
      data: {
        status: LoginHistoryStatus.FORCE_ENDED,
        logoutAt: now,
        endedReason: dto.reason,
        endedById: actorId,
        endedNote: dto.internalNote ?? null,
      },
    });

    await this.safeNotify(
      record.userId,
      "ADMIN_SESSION_TERMINATED",
      "Your admin session was terminated",
      `Reason: ${dto.reason}. Please re-authenticate to continue.`,
      { sessionId: id, sessionCode: record.sessionCode },
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "login_history.session_terminated",
        targetType: "AdminLoginEvent",
        targetId: id,
        ipAddress: record.ipAddress,
        details: {
          sessionCode: record.sessionCode,
          targetAdminEmail: record.user.email,
          reason: dto.reason,
          internalNote: dto.internalNote ?? null,
        },
      },
    });

    return {
      message: `Session ${record.sessionCode} terminated`,
      id: updated.id,
      sessionCode: updated.sessionCode,
      status: updated.status,
      logoutAt: updated.logoutAt?.toISOString() ?? now.toISOString(),
    };
  }

  async revokeAllActiveSessions(dto: RevokeAllSessionsDto, actorId: string) {
    if (dto.confirmationText.trim() !== "REVOKE ALL") {
      throw new BadRequestException(
        'Confirmation text must be exactly "REVOKE ALL"',
      );
    }

    await this.syncLiveAdminSessions();

    const adminUsers = await this.prisma.user.findMany({
      where: {
        role: Role.ADMIN,
        deletedAt: null,
        id: { not: SYSTEM_USER_ID },
      },
      select: { id: true },
    });
    const adminIds = adminUsers.map((u) => u.id);

    const liveSessions = await this.prisma.session.findMany({
      where: { userId: { in: adminIds } },
      select: { id: true, jti: true, userId: true },
    });

    if (liveSessions.length > 0) {
      await this.prisma.session.deleteMany({
        where: { id: { in: liveSessions.map((s) => s.id) } },
      });
      await revokeSessionTokens(
        this.redis,
        liveSessions,
        "EMERGENCY_REVOKE_ALL",
      );
    }

    const now = new Date();
    const updated = await this.prisma.adminLoginEvent.updateMany({
      where: { status: LoginHistoryStatus.ACTIVE },
      data: {
        status: LoginHistoryStatus.FORCE_ENDED,
        logoutAt: now,
        endedReason: dto.reason,
        endedById: actorId,
      },
    });

    const affectedAdminIds = new Set(liveSessions.map((s) => s.userId));

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "login_history.revoke_all_sessions",
        targetType: "AdminSessions",
        targetId: "all-active",
        details: {
          reason: dto.reason,
          revokedSessionsCount: Math.max(liveSessions.length, updated.count),
          affectedAdminsCount: affectedAdminIds.size,
        },
      },
    });

    return {
      message: "All active admin sessions have been revoked",
      revokedSessionsCount: Math.max(liveSessions.length, updated.count),
      affectedAdminsCount: affectedAdminIds.size,
      revokedAt: now.toISOString(),
    };
  }

  async flagSession(id: string, dto: FlagSessionDto, actorId: string) {
    const record = await this.prisma.adminLoginEvent.findUnique({
      where: { id },
      include: USER_INCLUDE,
    });
    if (!record) {
      throw new NotFoundException("Login session not found");
    }

    const now = new Date();
    const updated = await this.prisma.adminLoginEvent.update({
      where: { id },
      data: {
        flagged: true,
        isSuspicious: true,
        flagReason: dto.reason,
        flagNote: dto.note ?? null,
        flaggedById: actorId,
        flaggedAt: now,
        riskScore: Math.max(record.riskScore, 75),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "login_history.session_flagged",
        targetType: "AdminLoginEvent",
        targetId: id,
        ipAddress: record.ipAddress,
        details: {
          sessionCode: record.sessionCode,
          reason: dto.reason,
          note: dto.note ?? null,
        },
      },
    });

    return {
      message: `Session ${record.sessionCode} flagged for security review`,
      id: updated.id,
      sessionCode: updated.sessionCode,
      flagged: updated.flagged,
      flagReason: updated.flagReason,
      flaggedAt: updated.flaggedAt?.toISOString() ?? now.toISOString(),
    };
  }

  async blockIp(dto: BlockIpDto, actorId: string, sessionId?: string) {
    let targetIp = dto.ipAddress?.trim() ?? "";

    if (!targetIp && sessionId) {
      const session = await this.prisma.adminLoginEvent.findUnique({
        where: { id: sessionId },
        select: { ipAddress: true },
      });
      if (!session) {
        throw new NotFoundException("Login session not found");
      }
      targetIp = session.ipAddress ?? "";
    }

    if (!targetIp) {
      throw new BadRequestException("IP address is required");
    }

    const normalizedIp =
      dto.scope === IpBlockScope.SUBNET_24
        ? this.toSubnet24(targetIp)
        : targetIp;

    const now = new Date();
    const expiresAt = this.computeBlockExpiry(dto.duration, now);

    const blocked = await this.prisma.blockedIp.create({
      data: {
        ipAddress: normalizedIp,
        scope: dto.scope,
        duration: dto.duration,
        expiresAt,
        reason: dto.reason,
        blockedById: actorId,
      },
    });

    await this.ipBlocklist.invalidateCache();

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "login_history.ip_blocked",
        targetType: "BlockedIp",
        targetId: blocked.id,
        ipAddress: normalizedIp,
        details: {
          ipAddress: normalizedIp,
          scope: dto.scope,
          duration: dto.duration,
          expiresAt: expiresAt?.toISOString() ?? null,
          reason: dto.reason,
          sourceSessionId: sessionId ?? null,
        },
      },
    });

    return {
      message: `IP ${normalizedIp} added to platform blocklist`,
      data: blocked,
    };
  }

  async getBlockedIps() {
    const now = new Date();
    const list = await this.prisma.blockedIp.findMany({
      where: {
        unblockedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return { data: list };
  }

  async unblockIp(blockId: string, actorId: string) {
    const existing = await this.prisma.blockedIp.findUnique({
      where: { id: blockId },
    });
    if (!existing) {
      throw new NotFoundException("Blocked IP record not found");
    }

    const updated = await this.prisma.blockedIp.update({
      where: { id: blockId },
      data: {
        unblockedAt: new Date(),
        unblockedById: actorId,
      },
    });

    await this.ipBlocklist.invalidateCache();

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "login_history.ip_unblocked",
        targetType: "BlockedIp",
        targetId: blockId,
        ipAddress: existing.ipAddress,
        details: { ipAddress: existing.ipAddress },
      },
    });

    return {
      message: `IP ${existing.ipAddress} removed from blocklist`,
      data: updated,
    };
  }

  async resetAdmin2faBySession(
    sessionId: string,
    dto: ResetAdmin2faDto,
    actorId: string,
  ) {
    const session = await this.prisma.adminLoginEvent.findUnique({
      where: { id: sessionId },
      select: { userId: true, sessionCode: true },
    });
    if (!session) {
      throw new NotFoundException("Login session not found");
    }
    return this.resetAdmin2fa(
      session.userId,
      dto,
      actorId,
      session.sessionCode,
    );
  }

  async resetAdmin2fa(
    adminId: string,
    dto: ResetAdmin2faDto,
    actorId: string,
    sessionCode?: string,
  ) {
    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: {
        id: true,
        email: true,
        role: true,
        profile: {
          select: { displayName: true, firstName: true, lastName: true },
        },
      },
    });
    if (!admin) {
      throw new NotFoundException("Admin user not found");
    }

    const requireGovId = dto.requireGovIdReverification ?? true;
    const setupToken = randomBytes(24).toString("hex");

    await this.prisma.user.update({
      where: { id: admin.id },
      data: {
        totpEnabled: false,
        totpSecret: null,
      },
    });

    await revokeAllSessions(this.prisma, this.redis, admin.id);

    await this.prisma.adminLoginEvent.updateMany({
      where: { userId: admin.id, status: LoginHistoryStatus.ACTIVE },
      data: {
        status: LoginHistoryStatus.FORCE_ENDED,
        logoutAt: new Date(),
        endedReason: `2FA reset: ${dto.reason}`,
        endedById: actorId,
      },
    });

    const frontendUrl =
      this.config.get<string>("FRONTEND_URL") ??
      "https://admin.web3broadcast.io";
    const setupUrl = `${frontendUrl.replace(/\/$/, "")}/auth/2fa-setup?token=${setupToken}`;
    const adminName = this.formatProfileName(admin.profile, admin.email);

    try {
      await this.emailService.sendNotificationEmail(
        admin.email,
        adminName,
        "Action Required: Your Admin 2FA Has Been Reset",
        `An administrator has reset your two-factor authentication (2FA). Your previous authenticator has been deactivated and all active sessions were signed out. Reason: ${dto.reason}.${requireGovId ? " Government ID re-verification is required before completing setup." : ""}`,
        setupUrl,
      );
    } catch {
      // Do not fail 2FA reset if email transport is unavailable
    }

    await this.safeNotify(
      admin.id,
      "ADMIN_2FA_RESET",
      "Your 2FA authenticator has been reset",
      `Reason: ${dto.reason}. Check your email for a new setup link.`,
      {
        requireGovIdReverification: requireGovId,
        sessionCode: sessionCode ?? null,
      },
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "login_history.2fa_reset",
        targetType: "User",
        targetId: admin.id,
        details: {
          targetAdminEmail: admin.email,
          reason: dto.reason,
          requireGovIdReverification: requireGovId,
          sessionCode: sessionCode ?? null,
        },
      },
    });

    return {
      message: `2FA reset sent to ${admin.email}`,
      adminId: admin.id,
      email: admin.email,
      requireGovIdReverification: requireGovId,
      sessionsRevoked: true,
    };
  }

  async exportSingleSessionJson(id: string, actorId: string) {
    const detail = await this.getSessionDetail(id);
    const exportedAt = new Date().toISOString();
    const payload = { exportedAt, session: detail };
    const serialized = JSON.stringify(payload, null, 2);
    const integrityHash = createHash("sha256").update(serialized).digest("hex");

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "login_history.session_exported",
        targetType: "AdminLoginEvent",
        targetId: id,
        details: { sessionCode: detail.sessionCode, integrityHash },
      },
    });

    return {
      filename: `${detail.sessionCode.toLowerCase()}.json`,
      contentType: "application/json; charset=utf-8",
      integrityHash,
      body: JSON.stringify(
        { ...payload, hashAlgorithm: "SHA-256", integrityHash },
        null,
        2,
      ),
    };
  }

  async exportLoginHistoryCsv(
    query: Partial<AdminLoginHistoryQueryDto>,
    actorId: string,
  ) {
    const result = await this.getLoginHistory({
      ...query,
      page: 1,
      limit: 5000,
    });
    const headers = [
      "Session Code",
      "Admin",
      "Email",
      "Status",
      "Login Time",
      "Logout Time",
      "Duration",
      "IP Address",
      "Location",
      "Device",
      "Browser & OS",
      "Risk Score",
      "Flagged",
    ];
    const rows = result.data.map((s) =>
      [
        s.sessionCode,
        s.admin.name,
        s.admin.email,
        s.status,
        s.loginAt,
        s.logoutAt ?? "Active",
        s.durationFormatted,
        s.ipAddress ?? "",
        s.location,
        s.deviceName,
        s.browserAndOs,
        s.riskScore,
        s.flagged ? "Yes" : "No",
      ]
        .map((v) => this.escapeCsv(String(v)))
        .join(","),
    );
    const csvContent = [headers.join(","), ...rows].join("\n");
    const integrityHash = createHash("sha256").update(csvContent).digest("hex");
    const body = `${csvContent}\n# SHA-256: ${integrityHash}\n`;

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "login_history.exported",
        targetType: "AdminLoginEvent",
        targetId: "export-csv",
        details: { count: result.data.length, integrityHash },
      },
    });

    return {
      filename: `admin-login-history-${new Date().toISOString().slice(0, 10)}.csv`,
      contentType: "text/csv; charset=utf-8",
      integrityHash,
      body,
    };
  }

  private async syncLiveAdminSessions() {
    const now = new Date();
    const liveAdminSessions = await this.prisma.session.findMany({
      where: {
        expiresAt: { gt: now },
        user: {
          role: Role.ADMIN,
          deletedAt: null,
          id: { not: SYSTEM_USER_ID },
        },
      },
      include: {
        user: {
          select: {
            id: true,
            totpEnabled: true,
            emailOtpEnabled: true,
            preferredMfaMethod: true,
          },
        },
      },
    });

    const liveSessionIds = new Set(liveAdminSessions.map((s) => s.id));

    const existingEvents = await this.prisma.adminLoginEvent.findMany({
      where: {
        OR: [
          { sessionId: { in: Array.from(liveSessionIds) } },
          { status: LoginHistoryStatus.ACTIVE },
        ],
      },
      select: { id: true, sessionId: true, status: true },
    });

    const existingBySessionId = new Set(
      existingEvents
        .map((e) => e.sessionId)
        .filter((s): s is string => Boolean(s)),
    );

    const staleActiveIds = existingEvents
      .filter(
        (e) =>
          e.status === LoginHistoryStatus.ACTIVE &&
          e.sessionId &&
          !liveSessionIds.has(e.sessionId),
      )
      .map((e) => e.id);

    if (staleActiveIds.length > 0) {
      await this.prisma.adminLoginEvent.updateMany({
        where: { id: { in: staleActiveIds } },
        data: { status: LoginHistoryStatus.ENDED, logoutAt: now },
      });
    }

    for (const session of liveAdminSessions) {
      if (existingBySessionId.has(session.id)) continue;
      const parsed = this.parseUserAgent(session.userAgent);
      const mfaMethod = session.user.totpEnabled
        ? "TOTP"
        : session.user.emailOtpEnabled
          ? "EMAIL_OTP"
          : (session.user.preferredMfaMethod ?? null);

      await this.prisma.adminLoginEvent
        .create({
          data: {
            userId: session.userId,
            sessionId: session.id,
            sessionCode: `SES-${this.shortNumericHash(session.id)}`,
            status: LoginHistoryStatus.ACTIVE,
            ipAddress: session.ipAddress,
            country: session.country,
            countryCode: session.country
              ? session.country.slice(0, 2).toUpperCase()
              : null,
            city: session.city,
            userAgent: session.userAgent,
            browser: parsed.browser,
            os: parsed.os,
            deviceName: parsed.deviceName,
            deviceType: parsed.deviceType,
            mfaMethod,
            mfaVerified: Boolean(mfaMethod),
            riskScore: 12,
            loginAt: session.createdAt,
          },
        })
        .catch(() => undefined);
    }
  }

  private enrichEvent(ev: RawLoginEvent): EnrichedLoginSession {
    const adminName = this.formatProfileName(ev.user.profile, ev.user.email);
    const isOngoing = ev.status === LoginHistoryStatus.ACTIVE && !ev.logoutAt;
    const endTime = ev.logoutAt ?? new Date();
    const durationSeconds = Math.max(
      0,
      Math.floor((endTime.getTime() - ev.loginAt.getTime()) / 1000),
    );

    const locationParts = [ev.city, ev.country].filter(Boolean);
    const location =
      locationParts.length > 0 ? locationParts.join(", ") : "Unknown location";

    const browser = ev.browser ?? "Unknown Browser";
    const os = ev.os ?? "Unknown OS";

    const riskLevel: "Low Risk" | "Medium Risk" | "High Risk" =
      ev.riskScore >= 70
        ? "High Risk"
        : ev.riskScore >= 40
          ? "Medium Risk"
          : "Low Risk";

    const roleLabel = ev.user.adminAccessProfile?.isSuperAdmin
      ? "Super Administrator"
      : this.humanizeRoleTemplate(ev.user.adminAccessProfile?.roleTemplate);

    return {
      id: ev.id,
      sessionId: ev.sessionId,
      sessionCode: ev.sessionCode,
      sessionTokenId: `sess_${createHash("sha256").update(ev.id).digest("hex").slice(0, 6)}`,
      status: ev.status,
      admin: {
        id: ev.user.id,
        name: adminName,
        email: ev.user.email,
        initials: this.getInitials(adminName),
        roleLabel,
        avatarKey: ev.user.profile?.avatarKey ?? null,
        avatarColor: ev.user.profile?.avatarColor ?? null,
      },
      ipAddress: ev.ipAddress,
      country: ev.country,
      countryCode: ev.countryCode,
      city: ev.city,
      location,
      browser,
      os,
      deviceName: ev.deviceName ?? "Desktop Computer",
      deviceType: ev.deviceType,
      browserAndOs: `${browser} · ${os}`,
      isNewLocation: ev.isNewLocation,
      isSuspicious: ev.isSuspicious,
      mfaMethod: ev.mfaMethod,
      mfaVerified: ev.mfaVerified,
      riskScore: ev.riskScore,
      riskLevel,
      loginAt: ev.loginAt.toISOString(),
      logoutAt: ev.logoutAt?.toISOString() ?? null,
      isOngoing,
      durationSeconds,
      durationFormatted: isOngoing
        ? `${this.formatDuration(durationSeconds)} (ongoing)`
        : this.formatDuration(durationSeconds),
      endedReason: ev.endedReason,
      endedNote: ev.endedNote,
      flagged: ev.flagged,
      flagReason: ev.flagReason,
      flagNote: ev.flagNote,
      flaggedAt: ev.flaggedAt?.toISOString() ?? null,
      dateGroupKey: this.formatDateGroupKey(ev.loginAt),
    };
  }

  private parseUserAgent(ua: string | null) {
    if (!ua) {
      return {
        browser: "Unknown Browser",
        os: "Unknown OS",
        deviceName: "Unknown Device",
        deviceType: "UNKNOWN",
      };
    }

    let browser = "Unknown Browser";
    if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
    else if (/Chrome\/([\d.]+)/i.test(ua))
      browser = `Chrome ${ua.match(/Chrome\/([\d.]+)/i)?.[1] ?? ""}`.trim();
    else if (/Firefox\/([\d.]+)/i.test(ua))
      browser = `Firefox ${ua.match(/Firefox\/([\d.]+)/i)?.[1] ?? ""}`.trim();
    else if (/Safari\/([\d.]+)/i.test(ua)) browser = "Safari";

    let os = "Unknown OS";
    let deviceName = "Desktop Workstation";
    let deviceType = "DESKTOP";

    if (/iPhone/i.test(ua)) {
      os = "iOS";
      deviceName = "iPhone";
      deviceType = "MOBILE";
    } else if (/iPad/i.test(ua)) {
      os = "iPadOS";
      deviceName = "iPad";
      deviceType = "TABLET";
    } else if (/Android/i.test(ua)) {
      os = "Android";
      deviceName = "Android Device";
      deviceType = "MOBILE";
    } else if (/Mac OS X|Macintosh/i.test(ua)) {
      os = "macOS";
      deviceName = "MacBook";
      deviceType = "DESKTOP";
    } else if (/Windows/i.test(ua)) {
      os = "Windows";
      deviceName = "Windows PC";
      deviceType = "DESKTOP";
    } else if (/Linux/i.test(ua)) {
      os = "Linux";
      deviceName = "Linux Workstation";
      deviceType = "DESKTOP";
    }

    return { browser, os, deviceName, deviceType };
  }

  private computeAvgDurationSeconds(
    events: Array<{ loginAt: Date; logoutAt: Date | null; status: string }>,
    now: Date,
  ): number {
    const valid = events.filter((e) => e.status !== LoginHistoryStatus.FAILED);
    if (valid.length === 0) return 0;
    const totalSec = valid.reduce((sum, e) => {
      const end = e.logoutAt ?? now;
      return (
        sum +
        Math.max(0, Math.floor((end.getTime() - e.loginAt.getTime()) / 1000))
      );
    }, 0);
    return Math.round(totalSec / valid.length);
  }

  private computeBlockExpiry(
    duration: IpBlockDuration,
    now: Date,
  ): Date | null {
    if (duration === IpBlockDuration.PERMANENT) return null;
    if (duration === IpBlockDuration.DAYS_30) {
      return new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    }
    if (duration === IpBlockDuration.DAYS_7) {
      return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    }
    return new Date(now.getTime() + 24 * 60 * 60 * 1000);
  }

  private toSubnet24(ip: string): string {
    const parts = ip.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
    }
    return ip;
  }

  private getRangeStart(range: LoginHistoryRange): Date | null {
    const now = new Date();
    if (range === LoginHistoryRange.TODAY) {
      const start = new Date(now);
      start.setUTCHours(0, 0, 0, 0);
      return start;
    }
    if (range === LoginHistoryRange.LAST_7D) {
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    }
    if (range === LoginHistoryRange.LAST_30D) {
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }
    return null;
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

  private humanizeRoleTemplate(template?: string | null): string {
    if (!template) return "Admin";
    return template
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  private humanizeAuditAction(
    action: string,
    targetType: string | null,
  ): string {
    const label = action
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return targetType ? `${label} (${targetType})` : label;
  }

  private formatDateGroupKey(date: Date): string {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);
    const dateStr = date.toISOString().slice(0, 10);

    const formatted = date.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    if (dateStr === todayStr) return `Today — ${formatted}`;
    if (dateStr === yesterdayStr) return `Yesterday — ${formatted}`;
    return formatted;
  }

  private formatDuration(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    const totalMins = Math.floor(seconds / 60);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (hrs === 0) return `${mins} min`;
    return `${hrs}h ${mins}m`;
  }

  private getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "AD";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  private shortNumericHash(input: string): string {
    const hex = createHash("sha256").update(input).digest("hex").slice(0, 8);
    const num = (parseInt(hex, 16) % 9000) + 1000;
    return String(num);
  }

  private escapeCsv(value: string): string {
    return escapeCsvCell(value);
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
      // Do not fail session operations if notification delivery errors
    }
  }
}
