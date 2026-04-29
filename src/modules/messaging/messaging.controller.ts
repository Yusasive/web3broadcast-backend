import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiBadRequestResponse,
  ApiParam,
  ApiBody,
} from "@nestjs/swagger";
import { MessagingService } from "./messaging.service";
import { JwtAuthGuard } from "../../common/guards";
import { CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Messages")
@Controller("messages")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class MessagingController {
  constructor(private readonly messagingService: MessagingService) {}

  @Get()
  @ApiOperation({
    summary: "List conversations",
    description:
      "Returns all active conversations for the authenticated user, ordered by most recent message.",
  })
  @ApiOkResponse({ description: "List of conversations returned successfully" })
  async getConversations(@CurrentUser("sub") userId: string) {
    return this.messagingService.getConversations(userId);
  }

  @Get("unread-count")
  @ApiOperation({
    summary: "Get unread message count",
    description:
      "Returns the total number of unread messages across all of the authenticated user's conversations.",
  })
  @ApiOkResponse({
    description: "Unread count returned",
    schema: { example: { count: 5 } },
  })
  async getUnreadCount(@CurrentUser("sub") userId: string) {
    return this.messagingService.getUnreadCount(userId);
  }

  @Get(":conversationId")
  @ApiOperation({
    summary: "List messages in a conversation",
    description:
      "Returns a paginated list of messages in the specified conversation thread. The authenticated user must be a participant.",
  })
  @ApiParam({
    name: "conversationId",
    description: "UUID of the conversation thread",
  })
  @ApiOkResponse({ description: "Paginated list of messages returned" })
  @ApiNotFoundResponse({ description: "Conversation not found" })
  @ApiForbiddenResponse({
    description: "You are not a participant in this conversation",
  })
  async getMessages(
    @Param("conversationId") conversationId: string,
    @CurrentUser("sub") userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.messagingService.getMessages(conversationId, userId, query);
  }

  @Post(":conversationId")
  @ApiOperation({
    summary: "Send a message",
    description:
      "Sends a new message to the specified conversation. The authenticated user must be a participant. The message is also pushed to connected WebSocket clients in real time.",
  })
  @ApiParam({
    name: "conversationId",
    description: "UUID of the conversation thread",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "string",
          description: "Message text content",
          example: "Hey, are you still interested?",
        },
      },
    },
  })
  @ApiCreatedResponse({ description: "Message sent successfully" })
  @ApiBadRequestResponse({ description: "Message body is required" })
  @ApiNotFoundResponse({ description: "Conversation not found" })
  @ApiForbiddenResponse({
    description: "You are not a participant in this conversation",
  })
  async sendMessage(
    @Param("conversationId") conversationId: string,
    @CurrentUser("sub") userId: string,
    @Body("body") body: string,
  ) {
    return this.messagingService.sendMessage(conversationId, userId, body);
  }
}
