import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as OTPAuth from "otpauth";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import {
  UpdateProfileInfoDto,
  ConnectWalletDto,
  UpdateNotificationPreferenceDto,
  UpdatePreferencesDto,
  UpdatePrivacyDto,
  ConnectIntegrationDto,
  UpdateAppearanceDto,
  UpdatePublishingReferencesDto,
} from "./dto/settings.dto";

@Injectable()
export class IndividualSettingsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private emailService: EmailService,
    private configService: ConfigService,
  ) {}

  // ─── Profile Information ─────────────────────────────────────────────────────

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      include: { profile: true },
    });
    if (!user) throw new NotFoundException("User not found");

    return {
      email: user.email,
      firstName: user.profile?.firstName,
      lastName: user.profile?.lastName,
      username: user.profile?.username,
      displayName: user.profile?.displayName,
      publisherTitle: user.profile?.publisherTitle,
      tagline: user.profile?.tagline,
      expertiseFocus: user.profile?.expertiseFocus ?? [],
      bio: user.profile?.bio,
      location: user.profile?.location,
      avatarKey: user.profile?.avatarKey,
      twitter: user.profile?.twitter,
      linkedin: user.profile?.linkedin,
      website: user.profile?.website,
      telegram: user.profile?.telegram,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileInfoDto) {
    if (dto.username) {
      const clash = await this.prisma.userProfile.findFirst({
        where: { username: dto.username, userId: { not: userId } },
      });
      if (clash) throw new ConflictException("Username is already taken");
    }

    const displayName =
      dto.firstName || dto.lastName
        ? `${dto.firstName ?? ""} ${dto.lastName ?? ""}`.trim()
        : undefined;

    return this.prisma.userProfile.upsert({
      where: { userId },
      update: {
        ...(dto.firstName !== undefined && { firstName: dto.firstName }),
        ...(dto.lastName !== undefined && { lastName: dto.lastName }),
        ...(dto.username !== undefined && { username: dto.username }),
        ...(dto.publisherTitle !== undefined && {
          publisherTitle: dto.publisherTitle,
        }),
        ...(dto.tagline !== undefined && { tagline: dto.tagline }),
        ...(dto.expertiseFocus !== undefined && {
          expertiseFocus: dto.expertiseFocus,
        }),
        ...(dto.bio !== undefined && { bio: dto.bio }),
        ...(dto.location !== undefined && { location: dto.location }),
        ...(dto.twitter !== undefined && { twitter: dto.twitter }),
        ...(dto.linkedin !== undefined && { linkedin: dto.linkedin }),
        ...(dto.website !== undefined && { website: dto.website }),
        ...(dto.telegram !== undefined && { telegram: dto.telegram }),
        ...(displayName && { displayName }),
      },
      create: {
        userId,
        firstName: dto.firstName,
        lastName: dto.lastName,
        username: dto.username,
        publisherTitle: dto.publisherTitle,
        tagline: dto.tagline,
        expertiseFocus: dto.expertiseFocus ?? [],
        bio: dto.bio,
        location: dto.location,
        twitter: dto.twitter,
        linkedin: dto.linkedin,
        website: dto.website,
        telegram: dto.telegram,
        displayName: displayName ?? dto.firstName ?? "",
      },
    });
  }

  // ─── Account & Security ───────────────────────────────────────────────────────

  async getSecuritySettings(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: { totpEnabled: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const settings = await this._getOrCreateSettings(userId);

    return {
      twoFactorEnabled: user.totpEnabled,
      loginAlerts: settings.loginAlerts,
    };
  }

  async setup2FA(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, totpEnabled: true },
    });
    if (!user) throw new NotFoundException("User not found");
    if (user.totpEnabled) {
      throw new BadRequestException("2FA is already enabled");
    }

    const totp = new OTPAuth.TOTP({
      issuer: "Web3Broadcast",
      label: user.email,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: new OTPAuth.Secret(),
    });

    await this.redisService.set(
      `mfa:pending:${userId}`,
      totp.secret.base32,
      600,
    );

    return { secret: totp.secret.base32, uri: totp.toString() };
  }

  async enable2FA(userId: string, totpCode: string) {
    const pendingSecret = await this.redisService.get(`mfa:pending:${userId}`);
    if (!pendingSecret) {
      throw new BadRequestException(
        "2FA setup not initiated or expired. Please start setup again.",
      );
    }

    const isValid = this._verifyTotp(pendingSecret, totpCode);
    if (!isValid) throw new BadRequestException("Invalid TOTP code");

    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecret: pendingSecret, totpEnabled: true },
    });
    await this.redisService.del(`mfa:pending:${userId}`);

    return { message: "Two-factor authentication enabled" };
  }

  async disable2FA(userId: string, totpCode: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpEnabled: true, totpSecret: true },
    });
    if (!user) throw new NotFoundException("User not found");
    if (!user.totpEnabled) {
      throw new BadRequestException("2FA is not currently enabled");
    }

    const isValid = this._verifyTotp(user.totpSecret!, totpCode);
    if (!isValid) throw new BadRequestException("Invalid TOTP code");

    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecret: null, totpEnabled: false },
    });

    return { message: "Two-factor authentication disabled" };
  }

  async toggleLoginAlerts(userId: string, enabled: boolean) {
    const settings = await this._getOrCreateSettings(userId);
    await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: { loginAlerts: enabled },
    });
    return { loginAlerts: enabled };
  }

  // ─── Wallet & Identity ────────────────────────────────────────────────────────

  async getWallets(userId: string) {
    return this.prisma.walletConnection.findMany({
      where: { userId },
      orderBy: [{ isPrimary: "desc" }, { connectedAt: "desc" }],
    });
  }

  async connectWallet(userId: string, dto: ConnectWalletDto) {
    const address = dto.walletAddress.toLowerCase();

    const existing = await this.prisma.walletConnection.findUnique({
      where: { userId_walletAddress: { userId, walletAddress: address } },
    });
    if (existing) throw new ConflictException("Wallet already connected");

    const walletCount = await this.prisma.walletConnection.count({
      where: { userId },
    });

    return this.prisma.walletConnection.create({
      data: {
        userId,
        walletAddress: address,
        walletType: dto.walletType ?? "METAMASK",
        chainId: dto.chainId,
        isPrimary: walletCount === 0,
      },
    });
  }

  async disconnectWallet(walletId: string, userId: string) {
    const wallet = await this.prisma.walletConnection.findUnique({
      where: { id: walletId },
    });
    if (!wallet || wallet.userId !== userId) {
      throw new NotFoundException("Wallet not found");
    }

    await this.prisma.walletConnection.delete({ where: { id: walletId } });

    // If the deleted wallet was primary, promote the next one
    if (wallet.isPrimary) {
      const next = await this.prisma.walletConnection.findFirst({
        where: { userId },
        orderBy: { connectedAt: "asc" },
      });
      if (next) {
        await this.prisma.walletConnection.update({
          where: { id: next.id },
          data: { isPrimary: true },
        });
      }
    }

    return { message: "Wallet disconnected" };
  }

  async setPrimaryWallet(walletId: string, userId: string) {
    const wallet = await this.prisma.walletConnection.findUnique({
      where: { id: walletId },
    });
    if (!wallet || wallet.userId !== userId) {
      throw new NotFoundException("Wallet not found");
    }

    await this.prisma.$transaction([
      this.prisma.walletConnection.updateMany({
        where: { userId, isPrimary: true },
        data: { isPrimary: false },
      }),
      this.prisma.walletConnection.update({
        where: { id: walletId },
        data: { isPrimary: true },
      }),
    ]);

    return { message: "Primary wallet updated" };
  }

  // ─── Notification Preferences ────────────────────────────────────────────────

  async getNotificationPreferences(userId: string) {
    const prefs = await this.prisma.notificationPreference.findMany({
      where: { userId },
    });

    // Return defaults for well-known types if not yet configured
    const types = [
      // Individual / job-seeker types
      "APPLICATION_UPDATES",
      "INTERVIEW_UPDATES",
      "NEW_OPPORTUNITIES",
      "MESSAGES",
      // Researcher / publisher types
      "CONTENT_ENGAGEMENT_ALERT",
      "PLATFORM_ANNOUNCEMENTS",
      "COLLABORATION_INVITATIONS",
      "APPROVED_ARTICLES_ALERT",
    ];
    const prefMap: Record<string, any> = {};
    prefs.forEach((p) => (prefMap[p.type] = p));

    return types.map((type) => ({
      type,
      inApp: prefMap[type]?.inApp ?? true,
      email: prefMap[type]?.email ?? true,
    }));
  }

  async updateNotificationPreference(
    userId: string,
    dto: UpdateNotificationPreferenceDto,
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { userId_type: { userId, type: dto.type } },
      update: { inApp: dto.inApp, email: dto.email },
      create: { userId, type: dto.type, inApp: dto.inApp, email: dto.email },
    });
  }

  // ─── Preferences (Language + Timezone) ───────────────────────────────────────

  async getPreferences(userId: string) {
    const settings = await this._getOrCreateSettings(userId);
    return { timezone: settings.timezone, language: settings.language };
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    const settings = await this._getOrCreateSettings(userId);
    const updated = await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.timezone !== undefined && { timezone: dto.timezone }),
        ...(dto.language !== undefined && { language: dto.language }),
      },
    });
    return { timezone: updated.timezone, language: updated.language };
  }

  // ─── Privacy & Visibility ────────────────────────────────────────────────────

  async getPrivacy(userId: string) {
    const settings = await this._getOrCreateSettings(userId);
    return {
      publicProfile: settings.publicProfile,
      showActivityHistory: settings.showActivityHistory,
      displayWallet: settings.displayWallet,
      showMetrics: settings.showMetrics,
    };
  }

  async updatePrivacy(userId: string, dto: UpdatePrivacyDto) {
    const settings = await this._getOrCreateSettings(userId);
    const updated = await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.publicProfile !== undefined && {
          publicProfile: dto.publicProfile,
        }),
        ...(dto.showActivityHistory !== undefined && {
          showActivityHistory: dto.showActivityHistory,
        }),
        ...(dto.displayWallet !== undefined && {
          displayWallet: dto.displayWallet,
        }),
        ...(dto.showMetrics !== undefined && { showMetrics: dto.showMetrics }),
      },
    });
    return {
      publicProfile: updated.publicProfile,
      showActivityHistory: updated.showActivityHistory,
      displayWallet: updated.displayWallet,
      showMetrics: updated.showMetrics,
    };
  }

  // ─── Publishing References ────────────────────────────────────────────────────

  async getPublishingReferences(userId: string) {
    const settings = await this._getOrCreateSettings(userId);
    return {
      displayAsVerified: settings.displayAsVerified,
      allowCollaborators: settings.allowCollaborators,
      autoPublishArticles: settings.autoPublishArticles,
    };
  }

  async updatePublishingReferences(
    userId: string,
    dto: UpdatePublishingReferencesDto,
  ) {
    const settings = await this._getOrCreateSettings(userId);
    const updated = await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.displayAsVerified !== undefined && {
          displayAsVerified: dto.displayAsVerified,
        }),
        ...(dto.allowCollaborators !== undefined && {
          allowCollaborators: dto.allowCollaborators,
        }),
        ...(dto.autoPublishArticles !== undefined && {
          autoPublishArticles: dto.autoPublishArticles,
        }),
      },
    });
    return {
      displayAsVerified: updated.displayAsVerified,
      allowCollaborators: updated.allowCollaborators,
      autoPublishArticles: updated.autoPublishArticles,
    };
  }

  // ─── Integrations (Twitter, Discord, GitHub) ──────────────────────────────────

  async getIntegrations(userId: string) {
    const accounts = await this.prisma.oAuthAccount.findMany({
      where: { userId, provider: { in: ["twitter", "discord", "github"] } },
      select: { id: true, provider: true, username: true, createdAt: true },
    });

    const connected: Record<string, any> = {};
    accounts.forEach(
      (a) =>
        (connected[a.provider] = {
          id: a.id,
          username: a.username,
          connectedAt: a.createdAt,
        }),
    );

    return {
      twitter: connected.twitter ?? null,
      discord: connected.discord ?? null,
      github: connected.github ?? null,
    };
  }

  async connectIntegration(userId: string, dto: ConnectIntegrationDto) {
    const existing = await this.prisma.oAuthAccount.findUnique({
      where: { userId_provider: { userId, provider: dto.provider } },
    });

    if (existing) {
      return this.prisma.oAuthAccount.update({
        where: { id: existing.id },
        data: { username: dto.username },
        select: { id: true, provider: true, username: true },
      });
    }

    return this.prisma.oAuthAccount.create({
      data: {
        userId,
        provider: dto.provider,
        providerId: `manual:${userId}:${dto.provider}`,
        username: dto.username,
      },
      select: { id: true, provider: true, username: true },
    });
  }

  async disconnectIntegration(userId: string, provider: string) {
    const account = await this.prisma.oAuthAccount.findUnique({
      where: { userId_provider: { userId, provider } },
    });
    if (!account)
      throw new NotFoundException(`${provider} integration not connected`);

    await this.prisma.oAuthAccount.delete({ where: { id: account.id } });
    return { message: `${provider} disconnected` };
  }

  // ─── Appearance ────────────────────────────────────────────────────────────────

  async getAppearance(userId: string) {
    const settings = await this._getOrCreateSettings(userId);
    return { theme: settings.theme };
  }

  async updateAppearance(userId: string, dto: UpdateAppearanceDto) {
    const settings = await this._getOrCreateSettings(userId);
    await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: { theme: dto.theme },
    });
    return { theme: dto.theme };
  }

  // ─── Danger Zone ──────────────────────────────────────────────────────────────

  async logoutAllDevices(userId: string, currentJti: string) {
    // Delete all sessions except the current one (already handled in JWT blacklist)
    await this.prisma.session.deleteMany({
      where: { userId, jti: { not: currentJti } },
    });
    return { message: "Logged out from all other devices" };
  }

  async deleteAccount(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      include: { profile: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const now = new Date();
    // Anonymize email so the address is free for re-registration.
    // Original email is preserved in the deletion confirmation sent below.
    const anonymizedEmail = `deleted_${userId}@deleted.invalid`;

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          email: anonymizedEmail,
          deletedAt: now,
          status: "DEACTIVATED" as any,
        },
      });
      // Revoke all active sessions
      await tx.session.deleteMany({ where: { userId } });
    });

    const supportEmail =
      this.configService.get<string>("SUPPORT_EMAIL") ??
      "support@web3broadcast.com";
    const name = user.profile?.firstName ?? user.email.split("@")[0];

    this.emailService
      .sendAccountDeletionEmail(user.email, name, now, supportEmail)
      .catch(() => {});

    return {
      message:
        "Account deletion scheduled. Your data will be retained for 10 years and can be recovered by contacting support.",
    };
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  private async _getOrCreateSettings(userId: string) {
    const existing = await this.prisma.userSettings.findUnique({
      where: { userId },
    });
    if (existing) return existing;

    return this.prisma.userSettings.create({
      data: { userId },
    });
  }

  private _verifyTotp(secret: string, token: string): boolean {
    const totp = new OTPAuth.TOTP({
      secret: OTPAuth.Secret.fromBase32(secret),
      algorithm: "SHA1",
      digits: 6,
      period: 30,
    });
    return totp.validate({ token, window: 1 }) !== null;
  }
}
