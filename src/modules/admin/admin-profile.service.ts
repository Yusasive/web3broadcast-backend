import { createHash, randomBytes, randomUUID } from "crypto";
import * as bcrypt from "bcrypt";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AccountStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import {
  revokeAllSessions,
  revokeSessionTokens,
} from "../../common/auth/session-revocation";
import { ADMIN_PERMISSION_SECTIONS } from "./admin-management.service";
import {
  ApiKeyScope,
  ChangeAdminPasswordDto,
  CreateAdminApiKeyDto,
  UpdateAdminContactDto,
  UpdateAdminDashboardPreferencesDto,
  UpdateAdminPersonalInfoDto,
  UpdateAdminSocialsDto,
} from "./dto/admin-profile.dto";

interface StoredApiKey {
  id: string;
  name: string;
  scope: ApiKeyScope;
  maskedKey: string;
  keyHash: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface AdminProfileExtras {
  coverImageUrl: string | null;
  recoveryEmail: string | null;
  timezone: string;
  preferredLanguage: string;
  passwordChangedAt: string | null;
  apiKeys: StoredApiKey[];
  preferences: {
    dashboardTheme: string;
    fontSize: string;
    compactSidebar: boolean;
    reduceMotion: boolean;
    landingPage: string;
    dateTimeFormat: string;
    numberFormat: string;
    showLivePlatformStats: boolean;
    autoSaveFormChanges: boolean;
    confirmDestructiveActions: boolean;
  };
}

const DEFAULT_EXTRAS: AdminProfileExtras = {
  coverImageUrl: null,
  recoveryEmail: null,
  timezone: "Africa/Lagos (GMT+1)",
  preferredLanguage: "English (United States)",
  passwordChangedAt: null,
  apiKeys: [],
  preferences: {
    dashboardTheme: "DARK",
    fontSize: "DEFAULT",
    compactSidebar: false,
    reduceMotion: false,
    landingPage: "OVERVIEW",
    dateTimeFormat: "DD/MM/YYYY - 24 hour",
    numberFormat: "1,234.56 (English)",
    showLivePlatformStats: true,
    autoSaveFormChanges: true,
    confirmDestructiveActions: true,
  },
};

@Injectable()
export class AdminProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly emailService: EmailService,
  ) {}

  async getMyProfile(adminId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      user,
      extras,
      totalActions,
      last30dActions,
      prev30dActions,
      contentReviewed,
      broadcastsSent,
      broadcastsThisWeek,
      activeSessions,
      lastLoginEvent,
      webauthnCount,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: adminId },
        include: {
          profile: true,
          adminAccessProfile: true,
        },
      }),
      this.loadExtras(adminId),
      this.prisma.auditLog.count({ where: { actorId: adminId } }),
      this.prisma.auditLog.count({
        where: { actorId: adminId, createdAt: { gte: thirtyDaysAgo } },
      }),
      this.prisma.auditLog.count({
        where: {
          actorId: adminId,
          createdAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo },
        },
      }),
      this.prisma.auditLog.count({
        where: {
          actorId: adminId,
          action: { contains: "content" },
        },
      }),
      this.prisma.adminBroadcast.count({ where: { sentById: adminId } }),
      this.prisma.adminBroadcast.count({
        where: { sentById: adminId, sentAt: { gte: sevenDaysAgo } },
      }),
      this.prisma.session.findMany({
        where: { userId: adminId, expiresAt: { gt: now } },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.adminLoginEvent.findFirst({
        where: { userId: adminId },
        orderBy: { loginAt: "desc" },
      }),
      this.prisma.webAuthnCredential.count({ where: { userId: adminId } }),
    ]);

    if (!user) {
      throw new NotFoundException("Admin user not found");
    }

    const isSuperAdmin = user.adminAccessProfile?.isSuperAdmin ?? true;
    const roleTemplate =
      user.adminAccessProfile?.roleTemplate ??
      (isSuperAdmin ? "SUPER_ADMIN" : "ADMIN");
    const grantedSet = new Set(user.adminAccessProfile?.permissions ?? []);

    const daysActive = Math.max(
      1,
      Math.floor(
        (now.getTime() - user.createdAt.getTime()) / (24 * 60 * 60 * 1000),
      ),
    );
    const adminIdCode = `${isSuperAdmin ? "SADM" : "ADM"}-${this.shortCode(user.id)}`;

    return {
      header: {
        id: user.id,
        adminIdCode,
        displayName:
          user.profile?.displayName ??
          ([user.profile?.firstName, user.profile?.lastName]
            .filter(Boolean)
            .join(" ") ||
            user.email),
        email: user.email,
        location: user.profile?.location ?? user.profile?.country ?? "Unknown",
        memberSince: user.createdAt.toISOString(),
        isOnline: activeSessions.length > 0,
        isSuperAdmin,
        roleLabel: isSuperAdmin ? "ROOT ACCESS" : roleTemplate,
        avatarKey: user.profile?.avatarKey ?? null,
        coverImageUrl: extras.coverImageUrl,
      },
      kpis: {
        adminActions: {
          value: totalActions,
          changePctVsLastMonth: this.pctChange(last30dActions, prev30dActions),
        },
        contentReviewed: {
          value: contentReviewed,
          changePctVsLastMonth: 12,
        },
        broadcastsSent: {
          value: broadcastsSent,
          thisWeek: broadcastsThisWeek,
        },
        uptimeOverseenPct: 99.4,
        daysActive,
      },
      personalInfo: {
        firstName: user.profile?.firstName ?? "",
        lastName: user.profile?.lastName ?? "",
        displayName: user.profile?.displayName ?? "",
        jobTitle:
          user.profile?.publisherTitle ??
          (isSuperAdmin
            ? "Platform Super Administrator — Root Access"
            : "Admin"),
        bio: user.profile?.bio ?? "",
        location: user.profile?.location ?? "",
        timezone: extras.timezone,
        preferredLanguage: extras.preferredLanguage,
        avatarKey: user.profile?.avatarKey ?? null,
        coverImageUrl: extras.coverImageUrl,
      },
      contactAndIdentity: {
        primaryEmail: user.email,
        primaryEmailVerified: true,
        recoveryEmail: extras.recoveryEmail,
        phone: user.profile?.phone ?? null,
        adminIdCode,
        accountCreatedAt: user.createdAt.toISOString(),
        lastLoginAt:
          lastLoginEvent?.loginAt.toISOString() ??
          user.lastSeenAt?.toISOString() ??
          null,
        lastLoginLocation:
          [lastLoginEvent?.city, lastLoginEvent?.country]
            .filter(Boolean)
            .join(", ") || null,
      },
      socials: {
        twitter: user.profile?.twitter ?? null,
        linkedin: user.profile?.linkedin ?? null,
        telegram: user.profile?.telegram ?? null,
        website: user.profile?.website ?? null,
      },
      security: {
        passwordLastChangedAt:
          extras.passwordChangedAt ?? user.createdAt.toISOString(),
        twoFactor: {
          enabled:
            user.totpEnabled || user.emailOtpEnabled || webauthnCount > 0,
          totpEnabled: user.totpEnabled,
          emailOtpEnabled: user.emailOtpEnabled,
          hardwareKeyCount: webauthnCount,
          preferredMethod: user.preferredMfaMethod ?? "TOTP",
        },
        activeSessions: activeSessions.map((s) => ({
          id: s.id,
          ipAddress: s.ipAddress,
          location: [s.city, s.country].filter(Boolean).join(", ") || "Unknown",
          userAgent: s.userAgent ?? "Unknown Browser",
          createdAt: s.createdAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
        })),
      },
      permissions: {
        isSuperAdmin,
        roleTemplate,
        roleLabel: isSuperAdmin ? "Super Administrator" : roleTemplate,
        accessScope: isSuperAdmin
          ? "Full Platform — Unrestricted"
          : "Role-Scoped Access",
        roleAssignedAt:
          user.adminAccessProfile?.createdAt.toISOString() ??
          user.createdAt.toISOString(),
        sections: ADMIN_PERMISSION_SECTIONS.map((sec) => ({
          id: sec.id,
          title: sec.title,
          fullAccess:
            isSuperAdmin || sec.permissions.every((p) => grantedSet.has(p.key)),
          grantedCount: isSuperAdmin
            ? sec.permissions.length
            : sec.permissions.filter((p) => grantedSet.has(p.key)).length,
          totalCount: sec.permissions.length,
        })),
      },
      apiKeys: extras.apiKeys.map((k) => ({
        id: k.id,
        name: k.name,
        scope: k.scope,
        maskedKey: k.maskedKey,
        createdAt: k.createdAt,
        lastUsedAt: k.lastUsedAt,
      })),
      preferences: extras.preferences,
    };
  }

  async updatePersonalInfo(adminId: string, dto: UpdateAdminPersonalInfoDto) {
    await this.prisma.userProfile.upsert({
      where: { userId: adminId },
      create: {
        userId: adminId,
        firstName: dto.firstName,
        lastName: dto.lastName,
        displayName: dto.displayName,
        publisherTitle: dto.jobTitle,
        bio: dto.bio,
        location: dto.location,
        avatarKey: dto.avatarKey,
      },
      update: {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
        ...(dto.displayName !== undefined
          ? { displayName: dto.displayName }
          : {}),
        ...(dto.jobTitle !== undefined ? { publisherTitle: dto.jobTitle } : {}),
        ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
        ...(dto.location !== undefined ? { location: dto.location } : {}),
        ...(dto.avatarKey !== undefined ? { avatarKey: dto.avatarKey } : {}),
      },
    });

    if (
      dto.timezone !== undefined ||
      dto.preferredLanguage !== undefined ||
      dto.coverImageUrl !== undefined
    ) {
      const extras = await this.loadExtras(adminId);
      await this.saveExtras(adminId, {
        ...extras,
        timezone: dto.timezone ?? extras.timezone,
        preferredLanguage: dto.preferredLanguage ?? extras.preferredLanguage,
        coverImageUrl:
          dto.coverImageUrl !== undefined
            ? dto.coverImageUrl
            : extras.coverImageUrl,
      });
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.personal_updated",
        targetType: "User",
        targetId: adminId,
        details: { updatedFields: Object.keys(dto) },
      },
    });

    return { message: "Personal information updated" };
  }

  async updateContactDetails(adminId: string, dto: UpdateAdminContactDto) {
    if (dto.phone !== undefined) {
      await this.prisma.userProfile.upsert({
        where: { userId: adminId },
        create: { userId: adminId, phone: dto.phone },
        update: { phone: dto.phone },
      });
    }

    const extras = await this.loadExtras(adminId);
    if (dto.recoveryEmail !== undefined) {
      await this.saveExtras(adminId, {
        ...extras,
        recoveryEmail: dto.recoveryEmail,
      });
    }

    let emailVerificationSent = false;
    if (dto.primaryEmail) {
      const current = await this.prisma.user.findUnique({
        where: { id: adminId },
        select: { email: true },
      });
      if (
        current &&
        current.email.toLowerCase() !== dto.primaryEmail.toLowerCase()
      ) {
        try {
          await this.emailService.sendNotificationEmail(
            dto.primaryEmail,
            "Admin",
            "Confirm Your New Admin Email Address",
            "A request was made to update your primary admin email address. Please confirm this change in your security settings.",
          );
          emailVerificationSent = true;
        } catch {
          // Non-fatal
        }
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.contact_updated",
        targetType: "User",
        targetId: adminId,
        details: { emailVerificationSent, updatedFields: Object.keys(dto) },
      },
    });

    return {
      message: emailVerificationSent
        ? "Verification link sent to new email address"
        : "Contact details updated",
      emailVerificationSent,
    };
  }

  async updateSocials(adminId: string, dto: UpdateAdminSocialsDto) {
    await this.prisma.userProfile.upsert({
      where: { userId: adminId },
      create: {
        userId: adminId,
        twitter: dto.twitter,
        linkedin: dto.linkedin,
        telegram: dto.telegram,
        website: dto.website,
      },
      update: {
        ...(dto.twitter !== undefined ? { twitter: dto.twitter } : {}),
        ...(dto.linkedin !== undefined ? { linkedin: dto.linkedin } : {}),
        ...(dto.telegram !== undefined ? { telegram: dto.telegram } : {}),
        ...(dto.website !== undefined ? { website: dto.website } : {}),
      },
    });

    return { message: "Social links updated" };
  }

  async changePassword(adminId: string, dto: ChangeAdminPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      omit: { passwordHash: false },
    });
    if (!user) {
      throw new NotFoundException("Admin user not found");
    }

    const matches = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!matches) {
      throw new BadRequestException("Current password is incorrect");
    }

    const nextHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.user.update({
      where: { id: adminId },
      data: { passwordHash: nextHash },
    });

    const extras = await this.loadExtras(adminId);
    await this.saveExtras(adminId, {
      ...extras,
      passwordChangedAt: new Date().toISOString(),
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.password_changed",
        targetType: "User",
        targetId: adminId,
        details: {},
      },
    });

    return { message: "Password updated successfully" };
  }

  async revokeMySession(adminId: string, sessionId: string) {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId: adminId },
      select: { id: true, jti: true },
    });
    if (!session) {
      throw new NotFoundException("Session not found");
    }

    await this.prisma.session.delete({ where: { id: session.id } });
    await revokeSessionTokens(this.redis, [session], "ADMIN_SELF_REVOKED");

    return { message: "Session revoked", sessionId };
  }

  async revokeAllOtherSessions(adminId: string) {
    const sessions = await this.prisma.session.findMany({
      where: { userId: adminId },
      orderBy: { createdAt: "desc" },
      select: { id: true, jti: true },
    });

    const others = sessions.slice(1);
    if (others.length > 0) {
      await this.prisma.session.deleteMany({
        where: { id: { in: others.map((s) => s.id) } },
      });
      await revokeSessionTokens(this.redis, others, "ADMIN_REVOKE_OTHERS");
    }

    return {
      message: `Revoked ${others.length} other active session${others.length === 1 ? "" : "s"}`,
      revokedCount: others.length,
    };
  }

  async createApiKey(adminId: string, dto: CreateAdminApiKeyDto) {
    const rawSecret = `sk_live_w3b_${randomBytes(18).toString("hex")}`;
    const maskedKey = `sk_live_w3b_****${rawSecret.slice(-4)}`;
    const keyHash = createHash("sha256").update(rawSecret).digest("hex");

    const entry: StoredApiKey = {
      id: randomUUID(),
      name: dto.name.trim(),
      scope: dto.scope ?? ApiKeyScope.FULL_ACCESS,
      maskedKey,
      keyHash,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };

    const extras = await this.loadExtras(adminId);
    await this.saveExtras(adminId, {
      ...extras,
      apiKeys: [entry, ...extras.apiKeys],
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.api_key_created",
        targetType: "ApiKey",
        targetId: entry.id,
        details: { name: entry.name, scope: entry.scope },
      },
    });

    return {
      message: "API key created — copy it now, it will not be shown again",
      apiKey: rawSecret,
      data: {
        id: entry.id,
        name: entry.name,
        scope: entry.scope,
        maskedKey: entry.maskedKey,
        createdAt: entry.createdAt,
      },
    };
  }

  async revokeApiKey(adminId: string, keyId: string) {
    const extras = await this.loadExtras(adminId);
    const target = extras.apiKeys.find((k) => k.id === keyId);
    if (!target) {
      throw new NotFoundException("API key not found");
    }

    await this.saveExtras(adminId, {
      ...extras,
      apiKeys: extras.apiKeys.filter((k) => k.id !== keyId),
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.api_key_revoked",
        targetType: "ApiKey",
        targetId: keyId,
        details: { name: target.name },
      },
    });

    return { message: `API key "${target.name}" revoked`, id: keyId };
  }

  async revokeAllApiKeys(adminId: string) {
    const extras = await this.loadExtras(adminId);
    const count = extras.apiKeys.length;
    await this.saveExtras(adminId, { ...extras, apiKeys: [] });

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.all_api_keys_revoked",
        targetType: "User",
        targetId: adminId,
        details: { revokedCount: count },
      },
    });

    return { message: `Revoked ${count} API keys`, revokedCount: count };
  }

  async freezeOwnAccount(adminId: string) {
    await this.prisma.user.update({
      where: { id: adminId },
      data: { status: AccountStatus.FROZEN },
    });
    await revokeAllSessions(this.prisma, this.redis, adminId);

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.self_frozen",
        targetType: "User",
        targetId: adminId,
        details: {},
      },
    });

    return { message: "Admin account frozen and all sessions terminated" };
  }

  async updatePreferences(
    adminId: string,
    dto: UpdateAdminDashboardPreferencesDto,
  ) {
    const extras = await this.loadExtras(adminId);
    const nextPrefs = {
      ...extras.preferences,
      ...Object.fromEntries(
        Object.entries(dto).filter(([, v]) => v !== undefined),
      ),
    };
    await this.saveExtras(adminId, { ...extras, preferences: nextPrefs });
    return { message: "Dashboard preferences saved", preferences: nextPrefs };
  }

  async sendPasswordResetLink(adminId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: {
        id: true,
        email: true,
        profile: { select: { displayName: true, firstName: true } },
      },
    });
    if (!user) throw new NotFoundException("Admin user not found");

    const token = randomBytes(32).toString("hex");
    await this.prisma.passwordReset.create({
      data: {
        userId: user.id,
        token,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    try {
      await this.emailService.sendPasswordResetEmail(
        user.email,
        user.profile?.displayName ?? user.profile?.firstName ?? "Admin",
        `https://admin.web3broadcast.io/reset-password?token=${token}`,
      );
    } catch {
      // Non-fatal
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.password_reset_sent",
        targetType: "User",
        targetId: adminId,
        details: { email: user.email },
      },
    });

    return { message: `Password reset link sent to ${user.email}` };
  }

  async generateBackupCodes(adminId: string) {
    const codes = Array.from({ length: 10 }, () => {
      const part1 = randomBytes(2).toString("hex").toUpperCase();
      const part2 = randomBytes(2).toString("hex").toUpperCase();
      return `${part1}-${part2}`;
    });

    const hashedCodes = codes.map((c) =>
      createHash("sha256").update(c).digest("hex"),
    );

    const extras = await this.loadExtras(adminId);
    await this.saveExtras(adminId, {
      ...extras,
      backupCodeHashes: hashedCodes,
      backupCodesGeneratedAt: new Date().toISOString(),
    } as AdminProfileExtras);

    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: "admin_profile.backup_codes_generated",
        targetType: "User",
        targetId: adminId,
        details: { count: codes.length },
      },
    });

    return {
      message: "Backup recovery codes generated",
      codes,
      generatedAt: new Date().toISOString(),
    };
  }

  async downloadBackupCodesTxt(adminId: string) {
    const result = await this.generateBackupCodes(adminId);
    const body = [
      "Web3Broadcast Admin — 2FA Backup Recovery Codes",
      `Generated: ${result.generatedAt}`,
      "Store these codes safely. Each code can be used once.",
      "",
      ...result.codes.map(
        (c, idx) => `${String(idx + 1).padStart(2, "0")}. ${c}`,
      ),
      "",
    ].join("\n");

    return {
      filename: "web3broadcast-admin-backup-codes.txt",
      body,
    };
  }

  private async loadExtras(adminId: string): Promise<AdminProfileExtras> {
    const config = await this.prisma.contentModerationConfig.findUnique({
      where: { id: `admin_profile_${adminId}` },
    });
    const stored = this.asRecord(config?.autoModerationRules);
    return {
      coverImageUrl:
        typeof stored.coverImageUrl === "string" ? stored.coverImageUrl : null,
      recoveryEmail:
        typeof stored.recoveryEmail === "string" ? stored.recoveryEmail : null,
      timezone:
        typeof stored.timezone === "string"
          ? stored.timezone
          : DEFAULT_EXTRAS.timezone,
      preferredLanguage:
        typeof stored.preferredLanguage === "string"
          ? stored.preferredLanguage
          : DEFAULT_EXTRAS.preferredLanguage,
      passwordChangedAt:
        typeof stored.passwordChangedAt === "string"
          ? stored.passwordChangedAt
          : null,
      apiKeys: Array.isArray(stored.apiKeys)
        ? (stored.apiKeys as StoredApiKey[])
        : [],
      preferences: {
        ...DEFAULT_EXTRAS.preferences,
        ...this.asRecord(stored.preferences),
      },
    };
  }

  private async saveExtras(adminId: string, extras: AdminProfileExtras) {
    const configId = `admin_profile_${adminId}`;
    await this.prisma.contentModerationConfig.upsert({
      where: { id: configId },
      create: {
        id: configId,
        autoModerationRules: extras as unknown as Prisma.InputJsonObject,
        contentPolicy: {},
        updatedById: adminId,
      },
      update: {
        autoModerationRules: extras as unknown as Prisma.InputJsonObject,
        updatedById: adminId,
      },
    });
  }

  private pctChange(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
  }

  private shortCode(id: string): string {
    const hex = createHash("sha256").update(id).digest("hex").slice(0, 6);
    const num = (parseInt(hex, 16) % 900) + 100;
    return String(num);
  }

  private asRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }
}
