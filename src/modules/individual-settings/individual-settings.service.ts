import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
} from "@nestjs/common";
import { AccountSecurityService } from "./account-security.service";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import * as OTPAuth from "otpauth";
import { randomInt, randomBytes } from "crypto";
import { verifyMessage } from "ethers";
import { isSolanaAddress, verifySolanaSignature } from "./solana.util";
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
  SetupEmailOtpDto,
} from "./dto/settings.dto";

@Injectable()
export class IndividualSettingsService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private emailService: EmailService,
    private configService: ConfigService,
    private security: AccountSecurityService,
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
      phone: user.profile?.phone,
      avatarKey: user.profile?.avatarKey,
      avatarColor: user.profile?.avatarColor,
      twitter: user.profile?.twitter,
      linkedin: user.profile?.linkedin,
      website: user.profile?.website,
      telegram: user.profile?.telegram,
      discord: user.profile?.discord,
      github: user.profile?.github,
      medium: user.profile?.medium,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileInfoDto) {
    if (dto.username) {
      const clash = await this.prisma.userProfile.findFirst({
        where: {
          username: { equals: dto.username, mode: "insensitive" },
          userId: { not: userId },
        },
      });
      if (clash) throw new ConflictException("Username is already taken");
    }

    const derivedDisplayName =
      dto.firstName || dto.lastName
        ? `${dto.firstName ?? ""} ${dto.lastName ?? ""}`.trim()
        : undefined;
    const displayName = dto.displayName ?? derivedDisplayName;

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
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.twitter !== undefined && { twitter: dto.twitter }),
        ...(dto.linkedin !== undefined && { linkedin: dto.linkedin }),
        ...(dto.website !== undefined && { website: dto.website }),
        ...(dto.telegram !== undefined && { telegram: dto.telegram }),
        ...(dto.discord !== undefined && { discord: dto.discord }),
        ...(dto.github !== undefined && { github: dto.github }),
        ...(dto.medium !== undefined && { medium: dto.medium }),
        ...(dto.avatarKey !== undefined && { avatarKey: dto.avatarKey }),
        ...(dto.avatarColor !== undefined && {
          avatarColor: dto.avatarColor,
        }),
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
        phone: dto.phone,
        twitter: dto.twitter,
        linkedin: dto.linkedin,
        website: dto.website,
        telegram: dto.telegram,
        discord: dto.discord,
        github: dto.github,
        medium: dto.medium,
        avatarKey: dto.avatarKey,
        avatarColor: dto.avatarColor,
        displayName: displayName ?? dto.firstName ?? "",
      },
    });
  }

  // ─── Account & Security ───────────────────────────────────────────────────────

  async getSecuritySettings(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: { email: true, totpEnabled: true, emailOtpEnabled: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const settings = await this._getOrCreateSettings(userId);

    return {
      email: user.email,
      twoFactorEnabled:
        user.totpEnabled ||
        user.emailOtpEnabled ||
        (await this.security.enabledMethods(userId)).enabled.HARDWARE_KEY,
      totpEnabled: user.totpEnabled,
      emailOtpEnabled: user.emailOtpEnabled,
      loginAlerts: settings.loginAlerts,
      ...(await this.security.methodsOverview(userId)),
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
    await this.security.recomputePreferred(userId);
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
    await this.security.recomputePreferred(userId);

    return { message: "Two-factor authentication disabled" };
  }

  // ─── 2FA via Email OTP ─────────────────────────────────────────────────────────

  async setupEmailOtp(userId: string, dto: SetupEmailOtpDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      include: { profile: true },
      omit: { passwordHash: false },
    });
    if (!user) throw new NotFoundException("User not found");
    if (user.emailOtpEnabled) {
      throw new BadRequestException("Email 2FA is already enabled");
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) throw new UnauthorizedException("Incorrect password");

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await this.redisService.set(`mfa:email:pending:${userId}`, code, 600);

    this.emailService
      .sendTwoFactorEmailCode(
        user.email,
        user.profile?.firstName ?? "there",
        code,
      )
      .catch(() => {});

    return { message: "Verification code sent to your email" };
  }

  async resendEmailOtp(userId: string) {
    const pending = await this.redisService.get(`mfa:email:pending:${userId}`);
    if (!pending) {
      throw new BadRequestException(
        "No pending email verification. Please restart setup.",
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      include: { profile: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await this.redisService.set(`mfa:email:pending:${userId}`, code, 600);

    this.emailService
      .sendTwoFactorEmailCode(
        user.email,
        user.profile?.firstName ?? "there",
        code,
      )
      .catch(() => {});

    return { message: "Verification code resent" };
  }

  async enableEmailOtp(userId: string, code: string) {
    const pending = await this.redisService.get(`mfa:email:pending:${userId}`);
    if (!pending) {
      throw new BadRequestException(
        "Email 2FA setup not initiated or expired. Please start setup again.",
      );
    }
    if (pending !== code) {
      throw new BadRequestException("Invalid verification code");
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { emailOtpEnabled: true },
    });
    await this.security.recomputePreferred(userId);
    await this.redisService.del(`mfa:email:pending:${userId}`);

    return { message: "Email two-factor authentication enabled" };
  }

  async disableEmailOtp(userId: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      omit: { passwordHash: false },
    });
    if (!user) throw new NotFoundException("User not found");
    if (!user.emailOtpEnabled) {
      throw new BadRequestException("Email 2FA is not currently enabled");
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) throw new UnauthorizedException("Incorrect password");

    await this.prisma.user.update({
      where: { id: userId },
      data: { emailOtpEnabled: false },
    });
    await this.security.recomputePreferred(userId);

    return { message: "Email two-factor authentication disabled" };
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

  private _walletNonceKey(userId: string, walletAddress: string): string {
    return `wallet-nonce:${userId}:${walletAddress.toLowerCase()}`;
  }

  private _buildWalletSignMessage(
    walletAddress: string,
    nonce: string,
  ): string {
    return (
      `Sign this message to verify you own this wallet on Web3Broadcast.\n\n` +
      `Wallet: ${walletAddress}\n` +
      `Nonce: ${nonce}`
    );
  }

  async getWalletNonce(userId: string, walletAddress: string) {
    const nonce = randomBytes(16).toString("hex");
    await this.redisService.set(
      this._walletNonceKey(userId, walletAddress),
      nonce,
      5 * 60,
    );
    return {
      nonce,
      message: this._buildWalletSignMessage(walletAddress, nonce),
    };
  }

  async connectWallet(userId: string, dto: ConnectWalletDto) {
    const solana =
      isSolanaAddress(dto.walletAddress) && !/^0x/i.test(dto.walletAddress);
    // EVM addresses are case-insensitive; Solana addresses are not.
    const address = solana
      ? dto.walletAddress
      : dto.walletAddress.toLowerCase();

    const existing = await this.prisma.walletConnection.findUnique({
      where: { userId_walletAddress: { userId, walletAddress: address } },
    });
    if (existing) throw new ConflictException("Wallet already connected");

    const nonceKey = this._walletNonceKey(userId, dto.walletAddress);
    const nonce = await this.redisService.get(nonceKey);
    if (!nonce) {
      throw new BadRequestException(
        "No pending verification for this wallet — call GET /settings/wallet/nonce first",
      );
    }

    const expectedMessage = this._buildWalletSignMessage(
      dto.walletAddress,
      nonce,
    );
    if (solana) {
      if (
        !verifySolanaSignature(
          dto.walletAddress,
          expectedMessage,
          dto.signature,
        )
      ) {
        throw new BadRequestException(
          "Signature does not match the wallet address",
        );
      }
    } else {
      let recoveredAddress: string;
      try {
        recoveredAddress = verifyMessage(expectedMessage, dto.signature);
      } catch {
        throw new BadRequestException("Invalid signature");
      }
      if (recoveredAddress.toLowerCase() !== address) {
        throw new BadRequestException(
          "Signature does not match the wallet address",
        );
      }
    }
    await this.redisService.del(nonceKey);

    const walletCount = await this.prisma.walletConnection.count({
      where: { userId },
    });

    return this.prisma.walletConnection.create({
      data: {
        userId,
        walletAddress: address,
        walletType: dto.walletType ?? (solana ? "PHANTOM" : "METAMASK"),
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

  // Free-text `type` catalog grouped into the categories the UI renders as
  // sections. Legacy types (kept for backward compatibility with existing
  // rows / other modules that already reference them) are grouped under the
  // closest matching category.
  /** Titles and descriptions for the settings screen, with the screen section each belongs to. */
  static readonly NOTIFICATION_LABELS: Record<
    string,
    { label: string; description: string; section: string }
  > = {
    NEW_EVENT_REGISTRATION: {
      label: "New event registration",
      description: "Someone registers for your event",
      section: "EVENT_ACTIVITY",
    },
    EVENT_REMINDER: {
      label: "Event reminder",
      description: "24h before your event starts",
      section: "EVENT_ACTIVITY",
    },
    EVENT_GOING_LIVE: {
      label: "Event going live",
      description: "Your event starts in 15 minutes",
      section: "EVENT_ACTIVITY",
    },
    NEW_JOB_APPLICATION: {
      label: "New job application",
      description: "Someone applies for a job listing",
      section: "APPLICATIONS",
    },
    APPLICATION_SUBMITTED: {
      label: "New ambassador application",
      description: "Program application received",
      section: "APPLICATIONS",
    },
    APPLICATION_UPDATES: {
      label: "Application status update",
      description: "An applicant accepts or declines",
      section: "APPLICATIONS",
    },
    NEW_INTERNAL_MESSAGES: {
      label: "New direct message",
      description: "Someone sends you a message",
      section: "MESSAGES",
    },
    MESSAGE_REACTION: {
      label: "Message reaction",
      description: "Someone reacts to your message",
      section: "MESSAGES",
    },
    NEW_FOLLOWER: {
      label: "New follower",
      description: "Someone follows your project",
      section: "COMMUNITY",
    },
    NEW_COMMENT_RECEIVED: {
      label: "Comment on article",
      description: "Comment on your published content",
      section: "COMMUNITY",
    },
    PROJECT_MENTION: {
      label: "Project mention",
      description: "Your project is mentioned",
      section: "COMMUNITY",
    },
    NEW_LOGIN_ALERTS: {
      label: "New login detected",
      description: "Login from a new device or location",
      section: "SECURITY",
    },
    PASSWORD_CHANGES: {
      label: "Password changed",
      description: "Your account password was changed",
      section: "SECURITY",
    },
  };

  static readonly NOTIFICATION_TYPE_CATALOG: Array<{
    type: string;
    category: string;
  }> = [
    // Legacy / cross-role types
    { type: "APPLICATION_UPDATES", category: "PROGRAM_ACTIVITY" },
    { type: "INTERVIEW_UPDATES", category: "PROGRAM_ACTIVITY" },
    { type: "NEW_OPPORTUNITIES", category: "PROGRAM_ACTIVITY" },
    { type: "MESSAGES", category: "INTERNAL_MESSAGES" },
    { type: "CONTENT_ENGAGEMENT_ALERT", category: "ARTICLE" },
    { type: "PLATFORM_ANNOUNCEMENTS", category: "SYSTEM" },
    { type: "COLLABORATION_INVITATIONS", category: "PROGRAM_ACTIVITY" },
    { type: "APPROVED_ARTICLES_ALERT", category: "ARTICLE" },
    // Article notifications
    { type: "ARTICLE_PUBLISHED", category: "ARTICLE" },
    { type: "ARTICLE_REPORTED", category: "ARTICLE" },
    { type: "ARTICLE_REMOVED", category: "ARTICLE" },
    { type: "SCHEDULED_ARTICLE_PUBLISHED", category: "ARTICLE" },
    // Comment notifications
    { type: "NEW_COMMENT_RECEIVED", category: "COMMENT" },
    { type: "COMMENT_REPORTED", category: "COMMENT" },
    // Program & activity notifications
    { type: "APPLICATION_SUBMITTED", category: "PROGRAM_ACTIVITY" },
    { type: "APPLICATION_APPROVED", category: "PROGRAM_ACTIVITY" },
    { type: "APPLICATION_REJECTED", category: "PROGRAM_ACTIVITY" },
    { type: "PROGRAM_UPDATES", category: "PROGRAM_ACTIVITY" },
    { type: "ACTIVITY_DEADLINE_REMINDERS", category: "PROGRAM_ACTIVITY" },
    { type: "PROGRAM_COMPLETION_UPDATES", category: "PROGRAM_ACTIVITY" },
    // Internal messages
    { type: "NEW_INTERNAL_MESSAGES", category: "INTERNAL_MESSAGES" },
    { type: "MESSAGE_REPLIES", category: "INTERNAL_MESSAGES" },
    { type: "IMPORTANT_ANNOUNCEMENTS", category: "INTERNAL_MESSAGES" },
    // Profile & account
    { type: "PROFILE_VERIFICATION_UPDATES", category: "PROFILE_ACCOUNT" },
    { type: "PROFILE_CHANGES", category: "PROFILE_ACCOUNT" },
    { type: "PASSWORD_CHANGES", category: "PROFILE_ACCOUNT" },
    { type: "NEW_LOGIN_ALERTS", category: "PROFILE_ACCOUNT" },
    // Project owner activity
    { type: "NEW_EVENT_REGISTRATION", category: "EVENT_ACTIVITY" },
    { type: "EVENT_REMINDER", category: "EVENT_ACTIVITY" },
    { type: "EVENT_GOING_LIVE", category: "EVENT_ACTIVITY" },
    { type: "NEW_JOB_APPLICATION", category: "APPLICATIONS" },
    { type: "MESSAGE_REACTION", category: "INTERNAL_MESSAGES" },
    { type: "NEW_FOLLOWER", category: "COMMUNITY" },
    { type: "PROJECT_MENTION", category: "COMMUNITY" },
    // System
    { type: "PLATFORM_MAINTENANCE", category: "SYSTEM" },
    { type: "PLATFORM_UPDATES", category: "SYSTEM" },
    { type: "NEW_FEATURES", category: "SYSTEM" },
    { type: "SERVICE_INTERRUPTIONS", category: "SYSTEM" },
  ];

  async getNotificationPreferences(userId: string) {
    const prefs = await this.prisma.notificationPreference.findMany({
      where: { userId },
    });
    const prefMap: Record<string, any> = {};
    prefs.forEach((p) => (prefMap[p.type] = p));

    return IndividualSettingsService.NOTIFICATION_TYPE_CATALOG.map(
      ({ type, category }) => ({
        type,
        category,
        inApp: prefMap[type]?.inApp ?? true,
        email: prefMap[type]?.email ?? true,
        push: prefMap[type]?.push ?? true,
        ...(IndividualSettingsService.NOTIFICATION_LABELS[type] ?? {}),
      }),
    );
  }

  async getNotificationGlobalSettings(userId: string) {
    const settings = await this._getOrCreateSettings(userId);
    return {
      notificationsEnabled: settings.notificationsEnabled,
      quietHoursEnabled: settings.quietHoursEnabled,
      digestEmailsEnabled: settings.digestEmailsEnabled,
    };
  }

  async updateNotificationGlobalSettings(
    userId: string,
    dto: {
      notificationsEnabled?: boolean;
      quietHoursEnabled?: boolean;
      digestEmailsEnabled?: boolean;
    },
  ) {
    const settings = await this._getOrCreateSettings(userId);
    const updated = await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.notificationsEnabled !== undefined && {
          notificationsEnabled: dto.notificationsEnabled,
        }),
        ...(dto.quietHoursEnabled !== undefined && {
          quietHoursEnabled: dto.quietHoursEnabled,
        }),
        ...(dto.digestEmailsEnabled !== undefined && {
          digestEmailsEnabled: dto.digestEmailsEnabled,
        }),
      },
    });
    return {
      notificationsEnabled: updated.notificationsEnabled,
      quietHoursEnabled: updated.quietHoursEnabled,
      digestEmailsEnabled: updated.digestEmailsEnabled,
    };
  }

  async updateNotificationPreference(
    userId: string,
    dto: UpdateNotificationPreferenceDto,
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { userId_type: { userId, type: dto.type } },
      update: {
        inApp: dto.inApp,
        email: dto.email,
        ...(dto.push !== undefined && { push: dto.push }),
      },
      create: {
        userId,
        type: dto.type,
        inApp: dto.inApp,
        email: dto.email,
        push: dto.push ?? true,
      },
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

  private privacyView(x: {
    publicProfile: boolean;
    showActivityHistory: boolean;
    displayWallet: boolean;
    showMetrics: boolean;
    shareContactDetails: boolean;
    showLocation: boolean;
    allowDirectMessages: boolean;
    showOnlineStatus: boolean;
  }) {
    return {
      publicProfile: x.publicProfile,
      showActivityHistory: x.showActivityHistory,
      displayWallet: x.displayWallet,
      showMetrics: x.showMetrics,
      showEmail: x.shareContactDetails,
      showLocation: x.showLocation,
      allowDirectMessages: x.allowDirectMessages,
      showActivityStatus: x.showOnlineStatus,
    };
  }

  async getPrivacy(userId: string) {
    return this.privacyView(await this._getOrCreateSettings(userId));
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
        ...(dto.showEmail !== undefined && {
          shareContactDetails: dto.showEmail,
        }),
        ...(dto.showLocation !== undefined && {
          showLocation: dto.showLocation,
        }),
        ...(dto.allowDirectMessages !== undefined && {
          allowDirectMessages: dto.allowDirectMessages,
        }),
        ...(dto.showActivityStatus !== undefined && {
          showOnlineStatus: dto.showActivityStatus,
        }),
      },
    });
    return this.privacyView(updated);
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

  // ─── Integrations (Twitter, Discord, GitHub, LinkedIn) ────────────────────────

  static readonly INTEGRATION_PROVIDERS = [
    "twitter",
    "discord",
    "github",
    "linkedin",
  ] as const;

  async getIntegrations(userId: string) {
    const accounts = await this.prisma.oAuthAccount.findMany({
      where: {
        userId,
        provider: { in: [...IndividualSettingsService.INTEGRATION_PROVIDERS] },
      },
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
      linkedin: connected.linkedin ?? null,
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
    const s = await this._getOrCreateSettings(userId);
    return { theme: s.theme, fontSize: s.fontSize, density: s.density };
  }

  async updateAppearance(userId: string, dto: UpdateAppearanceDto) {
    const settings = await this._getOrCreateSettings(userId);
    const updated = await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.theme !== undefined && { theme: dto.theme }),
        ...(dto.fontSize !== undefined && { fontSize: dto.fontSize }),
        ...(dto.density !== undefined && { density: dto.density }),
      },
    });
    return {
      theme: updated.theme,
      fontSize: updated.fontSize,
      density: updated.density,
    };
  }

  // ─── Danger Zone ──────────────────────────────────────────────────────────────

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
