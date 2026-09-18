import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
} from "@nestjs/common";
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
import { UserRole, CurrentUser, Auth } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Admin")
@Controller("admin")
@Auth(UserRole.ADMIN)
@ApiUnauthorizedResponse({
  description: "Unauthorized — invalid or missing access token",
})
@ApiForbiddenResponse({ description: "Forbidden — Admin role required" })
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get("dashboard")
  @ApiOperation({
    summary: "Dashboard analytics overview",
    description:
      "Returns aggregated platform statistics: user counts, content counts, activity metrics, and recent audit entries.",
  })
  @ApiOkResponse({ description: "Dashboard stats returned successfully" })
  async getDashboard() {
    return this.adminService.getDashboardStats();
  }

  @Get("users")
  @ApiOperation({
    summary: "List all users",
    description:
      "Returns a paginated list of all platform users. Supports filtering by search keyword, role, and status.",
  })
  @ApiOkResponse({ description: "Paginated user list returned successfully" })
  async getUsers(@Query() query: PaginationQueryDto) {
    return this.adminService.getUsers(query);
  }

  @Patch("users/:userId/status")
  @ApiOperation({
    summary: "Update user status",
    description:
      "Freezes, unfreezes, or deactivates a user account. The acting admin is recorded in the audit log.",
  })
  @ApiParam({ name: "userId", description: "UUID of the target user" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["status"],
      properties: {
        status: {
          type: "string",
          enum: ["ACTIVE", "FROZEN", "DEACTIVATED"],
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
    summary: "View audit log",
    description:
      "Returns a paginated, chronologically ordered list of all admin actions performed on the platform.",
  })
  @ApiOkResponse({ description: "Audit log returned successfully" })
  async getAuditLog(@Query() query: PaginationQueryDto) {
    return this.adminService.getAuditLog(query);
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
