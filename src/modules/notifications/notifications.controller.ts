import {
  Controller,
  Get,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { NotificationsService } from "./notifications.service";
import { JwtAuthGuard } from "../../common/guards";
import { CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Notifications")
@Controller("notifications")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: "List notifications (paginated)" })
  async findAll(
    @CurrentUser("sub") userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.notificationsService.findAll(userId, query);
  }

  @Get("unread-count")
  @ApiOperation({ summary: "Get unread count" })
  async getUnreadCount(@CurrentUser("sub") userId: string) {
    return this.notificationsService.getUnreadCount(userId);
  }

  @Patch(":id/read")
  @ApiOperation({ summary: "Mark notification as read" })
  async markRead(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.notificationsService.markRead(id, userId);
  }

  @Patch("read-all")
  @ApiOperation({ summary: "Mark all as read" })
  async markAllRead(@CurrentUser("sub") userId: string) {
    return this.notificationsService.markAllRead(userId);
  }

  @Get("preferences")
  @ApiOperation({ summary: "Get notification preferences" })
  async getPreferences(@CurrentUser("sub") userId: string) {
    return this.notificationsService.getPreferences(userId);
  }

  @Patch("preferences")
  @ApiOperation({ summary: "Update notification preference" })
  async updatePreference(
    @CurrentUser("sub") userId: string,
    @Body() data: { type: string; inApp: boolean; email: boolean },
  ) {
    return this.notificationsService.updatePreference(
      userId,
      data.type,
      data.inApp,
      data.email,
    );
  }
}
