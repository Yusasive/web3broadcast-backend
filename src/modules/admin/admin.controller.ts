import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ReportTargetType } from "@prisma/client";
import { Response } from "express";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiParam,
  ApiBody,
} from "@nestjs/swagger";
import { AdminService } from "./admin.service";
import { AdminOverviewService } from "./admin-overview.service";
import { AdminUsersService } from "./admin-users.service";
import { AdminBadgesService } from "./admin-badges.service";
import { AdminAccountActionsService } from "./admin-account-actions.service";
import { AdminAccountRecoveryService } from "./admin-account-recovery.service";
import { AdminContentService } from "./admin-content.service";
import { AdminExternalSourcesService } from "./admin-external-sources.service";
import { AdminReportedContentService } from "./admin-reported-content.service";
import { AdminSyncedContentService } from "./admin-synced-content.service";
import { AdminManagementService } from "./admin-management.service";
import { AdminAuditService } from "./admin-audit.service";
import { AdminLoginHistoryService } from "./admin-login-history.service";
import { AdminMessagesService } from "./admin-messages.service";
import { AdminAnalyticsService } from "./admin-analytics.service";
import { AdminSiteSettingsService } from "./admin-site-settings.service";
import { AdminBannersService } from "./admin-banners.service";
import { AdminSocialPartnersService } from "./admin-social-partners.service";
import { AdminFooterService } from "./admin-footer.service";
import { AdminNotificationsService } from "./admin-notifications.service";
import { AdminProfileService } from "./admin-profile.service";
import {
  AdminOverviewQueryDto,
  BroadcastMessageDto,
  MODERATION_ENTITY_TYPES,
  ModerationQueueQueryDto,
  PlatformActivityQueryDto,
  ReviewModerationItemDto,
} from "./dto/admin-overview.dto";
import {
  AdminBulkUserActionDto,
  AdminDirectMessageDto,
  AdminInviteUserDto,
  AdminUsersQueryDto,
  AdminVerifyUserDto,
} from "./dto/admin-users.dto";
import {
  AdminBadgeRequestsQueryDto,
  AdminRevokedBadgesQueryDto,
  AdminVerifiedAccountsQueryDto,
  ManualBadgeGrantDto,
  RevokeBadgeDto,
} from "./dto/admin-badges.dto";
import {
  AccountActionReasonDto,
  AdminAccountActionHistoryQueryDto,
  AdminAccountActionsQueryDto,
  BulkAccountActionDto,
} from "./dto/admin-account-actions.dto";
import {
  AdminRecoveryQueryDto,
  ApproveRecoveryDto,
  BulkReviewRecoveryDto,
  InitiateRecoveryDto,
  RejectRecoveryDto,
  SaveRecoveryTemplateDto,
  UpdateRecoveryReviewDto,
  UpdateRecoverySettingsDto,
} from "./dto/admin-account-recovery.dto";
import {
  AdminContentArticlesQueryDto,
  BulkContentActionDto,
  DeleteArticleDto,
  HideArticleDto,
  UpdateAutoModerationRulesDto,
  UpdateContentPolicyDto,
  WarnAuthorDto,
} from "./dto/admin-content.dto";
import {
  AdminExternalSourcesQueryDto,
  AdminFeedArticlesQueryDto,
  AdminSyncLogsQueryDto,
  CreateExternalSourceDto,
  PauseExternalSourceDto,
  ResumeExternalSourceDto,
  TestConnectionDto,
  TestRetryExternalSourceDto,
  UpdateExternalSourceDto,
  UpdateGlobalFeedSettingsDto,
} from "./dto/admin-external-sources.dto";
import {
  AdminReportedContentQueryDto,
  AssignReviewerDto,
  DismissReportedContentDto,
  HideReportedContentDto,
  RemoveReportedContentDto,
  UpdateReportModerationRulesDto,
  WarnReportedAuthorDto,
} from "./dto/admin-reported-content.dto";
import {
  AdminPublishedSyncedQueryDto,
  AdminSyncedContentQueryDto,
  ApproveSyncedItemDto,
  BulkIgnoreSyncedDto,
  IgnoreSyncedItemDto,
  ProceedSyncedItemDto,
  PublishAllSyncedDto,
  PublishSyncedItemDto,
  UnpublishAllSyncedDto,
  UnpublishSyncedItemDto,
  UpdateReviewQueueSettingsDto,
  UpdateSyncedFieldsDto,
} from "./dto/admin-synced-content.dto";
import {
  AdminTeamQueryDto,
  ChangeAdminRoleDto,
  InviteAdminDto,
  SuspendAdminDto,
  UpdateAdminPermissionsDto,
} from "./dto/admin-management.dto";
import {
  AdminAuditQueryDto,
  EscalateAuditEventDto,
  ExportAuditLogDto,
  FlagAuditEventDto,
  FlagQueueFormalReviewDto,
  UpdateAuditAlertRulesDto,
  UpdateLogRetentionDto,
} from "./dto/admin-audit.dto";
import {
  AdminLoginHistoryQueryDto,
  BlockIpDto,
  FlagSessionDto,
  ResetAdmin2faDto,
  RevokeAllSessionsDto,
  TerminateSessionDto,
} from "./dto/admin-login-history.dto";
import {
  AdminMessagesQueryDto,
  ArchiveThreadDto,
  ComposeAdminMessageDto,
  CreateMessageTemplateDto,
  MuteThreadDto,
  ReplyThreadDto,
  SaveMessageDraftDto,
  SendPlatformBroadcastDto,
  SendThreadWarningDto,
  UpdateMessageTemplateDto,
} from "./dto/admin-messages.dto";
import {
  AdminAnalyticsQueryDto,
  AnalyticsDrilldownMetric,
} from "./dto/admin-analytics.dto";
import {
  AddSiteSectionDto,
  CreateSitePageDto,
  PublishSitePageDto,
  SavePageSectionsDto,
  UpdateSitePageSettingsDto,
  UpdateSiteSectionDto,
} from "./dto/admin-site-settings.dto";
import {
  AdminBannersQueryDto,
  CreateBannerDto,
  PauseBannerDto,
  UpdateBannerDto,
  UpdateBannerSettingsDto,
} from "./dto/admin-banners.dto";
import {
  CreatePartnerDto,
  CreateSocialLinkDto,
  MoveSocialLinkDto,
  TogglePartnerFeatureDto,
  UpdatePartnerDto,
  UpdateSocialLinkDto,
  UpdateSocialPartnersSettingsDto,
} from "./dto/admin-social-partners.dto";
import { UpdateFooterConfigDto } from "./dto/admin-footer.dto";
import {
  AdminNotificationsQueryDto,
  BulkNotificationIdsDto,
  EscalateNotificationDto,
  ToggleNotificationArchiveDto,
  ToggleNotificationReadDto,
  UpdateAdminNotificationPreferencesDto,
} from "./dto/admin-notifications.dto";
import {
  ChangeAdminPasswordDto,
  CreateAdminApiKeyDto,
  UpdateAdminContactDto,
  UpdateAdminDashboardPreferencesDto,
  UpdateAdminPersonalInfoDto,
  UpdateAdminSocialsDto,
} from "./dto/admin-profile.dto";
import {
  UserRole,
  CurrentUser,
  Auth,
  RequireAdminPermission,
  SuperAdminOnly,
} from "../../common/decorators";
import { AdminPermissionGuard } from "../../common/guards";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Admin")
@Controller("admin")
@Auth(UserRole.ADMIN)
@UseGuards(AdminPermissionGuard)
@ApiUnauthorizedResponse({
  description: "Unauthorized — invalid or missing access token",
})
@ApiForbiddenResponse({ description: "Forbidden — Admin role required" })
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly adminOverviewService: AdminOverviewService,
    private readonly adminUsersService: AdminUsersService,
    private readonly adminBadgesService: AdminBadgesService,
    private readonly adminAccountActionsService: AdminAccountActionsService,
    private readonly adminAccountRecoveryService: AdminAccountRecoveryService,
    private readonly adminContentService: AdminContentService,
    private readonly adminExternalSourcesService: AdminExternalSourcesService,
    private readonly adminReportedContentService: AdminReportedContentService,
    private readonly adminSyncedContentService: AdminSyncedContentService,
    private readonly adminManagementService: AdminManagementService,
    private readonly adminAuditService: AdminAuditService,
    private readonly adminLoginHistoryService: AdminLoginHistoryService,
    private readonly adminMessagesService: AdminMessagesService,
    private readonly adminAnalyticsService: AdminAnalyticsService,
    private readonly adminSiteSettingsService: AdminSiteSettingsService,
    private readonly adminBannersService: AdminBannersService,
    private readonly adminSocialPartnersService: AdminSocialPartnersService,
    private readonly adminFooterService: AdminFooterService,
    private readonly adminNotificationsService: AdminNotificationsService,
    private readonly adminProfileService: AdminProfileService,
  ) {}

  @Get("dashboard")
  @ApiOperation({
    summary: "Admin dashboard overview",
    description:
      "Returns aggregated overview data for the admin dashboard: KPIs with period deltas, role counts, 14-day user registration trend, user distribution by role, moderation queue preview, pending verification requests, recent platform activity, live platform health metrics, and recently registered users.",
  })
  @ApiOkResponse({ description: "Dashboard overview returned successfully" })
  async getDashboard(@Query() query: AdminOverviewQueryDto) {
    return this.adminOverviewService.getOverview(query);
  }

  @Get("health")
  @ApiOperation({
    summary: "Live platform health diagnostics",
    description:
      "Returns live uncached system health metrics: API uptime, server CPU load, memory usage, PostgreSQL latency, Redis cache latency, CDN/storage status, and search index document count.",
  })
  @ApiOkResponse({ description: "Platform health metrics returned" })
  async getPlatformHealth() {
    return this.adminOverviewService.getPlatformHealth();
  }

  @Get("moderation-queue")
  @ApiOperation({
    summary: "List pending moderation queue items",
    description:
      "Returns a paginated list of all content awaiting admin approval across articles, research papers, jobs, airdrops, ambassador programs, and projects.",
  })
  @ApiOkResponse({ description: "Moderation queue returned successfully" })
  async getModerationQueue(@Query() query: ModerationQueueQueryDto) {
    return this.adminOverviewService.getModerationQueue(query);
  }

  @Post("moderation-queue/:entityType/:id/review")
  @ApiOperation({
    summary: "Approve or reject a moderation queue item",
    description:
      "Approves (publishes) or rejects (returns to draft) a pending item of any supported moderation type (article, research, job, airdrop, ambassador, project). Notifies the author and writes an audit log entry.",
  })
  @ApiParam({
    name: "entityType",
    enum: MODERATION_ENTITY_TYPES,
    description: "Type of content entity being reviewed",
  })
  @ApiParam({ name: "id", description: "UUID of the content entity" })
  @ApiOkResponse({ description: "Moderation item reviewed successfully" })
  @ApiNotFoundResponse({ description: "Content entity not found" })
  @ApiBadRequestResponse({ description: "Invalid entityType or decision" })
  async reviewModerationItem(
    @Param("entityType") entityType: string,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ReviewModerationItemDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminOverviewService.reviewModerationItem(
      entityType,
      id,
      dto.decision,
      actorId,
      dto.note,
    );
  }

  @Get("activity")
  @ApiOperation({
    summary: "Platform activity feed",
    description:
      "Returns a unified, chronologically ordered feed of platform events: badge verification requests, content submissions/publications, research reports, flagged accounts, and admin audit events.",
  })
  @ApiOkResponse({ description: "Platform activity feed returned" })
  async getPlatformActivity(@Query() query: PlatformActivityQueryDto) {
    return this.adminOverviewService.getPlatformActivity(query);
  }

  @Post("broadcast")
  @RequireAdminPermission("messaging.broadcast")
  @ApiOperation({
    summary: "Broadcast platform-wide internal message",
    description:
      "Sends a platform-wide internal message to all active users (or selected roles). Appears in every recipient's inbox and triggers an in-app notification. Recorded in the audit log.",
  })
  @ApiOkResponse({ description: "Broadcast message sent successfully" })
  @ApiBadRequestResponse({ description: "Message cannot be empty" })
  async sendBroadcast(
    @Body() dto: BroadcastMessageDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminOverviewService.sendBroadcast(dto, actorId);
  }

  @Get("users")
  @ApiOperation({
    summary: "List all users with KPI summary",
    description:
      "Returns the 5 role KPI cards (with 30-day growth deltas) and a paginated list of users. Supports search by name, email, or @handle; filtering by role and status (ACTIVE, PENDING, FROZEN, HIDDEN, FLAGGED); and sorting (newest, oldest, name_asc, most_active).",
  })
  @ApiOkResponse({ description: "Paginated user list and summary returned" })
  async getUsers(@Query() query: AdminUsersQueryDto) {
    return this.adminUsersService.getUsers(query);
  }

  @Get("users/summary")
  @ApiOperation({
    summary: "User role counts and growth KPIs",
    description:
      "Returns total user count and per-role counts with 30-day period growth percentages.",
  })
  @ApiOkResponse({ description: "User summary KPIs returned" })
  async getUsersSummary() {
    return this.adminUsersService.getUsersSummary();
  }

  @Get("users/export")
  @ApiOperation({
    summary: "Export filtered users as CSV",
    description:
      "Downloads a CSV file of users matching the current role, status, search, and sort filters (up to 5,000 rows).",
  })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportUsers(@Query() query: AdminUsersQueryDto, @Res() res: Response) {
    const csv = await this.adminUsersService.exportUsersCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="users-export.csv"',
    );
    res.send(csv);
  }

  @Post("users/invite")
  @ApiOperation({
    summary: "Invite a new user",
    description:
      "Sends an onboarding invitation email to a new user. When role is RESEARCHER, uses the token-gated researcher invite flow.",
  })
  @ApiOkResponse({ description: "Invitation sent successfully" })
  @ApiBadRequestResponse({
    description: "Active account already exists with this email",
  })
  async inviteUser(
    @Body() dto: AdminInviteUserDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminUsersService.inviteUser(dto, actorId);
  }

  @Post("users/bulk-action")
  @ApiOperation({
    summary: "Apply bulk action to selected users",
    description:
      "Applies FREEZE, HIDE, MESSAGE, or DELETE to 1–200 selected user accounts in one operation. Recorded in the audit log.",
  })
  @ApiOkResponse({ description: "Bulk action completed" })
  @ApiBadRequestResponse({
    description: "Invalid selection or missing message",
  })
  async bulkUserAction(
    @Body() dto: AdminBulkUserActionDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminUsersService.bulkAction(dto, actorId);
  }

  @Get("users/:userId")
  @ApiOperation({
    summary: "Get user detail for admin drawer",
    description:
      "Returns full user profile metadata, email, country, joined/last-seen timestamps, activity score, content breakdown, and recent activity feed.",
  })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "User detail returned" })
  @ApiNotFoundResponse({ description: "User not found" })
  async getUserDetail(@Param("userId", new ParseUUIDPipe()) userId: string) {
    return this.adminUsersService.getUserDetail(userId);
  }

  @Patch("users/:userId/verify")
  @ApiOperation({
    summary: "Grant or revoke verified badge",
    description:
      "Sets the user's isVerified flag, auto-approves any pending verification request when granting, notifies the user, and records an audit log entry.",
  })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "Verification status updated" })
  @ApiNotFoundResponse({ description: "User not found" })
  async verifyUser(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AdminVerifyUserDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminUsersService.setUserVerified(userId, dto, actorId);
  }

  @Post("users/:userId/message")
  @ApiOperation({
    summary: "Send direct admin message to a user",
    description:
      "Delivers an internal system message into the user's inbox and triggers an in-app notification. Recorded in the audit log.",
  })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "Message sent successfully" })
  @ApiNotFoundResponse({ description: "User not found" })
  async messageUser(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AdminDirectMessageDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminUsersService.messageUser(userId, dto, actorId);
  }

  @Patch("users/:userId/status")
  @ApiOperation({
    summary: "Update user status",
    description:
      "Freezes, unfreezes, hides, or deactivates a user account. The acting admin is recorded in the audit log.",
  })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["status"],
      properties: {
        status: {
          type: "string",
          enum: ["ACTIVE", "FROZEN", "HIDDEN", "DEACTIVATED"],
          description: "New account status to apply",
        },
      },
    },
  })
  @ApiOkResponse({ description: "User status updated successfully" })
  @ApiNotFoundResponse({ description: "User not found" })
  @ApiBadRequestResponse({ description: "Invalid status value" })
  async updateUserStatus(
    @Param("userId") userId: string,
    @Body("status") status: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.updateUserStatus(userId, status, actorId);
  }

  @Delete("users/:userId")
  @ApiOperation({
    summary: "Soft delete user",
    description:
      "Marks a user account as deleted without removing data from the database. Recorded in the audit log.",
  })
  @ApiParam({ name: "userId", description: "UUID of the user to delete" })
  @ApiOkResponse({ description: "User deleted successfully" })
  @ApiNotFoundResponse({ description: "User not found" })
  async deleteUser(
    @Param("userId") userId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.deleteUser(userId, actorId);
  }

  @Post("researchers/invite")
  @ApiOperation({
    summary: "Invite a researcher",
    description:
      "Sends an invitation email to the given address. The recipient must use the invite token to register as a researcher. Tokens expire after 7 days.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["email"],
      properties: {
        email: {
          type: "string",
          example: "researcher@university.edu",
          description: "Email address to invite",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Invitation sent successfully" })
  @ApiBadRequestResponse({
    description: "Active account already exists with this email",
  })
  async inviteResearcher(
    @Body("email") email: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.inviteResearcher(email, actorId);
  }

  @Get("archived-users")
  @ApiOperation({
    summary: "List archived users",
    description:
      "Returns all users whose accounts were archived when they re-registered after deletion. Only accessible by admins.",
  })
  @ApiOkResponse({ description: "Archived users returned successfully" })
  async getArchivedUsers(@Query() query: PaginationQueryDto) {
    return this.adminService.getArchivedUsers(query);
  }

  @Get("archived-users/:userId/activity")
  @ApiOperation({
    summary: "Get archived user full activity",
    description:
      "Returns the complete activity history of an archived user — articles, jobs, applications, airdrops, projects, wallet connections, and audit logs.",
  })
  @ApiParam({ name: "userId", description: "UUID of the archived user" })
  @ApiOkResponse({
    description: "Archived user activity returned successfully",
  })
  @ApiNotFoundResponse({ description: "Archived user not found" })
  async getArchivedUserActivity(@Param("userId") userId: string) {
    return this.adminService.getArchivedUserActivity(userId);
  }

  @Get("feature-flags")
  @ApiOperation({
    summary: "List feature flags",
    description:
      "Returns all platform feature flags and their current enabled/disabled state.",
  })
  @ApiOkResponse({ description: "Feature flags returned successfully" })
  async getFeatureFlags() {
    return this.adminService.getFeatureFlags();
  }

  @Patch("feature-flags/:key")
  @ApiOperation({
    summary: "Toggle feature flag",
    description:
      "Enables or disables a named feature flag. Changes are recorded in the audit log.",
  })
  @ApiParam({
    name: "key",
    description: "Feature flag key identifier (e.g. 'enable_airdrops')",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["value"],
      properties: {
        value: {
          type: "boolean",
          description: "true to enable, false to disable",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Feature flag updated successfully" })
  @ApiNotFoundResponse({ description: "Feature flag not found" })
  async toggleFeatureFlag(
    @Param("key") key: string,
    @Body("value") value: boolean,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.toggleFeatureFlag(key, value, actorId);
  }

  @Post("moderate")
  @ApiOperation({
    summary: "Moderate content",
    description:
      "Performs a moderation action (delete, feature, or unfeature) on a given content entity. Supported entity types: article, job, airdrop, ambassador, project, research.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["entityType", "entityId", "action"],
      properties: {
        entityType: {
          type: "string",
          enum: [
            "article",
            "job",
            "airdrop",
            "ambassador",
            "project",
            "research",
          ],
          description: "Type of content entity to moderate",
        },
        entityId: { type: "string", description: "UUID of the target entity" },
        action: {
          type: "string",
          enum: ["delete", "feature", "unfeature"],
          description: "Moderation action to perform",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Moderation action applied successfully" })
  @ApiNotFoundResponse({ description: "Entity not found" })
  @ApiBadRequestResponse({ description: "Invalid entityType or action" })
  async moderateContent(
    @Body() data: { entityType: string; entityId: string; action: string },
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.moderateContent(
      data.entityType,
      data.entityId,
      data.action,
      actorId,
    );
  }

  @Post("articles/:id/review")
  @ApiOperation({
    summary: "Review a submitted article",
    description:
      "Approves (publishes) or requests changes (returns to draft) on an " +
      "article, e.g. one submitted for review. Posts a message to the " +
      "article's editorial review conversation with the given note, or a " +
      "default message if no note is given.",
  })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["decision"],
      properties: {
        decision: { type: "string", enum: ["APPROVE", "REQUEST_CHANGES"] },
        note: { type: "string" },
      },
    },
  })
  @ApiOkResponse({ description: "Article reviewed" })
  @ApiNotFoundResponse({ description: "Article not found" })
  async reviewArticle(
    @Param("id") id: string,
    @Body() data: { decision: "APPROVE" | "REQUEST_CHANGES"; note?: string },
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.reviewArticle(
      id,
      actorId,
      data.decision,
      data.note,
    );
  }

  @Get("team")
  @ApiOperation({
    summary: "List admin team, pending invites, KPIs, and RBAC catalog",
    description:
      "Returns the 4 KPI cards (totalAdmins, activeNow, pendingInvites, suspended), role tab counts, permission catalog, and paginated admin roster + pending invites.",
  })
  @ApiOkResponse({ description: "Admin team returned" })
  async listAdminTeam(@Query() query: AdminTeamQueryDto) {
    return this.adminManagementService.listTeam(query);
  }

  @Get("team/catalog")
  @ApiOperation({
    summary: "Get 7-section permission catalog and role templates",
  })
  @ApiOkResponse({ description: "RBAC catalog returned" })
  getAdminRbacCatalog() {
    return this.adminManagementService.getCatalog();
  }

  @Post("team/invite")
  @SuperAdminOnly()
  @ApiOperation({
    summary: "Invite a new administrator",
    description:
      "Creates a 7-day admin invite with a role template (and optional custom permissions) and emails the onboarding link.",
  })
  @ApiOkResponse({ description: "Admin invite sent" })
  async inviteAdmin(
    @Body() dto: InviteAdminDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminManagementService.inviteAdmin(dto, actorId);
  }

  @Delete("team/invites/:inviteId")
  @SuperAdminOnly()
  @ApiOperation({ summary: "Revoke / cancel a pending admin invite" })
  @ApiParam({ name: "inviteId", description: "Admin invite UUID" })
  @ApiOkResponse({ description: "Admin invite revoked" })
  async revokeAdminInvite(
    @Param("inviteId", new ParseUUIDPipe()) inviteId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminManagementService.revokeInvite(inviteId, actorId);
  }

  @Get("team/:adminId")
  @ApiOperation({
    summary: "Get admin detail and 7-section permissions matrix",
  })
  @ApiParam({ name: "adminId", description: "Admin user UUID" })
  @ApiOkResponse({ description: "Admin detail returned" })
  async getAdminDetail(@Param("adminId", new ParseUUIDPipe()) adminId: string) {
    return this.adminManagementService.getAdminDetail(adminId);
  }

  @Put("team/:adminId/permissions")
  @SuperAdminOnly()
  @ApiOperation({
    summary: "Save granular permissions for an admin",
    description:
      "Updates the admin's granular permissions across the 7 sections. Super Administrators cannot be restricted.",
  })
  @ApiParam({ name: "adminId", description: "Admin user UUID" })
  @ApiOkResponse({ description: "Permissions updated" })
  async updateAdminPermissions(
    @Param("adminId", new ParseUUIDPipe()) adminId: string,
    @Body() dto: UpdateAdminPermissionsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminManagementService.updatePermissions(adminId, dto, actorId);
  }

  @Patch("team/:adminId/role")
  @SuperAdminOnly()
  @ApiOperation({
    summary: "Change an admin's role template",
    description:
      "Assigns a new role template. Set replacePermissions to true to overwrite existing custom permissions with the role preset.",
  })
  @ApiParam({ name: "adminId", description: "Admin user UUID" })
  @ApiOkResponse({ description: "Admin role updated" })
  async changeAdminRole(
    @Param("adminId", new ParseUUIDPipe()) adminId: string,
    @Body() dto: ChangeAdminRoleDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminManagementService.changeRole(adminId, dto, actorId);
  }

  @Post("team/:adminId/suspend")
  @SuperAdminOnly()
  @ApiOperation({
    summary: "Suspend an admin account",
    description:
      "Freezes the admin account, terminates all active sessions immediately, emails the admin, and records reason + internal note.",
  })
  @ApiParam({ name: "adminId", description: "Admin user UUID" })
  @ApiOkResponse({ description: "Admin suspended" })
  async suspendAdmin(
    @Param("adminId", new ParseUUIDPipe()) adminId: string,
    @Body() dto: SuspendAdminDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminManagementService.suspendAdmin(adminId, dto, actorId);
  }

  @Post("team/:adminId/unsuspend")
  @SuperAdminOnly()
  @ApiOperation({
    summary: "Unsuspend an admin account and restore saved permissions",
  })
  @ApiParam({ name: "adminId", description: "Admin user UUID" })
  @ApiOkResponse({ description: "Admin access reinstated" })
  async unsuspendAdmin(
    @Param("adminId", new ParseUUIDPipe()) adminId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminManagementService.unsuspendAdmin(adminId, actorId);
  }

  @Get("synced-content")
  @ApiOperation({
    summary: "List synced content queue",
    description:
      "Returns 6 content-type KPI cards, state pill counts, source options, and paginated synced items filtered by contentType, state (PENDING, PREVIEWED, APPROVED, IGNORED, ERROR), sourceId, search, and sort.",
  })
  @ApiOkResponse({ description: "Synced content queue returned" })
  async listSyncedContent(@Query() query: AdminSyncedContentQueryDto) {
    return this.adminSyncedContentService.listItems(query);
  }

  @Get("synced-content/summary")
  @ApiOperation({ summary: "Synced content KPIs, state counts, and sources" })
  @ApiOkResponse({ description: "Synced content summary returned" })
  async getSyncedContentSummary() {
    return this.adminSyncedContentService.getSummary();
  }

  @Get("synced-content/proceed-queue")
  @ApiOperation({
    summary: "Get sequential Proceed All pending items queue",
    description:
      "Returns the breakdown across the 6 content types and ordered pending items with pre-filled fieldMapping payloads for the Proceed All modal.",
  })
  @ApiOkResponse({ description: "Proceed queue returned" })
  async getSyncedProceedQueue(@Query() query: AdminSyncedContentQueryDto) {
    return this.adminSyncedContentService.getProceedQueue(query);
  }

  @Get("synced-content/settings")
  @ApiOperation({ summary: "Get Review Queue settings" })
  @ApiOkResponse({ description: "Review queue settings returned" })
  async getSyncedReviewQueueSettings() {
    return this.adminSyncedContentService.getReviewQueueSettings();
  }

  @Put("synced-content/settings")
  @ApiOperation({ summary: "Save Review Queue settings" })
  @ApiOkResponse({ description: "Review queue settings saved" })
  async saveSyncedReviewQueueSettings(
    @Body() dto: UpdateReviewQueueSettingsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.saveReviewQueueSettings(dto, actorId);
  }

  @Post("synced-content/publish-all")
  @RequireAdminPermission("smart_sync.publish")
  @ApiOperation({
    summary: "Publish all pending synced items to the platform",
    description:
      "Publishes all pending/previewed synced items (or selected ids) directly to their respective platform tables using their synced/edited fields.",
  })
  @ApiOkResponse({ description: "Pending synced items published" })
  async publishAllSyncedContent(
    @Body() dto: PublishAllSyncedDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.publishAll(dto, actorId);
  }

  @Get("synced-content/published")
  @ApiOperation({
    summary: "Published Smart Sync content analytics and list",
    description:
      "Returns 5 KPI cards, 14-day viewsOverTime chart, publishedByType distribution, tab counts, and paginated published synced content with views, extClicks, CTR, and stale flags.",
  })
  @ApiOkResponse({ description: "Published synced content returned" })
  async listPublishedSyncedContent(
    @Query() query: AdminPublishedSyncedQueryDto,
  ) {
    return this.adminSyncedContentService.listPublishedContent(query);
  }

  @Get("synced-content/published/export")
  @ApiOperation({ summary: "Export published synced content as CSV" })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportPublishedSyncedContent(
    @Query() query: AdminPublishedSyncedQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminSyncedContentService.exportPublishedCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="published-synced-content.csv"',
    );
    res.send(csv);
  }

  @Post("synced-content/published/refresh-stats")
  @ApiOperation({ summary: "Invalidate cache and refresh published stats" })
  @ApiOkResponse({ description: "Published stats refreshed" })
  async refreshPublishedSyncedStats(
    @Query() query: AdminPublishedSyncedQueryDto,
  ) {
    await this.adminSyncedContentService.invalidateCaches();
    return this.adminSyncedContentService.listPublishedContent(query);
  }

  @Post("synced-content/published/unpublish-all")
  @ApiOperation({
    summary: "Unpublish all published Smart Sync content",
    description:
      "Hides all published synced items (or filtered by contentType/ids) and returns them to Pending state while preserving analytics.",
  })
  @ApiOkResponse({ description: "Published synced items unpublished" })
  async unpublishAllPublishedSynced(
    @Body() dto: UnpublishAllSyncedDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.unpublishAllPublished(dto, actorId);
  }

  @Get("synced-content/published/:id")
  @ApiOperation({
    summary: "Published synced content detail drawer with 14-day views chart",
  })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Published item detail returned" })
  async getPublishedSyncedDetail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminSyncedContentService.getPublishedItemDetail(id);
  }

  @Post("synced-content/ignore-all")
  @ApiOperation({ summary: "Bulk ignore selected or pending synced items" })
  @ApiOkResponse({ description: "Synced items ignored" })
  async ignoreAllSyncedContent(
    @Body() dto: BulkIgnoreSyncedDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.ignoreAll(dto, actorId);
  }

  @Get("synced-content/:id")
  @ApiOperation({ summary: "Get synced content item detail and field mapping" })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Synced item detail returned" })
  async getSyncedContentDetail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminSyncedContentService.getItemDetail(id);
  }

  @Post("synced-content/:id/preview")
  @ApiOperation({
    summary: "Open full preview and mark item as Previewed",
  })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Item marked previewed and returned" })
  async previewSyncedContent(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminSyncedContentService.markPreviewed(id);
  }

  @Post("synced-content/:id/proceed")
  @ApiOperation({
    summary: "Proceed to create form with pre-filled fields and optional notes",
    description:
      "Saves optional additionalNotes, marks Pending items as Previewed, and returns targetFormRoute and prefillFields for the content-type create form.",
  })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Pre-filled create form payload returned" })
  async proceedSyncedContent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ProceedSyncedItemDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.proceedToCreateForm(id, dto, actorId);
  }

  @Patch("synced-content/:id/fields")
  @ApiOperation({
    summary: "Edit synced item fields inline before publishing",
  })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Synced item fields updated" })
  async updateSyncedContentFields(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSyncedFieldsDto,
  ) {
    return this.adminSyncedContentService.updateFields(id, dto);
  }

  @Post("synced-content/:id/publish")
  @RequireAdminPermission("smart_sync.publish")
  @ApiOperation({
    summary: "Confirm & publish a synced item directly to the platform",
    description:
      "Applies any edited fields, creates the live platform entity (Article, Event, JobPost, Airdrop, Bounty, or AmbassadorProgram), and marks the synced item Approved.",
  })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Synced item published to platform" })
  async publishSyncedContent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: PublishSyncedItemDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.publishItem(id, dto, actorId);
  }

  @Post("synced-content/:id/approve")
  @ApiOperation({
    summary: "Approve / publish a synced content item",
    description:
      "Marks the synced item Approved and links the created platform entity (or auto-publishes a news article when contentType is ARTICLES_NEWS).",
  })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Synced item approved" })
  async approveSyncedContent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ApproveSyncedItemDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.approveItem(id, dto, actorId);
  }

  @Post("synced-content/:id/unpublish")
  @ApiOperation({
    summary: "Unpublish an approved synced content item",
    description:
      "Moves the linked platform entity back to draft and returns the synced item to Pending while preserving analytics.",
  })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Synced item unpublished" })
  async unpublishSyncedContent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UnpublishSyncedItemDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.unpublishItem(id, actorId, dto);
  }

  @Post("synced-content/:id/ignore")
  @ApiOperation({ summary: "Ignore / archive a synced content item" })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Synced item ignored" })
  async ignoreSyncedContent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: IgnoreSyncedItemDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.ignoreItem(id, dto, actorId);
  }

  @Get("synced-content/:id/duplicates")
  @ApiOperation({
    summary: "Check for duplicate content across queue and platform",
  })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Duplicate check results returned" })
  async checkSyncedContentDuplicates(
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.adminSyncedContentService.checkDuplicates(id);
  }

  @Delete("synced-content/:id")
  @ApiOperation({ summary: "Permanently delete a synced content item" })
  @ApiParam({ name: "id", description: "Synced item UUID" })
  @ApiOkResponse({ description: "Synced item deleted" })
  async deleteSyncedContent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSyncedContentService.deleteItem(id, actorId);
  }

  @Get("reported-content")
  @ApiOperation({
    summary: "List grouped reported content queue",
    description:
      "Returns 6 KPI cards, content-type tab counts, severity pill counts, and paginated reported content items grouped by entity across ARTICLE, JOB, EVENT, AIRDROP, AMBASSADOR, BOUNTY, RESEARCH, and PROJECT.",
  })
  @ApiOkResponse({ description: "Reported content queue returned" })
  async listReportedContent(@Query() query: AdminReportedContentQueryDto) {
    return this.adminReportedContentService.listReportedContent(query);
  }

  @Get("reported-content/summary")
  @ApiOperation({
    summary: "Reported content KPIs, tab counts, and severity counts",
  })
  @ApiOkResponse({ description: "Reported content summary returned" })
  async getReportedContentSummary() {
    return this.adminReportedContentService.getSummary();
  }

  @Get("reported-content/reviewers")
  @ApiOperation({ summary: "List available admin reviewers" })
  @ApiOkResponse({ description: "Admin reviewers returned" })
  async listReportedContentReviewers() {
    return this.adminReportedContentService.listReviewers();
  }

  @Post("reported-content/assign-reviewer")
  @ApiOperation({
    summary: "Assign an admin reviewer to pending reports",
    description:
      "Assigns an admin to ALL_PENDING, CRITICAL_ONLY, or SELECTED reported items and notifies them.",
  })
  @ApiOkResponse({ description: "Reviewer assigned" })
  async assignReportedContentReviewer(
    @Body() dto: AssignReviewerDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminReportedContentService.assignReviewer(dto, actorId);
  }

  @Get("reported-content/rules")
  @ApiOperation({ summary: "Get report auto-escalation moderation rules" })
  @ApiOkResponse({ description: "Moderation rules returned" })
  async getReportedContentRules() {
    return this.adminReportedContentService.getModerationRules();
  }

  @Put("reported-content/rules")
  @ApiOperation({ summary: "Save report auto-escalation moderation rules" })
  @ApiOkResponse({ description: "Moderation rules saved" })
  async saveReportedContentRules(
    @Body() dto: UpdateReportModerationRulesDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminReportedContentService.saveModerationRules(dto, actorId);
  }

  @Get("reported-content/:targetType/:targetId")
  @ApiOperation({
    summary: "Get reported content detail panel",
    description:
      "Returns content preview, author prior reports count, report reasons breakdown with percentages, and full list of reporters.",
  })
  @ApiParam({ name: "targetType", enum: ReportTargetType })
  @ApiParam({ name: "targetId", description: "Target content UUID" })
  @ApiOkResponse({ description: "Reported content detail returned" })
  async getReportedContentDetail(
    @Param("targetType", new ParseEnumPipe(ReportTargetType))
    targetType: ReportTargetType,
    @Param("targetId", new ParseUUIDPipe()) targetId: string,
  ) {
    return this.adminReportedContentService.getReportedContentDetail(
      targetType,
      targetId,
    );
  }

  @Post("reported-content/:targetType/:targetId/remove")
  @RequireAdminPermission("content.delete")
  @ApiOperation({
    summary: "Remove reported content and notify author",
    description:
      "Soft-deletes the reported entity, resolves open reports, notifies the author, and optionally freezes the author account.",
  })
  @ApiParam({ name: "targetType", enum: ReportTargetType })
  @ApiParam({ name: "targetId", description: "Target content UUID" })
  @ApiOkResponse({ description: "Reported content removed" })
  async removeReportedContent(
    @Param("targetType", new ParseEnumPipe(ReportTargetType))
    targetType: ReportTargetType,
    @Param("targetId", new ParseUUIDPipe()) targetId: string,
    @Body() dto: RemoveReportedContentDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminReportedContentService.removeReportedContent(
      targetType,
      targetId,
      dto,
      actorId,
    );
  }

  @Post("reported-content/:targetType/:targetId/hide")
  @ApiOperation({ summary: "Temporarily hide reported content" })
  @ApiParam({ name: "targetType", enum: ReportTargetType })
  @ApiParam({ name: "targetId", description: "Target content UUID" })
  @ApiOkResponse({ description: "Reported content hidden" })
  async hideReportedContent(
    @Param("targetType", new ParseEnumPipe(ReportTargetType))
    targetType: ReportTargetType,
    @Param("targetId", new ParseUUIDPipe()) targetId: string,
    @Body() dto: HideReportedContentDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminReportedContentService.hideReportedContent(
      targetType,
      targetId,
      dto,
      actorId,
    );
  }

  @Post("reported-content/:targetType/:targetId/dismiss")
  @ApiOperation({ summary: "Dismiss open reports on a content item" })
  @ApiParam({ name: "targetType", enum: ReportTargetType })
  @ApiParam({ name: "targetId", description: "Target content UUID" })
  @ApiOkResponse({ description: "Reports dismissed" })
  async dismissReportedContent(
    @Param("targetType", new ParseEnumPipe(ReportTargetType))
    targetType: ReportTargetType,
    @Param("targetId", new ParseUUIDPipe()) targetId: string,
    @Body() dto: DismissReportedContentDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminReportedContentService.dismissReportedContent(
      targetType,
      targetId,
      dto,
      actorId,
    );
  }

  @Post("reported-content/:targetType/:targetId/warn-author")
  @ApiOperation({
    summary: "Warn the author of reported content",
    description:
      "Records a permanent warning, notifies the author, and auto-freezes their account once warnings reach the configured threshold (default 3).",
  })
  @ApiParam({ name: "targetType", enum: ReportTargetType })
  @ApiParam({ name: "targetId", description: "Target content UUID" })
  @ApiOkResponse({ description: "Author warned" })
  async warnReportedAuthor(
    @Param("targetType", new ParseEnumPipe(ReportTargetType))
    targetType: ReportTargetType,
    @Param("targetId", new ParseUUIDPipe()) targetId: string,
    @Body() dto: WarnReportedAuthorDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminReportedContentService.warnReportedAuthor(
      targetType,
      targetId,
      dto,
      actorId,
    );
  }

  @Get("external-sources")
  @ApiOperation({
    summary: "External sources / Smart Syncing overview and filtered sources",
    description:
      "Returns the 4 KPI cards, connected RSS/API/Atom/JSON sources (filterable by search, status, contentType, and sort), and global feed settings.",
  })
  @ApiOkResponse({ description: "External sources overview returned" })
  async getExternalSourcesOverview(
    @Query() query: AdminExternalSourcesQueryDto,
  ) {
    return this.adminExternalSourcesService.getOverview(query);
  }

  @Post("external-sources")
  @ApiOperation({
    summary: "Add new external / smart-sync source",
    description:
      "Connects a new RSS 2.0, Atom 1.0, or JSON API source with content types, optional API key, and optional immediate sync.",
  })
  @ApiOkResponse({ description: "External source created" })
  async createExternalSource(
    @Body() dto: CreateExternalSourceDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.createSource(dto, actorId);
  }

  @Post("external-sources/test-connection")
  @ApiOperation({
    summary: "Test URL connection before adding or retrying a source",
    description:
      "Fetches and validates an RSS, Atom, or JSON endpoint (with optional Bearer API key) and returns detected format, item count, and content preview.",
  })
  @ApiOkResponse({ description: "Connection test result returned" })
  async testExternalSourceConnection(@Body() dto: TestConnectionDto) {
    return this.adminExternalSourcesService.testConnection(dto);
  }

  @Post("external-sources/sync-all")
  @ApiOperation({
    summary: "Sync all active connected sources",
    description:
      "Triggers an immediate sync across every active enabled external source.",
  })
  @ApiOkResponse({ description: "All active sources synced" })
  async syncAllExternalSources(@CurrentUser("sub") actorId: string) {
    return this.adminExternalSourcesService.syncAllSources(actorId);
  }

  @Get("external-sources/summary")
  @ApiOperation({ summary: "External sources KPI summary" })
  @ApiOkResponse({ description: "Summary KPIs returned" })
  async getExternalSourcesSummary() {
    return this.adminExternalSourcesService.getSummary();
  }

  @Get("external-sources/settings")
  @ApiOperation({ summary: "Get global external feed settings" })
  @ApiOkResponse({ description: "Global feed settings returned" })
  async getGlobalFeedSettings() {
    return this.adminExternalSourcesService.getSettings();
  }

  @Patch("external-sources/settings")
  @ApiOperation({ summary: "Update global external feed settings" })
  @ApiOkResponse({ description: "Global feed settings updated" })
  async updateGlobalFeedSettings(
    @Body() dto: UpdateGlobalFeedSettingsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.updateSettings(dto, actorId);
  }

  @Get("external-sources/articles")
  @ApiOperation({
    summary: "List incoming feed articles",
    description:
      "Paginated incoming articles pulled from external feeds. Supports sourceId, status (ALL, IMPORTED, PENDING, SKIPPED), search, and sort (newest, oldest, source_asc).",
  })
  @ApiOkResponse({ description: "Incoming feed articles returned" })
  async listExternalFeedArticles(@Query() query: AdminFeedArticlesQueryDto) {
    return this.adminExternalSourcesService.listFeedArticles(query);
  }

  @Get("external-sources/articles/export")
  @ApiOperation({ summary: "Export incoming feed articles as CSV" })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportExternalFeedArticles(
    @Query() query: AdminFeedArticlesQueryDto,
    @Res() res: Response,
  ) {
    const csv =
      await this.adminExternalSourcesService.exportFeedArticlesCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="external-feed-articles.csv"',
    );
    res.send(csv);
  }

  @Post("external-sources/articles/auto-import-all")
  @ApiOperation({
    summary: "Auto-import all pending feed articles",
    description:
      "Imports all pending external feed articles into platform news articles.",
  })
  @ApiOkResponse({ description: "Pending feed articles imported" })
  async autoImportAllFeedArticles(@CurrentUser("sub") actorId: string) {
    return this.adminExternalSourcesService.autoImportAllPending(actorId);
  }

  @Post("external-sources/articles/:id/import")
  @ApiOperation({ summary: "Import a single feed article into the platform" })
  @ApiParam({ name: "id", description: "Feed article UUID" })
  @ApiOkResponse({ description: "Feed article imported" })
  async importExternalFeedArticle(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.importFeedArticle(id, actorId);
  }

  @Post("external-sources/articles/:id/skip")
  @ApiOperation({ summary: "Skip a pending feed article" })
  @ApiParam({ name: "id", description: "Feed article UUID" })
  @ApiOkResponse({ description: "Feed article skipped" })
  async skipExternalFeedArticle(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminExternalSourcesService.skipFeedArticle(id);
  }

  @Get("external-sources/sync-logs")
  @ApiOperation({ summary: "List sync activity logs" })
  @ApiOkResponse({ description: "Sync logs returned" })
  async listExternalSyncLogs(@Query() query: AdminSyncLogsQueryDto) {
    return this.adminExternalSourcesService.listSyncLogs(query);
  }

  @Get("external-sources/sync-logs/export")
  @ApiOperation({ summary: "Export sync activity logs as CSV" })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportExternalSyncLogs(
    @Query() query: AdminSyncLogsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminExternalSourcesService.exportSyncLogsCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="external-sync-logs.csv"',
    );
    res.send(csv);
  }

  @Get("external-sources/:id")
  @ApiOperation({ summary: "Get external source stats and configuration" })
  @ApiParam({ name: "id", description: "External source UUID" })
  @ApiOkResponse({ description: "External source detail returned" })
  async getExternalSourceDetail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminExternalSourcesService.getSourceDetail(id);
  }

  @Patch("external-sources/:id")
  @ApiOperation({ summary: "Configure an external source" })
  @ApiParam({ name: "id", description: "External source UUID" })
  @ApiOkResponse({ description: "External source updated" })
  async updateExternalSource(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateExternalSourceDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.updateSource(id, dto, actorId);
  }

  @Delete("external-sources/:id")
  @ApiOperation({ summary: "Remove an external source" })
  @ApiParam({ name: "id", description: "External source UUID" })
  @ApiOkResponse({ description: "External source removed" })
  async deleteExternalSource(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.deleteSource(id, actorId);
  }

  @Post("external-sources/:id/pause")
  @ApiOperation({ summary: "Pause an external feed source" })
  @ApiParam({ name: "id", description: "External source UUID" })
  @ApiOkResponse({ description: "External source paused" })
  async pauseExternalSource(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: PauseExternalSourceDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.pauseSource(id, dto, actorId);
  }

  @Post("external-sources/:id/resume")
  @ApiOperation({ summary: "Resume a paused external feed source" })
  @ApiParam({ name: "id", description: "External source UUID" })
  @ApiOkResponse({ description: "External source resumed" })
  async resumeExternalSource(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ResumeExternalSourceDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.resumeSource(id, actorId, dto);
  }

  @Post("external-sources/:id/sync")
  @ApiOperation({
    summary: "Trigger an immediate feed sync",
    description:
      "Fetches and parses the RSS 2.0, Atom 1.0, or JSON Feed URL, deduplicates items, creates feed articles (auto-importing if enabled), and records a sync log entry.",
  })
  @ApiParam({ name: "id", description: "External source UUID" })
  @ApiOkResponse({ description: "Sync completed" })
  async syncExternalSource(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.syncSource(id, actorId);
  }

  @Post("external-sources/:id/test-retry")
  @ApiOperation({
    summary: "Fix errors: optionally update feed URL, test & retry sync",
  })
  @ApiParam({ name: "id", description: "External source UUID" })
  @ApiOkResponse({ description: "Connection test & retry completed" })
  async testRetryExternalSource(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: TestRetryExternalSourceDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminExternalSourcesService.testAndRetrySource(
      id,
      dto,
      actorId,
    );
  }

  @Get("content/articles")
  @ApiOperation({
    summary: "List articles for content moderation",
    description:
      "Returns the 5 Content KPI cards, tab counts, categories list, and paginated articles filtered by tab (ALL, LIVE, REPORTED, HIDDEN, DELETED), category, search, and sort.",
  })
  @ApiOkResponse({ description: "Articles list and summary returned" })
  async listContentArticles(@Query() query: AdminContentArticlesQueryDto) {
    return this.adminContentService.listArticles(query);
  }

  @Get("content/articles/summary")
  @ApiOperation({
    summary: "Content moderation KPIs, tab counts, and categories",
  })
  @ApiOkResponse({ description: "Content summary returned" })
  async getContentSummary() {
    return this.adminContentService.getSummary();
  }

  @Get("content/articles/export")
  @ApiOperation({ summary: "Export filtered article list as CSV" })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportContentArticles(
    @Query() query: AdminContentArticlesQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminContentService.exportArticlesCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="articles-export.csv"',
    );
    res.send(csv);
  }

  @Post("content/articles/bulk")
  @ApiOperation({
    summary: "Bulk hide, unhide, or delete selected articles",
  })
  @ApiOkResponse({ description: "Bulk content action completed" })
  async bulkContentAction(
    @Body() dto: BulkContentActionDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminContentService.bulkAction(dto, actorId);
  }

  @Get("content/auto-moderation-rules")
  @ApiOperation({ summary: "Get auto-moderation rules configuration" })
  @ApiOkResponse({ description: "Auto-moderation rules returned" })
  async getAutoModerationRules() {
    return this.adminContentService.getAutoModerationRules();
  }

  @Put("content/auto-moderation-rules")
  @ApiOperation({ summary: "Save auto-moderation rules configuration" })
  @ApiOkResponse({ description: "Auto-moderation rules saved" })
  async saveAutoModerationRules(
    @Body() dto: UpdateAutoModerationRulesDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminContentService.saveAutoModerationRules(dto, actorId);
  }

  @Get("content/policy")
  @ApiOperation({ summary: "Get platform content policy rules" })
  @ApiOkResponse({ description: "Content policy returned" })
  async getContentPolicy() {
    return this.adminContentService.getContentPolicy();
  }

  @Put("content/policy")
  @ApiOperation({ summary: "Save platform content policy rules" })
  @ApiOkResponse({ description: "Content policy updated" })
  async saveContentPolicy(
    @Body() dto: UpdateContentPolicyDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminContentService.saveContentPolicy(dto, actorId);
  }

  @Get("content/articles/:id")
  @ApiOperation({
    summary: "Get article moderation detail",
    description:
      "Returns right-hand detail panel data: live preview, metadata, engagement metrics, open report flags, and author warning count.",
  })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiOkResponse({ description: "Article moderation detail returned" })
  @ApiNotFoundResponse({ description: "Article not found" })
  async getContentArticleDetail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminContentService.getArticleDetail(id);
  }

  @Get("content/articles/:id/reports")
  @ApiOperation({ summary: "List all user reports for an article" })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiOkResponse({ description: "Article reports returned" })
  async getContentArticleReports(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminContentService.getArticleReports(id);
  }

  @Post("content/articles/:id/reports/dismiss")
  @ApiOperation({ summary: "Dismiss all open reports on an article" })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiOkResponse({ description: "Open reports dismissed" })
  async dismissContentArticleReports(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminContentService.dismissArticleReports(id, actorId);
  }

  @Post("content/articles/:id/hide")
  @ApiOperation({
    summary: "Hide an article from public view",
    description:
      "Removes the article from public view without deleting it, records reason and optional internal note, resolves open reports, and notifies the author.",
  })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiOkResponse({ description: "Article hidden" })
  async hideContentArticle(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: HideArticleDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminContentService.hideArticle(id, dto, actorId);
  }

  @Post("content/articles/:id/unhide")
  @ApiOperation({ summary: "Restore a hidden article to public view" })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiOkResponse({ description: "Article restored" })
  async unhideContentArticle(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminContentService.unhideArticle(id, actorId);
  }

  @Post("content/articles/:id/delete")
  @RequireAdminPermission("content.delete")
  @ApiOperation({
    summary: "Delete an article with reason",
    description:
      "Removes the article, resolves open reports, notifies the author with the deletion reason, and logs an audit entry.",
  })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiOkResponse({ description: "Article deleted" })
  async deleteContentArticle(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: DeleteArticleDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminContentService.deleteArticle(id, dto, actorId);
  }

  @Post("content/articles/:id/warn-author")
  @ApiOperation({
    summary: "Issue an official warning to the article author",
    description:
      "Records a permanent warning on the author's account, sends an inbox message + notification, and automatically flags the account once it reaches 3 warnings.",
  })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiOkResponse({ description: "Warning issued to author" })
  async warnContentAuthor(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: WarnAuthorDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminContentService.warnAuthor(id, dto, actorId);
  }

  @Get("account-recovery")
  @ApiOperation({
    summary: "List account recovery requests",
    description:
      "Returns the 4 KPI cards, 6 tab counts, global settings, and paginated recovery requests filtered by tab (ALL, AWAITING_ANSWERS, READY_TO_REVIEW, UNDER_REVIEW, APPROVED, REJECTED), search, and sort.",
  })
  @ApiOkResponse({ description: "Account recovery requests returned" })
  async listRecoveryRequests(@Query() query: AdminRecoveryQueryDto) {
    return this.adminAccountRecoveryService.listRequests(query);
  }

  @Get("account-recovery/summary")
  @ApiOperation({ summary: "Account recovery KPIs and stage tab counts" })
  @ApiOkResponse({ description: "Recovery summary returned" })
  async getRecoverySummary() {
    return this.adminAccountRecoveryService.getSummary();
  }

  @Get("account-recovery/export")
  @ApiOperation({ summary: "Export account recovery requests as CSV" })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportRecoveryRequests(
    @Query() query: AdminRecoveryQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminAccountRecoveryService.exportRequestsCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="account-recovery-export.csv"',
    );
    res.send(csv);
  }

  @Get("account-recovery/settings")
  @ApiOperation({ summary: "Get global recovery settings and template" })
  @ApiOkResponse({ description: "Recovery settings returned" })
  async getRecoverySettings() {
    return this.adminAccountRecoveryService.getConfig();
  }

  @Patch("account-recovery/settings")
  @ApiOperation({
    summary: "Update global recovery settings",
    description:
      "Updates answerDeadlineDays and minScoreToApprove for all future recovery requests.",
  })
  @ApiOkResponse({ description: "Recovery settings updated" })
  async updateRecoverySettings(
    @Body() dto: UpdateRecoverySettingsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.updateSettings(dto, actorId);
  }

  @Get("account-recovery/template")
  @ApiOperation({ summary: "Get recovery questionnaire template" })
  @ApiOkResponse({ description: "Questionnaire template returned" })
  async getRecoveryTemplate() {
    return this.adminAccountRecoveryService.getConfig();
  }

  @Put("account-recovery/template")
  @ApiOperation({
    summary: "Save recovery questionnaire template",
    description:
      "Saves the ordered list of recovery questionnaire questions and enabled flags.",
  })
  @ApiOkResponse({ description: "Questionnaire template saved" })
  async saveRecoveryTemplate(
    @Body() dto: SaveRecoveryTemplateDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.saveTemplate(dto, actorId);
  }

  @Post("account-recovery/initiate")
  @ApiOperation({
    summary: "Initiate account recovery for a deleted or frozen user",
    description:
      "Looks up a deleted, frozen, or hidden user by @handle, email, or name, creates a recovery request, and optionally sends the questionnaire email.",
  })
  @ApiOkResponse({ description: "Recovery request initiated" })
  @ApiNotFoundResponse({ description: "User not found" })
  async initiateRecovery(
    @Body() dto: InitiateRecoveryDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.initiateRecovery(dto, actorId);
  }

  @Post("account-recovery/bulk-review")
  @ApiOperation({
    summary: "Bulk approve or reject submitted recovery requests",
    description:
      "Applies APPROVE or REJECT to submitted recovery requests (ANSWERS_SUBMITTED / UNDER_REVIEW). Only requests with submitted answers are affected.",
  })
  @ApiOkResponse({ description: "Bulk review completed" })
  async bulkReviewRecovery(
    @Body() dto: BulkReviewRecoveryDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.bulkReview(dto, actorId);
  }

  @Get("account-recovery/:id")
  @ApiOperation({ summary: "Get account recovery request detail" })
  @ApiParam({ name: "id", description: "Recovery request UUID" })
  @ApiOkResponse({ description: "Recovery request detail returned" })
  @ApiNotFoundResponse({ description: "Recovery request not found" })
  async getRecoveryDetail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminAccountRecoveryService.getRequestDetail(id);
  }

  @Post("account-recovery/:id/send-questionnaire")
  @ApiOperation({
    summary: "Send recovery questionnaire to user",
    description:
      "Emails the recovery questionnaire link to the user and advances the request to AWAITING_ANSWERS.",
  })
  @ApiParam({ name: "id", description: "Recovery request UUID" })
  @ApiOkResponse({ description: "Questionnaire sent" })
  async sendRecoveryQuestionnaire(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.sendQuestionnaire(id, actorId);
  }

  @Post("account-recovery/:id/remind")
  @ApiOperation({
    summary: "Send questionnaire reminder email",
    description:
      "Sends a reminder email to a user whose recovery request is in AWAITING_ANSWERS.",
  })
  @ApiParam({ name: "id", description: "Recovery request UUID" })
  @ApiOkResponse({ description: "Reminder sent" })
  async remindRecoveryUser(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.sendReminder(id, actorId);
  }

  @Patch("account-recovery/:id/review")
  @ApiOperation({
    summary: "Score, assess answers, and save internal admin notes",
    description:
      "Updates overallScore, riskLevel, per-answer PASS/NEUTRAL/FAIL assessments, and internal adminNotes; optionally transitions ANSWERS_SUBMITTED to UNDER_REVIEW.",
  })
  @ApiParam({ name: "id", description: "Recovery request UUID" })
  @ApiOkResponse({ description: "Review updated" })
  async updateRecoveryReview(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateRecoveryReviewDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.updateReview(id, dto, actorId);
  }

  @Post("account-recovery/:id/approve")
  @ApiOperation({
    summary: "Approve recovery and restore user account",
    description:
      "Approves the recovery request, restores/reactivates the user account, sends a welcome-back notification and inbox message with optional reinstatement conditions, and logs an audit entry.",
  })
  @ApiParam({ name: "id", description: "Recovery request UUID" })
  @ApiOkResponse({ description: "Recovery approved and account restored" })
  async approveRecovery(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ApproveRecoveryDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.approveRequest(id, dto, actorId);
  }

  @Post("account-recovery/:id/reject")
  @ApiOperation({
    summary: "Reject or close an account recovery request",
    description:
      "Marks the recovery request REJECTED, emails the user, and logs an audit entry.",
  })
  @ApiParam({ name: "id", description: "Recovery request UUID" })
  @ApiOkResponse({ description: "Recovery request rejected" })
  async rejectRecovery(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: RejectRecoveryDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountRecoveryService.rejectRequest(id, dto, actorId);
  }

  @Get("account-actions")
  @ApiOperation({
    summary: "List accounts by action tab (Frozen, Hidden, Deleted, Flagged)",
    description:
      "Returns the 4 KPI cards (summary) and paginated accounts for the selected sub-tab with reason, action date, actor name, content count, and activity score.",
  })
  @ApiOkResponse({ description: "Account actions list returned" })
  async listAccountActions(@Query() query: AdminAccountActionsQueryDto) {
    return this.adminAccountActionsService.listAccounts(query);
  }

  @Get("account-actions/summary")
  @ApiOperation({
    summary: "Account actions KPI summary",
    description:
      "Returns counts and period deltas for Frozen, Hidden, Deleted, and Flagged accounts.",
  })
  @ApiOkResponse({ description: "Account actions summary returned" })
  async getAccountActionsSummary() {
    return this.adminAccountActionsService.getSummary();
  }

  @Get("account-actions/history")
  @ApiOperation({
    summary: "Account action log (Activity Logs / History)",
    description:
      "Returns a paginated chronological history of all account moderation actions and system flags. Supports actionType (ALL, FREEZE, UNFREEZE, HIDE, UNHIDE, DELETE, RESTORE, FLAG), date range (from/to), and search.",
  })
  @ApiOkResponse({ description: "Account action log returned" })
  async getAccountActionsHistory(
    @Query() query: AdminAccountActionHistoryQueryDto,
  ) {
    return this.adminAccountActionsService.getActionHistory(query);
  }

  @Get("account-actions/history/export")
  @ApiOperation({
    summary: "Export account action log as CSV",
    description:
      "Downloads a CSV file of account action log entries matching the active actionType, date range, and search filters.",
  })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportAccountActionsHistory(
    @Query() query: AdminAccountActionHistoryQueryDto,
    @Res() res: Response,
  ) {
    const csv =
      await this.adminAccountActionsService.exportActionHistoryCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="account-action-log.csv"',
    );
    res.send(csv);
  }

  @Post("account-actions/bulk")
  @ApiOperation({
    summary: "Bulk account action (selected users or all in tab)",
    description:
      "Applies FREEZE, UNFREEZE, HIDE, UNHIDE, DELETE, or RESTORE to selected userIds or all accounts in a tab (e.g. Unfreeze All, Unhide All, Restore All, Delete All).",
  })
  @ApiOkResponse({ description: "Bulk account action completed" })
  @ApiBadRequestResponse({ description: "Invalid selection or action" })
  async bulkAccountAction(
    @Body() dto: BulkAccountActionDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountActionsService.bulkAccountAction(dto, actorId);
  }

  @Get("account-actions/:userId")
  @ApiOperation({
    summary: "Get account action detail and timeline",
    description:
      "Returns right-hand detail panel data for a frozen, hidden, deleted, or flagged account including Account Details, Reason for Action, and Action History timeline.",
  })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "Account action detail returned" })
  @ApiNotFoundResponse({ description: "User not found" })
  async getAccountActionDetail(
    @Param("userId", new ParseUUIDPipe()) userId: string,
  ) {
    return this.adminAccountActionsService.getAccountDetail(userId);
  }

  @Post("account-actions/:userId/freeze")
  @ApiOperation({ summary: "Freeze an account with optional reason" })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "Account frozen" })
  async freezeAccount(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AccountActionReasonDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountActionsService.freezeAccount(
      userId,
      actorId,
      dto.reason,
    );
  }

  @Post("account-actions/:userId/unfreeze")
  @ApiOperation({ summary: "Unfreeze an account and notify user" })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "Account unfrozen" })
  async unfreezeAccount(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AccountActionReasonDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountActionsService.unfreezeAccount(
      userId,
      actorId,
      dto.reason,
    );
  }

  @Post("account-actions/:userId/hide")
  @ApiOperation({ summary: "Hide an account with optional reason" })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "Account hidden" })
  async hideAccount(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AccountActionReasonDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountActionsService.hideAccount(
      userId,
      actorId,
      dto.reason,
    );
  }

  @Post("account-actions/:userId/unhide")
  @ApiOperation({ summary: "Unhide an account and restore visibility" })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "Account unhidden" })
  async unhideAccount(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AccountActionReasonDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountActionsService.unhideAccount(
      userId,
      actorId,
      dto.reason,
    );
  }

  @Post("account-actions/:userId/delete")
  @RequireAdminPermission("users.delete")
  @ApiOperation({ summary: "Delete an account with optional reason" })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiOkResponse({ description: "Account deleted" })
  async deleteAccountAction(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AccountActionReasonDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountActionsService.deleteAccount(
      userId,
      actorId,
      dto.reason,
    );
  }

  @Post("account-actions/:userId/restore")
  @ApiOperation({ summary: "Restore a deleted account" })
  @ApiParam({ name: "userId", description: "UUID of the deleted user" })
  @ApiOkResponse({ description: "Account restored" })
  async restoreAccount(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AccountActionReasonDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountActionsService.restoreAccount(
      userId,
      actorId,
      dto.reason,
    );
  }

  @Post("account-actions/:userId/dismiss-flags")
  @ApiOperation({ summary: "Dismiss all open flags on an account" })
  @ApiParam({ name: "userId", description: "UUID of the flagged user" })
  @ApiOkResponse({ description: "Open flags dismissed" })
  async dismissAccountFlags(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: AccountActionReasonDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAccountActionsService.dismissFlags(
      userId,
      actorId,
      dto.reason,
    );
  }

  @Get("badges/summary")
  @ApiOperation({
    summary: "Verified badges KPI summary",
    description:
      "Returns the 4 Verified Badges KPI cards: pending requests (with weekly delta), verified accounts (with 30-day growth %), revoked badges (with monthly count), and average approval time in days.",
  })
  @ApiOkResponse({ description: "Badge summary KPIs returned" })
  async getBadgesSummary() {
    return this.adminBadgesService.getSummary();
  }

  @Get("badges/requests")
  @ApiOperation({
    summary: "List pending badge verification requests",
    description:
      "Paginated pending verification requests with computed 5-item verification checklists, priority (URGENT, PENDING, NEEDS_REVIEW), reviewed state, and user platform stats. Supports search, role filter, and sort (newest, oldest, urgent).",
  })
  @ApiOkResponse({ description: "Pending badge requests returned" })
  async getBadgeRequests(@Query() query: AdminBadgeRequestsQueryDto) {
    return this.adminBadgesService.getPendingRequests(query);
  }

  @Post("badges/requests/mark-reviewed")
  @ApiOperation({
    summary: "Mark all pending badge requests as reviewed",
    description:
      "Flags all currently pending verification requests as reviewed without approving or denying them.",
  })
  @ApiOkResponse({ description: "All pending requests marked as reviewed" })
  async markAllBadgeRequestsReviewed(@CurrentUser("sub") actorId: string) {
    return this.adminBadgesService.markAllRequestsReviewed(actorId);
  }

  @Post("badges/requests/approve-all")
  @ApiOperation({
    summary: "Approve all pending badge requests",
    description:
      "Grants verified badges to all pending verification requests at once, notifies each user, and logs an audit entry.",
  })
  @ApiOkResponse({ description: "All pending requests approved" })
  async approveAllBadgeRequests(@CurrentUser("sub") actorId: string) {
    return this.adminBadgesService.approveAllPendingRequests(actorId);
  }

  @Patch("badges/requests/:id/review-mark")
  @ApiOperation({
    summary: "Mark a single pending badge request as reviewed",
    description:
      "Records that an admin has reviewed this pending verification request.",
  })
  @ApiParam({ name: "id", description: "Verification request UUID" })
  @ApiOkResponse({ description: "Request marked as reviewed" })
  @ApiNotFoundResponse({ description: "Verification request not found" })
  async markBadgeRequestReviewed(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBadgesService.markRequestReviewed(id, actorId);
  }

  @Get("badges/verified")
  @ApiOperation({
    summary: "List verified accounts",
    description:
      "Paginated list of users currently holding a verified badge with role, verified-since date, activity score, and badge label. Supports search, role filter, and sort (newest, oldest, name_asc).",
  })
  @ApiOkResponse({ description: "Verified accounts returned" })
  async getVerifiedAccounts(@Query() query: AdminVerifiedAccountsQueryDto) {
    return this.adminBadgesService.getVerifiedAccounts(query);
  }

  @Get("badges/verified/export")
  @ApiOperation({
    summary: "Export verified accounts as CSV",
    description:
      "Downloads a CSV report of verified accounts matching the active search and role filters.",
  })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportVerifiedAccounts(
    @Query() query: AdminVerifiedAccountsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminBadgesService.exportVerifiedCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="verified-badges-export.csv"',
    );
    res.send(csv);
  }

  @Post("badges/manual-grant")
  @ApiOperation({
    summary: "Manually grant a verified badge",
    description:
      "Grants a verified badge to a user looked up by email, @username, or UUID outside the standard request flow. Logged in the audit trail.",
  })
  @ApiOkResponse({ description: "Verified badge granted" })
  @ApiNotFoundResponse({ description: "User not found" })
  async manualGrantBadge(
    @Body() dto: ManualBadgeGrantDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBadgesService.manualGrant(dto, actorId);
  }

  @Get("badges/revoked")
  @ApiOperation({
    summary: "List revoked badges",
    description:
      "Paginated list of users whose verified badge was revoked, including the revocation reason and timestamp.",
  })
  @ApiOkResponse({ description: "Revoked badges returned" })
  async getRevokedBadges(@Query() query: AdminRevokedBadgesQueryDto) {
    return this.adminBadgesService.getRevokedBadges(query);
  }

  @Get("badges/revoked/export")
  @ApiOperation({
    summary: "Export revoked badge logs as CSV",
    description: "Downloads a CSV report of revoked badge entries.",
  })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportRevokedBadges(
    @Query() query: AdminRevokedBadgesQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminBadgesService.exportRevokedCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="revoked-badges-export.csv"',
    );
    res.send(csv);
  }

  @Post("badges/:userId/revoke")
  @ApiOperation({
    summary: "Revoke a user's verified badge",
    description:
      "Removes the user's verified badge with a recorded reason, notifies the user, and logs an audit entry.",
  })
  @ApiParam({ name: "userId", description: "UUID of the verified user" })
  @ApiOkResponse({ description: "Verified badge revoked" })
  @ApiNotFoundResponse({ description: "User not found" })
  async revokeBadge(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: RevokeBadgeDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBadgesService.revokeBadge(userId, dto, actorId);
  }

  @Post("badges/:userId/restore")
  @ApiOperation({
    summary: "Restore a revoked verified badge",
    description:
      "Restores a previously revoked verified badge, notifies the user, and logs an audit entry.",
  })
  @ApiParam({ name: "userId", description: "UUID of the user" })
  @ApiOkResponse({ description: "Verified badge restored" })
  @ApiNotFoundResponse({ description: "User not found" })
  async restoreBadge(
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBadgesService.restoreBadge(userId, actorId);
  }

  @Get("verification-requests")
  @ApiOperation({
    summary: "List verification requests",
    description: "Optionally filter by status: PENDING, APPROVED, REJECTED.",
  })
  @ApiOkResponse({ description: "Verification requests returned" })
  async getVerificationRequests(@Query("status") status?: string) {
    return this.adminService.getVerificationRequests(status);
  }

  @Patch("verification-requests/:id")
  @ApiOperation({
    summary: "Approve or reject a verification request",
    description:
      "Approving sets the requester's isVerified flag. Posts a message to " +
      "the request's account support conversation.",
  })
  @ApiParam({ name: "id", description: "Verification request UUID" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["decision"],
      properties: {
        decision: { type: "string", enum: ["APPROVED", "REJECTED"] },
        rejectReason: { type: "string" },
      },
    },
  })
  @ApiOkResponse({ description: "Verification request reviewed" })
  @ApiNotFoundResponse({ description: "Verification request not found" })
  async reviewVerificationRequest(
    @Param("id") id: string,
    @Body() data: { decision: "APPROVED" | "REJECTED"; rejectReason?: string },
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.reviewVerificationRequest(
      id,
      actorId,
      data.decision,
      data.rejectReason,
    );
  }

  @Get("audit-log")
  @ApiOperation({
    summary: "Activity Audit live feed & KPIs",
    description:
      "Returns the paginated Activity Audit feed enriched with 6 KPI cards, category tab counts, admin filter options, severity badges, IP/location/device metadata, and daily grouping keys.",
  })
  @ApiOkResponse({ description: "Activity audit feed returned successfully" })
  async getAuditLog(@Query() query: AdminAuditQueryDto) {
    return this.adminAuditService.getAuditFeed(query);
  }

  @Get("audit-log/summary")
  @ApiOperation({
    summary: "Activity Audit KPI summary",
    description:
      "Returns the 6 Activity Audit KPI cards: actions today (+ % vs yesterday), critical events, active admins, content actions, permission changes in last 24h, and average response time.",
  })
  @ApiOkResponse({ description: "Activity audit summary returned" })
  async getAuditSummary() {
    return this.adminAuditService.getSummary();
  }

  @Get("audit-log/export")
  @ApiOperation({
    summary: "Export audit log (CSV or JSON) with SHA-256 integrity hash",
    description:
      "Downloads the filtered audit log as CSV or JSON with a tamper-evident SHA-256 hash in the X-Audit-Integrity-SHA256 header and embedded in the file.",
  })
  @ApiOkResponse({ description: "Signed audit log export downloaded" })
  async exportAuditLog(
    @Query() query: ExportAuditLogDto,
    @CurrentUser("sub") actorId: string,
    @Res() res: Response,
  ) {
    const result = await this.adminAuditService.exportAuditLog(query, actorId);
    res.setHeader("Content-Type", result.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader("X-Audit-Integrity-SHA256", result.integrityHash);
    res.send(result.body);
  }

  @Get("audit-log/alert-rules")
  @ApiOperation({
    summary: "Get Audit Alert Rules configuration",
    description:
      "Returns the 8 real-time audit alert rules and their current enabled/disabled toggle states.",
  })
  @ApiOkResponse({ description: "Audit alert rules returned" })
  async getAuditAlertRules() {
    return this.adminAuditService.getAlertRules();
  }

  @Patch("audit-log/alert-rules")
  @ApiOperation({
    summary: "Save Audit Alert Rules configuration",
    description:
      "Updates one or more of the real-time audit alert rule toggles and logs an audit entry.",
  })
  @ApiOkResponse({ description: "Audit alert rules updated" })
  async saveAuditAlertRules(
    @Body() dto: UpdateAuditAlertRulesDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAuditService.saveAlertRules(dto, actorId);
  }

  @Get("audit-log/retention")
  @ApiOperation({
    summary: "Get Log Retention Settings",
    description:
      "Returns the current audit log retention window (30, 60, 90, or 365 days), total events stored, and estimated storage usage.",
  })
  @ApiOkResponse({ description: "Log retention settings returned" })
  async getAuditLogRetention() {
    return this.adminAuditService.getRetentionSettings();
  }

  @Patch("audit-log/retention")
  @ApiOperation({
    summary: "Update Log Retention Settings",
    description:
      "Updates the audit log retention period (30, 60, 90, or 365 days) and logs an audit entry.",
  })
  @ApiOkResponse({ description: "Log retention settings updated" })
  async saveAuditLogRetention(
    @Body() dto: UpdateLogRetentionDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAuditService.saveRetentionSettings(dto, actorId);
  }

  @Get("audit-log/formal-reviews")
  @ApiOperation({
    summary: "List formal audit queue review requests",
    description:
      "Returns submitted formal compliance review requests with reference codes, scopes, assigned reviewers, and SLA deadlines.",
  })
  @ApiOkResponse({ description: "Formal review requests returned" })
  async getAuditFormalReviews() {
    return this.adminAuditService.getFormalReviews();
  }

  @Post("audit-log/formal-review")
  @ApiOperation({
    summary: "Flag audit queue for formal review",
    description:
      "Creates a tracked compliance review record for the selected scope, computes the SLA deadline, and notifies the assigned reviewer or Super Admins.",
  })
  @ApiOkResponse({ description: "Formal review request submitted" })
  async submitAuditFormalReview(
    @Body() dto: FlagQueueFormalReviewDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAuditService.submitFormalReview(dto, actorId);
  }

  @Get("audit-log/admin/:actorId")
  @ApiOperation({
    summary: "Get full Admin Trail for a specific admin",
    description:
      "Returns the chronological audit trail performed by the specified admin account.",
  })
  @ApiParam({ name: "actorId", description: "Admin user UUID" })
  @ApiOkResponse({ description: "Admin audit trail returned" })
  @ApiNotFoundResponse({ description: "Admin user not found" })
  async getAdminAuditTrail(
    @Param("actorId", new ParseUUIDPipe()) actorId: string,
    @Query() query: AdminAuditQueryDto,
  ) {
    return this.adminAuditService.getAdminTrail(actorId, query);
  }

  @Get("audit-log/:id")
  @ApiOperation({
    summary: "Get single audit event detail & activity timeline",
    description:
      "Returns full metadata for the right-hand Event Detail panel including performer, target, IP/location/device, action description, and surrounding activity timeline.",
  })
  @ApiParam({ name: "id", description: "AuditLog UUID" })
  @ApiOkResponse({ description: "Audit event detail returned" })
  @ApiNotFoundResponse({ description: "Audit event not found" })
  async getAuditEventDetail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminAuditService.getEventDetail(id);
  }

  @Get("audit-log/:id/export")
  @ApiOperation({
    summary: "Export a single audit event as signed JSON",
    description:
      "Downloads a single audit event and its timeline as JSON with a SHA-256 integrity hash.",
  })
  @ApiParam({ name: "id", description: "AuditLog UUID" })
  @ApiOkResponse({ description: "Single audit event JSON downloaded" })
  @ApiNotFoundResponse({ description: "Audit event not found" })
  async exportSingleAuditEvent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
    @Res() res: Response,
  ) {
    const result = await this.adminAuditService.exportSingleEventJson(
      id,
      actorId,
    );
    res.setHeader("Content-Type", result.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader("X-Audit-Integrity-SHA256", result.integrityHash);
    res.send(result.body);
  }

  @Post("audit-log/:id/flag")
  @ApiOperation({
    summary: "Flag an audit event for security review",
    description:
      "Marks an audit event with a flag reason, severity assessment, reviewer notes, and optional notification to Super Admins or a specific admin.",
  })
  @ApiParam({ name: "id", description: "AuditLog UUID" })
  @ApiOkResponse({ description: "Audit event flagged" })
  @ApiNotFoundResponse({ description: "Audit event not found" })
  async flagAuditEvent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: FlagAuditEventDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAuditService.flagEvent(id, dto, actorId);
  }

  @Post("audit-log/:id/escalate")
  @ApiOperation({
    summary: "Escalate an audit event to Critical severity",
    description:
      "Permanently escalates an audit event to Critical severity with a 1-hour SLA and executes selected immediate actions (notify Super Admins, create incident ticket, optionally freeze affected admin & revoke sessions, initiate IP investigation, alert platform owner).",
  })
  @ApiParam({ name: "id", description: "AuditLog UUID" })
  @ApiOkResponse({ description: "Audit event escalated to Critical" })
  @ApiNotFoundResponse({ description: "Audit event not found" })
  async escalateAuditEvent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: EscalateAuditEventDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminAuditService.escalateEvent(id, dto, actorId);
  }

  @Get("login-history")
  @ApiOperation({
    summary: "Admin Login History feed, KPIs, and filters",
    description:
      "Returns the 5 Login History KPI cards, per-admin filter pills, status tab counts (ALL, ACTIVE, ENDED, FAILED, SUSPICIOUS, FORCE_ENDED), and paginated login sessions grouped by day.",
  })
  @ApiOkResponse({ description: "Login history returned successfully" })
  async getLoginHistory(@Query() query: AdminLoginHistoryQueryDto) {
    return this.adminLoginHistoryService.getLoginHistory(query);
  }

  @Get("login-history/summary")
  @ApiOperation({
    summary: "Login History KPI summary",
    description:
      "Returns the 5 KPI cards: activeSessions, suspiciousAttempts, countries, logins30d (+ % vs prior month), and avgSessionDuration.",
  })
  @ApiOkResponse({ description: "Login history summary returned" })
  async getLoginHistorySummary() {
    return this.adminLoginHistoryService.getSummary();
  }

  @Get("login-history/export")
  @ApiOperation({
    summary: "Export Login History as CSV with SHA-256 hash",
    description:
      "Downloads filtered admin login history as CSV with a SHA-256 integrity hash in X-Audit-Integrity-SHA256.",
  })
  @ApiOkResponse({ description: "CSV export downloaded" })
  async exportLoginHistory(
    @Query() query: AdminLoginHistoryQueryDto,
    @CurrentUser("sub") actorId: string,
    @Res() res: Response,
  ) {
    const result = await this.adminLoginHistoryService.exportLoginHistoryCsv(
      query,
      actorId,
    );
    res.setHeader("Content-Type", result.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader("X-Audit-Integrity-SHA256", result.integrityHash);
    res.send(result.body);
  }

  @Post("login-history/revoke-all")
  @SuperAdminOnly()
  @ApiOperation({
    summary: "Revoke all active admin sessions (Emergency)",
    description:
      "Immediately terminates all active admin sessions across the platform and blacklists their tokens. Requires confirmationText to be 'REVOKE ALL'.",
  })
  @ApiOkResponse({ description: "All active admin sessions revoked" })
  @ApiBadRequestResponse({ description: "Invalid confirmation text" })
  async revokeAllAdminSessions(
    @Body() dto: RevokeAllSessionsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminLoginHistoryService.revokeAllActiveSessions(dto, actorId);
  }

  @Get("login-history/blocked-ips")
  @ApiOperation({
    summary: "List active blocked IP addresses",
    description:
      "Returns all currently active IP address and /24 subnet blocks on the platform blocklist.",
  })
  @ApiOkResponse({ description: "Blocked IPs returned" })
  async getBlockedIps() {
    return this.adminLoginHistoryService.getBlockedIps();
  }

  @Post("login-history/blocked-ips")
  @ApiOperation({
    summary: "Add an IP address or /24 subnet to the platform blocklist",
    description:
      "Blocks future login attempts from the specified IP address or /24 subnet for 24H, 7D, 30D, or PERMANENT.",
  })
  @ApiOkResponse({ description: "IP address blocked" })
  async blockIpAddress(
    @Body() dto: BlockIpDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminLoginHistoryService.blockIp(dto, actorId);
  }

  @Delete("login-history/blocked-ips/:blockId")
  @ApiOperation({
    summary: "Remove an IP address from the platform blocklist",
    description: "Unblocks a previously blocked IP address or subnet.",
  })
  @ApiParam({ name: "blockId", description: "BlockedIp UUID" })
  @ApiOkResponse({ description: "IP address unblocked" })
  @ApiNotFoundResponse({ description: "Blocked IP record not found" })
  async unblockIpAddress(
    @Param("blockId", new ParseUUIDPipe()) blockId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminLoginHistoryService.unblockIp(blockId, actorId);
  }

  @Post("login-history/admins/:adminId/reset-2fa")
  @SuperAdminOnly()
  @ApiOperation({
    summary: "Reset 2FA for a specific admin user",
    description:
      "Deactivates the admin's current authenticator, revokes active sessions, and emails a new 2FA setup link.",
  })
  @ApiParam({ name: "adminId", description: "Admin User UUID" })
  @ApiOkResponse({ description: "2FA reset link sent" })
  @ApiNotFoundResponse({ description: "Admin user not found" })
  async resetAdmin2faDirect(
    @Param("adminId", new ParseUUIDPipe()) adminId: string,
    @Body() dto: ResetAdmin2faDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminLoginHistoryService.resetAdmin2fa(adminId, dto, actorId);
  }

  @Get("login-history/:id")
  @ApiOperation({
    summary: "Get login session detail, risk analysis, and activity timeline",
    description:
      "Returns full session details, 5-point Security Risk Analysis, and chronological Session Activity Timeline for the right-hand panel.",
  })
  @ApiParam({ name: "id", description: "AdminLoginEvent UUID" })
  @ApiOkResponse({ description: "Session detail returned" })
  @ApiNotFoundResponse({ description: "Login session not found" })
  async getLoginSessionDetail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminLoginHistoryService.getSessionDetail(id);
  }

  @Get("login-history/:id/export")
  @ApiOperation({
    summary: "Export a single login session as signed JSON",
    description:
      "Downloads a single login session with risk analysis and activity timeline as JSON with a SHA-256 integrity hash.",
  })
  @ApiParam({ name: "id", description: "AdminLoginEvent UUID" })
  @ApiOkResponse({ description: "Session JSON export downloaded" })
  @ApiNotFoundResponse({ description: "Login session not found" })
  async exportSingleLoginSession(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
    @Res() res: Response,
  ) {
    const result = await this.adminLoginHistoryService.exportSingleSessionJson(
      id,
      actorId,
    );
    res.setHeader("Content-Type", result.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader("X-Audit-Integrity-SHA256", result.integrityHash);
    res.send(result.body);
  }

  @Post("login-history/:id/terminate")
  @ApiOperation({
    summary: "Terminate an active admin session",
    description:
      "Force-ends an active admin session immediately, blacklists its token, notifies the admin, and logs an audit entry.",
  })
  @ApiParam({ name: "id", description: "AdminLoginEvent UUID" })
  @ApiOkResponse({ description: "Session terminated" })
  @ApiNotFoundResponse({ description: "Login session not found" })
  async terminateLoginSession(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: TerminateSessionDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminLoginHistoryService.terminateSession(id, dto, actorId);
  }

  @Post("login-history/:id/flag")
  @ApiOperation({
    summary: "Flag a login session for security review",
    description:
      "Flags the session as suspicious, elevates its risk score, and logs an audit entry.",
  })
  @ApiParam({ name: "id", description: "AdminLoginEvent UUID" })
  @ApiOkResponse({ description: "Session flagged" })
  @ApiNotFoundResponse({ description: "Login session not found" })
  async flagLoginSession(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: FlagSessionDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminLoginHistoryService.flagSession(id, dto, actorId);
  }

  @Post("login-history/:id/block-ip")
  @ApiOperation({
    summary: "Block the IP address associated with a login session",
    description:
      "Adds the session's IP (or provided IP / /24 subnet) to the platform blocklist for the selected duration.",
  })
  @ApiParam({ name: "id", description: "AdminLoginEvent UUID" })
  @ApiOkResponse({ description: "IP address blocked" })
  @ApiNotFoundResponse({ description: "Login session not found" })
  async blockSessionIp(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: BlockIpDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminLoginHistoryService.blockIp(dto, actorId, id);
  }

  @Post("login-history/:id/reset-2fa")
  @SuperAdminOnly()
  @ApiOperation({
    summary: "Reset 2FA for the admin owning a login session",
    description:
      "Deactivates the admin's current 2FA authenticator, revokes active sessions, and sends a new 2FA setup email.",
  })
  @ApiParam({ name: "id", description: "AdminLoginEvent UUID" })
  @ApiOkResponse({ description: "2FA reset link sent" })
  @ApiNotFoundResponse({ description: "Login session not found" })
  async resetSessionAdmin2fa(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ResetAdmin2faDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminLoginHistoryService.resetAdmin2faBySession(
      id,
      dto,
      actorId,
    );
  }

  @Get("messages")
  @ApiOperation({
    summary: "Admin Messages folder list (Inbox, Sent, Archived)",
    description:
      "Returns paginated threads or sent messages filtered by folder (INBOX, SENT, ARCHIVED), user role (ALL, PROJECT_OWNER, PUBLISHER, RESEARCHER, INDIVIDUAL), and search query, plus sidebar folder badge counts.",
  })
  @ApiOkResponse({ description: "Admin messages list returned" })
  async listAdminMessages(
    @Query() query: AdminMessagesQueryDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.listMessages(query, adminId);
  }

  @Get("messages/folders")
  @ApiOperation({
    summary: "Get sidebar folder badge counts",
    description:
      "Returns live badge counts for Inbox (unread & total), Sent, Broadcast, Drafts, and Archived.",
  })
  @ApiOkResponse({ description: "Folder counts returned" })
  async getAdminMessageFolders(@CurrentUser("sub") adminId: string) {
    return this.adminMessagesService.getFolderCounts(adminId);
  }

  @Get("messages/recipients/search")
  @ApiOperation({
    summary: "Search users for Compose Message recipient autocomplete",
    description:
      "Searches platform users by name, @handle, or email for the Compose Message To — Recipients field.",
  })
  @ApiOkResponse({ description: "Matching recipients returned" })
  async searchMessageRecipients(@Query("q") q = "") {
    return this.adminMessagesService.searchRecipients(q);
  }

  @Post("messages/compose")
  @ApiOperation({
    summary: "Compose and send a direct message to one or more users",
    description:
      "Sends a direct message with subject, priority, body, and optional attachments to one or more users, notifying each recipient and optionally clearing a draft.",
  })
  @ApiOkResponse({ description: "Message sent" })
  async composeAdminMessage(
    @Body() dto: ComposeAdminMessageDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.composeDirectMessage(dto, adminId);
  }

  @Get("messages/drafts")
  @ApiOperation({
    summary: "List saved message and broadcast drafts",
    description:
      "Returns all drafts saved by the current admin with resolved recipient previews.",
  })
  @ApiOkResponse({ description: "Drafts returned" })
  async listMessageDrafts(@CurrentUser("sub") adminId: string) {
    return this.adminMessagesService.listDrafts(adminId);
  }

  @Post("messages/drafts")
  @ApiOperation({
    summary: "Save a new message or broadcast draft",
    description: "Creates a draft in the Drafts folder.",
  })
  @ApiOkResponse({ description: "Draft saved" })
  async createMessageDraft(
    @Body() dto: SaveMessageDraftDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.createDraft(dto, adminId);
  }

  @Patch("messages/drafts/:id")
  @ApiOperation({
    summary: "Update an existing message or broadcast draft",
    description: "Updates fields on an existing draft.",
  })
  @ApiParam({ name: "id", description: "Draft UUID" })
  @ApiOkResponse({ description: "Draft updated" })
  @ApiNotFoundResponse({ description: "Draft not found" })
  async updateMessageDraft(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: SaveMessageDraftDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.updateDraft(id, dto, adminId);
  }

  @Delete("messages/drafts/:id")
  @ApiOperation({
    summary: "Delete a saved draft",
    description: "Removes a draft from the Drafts folder.",
  })
  @ApiParam({ name: "id", description: "Draft UUID" })
  @ApiOkResponse({ description: "Draft deleted" })
  @ApiNotFoundResponse({ description: "Draft not found" })
  async deleteMessageDraft(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.deleteDraft(id, adminId);
  }

  @Get("messages/broadcasts")
  @ApiOperation({
    summary: "Platform Broadcast KPIs, audience counts, and recent history",
    description:
      "Returns the 4 Platform Broadcast KPI cards (Total Users, Sent This Month, Avg Open Rate, Avg CTR), per-role audience counts, and recent broadcast history.",
  })
  @ApiOkResponse({ description: "Broadcast overview and history returned" })
  async listPlatformBroadcasts() {
    return this.adminMessagesService.listBroadcasts();
  }

  @Post("messages/broadcasts")
  @RequireAdminPermission("messaging.broadcast")
  @ApiOperation({
    summary: "Send or schedule a Platform Broadcast",
    description:
      "Sends (or schedules) a broadcast to all users or selected roles via In-Platform Notification, Email, or both.",
  })
  @ApiOkResponse({ description: "Broadcast sent or scheduled" })
  async sendPlatformBroadcast(
    @Body() dto: SendPlatformBroadcastDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.sendPlatformBroadcast(dto, adminId);
  }

  @Get("messages/templates")
  @ApiOperation({
    summary: "List reusable Message Templates",
    description:
      "Returns all admin message templates (auto-seeding the 8 default templates on first load).",
  })
  @ApiOkResponse({ description: "Message templates returned" })
  async listMessageTemplates() {
    return this.adminMessagesService.listTemplates();
  }

  @Post("messages/templates")
  @ApiOperation({
    summary: "Create a new Message Template",
    description:
      "Creates a reusable template supporting {name}, {role}, and {date} placeholders.",
  })
  @ApiOkResponse({ description: "Message template created" })
  async createMessageTemplate(
    @Body() dto: CreateMessageTemplateDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.createTemplate(dto, adminId);
  }

  @Patch("messages/templates/:id")
  @ApiOperation({
    summary: "Edit a Message Template",
    description: "Updates an existing message template.",
  })
  @ApiParam({ name: "id", description: "Template UUID" })
  @ApiOkResponse({ description: "Message template updated" })
  @ApiNotFoundResponse({ description: "Template not found" })
  async updateMessageTemplate(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateMessageTemplateDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.updateTemplate(id, dto, adminId);
  }

  @Delete("messages/templates/:id")
  @ApiOperation({
    summary: "Delete a Message Template",
    description: "Removes a message template.",
  })
  @ApiParam({ name: "id", description: "Template UUID" })
  @ApiOkResponse({ description: "Message template deleted" })
  @ApiNotFoundResponse({ description: "Template not found" })
  async deleteMessageTemplate(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminMessagesService.deleteTemplate(id);
  }

  @Get("messages/threads/:conversationId")
  @ApiOperation({
    summary: "Get conversation thread messages and right-hand user context",
    description:
      "Returns full chronological messages, marks the thread read for the admin, and returns the participant's Platform Stats and Account Info.",
  })
  @ApiParam({ name: "conversationId", description: "Conversation UUID" })
  @ApiOkResponse({ description: "Thread detail returned" })
  @ApiNotFoundResponse({ description: "Conversation not found" })
  async getMessageThreadDetail(
    @Param("conversationId", new ParseUUIDPipe()) conversationId: string,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.getThreadDetail(conversationId, adminId);
  }

  @Post("messages/threads/:conversationId/reply")
  @ApiOperation({
    summary: "Reply to an inbox conversation thread",
    description: "Sends a reply message from the admin to the thread.",
  })
  @ApiParam({ name: "conversationId", description: "Conversation UUID" })
  @ApiOkResponse({ description: "Reply sent" })
  @ApiNotFoundResponse({ description: "Conversation not found" })
  async replyToMessageThread(
    @Param("conversationId", new ParseUUIDPipe()) conversationId: string,
    @Body() dto: ReplyThreadDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.replyToThread(
      conversationId,
      dto,
      adminId,
    );
  }

  @Patch("messages/threads/:conversationId/mute")
  @ApiOperation({
    summary: "Mute or unmute a conversation thread",
    description: "Toggles mute status on the thread for the current admin.",
  })
  @ApiParam({ name: "conversationId", description: "Conversation UUID" })
  @ApiOkResponse({ description: "Thread mute status updated" })
  async muteMessageThread(
    @Param("conversationId", new ParseUUIDPipe()) conversationId: string,
    @Body() dto: MuteThreadDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.muteThread(conversationId, dto, adminId);
  }

  @Patch("messages/threads/:conversationId/archive")
  @ApiOperation({
    summary: "Archive or unarchive a conversation thread",
    description:
      "Moves the conversation between Inbox and Archived for the current admin.",
  })
  @ApiParam({ name: "conversationId", description: "Conversation UUID" })
  @ApiOkResponse({ description: "Thread archive status updated" })
  async archiveMessageThread(
    @Param("conversationId", new ParseUUIDPipe()) conversationId: string,
    @Body() dto: ArchiveThreadDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.archiveThread(
      conversationId,
      dto,
      adminId,
    );
  }

  @Delete("messages/threads/:conversationId")
  @ApiOperation({
    summary: "Delete a conversation thread from the admin inbox",
    description: "Soft-deletes the thread for the current admin.",
  })
  @ApiParam({ name: "conversationId", description: "Conversation UUID" })
  @ApiOkResponse({ description: "Thread deleted" })
  async deleteMessageThread(
    @Param("conversationId", new ParseUUIDPipe()) conversationId: string,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.deleteThread(conversationId, adminId);
  }

  @Post("messages/threads/:conversationId/warn")
  @ApiOperation({
    summary: "Send an official warning to the user in a conversation thread",
    description:
      "Issues an official warning record, posts it into the thread, notifies the user, and logs an audit entry.",
  })
  @ApiParam({ name: "conversationId", description: "Conversation UUID" })
  @ApiOkResponse({ description: "Warning sent" })
  async warnThreadUser(
    @Param("conversationId", new ParseUUIDPipe()) conversationId: string,
    @Body() dto: SendThreadWarningDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminMessagesService.sendThreadWarning(
      conversationId,
      dto,
      adminId,
    );
  }

  @Get("analytics/users")
  @RequireAdminPermission("analytics.view")
  @ApiOperation({
    summary: "User Analytics dashboard",
    description:
      "Returns the 4 User Analytics KPI cards with sparklines & drilldowns, User Growth Over Time series, Users by Role donut, Signup Conversion Funnel, 30-Day Retention Cohorts, and Top Users by Engagement table.",
  })
  @ApiOkResponse({ description: "User analytics returned" })
  async getUserAnalytics(@Query() query: AdminAnalyticsQueryDto) {
    return this.adminAnalyticsService.getUserAnalytics(query);
  }

  @Get("analytics/users/export")
  @ApiOperation({
    summary: "Export Top Users by Engagement as CSV",
    description: "Downloads the Top Users engagement table as CSV.",
  })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportUserAnalyticsCsv(
    @Query() query: AdminAnalyticsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminAnalyticsService.exportUsersCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="user-analytics-export.csv"',
    );
    res.send(csv);
  }

  @Get("analytics/content")
  @RequireAdminPermission("analytics.view")
  @ApiOperation({
    summary: "Content Analytics dashboard",
    description:
      "Returns the 5 Content Analytics KPI cards with sparklines & drilldowns, Content Volume by Type stacked bar series, Content by Type donut, and Top Performing Content table.",
  })
  @ApiOkResponse({ description: "Content analytics returned" })
  async getContentAnalytics(@Query() query: AdminAnalyticsQueryDto) {
    return this.adminAnalyticsService.getContentAnalytics(query);
  }

  @Get("analytics/content/export")
  @ApiOperation({
    summary: "Export Top Performing Content as CSV",
    description: "Downloads the Top Performing Content table as CSV.",
  })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportContentAnalyticsCsv(
    @Query() query: AdminAnalyticsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminAnalyticsService.exportContentCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="content-analytics-export.csv"',
    );
    res.send(csv);
  }

  @Get("analytics/engagement")
  @RequireAdminPermission("analytics.view")
  @ApiOperation({
    summary: "Engagement Analytics dashboard",
    description:
      "Returns the 4 Engagement KPI cards (Avg Session Duration, Pages/Session, Bounce Rate, Engagement Rate), 7x6 User Activity Heatmap (Sessions, Content Views, Sign ups), Feature Adoption Rates, and Device & Platform breakdown.",
  })
  @ApiOkResponse({ description: "Engagement analytics returned" })
  async getEngagementAnalytics(@Query() query: AdminAnalyticsQueryDto) {
    return this.adminAnalyticsService.getEngagementAnalytics(query);
  }

  @Get("analytics/geographic")
  @RequireAdminPermission("analytics.view")
  @ApiOperation({
    summary: "Geographic Analytics dashboard",
    description:
      "Returns the 4 Geographic KPI cards (Countries Reached, Top Country, West Africa Share, Fastest Growing), Top Countries by Users, Regional Distribution donut, and Top Cities by Engagement table.",
  })
  @ApiOkResponse({ description: "Geographic analytics returned" })
  async getGeographicAnalytics(@Query() query: AdminAnalyticsQueryDto) {
    return this.adminAnalyticsService.getGeographicAnalytics(query);
  }

  @Get("analytics/geographic/export")
  @ApiOperation({
    summary: "Export Top Countries by Users as CSV",
    description: "Downloads the Top Countries by Users table as CSV.",
  })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportGeographicAnalyticsCsv(
    @Query() query: AdminAnalyticsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminAnalyticsService.exportGeographicCsv(query);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="geographic-analytics-export.csv"',
    );
    res.send(csv);
  }

  @Get("analytics/drilldown/:metric")
  @ApiOperation({
    summary: "Get KPI drilldown modal data",
    description:
      "Returns breakdown cards for clicking any User or Content Analytics KPI card (total_users, new_signups, active_users, churn_rate, total_content, total_views, pending_review, approval_rate).",
  })
  @ApiParam({ name: "metric", enum: AnalyticsDrilldownMetric })
  @ApiOkResponse({ description: "Metric drilldown returned" })
  async getAnalyticsDrilldown(
    @Param("metric", new ParseEnumPipe(AnalyticsDrilldownMetric))
    metric: AnalyticsDrilldownMetric,
    @Query() query: AdminAnalyticsQueryDto,
  ) {
    return this.adminAnalyticsService.getMetricDrilldown(metric, query);
  }

  @Get("analytics/drilldown/:metric/export")
  @ApiOperation({
    summary: "Export KPI drilldown breakdown as CSV",
    description: "Downloads the selected KPI drilldown modal data as CSV.",
  })
  @ApiParam({ name: "metric", enum: AnalyticsDrilldownMetric })
  @ApiOkResponse({ description: "Drilldown CSV export stream" })
  async exportAnalyticsDrilldownCsv(
    @Param("metric", new ParseEnumPipe(AnalyticsDrilldownMetric))
    metric: AnalyticsDrilldownMetric,
    @Query() query: AdminAnalyticsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.adminAnalyticsService.exportDrilldownCsv(
      metric,
      query,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="analytics-${metric}.csv"`,
    );
    res.send(csv);
  }

  @Get("site-settings/pages")
  @ApiOperation({
    summary: "List all site pages grouped by section",
    description:
      "Returns all pages grouped into CORE_PAGES, CONTENT_PAGES, and AUTH_LEGAL (auto-seeding the 14 default platform pages on first load). Supports optional search.",
  })
  @ApiOkResponse({ description: "Site pages returned" })
  async listSitePages(@Query("search") search?: string) {
    return this.adminSiteSettingsService.listPages(search);
  }

  @Post("site-settings/pages")
  @ApiOperation({
    summary: "Create a new draft site page",
    description:
      "Creates a new page as a Draft with the provided name and URL slug.",
  })
  @ApiOkResponse({ description: "Site page created" })
  async createSitePage(
    @Body() dto: CreateSitePageDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.createPage(dto, actorId);
  }

  @Get("site-settings/pages/:pageId")
  @ApiOperation({
    summary: "Get full site page definition and ordered sections",
    description:
      "Returns page metadata, SEO settings, and all canvas sections for the visual editor.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiOkResponse({ description: "Site page returned" })
  @ApiNotFoundResponse({ description: "Site page not found" })
  async getSitePage(@Param("pageId", new ParseUUIDPipe()) pageId: string) {
    return this.adminSiteSettingsService.getPage(pageId);
  }

  @Patch("site-settings/pages/:pageId/settings")
  @ApiOperation({
    summary: "Update Page Settings (SEO, slug, status, indexable)",
    description:
      "Updates page title, meta description, URL slug, publication status, and search-engine indexability.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiOkResponse({ description: "Page settings updated" })
  async updateSitePageSettings(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
    @Body() dto: UpdateSitePageSettingsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.updatePageSettings(
      pageId,
      dto,
      actorId,
    );
  }

  @Put("site-settings/pages/:pageId/sections")
  @ApiOperation({
    summary: "Save all page sections and section order",
    description:
      "Replaces the page's ordered sections array (for reordering or bulk edits) and records a Version History snapshot.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiOkResponse({ description: "Page sections saved" })
  async saveSitePageSections(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
    @Body() dto: SavePageSectionsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.savePageSections(pageId, dto, actorId);
  }

  @Post("site-settings/pages/:pageId/sections")
  @ApiOperation({
    summary: "Add a new section block to a page",
    description:
      "Appends a new section (NAVIGATION, HERO, STATS, FEATURES, CONTENT_GRID, CTA, ANNOUNCEMENT, CUSTOM) to the page.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiOkResponse({ description: "Section added" })
  async addSitePageSection(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
    @Body() dto: AddSiteSectionDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.addSection(pageId, dto, actorId);
  }

  @Patch("site-settings/pages/:pageId/sections/:sectionId")
  @ApiOperation({
    summary: "Update a single section's properties, visibility, or status",
    description:
      "Updates an individual section in the right-hand Properties inspector and records a Version History entry.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiParam({ name: "sectionId", description: "Section ID" })
  @ApiOkResponse({ description: "Section updated" })
  async updateSitePageSection(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
    @Param("sectionId") sectionId: string,
    @Body() dto: UpdateSiteSectionDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.updateSection(
      pageId,
      sectionId,
      dto,
      actorId,
    );
  }

  @Delete("site-settings/pages/:pageId/sections/:sectionId")
  @ApiOperation({
    summary: "Delete a section from a page",
    description:
      "Removes a section block from the page and records a Version History entry.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiParam({ name: "sectionId", description: "Section ID" })
  @ApiOkResponse({ description: "Section removed" })
  async deleteSitePageSection(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
    @Param("sectionId") sectionId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.deleteSection(
      pageId,
      sectionId,
      actorId,
    );
  }

  @Post("site-settings/pages/:pageId/publish")
  @RequireAdminPermission("site_settings.edit")
  @ApiOperation({
    summary: "Publish a site page",
    description:
      "Marks the page as PUBLISHED, updates publishedAt, and records a Version History snapshot.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiOkResponse({ description: "Site page published" })
  async publishSitePage(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
    @Body() dto: PublishSitePageDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.publishPage(pageId, dto, actorId);
  }

  @Get("site-settings/pages/:pageId/versions")
  @ApiOperation({
    summary: "List Version History for a site page",
    description:
      "Returns chronologically ordered saved snapshots for the Version History modal.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiOkResponse({ description: "Version history returned" })
  async listSitePageVersions(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
  ) {
    return this.adminSiteSettingsService.listVersions(pageId);
  }

  @Post("site-settings/pages/:pageId/versions/:versionId/restore")
  @ApiOperation({
    summary: "Restore a previous version of a site page",
    description:
      "Auto-saves the current page state as a version, then restores the selected historical version.",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiParam({ name: "versionId", description: "SitePageVersion UUID" })
  @ApiOkResponse({ description: "Page version restored" })
  async restoreSitePageVersion(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
    @Param("versionId", new ParseUUIDPipe()) versionId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.restoreVersion(
      pageId,
      versionId,
      actorId,
    );
  }

  @Delete("site-settings/pages/:pageId")
  @RequireAdminPermission("site_settings.edit")
  @ApiOperation({
    summary: "Delete a custom site page",
    description:
      "Deletes a site page (the root '/' Home page is protected from deletion).",
  })
  @ApiParam({ name: "pageId", description: "SitePage UUID" })
  @ApiOkResponse({ description: "Site page deleted" })
  async deleteSitePage(
    @Param("pageId", new ParseUUIDPipe()) pageId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSiteSettingsService.deletePage(pageId, actorId);
  }

  @Get("banners")
  @ApiOperation({
    summary: "List platform banners, KPIs, and status tab counts",
    description:
      "Returns the 5 Banner KPI cards (activeBanners, scheduled, impressions, totalClicks, avgCtrPct), status tab counts (ALL, LIVE, SCHEDULED, DRAFT, PAUSED, ENDED), global settings, and filtered/sorted banners.",
  })
  @ApiOkResponse({ description: "Banners returned" })
  async listBanners(@Query() query: AdminBannersQueryDto) {
    return this.adminBannersService.listBanners(query);
  }

  @Get("banners/summary")
  @ApiOperation({
    summary: "Get Banner KPI summary",
    description: "Returns the 5 standalone Banner KPI cards.",
  })
  @ApiOkResponse({ description: "Banner summary returned" })
  async getBannersSummary() {
    return this.adminBannersService.getSummary();
  }

  @Get("banners/settings")
  @ApiOperation({
    summary: "Get global Banner display settings",
    description:
      "Returns maxSimultaneousBanners, allowUsersToDismiss, autoDismissAfterScroll, animateOnEntry, rememberDismissalsPerSession, and showOnMobile.",
  })
  @ApiOkResponse({ description: "Banner settings returned" })
  async getBannerSettings() {
    return this.adminBannersService.getSettings();
  }

  @Patch("banners/settings")
  @ApiOperation({
    summary: "Save global Banner display settings",
    description: "Updates global platform banner display rules.",
  })
  @ApiOkResponse({ description: "Banner settings saved" })
  async saveBannerSettings(
    @Body() dto: UpdateBannerSettingsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBannersService.saveSettings(dto, actorId);
  }

  @Post("banners")
  @RequireAdminPermission("site_settings.edit")
  @ApiOperation({
    summary: "Create a new platform banner (Draft or Publish)",
    description:
      "Creates a banner as DRAFT (publishImmediately: false) or publishes/schedules it immediately (publishImmediately: true).",
  })
  @ApiOkResponse({ description: "Banner created" })
  async createBanner(
    @Body() dto: CreateBannerDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBannersService.createBanner(dto, actorId);
  }

  @Get("banners/:id")
  @ApiOperation({
    summary:
      "Get banner stats detail, 14-day impressions chart, and change history",
    description:
      "Returns full banner details, impressions/clicks/CTR/dismissals, 14-day daily impressions chart, and change history.",
  })
  @ApiParam({ name: "id", description: "PlatformBanner UUID" })
  @ApiOkResponse({ description: "Banner detail returned" })
  @ApiNotFoundResponse({ description: "Banner not found" })
  async getBannerDetail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.adminBannersService.getBannerDetail(id);
  }

  @Get("banners/:id/export-stats")
  @ApiOperation({
    summary: "Export banner 14-day stats as CSV",
    description:
      "Downloads a CSV report of daily impressions, clicks, and dismissals for the banner.",
  })
  @ApiParam({ name: "id", description: "PlatformBanner UUID" })
  @ApiOkResponse({ description: "CSV export stream" })
  async exportBannerStatsCsv(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const result = await this.adminBannersService.exportBannerStatsCsv(id);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`,
    );
    res.send(result.body);
  }

  @Patch("banners/:id")
  @ApiOperation({
    summary: "Edit an existing banner",
    description: "Updates banner content, styling, targeting, or schedule.",
  })
  @ApiParam({ name: "id", description: "PlatformBanner UUID" })
  @ApiOkResponse({ description: "Banner updated" })
  async updateBanner(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBannerDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBannersService.updateBanner(id, dto, actorId);
  }

  @Post("banners/:id/publish")
  @ApiOperation({
    summary: "Publish a draft banner",
    description:
      "Transitions a draft banner to LIVE (or SCHEDULED if startAt is in the future).",
  })
  @ApiParam({ name: "id", description: "PlatformBanner UUID" })
  @ApiOkResponse({ description: "Banner published" })
  async publishBanner(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBannersService.publishBanner(id, actorId);
  }

  @Post("banners/:id/pause")
  @ApiOperation({
    summary: "Pause a live banner",
    description:
      "Hides the banner immediately while preserving all impression and click stats.",
  })
  @ApiParam({ name: "id", description: "PlatformBanner UUID" })
  @ApiOkResponse({ description: "Banner paused" })
  async pauseBanner(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: PauseBannerDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBannersService.pauseBanner(id, dto, actorId);
  }

  @Post("banners/:id/resume")
  @ApiOperation({
    summary: "Resume a paused banner",
    description: "Restores a paused banner back to LIVE (or SCHEDULED).",
  })
  @ApiParam({ name: "id", description: "PlatformBanner UUID" })
  @ApiOkResponse({ description: "Banner resumed" })
  async resumeBanner(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBannersService.resumeBanner(id, actorId);
  }

  @Post("banners/:id/duplicate")
  @ApiOperation({
    summary: "Duplicate a banner as a new draft",
    description: "Creates a DRAFT copy of an existing banner.",
  })
  @ApiParam({ name: "id", description: "PlatformBanner UUID" })
  @ApiOkResponse({ description: "Banner duplicated" })
  async duplicateBanner(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBannersService.duplicateBanner(id, actorId);
  }

  @Delete("banners/:id")
  @RequireAdminPermission("site_settings.edit")
  @ApiOperation({
    summary: "Permanently delete a banner",
    description: "Removes a banner and logs an audit entry.",
  })
  @ApiParam({ name: "id", description: "PlatformBanner UUID" })
  @ApiOkResponse({ description: "Banner permanently deleted" })
  async deleteBanner(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminBannersService.deleteBanner(id, actorId);
  }

  @Get("social-partners")
  @ApiOperation({
    summary: "Get Social Media Icons, Partner Logos, and Display Settings",
    description:
      "Returns all social media links (ordered), ecosystem partners with impressions/clicks/CTR, and Live Preview display settings.",
  })
  @ApiOkResponse({ description: "Social & partner configuration returned" })
  async getSocialPartnersOverview() {
    return this.adminSocialPartnersService.getOverview();
  }

  @Get("social-partners/settings")
  @ApiOperation({
    summary: "Get Social & Partner Display Configuration",
    description:
      "Returns header/footer visibility toggles, logo strip settings, and iconDisplayStyle.",
  })
  @ApiOkResponse({ description: "Display settings returned" })
  async getSocialPartnersSettings() {
    return this.adminSocialPartnersService.getSettings();
  }

  @Patch("social-partners/settings")
  @ApiOperation({
    summary: "Update Social & Partner Display Configuration",
    description:
      "Updates the 8 display toggles and iconDisplayStyle (ROUNDED_SQUARES, CIRCLES, PLAIN_ICONS, ICON_PLUS_LABEL).",
  })
  @ApiOkResponse({ description: "Display settings updated" })
  async saveSocialPartnersSettings(
    @Body() dto: UpdateSocialPartnersSettingsDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSocialPartnersService.saveSettings(dto, actorId);
  }

  @Post("social-partners/socials")
  @ApiOperation({
    summary: "Add a Social Platform",
    description:
      "Connects a new social media platform with handle, URL, follower count, placements, and display order.",
  })
  @ApiOkResponse({ description: "Social platform added" })
  async createSocialLink(
    @Body() dto: CreateSocialLinkDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSocialPartnersService.createSocialLink(dto, actorId);
  }

  @Patch("social-partners/socials/:id")
  @ApiOperation({
    summary: "Edit a Social Platform or toggle visibility",
    description:
      "Updates a social platform's details, placements, or visibility.",
  })
  @ApiParam({ name: "id", description: "PlatformSocialLink UUID" })
  @ApiOkResponse({ description: "Social platform updated" })
  async updateSocialLink(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSocialLinkDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSocialPartnersService.updateSocialLink(id, dto, actorId);
  }

  @Post("social-partners/socials/:id/move")
  @ApiOperation({
    summary: "Move a Social Platform Up or Down",
    description: "Reorders social icons up or down in the display sequence.",
  })
  @ApiParam({ name: "id", description: "PlatformSocialLink UUID" })
  @ApiOkResponse({ description: "Social platform reordered" })
  async moveSocialLink(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: MoveSocialLinkDto,
  ) {
    return this.adminSocialPartnersService.moveSocialLink(id, dto.direction);
  }

  @Delete("social-partners/socials/:id")
  @ApiOperation({
    summary: "Remove a Social Platform",
    description: "Deletes a social platform from the site.",
  })
  @ApiParam({ name: "id", description: "PlatformSocialLink UUID" })
  @ApiOkResponse({ description: "Social platform removed" })
  async deleteSocialLink(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSocialPartnersService.deleteSocialLink(id, actorId);
  }

  @Post("social-partners/partners")
  @ApiOperation({
    summary: "Add a Partner / Ecosystem Member",
    description:
      "Adds a partner logo, website URL, category, tier, description, and strip/featured settings.",
  })
  @ApiOkResponse({ description: "Partner added" })
  async createPartner(
    @Body() dto: CreatePartnerDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSocialPartnersService.createPartner(dto, actorId);
  }

  @Patch("social-partners/partners/:id")
  @ApiOperation({
    summary: "Edit Partner details",
    description:
      "Updates an ecosystem partner's metadata, tier, or display flags.",
  })
  @ApiParam({ name: "id", description: "EcosystemPartner UUID" })
  @ApiOkResponse({ description: "Partner updated" })
  async updatePartner(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePartnerDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSocialPartnersService.updatePartner(id, dto, actorId);
  }

  @Patch("social-partners/partners/:id/feature")
  @ApiOperation({
    summary: "Feature or Unfeature a Partner",
    description:
      "Toggles whether the partner is highlighted in the Featured Partner section.",
  })
  @ApiParam({ name: "id", description: "EcosystemPartner UUID" })
  @ApiOkResponse({ description: "Partner feature flag updated" })
  async togglePartnerFeature(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: TogglePartnerFeatureDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSocialPartnersService.togglePartnerFeature(
      id,
      dto,
      actorId,
    );
  }

  @Delete("social-partners/partners/:id")
  @ApiOperation({
    summary: "Remove a Partner",
    description: "Deletes an ecosystem partner.",
  })
  @ApiParam({ name: "id", description: "EcosystemPartner UUID" })
  @ApiOkResponse({ description: "Partner removed" })
  async deletePartner(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminSocialPartnersService.deletePartner(id, actorId);
  }

  @Get("footer")
  @ApiOperation({
    summary: "Get Footer configuration and live social links",
    description:
      "Returns all 7 Footer configurator sections (branding, navigation columns, newsletter, appearance, bottomBar, seo) plus synced footer socialLinks for the Live Preview panel.",
  })
  @ApiOkResponse({ description: "Footer configuration returned" })
  async getFooterConfig() {
    return this.adminFooterService.getFooterConfig();
  }

  @Patch("footer")
  @RequireAdminPermission("site_settings.edit")
  @ApiOperation({
    summary: "Update Footer configuration (partial or full)",
    description:
      "Updates one or more Footer sections (branding, navigation, newsletter, appearance, bottomBar, seo) and logs an audit entry.",
  })
  @ApiOkResponse({ description: "Footer configuration updated" })
  async updateFooterConfig(
    @Body() dto: UpdateFooterConfigDto,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminFooterService.updateFooterConfig(dto, actorId);
  }

  @Post("footer/reset")
  @ApiOperation({
    summary: "Reset Footer configuration to defaults",
    description: "Restores the default 7-section Footer configuration.",
  })
  @ApiOkResponse({ description: "Footer configuration reset" })
  async resetFooterConfig(@CurrentUser("sub") actorId: string) {
    return this.adminFooterService.resetFooterConfig(actorId);
  }

  @Get("notifications")
  @ApiOperation({
    summary: "Admin Notification Center feed & tab counts",
    description:
      "Returns paginated admin notifications grouped by day, with live tab counts (ALL, UNREAD, CRITICAL, SECURITY, USERS, CONTENT, SYSTEM, ARCHIVED), search, severity filter, and sort.",
  })
  @ApiOkResponse({ description: "Admin notifications returned" })
  async listAdminNotifications(
    @Query() query: AdminNotificationsQueryDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.listNotifications(query, adminId);
  }

  @Get("notifications/preferences")
  @ApiOperation({
    summary: "Get Admin Notification Preferences",
    description:
      "Returns all 6 notification preference sections: Critical Alerts, User Activity, Content, System & Performance, Quiet Hours / DND, and Delivery Preferences.",
  })
  @ApiOkResponse({ description: "Notification preferences returned" })
  async getAdminNotificationPreferences(@CurrentUser("sub") adminId: string) {
    return this.adminNotificationsService.getPreferences(adminId);
  }

  @Patch("notifications/preferences")
  @ApiOperation({
    summary: "Update Admin Notification Preferences",
    description: "Updates one or more notification preference sections.",
  })
  @ApiOkResponse({ description: "Notification preferences updated" })
  async updateAdminNotificationPreferences(
    @Body() dto: UpdateAdminNotificationPreferencesDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.updatePreferences(dto, adminId);
  }

  @Post("notifications/mark-all-read")
  @ApiOperation({
    summary: "Mark all (or selected) notifications as read",
    description:
      "Marks selected notification IDs or all unread notifications as read.",
  })
  @ApiOkResponse({ description: "Marked as read" })
  async markAllAdminNotificationsRead(
    @Body() dto: BulkNotificationIdsDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.markAllRead(dto, adminId);
  }

  @Post("notifications/archive-all")
  @ApiOperation({
    summary: "Archive all (or selected) notifications",
    description:
      "Archives selected notification IDs or all notifications in the center.",
  })
  @ApiOkResponse({ description: "All notifications archived" })
  async archiveAllAdminNotifications(
    @Body() dto: BulkNotificationIdsDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.archiveAll(dto, adminId);
  }

  @Post("notifications/bulk-delete")
  @ApiOperation({
    summary: "Bulk delete selected notifications",
    description: "Permanently deletes the specified notification IDs.",
  })
  @ApiOkResponse({ description: "Notifications deleted" })
  async bulkDeleteAdminNotifications(
    @Body() dto: BulkNotificationIdsDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.bulkDelete(dto, adminId);
  }

  @Get("notifications/:id")
  @ApiOperation({
    summary: "Get notification detail and related events",
    description:
      "Returns full context, Event Details, related events timeline, and share URL for the right-hand panel.",
  })
  @ApiParam({ name: "id", description: "Notification UUID" })
  @ApiOkResponse({ description: "Notification detail returned" })
  @ApiNotFoundResponse({ description: "Notification not found" })
  async getAdminNotificationDetail(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.getNotificationDetail(id, adminId);
  }

  @Patch("notifications/:id/read")
  @ApiOperation({
    summary: "Mark a notification as read or unread",
    description: "Toggles read status on a single admin notification.",
  })
  @ApiParam({ name: "id", description: "Notification UUID" })
  @ApiOkResponse({ description: "Notification read status updated" })
  async toggleAdminNotificationRead(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ToggleNotificationReadDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.toggleRead(id, dto, adminId);
  }

  @Patch("notifications/:id/archive")
  @ApiOperation({
    summary: "Archive or unarchive a notification",
    description: "Moves a notification into or out of the Archived tab.",
  })
  @ApiParam({ name: "id", description: "Notification UUID" })
  @ApiOkResponse({ description: "Notification archive status updated" })
  async toggleAdminNotificationArchive(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ToggleNotificationArchiveDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.toggleArchive(id, dto, adminId);
  }

  @Post("notifications/:id/escalate")
  @ApiOperation({
    summary: "Escalate a notification to the Security Team",
    description:
      "Elevates the notification to Critical severity, notifies all other active admins, and logs an audit entry.",
  })
  @ApiParam({ name: "id", description: "Notification UUID" })
  @ApiOkResponse({ description: "Notification escalated to Security Team" })
  async escalateAdminNotification(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: EscalateNotificationDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.escalateNotification(
      id,
      dto,
      adminId,
    );
  }

  @Delete("notifications/:id")
  @ApiOperation({
    summary: "Delete a notification",
    description: "Permanently deletes a single admin notification.",
  })
  @ApiParam({ name: "id", description: "Notification UUID" })
  @ApiOkResponse({ description: "Notification deleted" })
  async deleteAdminNotification(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminNotificationsService.deleteNotification(id, adminId);
  }

  @Get("profile")
  @ApiOperation({
    summary: "Get current Admin Profile (all 6 tabs + 5 KPIs)",
    description:
      "Returns the current admin's header, 5 KPI cards, personal info, contact & identity, social links, security (2FA & active sessions), permissions, API keys, and dashboard preferences.",
  })
  @ApiOkResponse({ description: "Admin profile returned" })
  async getMyAdminProfile(@CurrentUser("sub") adminId: string) {
    return this.adminProfileService.getMyProfile(adminId);
  }

  @Patch("profile/personal")
  @ApiOperation({
    summary: "Update Admin Personal Information",
    description:
      "Updates display name, first/last name, job title, bio, location, timezone, preferred language, avatar key, or cover image URL.",
  })
  @ApiOkResponse({ description: "Personal information updated" })
  async updateMyPersonalInfo(
    @Body() dto: UpdateAdminPersonalInfoDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminProfileService.updatePersonalInfo(adminId, dto);
  }

  @Patch("profile/contact")
  @ApiOperation({
    summary: "Update Admin Contact Details",
    description:
      "Updates recovery email, 2FA phone number, and initiates verification if primary email changed.",
  })
  @ApiOkResponse({ description: "Contact details updated" })
  async updateMyContactDetails(
    @Body() dto: UpdateAdminContactDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminProfileService.updateContactDetails(adminId, dto);
  }

  @Patch("profile/socials")
  @ApiOperation({
    summary: "Update Admin Social Links",
    description: "Updates Twitter/X, LinkedIn, Telegram, and personal website.",
  })
  @ApiOkResponse({ description: "Social links updated" })
  async updateMySocials(
    @Body() dto: UpdateAdminSocialsDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminProfileService.updateSocials(adminId, dto);
  }

  @Post("profile/change-password")
  @ApiOperation({
    summary: "Change current admin password",
    description: "Verifies current password and updates to the new password.",
  })
  @ApiOkResponse({ description: "Password updated" })
  async changeMyPassword(
    @Body() dto: ChangeAdminPasswordDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminProfileService.changePassword(adminId, dto);
  }

  @Post("profile/send-password-reset")
  @ApiOperation({
    summary: "Send password reset link to current admin email",
    description: "Creates a password reset token and emails the reset link.",
  })
  @ApiOkResponse({ description: "Password reset link sent" })
  async sendMyPasswordResetLink(@CurrentUser("sub") adminId: string) {
    return this.adminProfileService.sendPasswordResetLink(adminId);
  }

  @Post("profile/backup-codes")
  @ApiOperation({
    summary: "Generate fresh 2FA backup recovery codes",
    description:
      "Generates 10 one-time backup recovery codes, stores their hashes, and returns them once.",
  })
  @ApiOkResponse({ description: "Backup recovery codes generated" })
  async generateMyBackupCodes(@CurrentUser("sub") adminId: string) {
    return this.adminProfileService.generateBackupCodes(adminId);
  }

  @Get("profile/backup-codes/download")
  @ApiOperation({
    summary: "Download 2FA backup recovery codes as text file",
    description: "Generates and downloads 10 recovery codes as a .txt file.",
  })
  @ApiOkResponse({ description: "Backup codes downloaded" })
  async downloadMyBackupCodes(
    @CurrentUser("sub") adminId: string,
    @Res() res: Response,
  ) {
    const result =
      await this.adminProfileService.downloadBackupCodesTxt(adminId);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`,
    );
    res.send(result.body);
  }

  @Post("profile/sessions/revoke-others")
  @ApiOperation({
    summary: "Revoke all other active sessions for current admin",
    description: "Terminates all active sessions except the most recent one.",
  })
  @ApiOkResponse({ description: "Other sessions revoked" })
  async revokeMyOtherSessions(@CurrentUser("sub") adminId: string) {
    return this.adminProfileService.revokeAllOtherSessions(adminId);
  }

  @Delete("profile/sessions/:sessionId")
  @ApiOperation({
    summary: "Revoke a specific active session for current admin",
    description: "Deletes the session and blacklists its access token.",
  })
  @ApiParam({ name: "sessionId", description: "Session UUID" })
  @ApiOkResponse({ description: "Session revoked" })
  async revokeMySession(
    @Param("sessionId", new ParseUUIDPipe()) sessionId: string,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminProfileService.revokeMySession(adminId, sessionId);
  }

  @Post("profile/api-keys")
  @ApiOperation({
    summary: "Create a new Admin API Key",
    description:
      "Generates a new API key (returned once in plaintext) with scope FULL_ACCESS, READ_ONLY, or WEBHOOKS.",
  })
  @ApiOkResponse({ description: "API key created" })
  async createMyApiKey(
    @Body() dto: CreateAdminApiKeyDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminProfileService.createApiKey(adminId, dto);
  }

  @Post("profile/api-keys/revoke-all")
  @ApiOperation({
    summary: "Revoke all API keys (Danger Zone)",
    description: "Immediately invalidates all API keys for the current admin.",
  })
  @ApiOkResponse({ description: "All API keys revoked" })
  async revokeAllMyApiKeys(@CurrentUser("sub") adminId: string) {
    return this.adminProfileService.revokeAllApiKeys(adminId);
  }

  @Delete("profile/api-keys/:keyId")
  @ApiOperation({
    summary: "Revoke a single API key",
    description: "Removes the specified API key.",
  })
  @ApiParam({ name: "keyId", description: "API Key UUID" })
  @ApiOkResponse({ description: "API key revoked" })
  async revokeMyApiKey(
    @Param("keyId", new ParseUUIDPipe()) keyId: string,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminProfileService.revokeApiKey(adminId, keyId);
  }

  @Post("profile/freeze")
  @ApiOperation({
    summary: "Temporarily freeze own admin account (Danger Zone)",
    description:
      "Locks the current admin account and terminates all active sessions.",
  })
  @ApiOkResponse({ description: "Admin account frozen" })
  async freezeMyAdminAccount(@CurrentUser("sub") adminId: string) {
    return this.adminProfileService.freezeOwnAccount(adminId);
  }

  @Patch("profile/preferences")
  @ApiOperation({
    summary: "Update Admin Appearance & Dashboard Preferences",
    description:
      "Updates theme, font size, compact sidebar, reduce motion, landing page, date/time & number formats, and confirmation toggles.",
  })
  @ApiOkResponse({ description: "Dashboard preferences saved" })
  async updateMyDashboardPreferences(
    @Body() dto: UpdateAdminDashboardPreferencesDto,
    @CurrentUser("sub") adminId: string,
  ) {
    return this.adminProfileService.updatePreferences(adminId, dto);
  }

  @Get("contact-submissions")
  @ApiOperation({
    summary: "View contact form submissions",
    description:
      "Returns a paginated list of all contact form submissions sent by users or visitors.",
  })
  @ApiOkResponse({ description: "Contact submissions returned successfully" })
  async getContactSubmissions(@Query() query: PaginationQueryDto) {
    return this.adminService.getContactSubmissions(query);
  }
}
