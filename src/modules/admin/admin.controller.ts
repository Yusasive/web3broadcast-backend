import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { AdminService } from "./admin.service";
import { JwtAuthGuard, RolesGuard } from "../../common/guards";
import { Roles, UserRole, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Admin")
@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@ApiBearerAuth("access-token")
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get("dashboard")
  @ApiOperation({ summary: "Dashboard analytics overview" })
  async getDashboard() {
    return this.adminService.getDashboardStats();
  }

  @Get("users")
  @ApiOperation({ summary: "List all users (filterable)" })
  async getUsers(@Query() query: PaginationQueryDto) {
    return this.adminService.getUsers(query);
  }

  @Patch("users/:userId/status")
  @ApiOperation({ summary: "Freeze / unfreeze / deactivate user" })
  async updateUserStatus(
    @Param("userId") userId: string,
    @Body("status") status: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.updateUserStatus(userId, status, actorId);
  }

  @Delete("users/:userId")
  @ApiOperation({ summary: "Soft delete user" })
  async deleteUser(
    @Param("userId") userId: string,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.deleteUser(userId, actorId);
  }

  @Post("researchers/invite")
  @ApiOperation({ summary: "Create researcher invite" })
  async createResearcherInvite(@Body("email") email: string) {
    return this.adminService.createResearcherInvite(email);
  }

  @Get("feature-flags")
  @ApiOperation({ summary: "List feature flags" })
  async getFeatureFlags() {
    return this.adminService.getFeatureFlags();
  }

  @Patch("feature-flags/:key")
  @ApiOperation({ summary: "Toggle feature flag" })
  async toggleFeatureFlag(
    @Param("key") key: string,
    @Body("value") value: boolean,
    @CurrentUser("sub") actorId: string,
  ) {
    return this.adminService.toggleFeatureFlag(key, value, actorId);
  }

  @Post("moderate")
  @ApiOperation({ summary: "Moderate content (delete/feature/unfeature)" })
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

  @Get("audit-log")
  @ApiOperation({ summary: "View audit log" })
  async getAuditLog(@Query() query: PaginationQueryDto) {
    return this.adminService.getAuditLog(query);
  }

  @Get("contact-submissions")
  @ApiOperation({ summary: "View contact form submissions" })
  async getContactSubmissions(@Query() query: PaginationQueryDto) {
    return this.adminService.getContactSubmissions(query);
  }
}
