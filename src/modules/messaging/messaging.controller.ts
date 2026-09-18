import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiBadRequestResponse,
  ApiParam,
  ApiBody,
  ApiQuery,
} from "@nestjs/swagger";
import { MessagingService, MessageAttachment } from "./messaging.service";
import { CurrentUser, Auth } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Messages")
@Controller("messages")
@Auth()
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
        attachments: {
          type: "array",
          description:
            "Files attached to the message. Upload each file first via POST /storage/presigned-upload (folder: message-attachments) to get a key.",
          items: {
            type: "object",
            properties: {
              key: { type: "string" },
              fileName: { type: "string" },
              contentType: { type: "string" },
              size: { type: "number" },
            },
          },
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
    @Body("attachments") attachments?: MessageAttachment[],
  ) {
    return this.messagingService.sendMessage(
      conversationId,
      userId,
      body,
      attachments,
    );
  }

  // ─── Compose ────────────────────────────────────────────────────────────────

  @Get("compose/recipients")
  @ApiOperation({
    summary: "Search recipient contexts for composing",
    description:
      "Returns a list of activities the authenticated user has participated in " +
      "(jobs, airdrops, ambassador programs) to use as context/recipient when composing a new message.",
  })
  @ApiQuery({ name: "search", required: false, type: String })
  @ApiOkResponse({ description: "Recipient contexts returned" })
  async searchRecipients(
    @CurrentUser("sub") userId: string,
    @Query("search") search?: string,
  ) {
    return this.messagingService.searchRecipientContexts(userId, search);
  }

  @Post("compose/send")
  @ApiOperation({
    summary: "Compose and send a contextual message",
    description:
      "Creates a new message to the owner of an activity the user participated in " +
      "(job, airdrop, or ambassador program), or directly to a project team for unsolicited " +
      "outreach (contextType: PROJECT, contextId: the project's UUID — no prior participation " +
      "required; search projects via GET /projects?search=). Creates a conversation thread if one doesn't already exist.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["contextType", "contextId", "body"],
      properties: {
        contextType: {
          type: "string",
          enum: ["JOB", "AIRDROP", "AMBASSADOR", "PROJECT"],
        },
        contextId: { type: "string", format: "uuid" },
        subject: { type: "string" },
        category: { type: "string", description: "Inquiry category" },
        body: { type: "string" },
        attachments: {
          type: "array",
          description:
            "Files attached to the message. Upload each file first via POST /storage/presigned-upload (folder: message-attachments) to get a key.",
          items: {
            type: "object",
            properties: {
              key: { type: "string" },
              fileName: { type: "string" },
              contentType: { type: "string" },
              size: { type: "number" },
            },
          },
        },
      },
    },
  })
  @ApiCreatedResponse({ description: "Message sent and conversation returned" })
  @ApiNotFoundResponse({ description: "No participation found for context" })
  async composeAndSend(
    @CurrentUser("sub") userId: string,
    @Body("contextType") contextType: string,
    @Body("contextId") contextId: string,
    @Body("subject") subject: string,
    @Body("category") category: string,
    @Body("body") body: string,
    @Body("attachments") attachments?: MessageAttachment[],
  ) {
    return this.messagingService.composeAndSend(
      userId,
      contextType,
      contextId,
      subject,
      category,
      body,
      attachments,
    );
  }

  // ─── Drafts ──────────────────────────────────────────────────────────────────

  @Post("drafts")
  @ApiOperation({
    summary: "Save message draft",
    description:
      "Saves a partially composed message as a draft. All fields are optional — call this with whatever has been filled in so far.",
  })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        contextType: {
          type: "string",
          enum: ["JOB", "AIRDROP", "AMBASSADOR", "PROJECT"],
          example: "JOB",
        },
        contextId: {
          type: "string",
          format: "uuid",
          example: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          description: "ID of the activity (job, airdrop, or program)",
        },
        recipientId: {
          type: "string",
          format: "uuid",
          example: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
        },
        subject: {
          type: "string",
          example: "Question about the application process",
        },
        category: {
          type: "string",
          example: "Application Inquiry",
          description: "Inquiry category",
        },
        body: {
          type: "string",
          example: "Hi, I wanted to ask about the timeline for...",
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: "Draft saved",
    schema: {
      example: {
        id: "draft-uuid",
        senderId: "user-uuid",
        contextType: "JOB",
        contextId: "job-uuid",
        subject: "Question about the application process",
        category: "Application Inquiry",
        body: "Hi, I wanted to ask about the timeline for...",
        createdAt: "2026-05-16T10:00:00.000Z",
        updatedAt: "2026-05-16T10:00:00.000Z",
      },
    },
  })
  async saveDraft(@CurrentUser("sub") userId: string, @Body() dto: any) {
    return this.messagingService.saveDraft(userId, dto);
  }

  @Get("drafts")
  @ApiOperation({
    summary: "List message drafts",
    description:
      "Returns all non-deleted message drafts for the authenticated user.",
  })
  @ApiOkResponse({ description: "Paginated list of drafts" })
  async getDrafts(
    @CurrentUser("sub") userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.messagingService.getDrafts(userId, query);
  }

  @Put("drafts/:draftId")
  @ApiOperation({
    summary: "Update message draft",
    description:
      "Updates an existing draft with new content. All fields optional — only provided fields are updated.",
  })
  @ApiParam({ name: "draftId", description: "UUID of the draft" })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        contextType: {
          type: "string",
          enum: ["JOB", "AIRDROP", "AMBASSADOR", "PROJECT"],
          example: "JOB",
        },
        contextId: { type: "string", format: "uuid" },
        subject: { type: "string", example: "Updated subject" },
        category: { type: "string", example: "General Inquiry" },
        body: { type: "string", example: "Updated message body content..." },
      },
    },
  })
  @ApiOkResponse({ description: "Draft updated" })
  @ApiNotFoundResponse({ description: "Draft not found" })
  async updateDraft(
    @Param("draftId", new ParseUUIDPipe()) draftId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: any,
  ) {
    return this.messagingService.updateDraft(draftId, userId, dto);
  }

  @Delete("drafts/:draftId")
  @ApiOperation({
    summary: "Delete message draft",
    description: "Soft-deletes a draft message.",
  })
  @ApiParam({ name: "draftId", description: "UUID of the draft" })
  @ApiOkResponse({ description: "Draft deleted" })
  @ApiNotFoundResponse({ description: "Draft not found" })
  async deleteDraft(
    @Param("draftId", new ParseUUIDPipe()) draftId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.messagingService.deleteDraft(draftId, userId);
  }
}
