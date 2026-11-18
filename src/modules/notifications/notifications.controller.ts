import {
  Controller,
  Delete,
  Headers,
  HttpCode,
  Post,
  Get,
  Patch,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiParam,
} from "@nestjs/swagger";
import { IsString, IsUrl, MaxLength } from "class-validator";
import { PushService } from "./push.service";
import { NotificationsService } from "./notifications.service";
import { CurrentUser, Auth } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import { UpdatePreferenceDto } from "./dto";

class PushSubscribeDto {
  @IsUrl({ protocols: ["https"], require_protocol: true })
  @MaxLength(1000)
  endpoint!: string;

  @IsString()
  @MaxLength(200)
  p256dh!: string;

  @IsString()
  @MaxLength(100)
  auth!: string;
}

class PushUnsubscribeDto {
  @IsString()
  @MaxLength(1000)
  endpoint!: string;
}

@ApiTags("Notifications")
@Controller("notifications")
@Auth()
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly push: PushService,
  ) {}

  @Get("push/public-key")
  @ApiOperation({ summary: "VAPID public key for browser push" })
  pushKey() {
    return this.push.publicKey();
  }

  @Post("push/subscribe")
  @HttpCode(200)
  @ApiOperation({ summary: "Register this browser for push notifications" })
  pushSubscribe(
    @CurrentUser("sub") userId: string,
    @Body() dto: PushSubscribeDto,
    @Headers("user-agent") ua?: string,
  ) {
    return this.push.subscribe(userId, dto, ua);
  }

  @Delete("push/subscribe")
  @ApiOperation({ summary: "Stop push notifications on this browser" })
  pushUnsubscribe(
    @CurrentUser("sub") userId: string,
    @Body() dto: PushUnsubscribeDto,
  ) {
    return this.push.unsubscribe(userId, dto.endpoint);
  }

  @Get()
  @ApiOperation({
    summary: "List notifications",
    description:
      "Returns a paginated list of notifications for the authenticated user, ordered by most recent.",
  })
  @ApiOkResponse({ description: "Paginated notification list returned" })
  async findAll(
    @CurrentUser("sub") userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.notificationsService.findAll(userId, query);
  }

  @Get("unread-count")
  @ApiOperation({
    summary: "Get unread notification count",
    description:
      "Returns the number of unread notifications for the authenticated user.",
  })
  @ApiOkResponse({
    description: "Unread count returned",
    schema: { example: { count: 3 } },
  })
  async getUnreadCount(@CurrentUser("sub") userId: string) {
    return this.notificationsService.getUnreadCount(userId);
  }

  @Patch(":id/read")
  @ApiOperation({
    summary: "Mark notification as read",
    description:
      "Marks a single notification as read. The notification must belong to the authenticated user.",
  })
  @ApiParam({ name: "id", description: "UUID of the notification" })
  @ApiOkResponse({ description: "Notification marked as read" })
  @ApiNotFoundResponse({
    description: "Notification not found or does not belong to the user",
  })
  async markRead(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.notificationsService.markRead(id, userId);
  }

  @Patch("read-all")
  @ApiOperation({
    summary: "Mark all notifications as read",
    description:
      "Marks every unread notification for the authenticated user as read in a single operation.",
  })
  @ApiOkResponse({ description: "All notifications marked as read" })
  async markAllRead(@CurrentUser("sub") userId: string) {
    return this.notificationsService.markAllRead(userId);
  }

  @Get("preferences")
  @ApiOperation({
    summary: "Get notification preferences",
    description:
      "Returns the authenticated user's per-type notification preferences, including in-app and email channel toggles.",
  })
  @ApiOkResponse({ description: "Notification preferences returned" })
  async getPreferences(@CurrentUser("sub") userId: string) {
    return this.notificationsService.getPreferences(userId);
  }

  @Patch("preferences")
  @ApiOperation({
    summary: "Update notification preference",
    description:
      "Updates a single notification-type preference for the authenticated user. Set inApp or email to false to opt out of that channel.",
  })
  @ApiOkResponse({ description: "Preference updated successfully" })
  async updatePreference(
    @CurrentUser("sub") userId: string,
    @Body() data: UpdatePreferenceDto,
  ) {
    return this.notificationsService.updatePreference(
      userId,
      data.type,
      data.inApp,
      data.email,
    );
  }
}
