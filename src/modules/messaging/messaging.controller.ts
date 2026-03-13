import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { MessagingService } from "./messaging.service";
import { JwtAuthGuard } from "../../common/guards";
import { CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Messages")
@Controller("messages")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
export class MessagingController {
  constructor(private readonly messagingService: MessagingService) {}

  @Get()
  @ApiOperation({ summary: "List user's conversations" })
  async getConversations(@CurrentUser("sub") userId: string) {
    return this.messagingService.getConversations(userId);
  }

  @Get("unread-count")
  @ApiOperation({ summary: "Get unread message count" })
  async getUnreadCount(@CurrentUser("sub") userId: string) {
    return this.messagingService.getUnreadCount(userId);
  }

  @Get(":conversationId")
  @ApiOperation({ summary: "List messages in thread" })
  async getMessages(
    @Param("conversationId") conversationId: string,
    @CurrentUser("sub") userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.messagingService.getMessages(conversationId, userId, query);
  }

  @Post(":conversationId")
  @ApiOperation({ summary: "Send message" })
  async sendMessage(
    @Param("conversationId") conversationId: string,
    @CurrentUser("sub") userId: string,
    @Body("body") body: string,
  ) {
    return this.messagingService.sendMessage(conversationId, userId, body);
  }
}
