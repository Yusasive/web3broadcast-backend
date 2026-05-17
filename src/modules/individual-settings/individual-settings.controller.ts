import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiParam,
  ApiBody,
} from "@nestjs/swagger";
import { IndividualSettingsService } from "./individual-settings.service";
import { JwtAuthGuard, JwtPayload } from "../../common/guards";
import { CurrentUser } from "../../common/decorators";
import {
  UpdateProfileInfoDto,
  VerifyTotpDto,
  ConnectWalletDto,
  UpdateNotificationPreferenceDto,
  UpdatePreferencesDto,
  UpdatePrivacyDto,
  ConnectIntegrationDto,
  UpdateAppearanceDto,
  UpdatePublishingReferencesDto,
} from "./dto/settings.dto";

@ApiTags("Individual Settings")
@Controller("settings")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class IndividualSettingsController {
  constructor(private readonly settingsService: IndividualSettingsService) {}

  // ─── Profile Information ─────────────────────────────────────────────────────

  @Get("profile")
  @ApiOperation({ summary: "Get profile information" })
  @ApiOkResponse({ description: "Profile information returned" })
  async getProfile(@CurrentUser("sub") userId: string) {
    return this.settingsService.getProfile(userId);
  }

  @Patch("profile")
  @ApiOperation({
    summary: "Update profile information",
    description:
      "Update name, username, bio, and location. Username must be unique and alphanumeric (underscores allowed). All fields are optional — send only the fields you want to change.",
  })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        firstName: { type: "string", example: "Yusuf", maxLength: 50 },
        lastName: { type: "string", example: "Abdulahi", maxLength: 50 },
        username: {
          type: "string",
          example: "yusuf_web3",
          minLength: 3,
          maxLength: 30,
          pattern: "^[a-zA-Z0-9_]+$",
        },
        bio: {
          type: "string",
          example:
            "Web3 developer passionate about DeFi and decentralized governance.",
          maxLength: 300,
        },
        location: { type: "string", example: "Lagos, Nigeria", maxLength: 100 },
      },
    },
  })
  @ApiOkResponse({ description: "Profile updated" })
  @ApiConflictResponse({ description: "Username already taken" })
  async updateProfile(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateProfileInfoDto,
  ) {
    return this.settingsService.updateProfile(userId, dto);
  }

  // ─── Account & Security ───────────────────────────────────────────────────────

  @Get("security")
  @ApiOperation({ summary: "Get security settings (2FA status, login alerts)" })
  @ApiOkResponse({ description: "Security settings returned" })
  async getSecuritySettings(@CurrentUser("sub") userId: string) {
    return this.settingsService.getSecuritySettings(userId);
  }

  @Post("security/2fa/setup")
  @ApiOperation({
    summary: "Initiate 2FA setup",
    description:
      "Generates a TOTP secret and QR code URI. The user scans the QR code in their authenticator app, then calls /security/2fa/enable with a valid code.",
  })
  @ApiCreatedResponse({ description: "TOTP secret and URI returned" })
  @ApiBadRequestResponse({ description: "2FA already enabled" })
  async setup2FA(@CurrentUser("sub") userId: string) {
    return this.settingsService.setup2FA(userId);
  }

  @Post("security/2fa/enable")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Enable 2FA",
    description:
      "Verifies the TOTP code from the user's authenticator app and activates 2FA. Must call /security/2fa/setup first.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["totpCode"],
      properties: {
        totpCode: {
          type: "string",
          example: "482031",
          minLength: 6,
          maxLength: 6,
          description: "6-digit code from authenticator app",
        },
      },
    },
  })
  @ApiOkResponse({ description: "2FA enabled" })
  @ApiBadRequestResponse({
    description: "Invalid TOTP code or setup not initiated",
  })
  async enable2FA(
    @CurrentUser("sub") userId: string,
    @Body() dto: VerifyTotpDto,
  ) {
    return this.settingsService.enable2FA(userId, dto.totpCode);
  }

  @Post("security/2fa/disable")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Disable 2FA",
    description:
      "Disables 2FA after verifying the current TOTP code from the authenticator app.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["totpCode"],
      properties: {
        totpCode: {
          type: "string",
          example: "193847",
          minLength: 6,
          maxLength: 6,
          description: "Current 6-digit code from authenticator app",
        },
      },
    },
  })
  @ApiOkResponse({ description: "2FA disabled" })
  @ApiBadRequestResponse({
    description: "Invalid TOTP code or 2FA not enabled",
  })
  async disable2FA(
    @CurrentUser("sub") userId: string,
    @Body() dto: VerifyTotpDto,
  ) {
    return this.settingsService.disable2FA(userId, dto.totpCode);
  }

  @Patch("security/login-alerts")
  @ApiOperation({
    summary: "Toggle login alerts",
    description:
      "Enables or disables email alerts for new logins from new devices/IPs.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["enabled"],
      properties: {
        enabled: {
          type: "boolean",
          example: true,
          description: "true to enable login alerts, false to disable",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Login alert preference updated" })
  async toggleLoginAlerts(
    @CurrentUser("sub") userId: string,
    @Body("enabled") enabled: boolean,
  ) {
    return this.settingsService.toggleLoginAlerts(userId, enabled);
  }

  // ─── Wallet & Identity ────────────────────────────────────────────────────────

  @Get("wallet")
  @ApiOperation({ summary: "Get connected wallets" })
  @ApiOkResponse({ description: "List of connected wallets" })
  async getWallets(@CurrentUser("sub") userId: string) {
    return this.settingsService.getWallets(userId);
  }

  @Post("wallet")
  @ApiOperation({
    summary: "Connect a wallet",
    description:
      "Connects an EVM-compatible wallet address to the user account. The first wallet added automatically becomes the primary wallet.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["walletAddress"],
      properties: {
        walletAddress: {
          type: "string",
          example: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
          description: "EVM-compatible wallet address",
        },
        walletType: {
          type: "string",
          example: "METAMASK",
          enum: ["METAMASK", "WALLETCONNECT", "COINBASE", "OTHER"],
          description: "Wallet provider. Defaults to METAMASK",
        },
        chainId: {
          type: "integer",
          example: 1,
          description: "Chain ID (1=Ethereum, 137=Polygon, 56=BSC, etc.)",
        },
      },
    },
  })
  @ApiCreatedResponse({ description: "Wallet connected" })
  @ApiConflictResponse({ description: "Wallet already connected" })
  async connectWallet(
    @CurrentUser("sub") userId: string,
    @Body() dto: ConnectWalletDto,
  ) {
    return this.settingsService.connectWallet(userId, dto);
  }

  @Delete("wallet/:walletId")
  @ApiOperation({ summary: "Disconnect a wallet" })
  @ApiParam({ name: "walletId", description: "UUID of the wallet connection" })
  @ApiOkResponse({ description: "Wallet disconnected" })
  @ApiNotFoundResponse({ description: "Wallet not found" })
  async disconnectWallet(
    @Param("walletId") walletId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.settingsService.disconnectWallet(walletId, userId);
  }

  @Patch("wallet/:walletId/primary")
  @ApiOperation({ summary: "Set wallet as primary" })
  @ApiParam({ name: "walletId", description: "UUID of the wallet connection" })
  @ApiOkResponse({ description: "Primary wallet updated" })
  async setPrimaryWallet(
    @Param("walletId") walletId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.settingsService.setPrimaryWallet(walletId, userId);
  }

  // ─── Notifications ────────────────────────────────────────────────────────────

  @Get("notifications")
  @ApiOperation({
    summary: "Get notification preferences",
    description:
      "Returns per-type notification settings: APPLICATION_UPDATES, INTERVIEW_UPDATES, NEW_OPPORTUNITIES, MESSAGES.",
  })
  @ApiOkResponse({ description: "Notification preferences returned" })
  async getNotificationPreferences(@CurrentUser("sub") userId: string) {
    return this.settingsService.getNotificationPreferences(userId);
  }

  @Patch("notifications")
  @ApiOperation({
    summary: "Update a notification preference",
    description:
      "Toggles inApp and/or email delivery for a specific notification type. " +
      "Individual types: APPLICATION_UPDATES, INTERVIEW_UPDATES, NEW_OPPORTUNITIES, MESSAGES. " +
      "Researcher/Publisher types: CONTENT_ENGAGEMENT_ALERT, PLATFORM_ANNOUNCEMENTS, COLLABORATION_INVITATIONS, APPROVED_ARTICLES_ALERT.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["type", "inApp", "email"],
      properties: {
        type: {
          type: "string",
          example: "CONTENT_ENGAGEMENT_ALERT",
          enum: [
            "APPLICATION_UPDATES",
            "INTERVIEW_UPDATES",
            "NEW_OPPORTUNITIES",
            "MESSAGES",
            "CONTENT_ENGAGEMENT_ALERT",
            "PLATFORM_ANNOUNCEMENTS",
            "COLLABORATION_INVITATIONS",
            "APPROVED_ARTICLES_ALERT",
          ],
        },
        inApp: {
          type: "boolean",
          example: true,
          description: "Receive in-app notifications for this type",
        },
        email: {
          type: "boolean",
          example: false,
          description: "Receive email notifications for this type",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Preference updated" })
  async updateNotificationPreference(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateNotificationPreferenceDto,
  ) {
    return this.settingsService.updateNotificationPreference(userId, dto);
  }

  // ─── Preferences ──────────────────────────────────────────────────────────────

  @Get("preferences")
  @ApiOperation({ summary: "Get language and timezone preferences" })
  @ApiOkResponse({ description: "Preferences returned" })
  async getPreferences(@CurrentUser("sub") userId: string) {
    return this.settingsService.getPreferences(userId);
  }

  @Patch("preferences")
  @ApiOperation({
    summary: "Update language and timezone",
    description:
      "All fields are optional. Timezone must be a valid IANA timezone string.",
  })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          example: "Africa/Lagos",
          description:
            "IANA timezone (e.g. America/New_York, Europe/London, Asia/Tokyo)",
        },
        language: {
          type: "string",
          example: "en",
          description: "ISO 639-1 language code (e.g. en, fr, es, zh)",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Preferences updated" })
  async updatePreferences(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.settingsService.updatePreferences(userId, dto);
  }

  // ─── Privacy & Visibility ────────────────────────────────────────────────────

  @Get("privacy")
  @ApiOperation({ summary: "Get privacy settings" })
  @ApiOkResponse({ description: "Privacy settings returned" })
  async getPrivacy(@CurrentUser("sub") userId: string) {
    return this.settingsService.getPrivacy(userId);
  }

  @Patch("privacy")
  @ApiOperation({
    summary: "Update privacy settings",
    description:
      "Toggle public profile, activity history, wallet display, and metrics visibility. All fields optional.",
  })
  @ApiOkResponse({ description: "Privacy settings updated" })
  async updatePrivacy(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdatePrivacyDto,
  ) {
    return this.settingsService.updatePrivacy(userId, dto);
  }

  // ─── Integrations ─────────────────────────────────────────────────────────────

  @Get("integrations")
  @ApiOperation({
    summary: "Get social integrations",
    description:
      "Returns connection status for Twitter/X, Discord, and GitHub.",
  })
  @ApiOkResponse({ description: "Integration statuses returned" })
  async getIntegrations(@CurrentUser("sub") userId: string) {
    return this.settingsService.getIntegrations(userId);
  }

  @Post("integrations")
  @ApiOperation({
    summary: "Connect a social integration",
    description:
      "Connects Twitter/X, Discord, or GitHub by storing the username/handle. " +
      "Required for airdrop tasks that demand social proof (e.g. follow on Twitter). " +
      "The system uses the stored handle to verify task completion.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["provider", "username"],
      properties: {
        provider: {
          type: "string",
          enum: ["twitter", "discord", "github"],
          example: "twitter",
        },
        username: {
          type: "string",
          example: "@yusuf_web3",
          description: "Your handle/username on the platform",
        },
      },
    },
  })
  @ApiCreatedResponse({ description: "Integration connected" })
  async connectIntegration(
    @CurrentUser("sub") userId: string,
    @Body() dto: ConnectIntegrationDto,
  ) {
    return this.settingsService.connectIntegration(userId, dto);
  }

  @Delete("integrations/:provider")
  @ApiOperation({ summary: "Disconnect a social integration" })
  @ApiParam({
    name: "provider",
    description: "Provider name: twitter | discord | github",
  })
  @ApiOkResponse({ description: "Integration disconnected" })
  @ApiNotFoundResponse({ description: "Integration not connected" })
  async disconnectIntegration(
    @Param("provider") provider: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.settingsService.disconnectIntegration(userId, provider);
  }

  // ─── Appearance ────────────────────────────────────────────────────────────────

  @Get("appearance")
  @ApiOperation({ summary: "Get appearance settings (theme)" })
  @ApiOkResponse({ description: "Appearance settings returned" })
  async getAppearance(@CurrentUser("sub") userId: string) {
    return this.settingsService.getAppearance(userId);
  }

  @Patch("appearance")
  @ApiOperation({
    summary: "Update theme",
    description:
      "Switch between DARK and LIGHT mode. Preference is stored server-side and synced across devices.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["theme"],
      properties: {
        theme: { type: "string", enum: ["DARK", "LIGHT"], example: "DARK" },
      },
    },
  })
  @ApiOkResponse({ description: "Theme updated" })
  async updateAppearance(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateAppearanceDto,
  ) {
    return this.settingsService.updateAppearance(userId, dto);
  }

  // ─── Publishing References ────────────────────────────────────────────────────

  @Get("publishing-references")
  @ApiOperation({
    summary: "Get publishing reference settings",
    description:
      "Returns current state of displayAsVerified, allowCollaborators, and autoPublishArticles toggles.",
  })
  @ApiOkResponse({ description: "Publishing reference settings returned" })
  async getPublishingReferences(@CurrentUser("sub") userId: string) {
    return this.settingsService.getPublishingReferences(userId);
  }

  @Patch("publishing-references")
  @ApiOperation({
    summary: "Update publishing reference settings",
    description:
      "Toggle Display as Verified Publisher, Allow Collaborators, and Auto Publish Articles. " +
      "All fields optional — send only the toggles you want to change.",
  })
  @ApiOkResponse({ description: "Publishing reference settings updated" })
  async updatePublishingReferences(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdatePublishingReferencesDto,
  ) {
    return this.settingsService.updatePublishingReferences(userId, dto);
  }

  // ─── Danger Zone ──────────────────────────────────────────────────────────────

  @Post("danger/logout-all")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Logout from all other devices",
    description: "Invalidates all sessions except the current one.",
  })
  @ApiOkResponse({ description: "All other sessions terminated" })
  async logoutAllDevices(@CurrentUser() user: JwtPayload) {
    return this.settingsService.logoutAllDevices(user.sub, user.jti);
  }

  @Delete("danger/account")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Delete account",
    description:
      "Initiates a soft account deletion. The account is immediately deactivated and all active sessions are revoked. " +
      "All data is retained for 10 years and can be recovered by contacting support. " +
      "A deletion confirmation email is sent to the registered address. " +
      "This action cannot be undone by the user.",
  })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          example: "I no longer need this account.",
          maxLength: 500,
          description: "Optional reason for account deletion",
        },
      },
    },
  })
  @ApiOkResponse({
    description: "Account deletion scheduled",
    schema: {
      example: {
        message:
          "Account deletion scheduled. Your data will be retained for 10 years and can be recovered by contacting support.",
      },
    },
  })
  async deleteAccount(@CurrentUser("sub") userId: string) {
    return this.settingsService.deleteAccount(userId);
  }
}
