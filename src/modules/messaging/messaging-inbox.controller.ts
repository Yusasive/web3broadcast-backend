import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Auth, CurrentUser } from "../../common/decorators";
import { MessagingInboxService } from "./messaging-inbox.service";
import { MessagingGateway } from "./messaging.gateway";
import { MessagingService } from "./messaging.service";
import { MessagingSafetyService } from "./messaging-safety.service";
import { MessagingGroupsService } from "./messaging-groups.service";
import { MessagingCallsService } from "./messaging-calls.service";
import {
  AddMembersDto,
  ContactTagsDto,
  CreateGroupDto,
  DeleteMessageQueryDto,
  EditMessageDto,
  ReportUserDto,
  SetMemberRoleDto,
  StartCallDto,
  UpdateGroupDto,
  ConversationSearchDto,
  ConversationSettingsDto,
  InboxQueryDto,
  PinMessageDto,
  ReactionDto,
  RecipientSearchDto,
  ScheduleCallDto,
  StartDirectMessageDto,
} from "./dto/inbox.dto";

/**
 * The Messages screen: conversation list, side panel, direct messages and per-person settings.
 * Declared before MessagingController so these fixed paths win over `GET /messages/:conversationId`.
 */
@ApiTags("Messages")
@Controller("messages")
@Auth()
export class MessagingInboxController {
  constructor(
    private readonly inbox: MessagingInboxService,
    private readonly gateway: MessagingGateway,
    private readonly messages: MessagingService,
    private readonly safety: MessagingSafetyService,
    private readonly groups: MessagingGroupsService,
    private readonly calls: MessagingCallsService,
  ) {}

  @Get("inbox")
  @ApiOperation({
    summary: "Conversation list",
    description:
      "Filters: all, unread, starred. Search matches people, subject and message text. archived=true lists archived chats. " +
      "Returns tab counts, the other person's online status (if they share it), a one-line preview, and your star / mute / archive state.",
  })
  @ApiOkResponse({ description: "Conversations returned" })
  list(@CurrentUser("sub") userId: string, @Query() q: InboxQueryDto) {
    return this.inbox.inbox(userId, q);
  }

  @Get("recipients/search")
  @ApiOperation({
    summary: "Find people to message (name or @handle)",
    description:
      "Only people with a public profile, people you already talk to, and your own applicants / attendees / participants.",
  })
  searchRecipients(
    @CurrentUser("sub") userId: string,
    @Query() q: RecipientSearchDto,
  ) {
    return this.inbox.searchRecipients(userId, q.q);
  }

  @Post("new")
  @ApiOperation({
    summary: "New message",
    description:
      "Sends the same message to up to 10 people. Each person gets their own one-to-one conversation (an existing one is reused). " +
      "At most 20 new conversations per day.",
  })
  async startDirect(
    @CurrentUser("sub") userId: string,
    @Body() dto: StartDirectMessageDto,
  ) {
    if (dto.asGroup) {
      if (!dto.title?.trim())
        throw new BadRequestException("A group needs a title");
      const group = await this.groups.create(userId, {
        title: dto.title,
        memberIds: dto.recipientIds,
        body: dto.body,
      });
      return { group: true, ...group };
    }
    const res = await this.inbox.startDirect(
      userId,
      dto.recipientIds,
      dto.body,
      dto.attachments,
    );
    for (const r of res.results) {
      this.gateway.notifyUser(r.recipientId, "newConversation", {
        conversationId: r.conversationId,
      });
    }
    return res;
  }

  @Get("contacts/:userId")
  @ApiOperation({
    summary: "Contact profile (View Profile)",
    description:
      "About, details, skills, social links, mutual connections and your relationship tags. Email, phone and wallet are shown only " +
      "when the person shares them, or they are your applicant / attendee / participant.",
  })
  contact(
    @CurrentUser("sub") userId: string,
    @Param("userId", new ParseUUIDPipe()) target: string,
  ) {
    return this.inbox.contactProfile(userId, target);
  }

  @Get(":id/panel")
  @ApiOperation({
    summary: "Chat header and right-hand panel",
    description:
      "Partner summary (role, location, joined, tags), pinned message, shared files and your settings.",
  })
  panel(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.inbox.panel(id, userId);
  }

  @Get(":id/files")
  @ApiOperation({ summary: "Shared files in this conversation" })
  files(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.inbox.files(id, userId);
  }

  @Get(":id/search")
  @ApiOperation({ summary: "Search inside a conversation" })
  search(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Query() q: ConversationSearchDto,
  ) {
    return this.inbox.searchInConversation(id, userId, q.q);
  }

  @Patch(":id/settings")
  @ApiOperation({
    summary: "Star, mute or archive a conversation (for you)",
    description:
      "mute: off, 1h, 8h, 24h, 1w or forever. Muted conversations stop notifying you but still show as unread.",
  })
  settings(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: ConversationSettingsDto,
  ) {
    return this.inbox.updateSettings(id, userId, dto);
  }

  @Put(":id/tags")
  @ApiOperation({ summary: "Your own labels for the other person" })
  tags(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: ContactTagsDto,
  ) {
    return this.inbox.setTags(id, userId, dto.tags);
  }

  @Post(":id/read")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Mark the conversation as read (sends a read receipt)",
  })
  async read(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    const res = await this.inbox.markRead(id, userId);
    if (res.marked)
      this.gateway.emitToConversation(id, "messagesRead", {
        conversationId: id,
        readerId: userId,
        readAt: res.readAt,
      });
    return res;
  }

  @Post(":id/pin")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Pin a message (one per conversation)" })
  async pin(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: PinMessageDto,
  ) {
    const res = await this.inbox.pin(id, userId, dto.messageId);
    this.gateway.emitToConversation(id, "pinned", {
      conversationId: id,
      messageId: dto.messageId,
    });
    return res;
  }

  @Delete(":id/pin")
  @ApiOperation({ summary: "Remove the pinned message (the X on the banner)" })
  async unpin(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    const res = await this.inbox.unpin(id, userId);
    this.gateway.emitToConversation(id, "pinned", {
      conversationId: id,
      messageId: null,
    });
    return res;
  }

  @Post(":id/messages/:messageId/reactions")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "React to a message with an emoji (toggle)" })
  async react(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("messageId", new ParseUUIDPipe()) messageId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: ReactionDto,
  ) {
    const res = await this.inbox.toggleReaction(
      id,
      messageId,
      userId,
      dto.emoji,
    );
    this.gateway.emitToConversation(id, "reaction", {
      conversationId: id,
      ...res,
    });
    return res;
  }

  @Post(":id/calls")
  @ApiOperation({
    summary: "Schedule a call",
    description:
      "Posts a call message with the time and an optional https meeting link, and notifies the other person.",
  })
  async scheduleCall(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: ScheduleCallDto,
  ) {
    const message = await this.inbox.scheduleCall(id, userId, dto);
    this.gateway.emitToConversation(id, "newMessage", message);
    return message;
  }

  // ── Blocking and reporting ────────────────────────────────────────────────

  @Get("blocks")
  @ApiOperation({ summary: "People you blocked" })
  blocked(@CurrentUser("sub") userId: string) {
    return this.safety.listBlocked(userId);
  }

  @Post("blocks/:userId")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Block someone",
    description:
      "They can't message or call you, can't find you in search, and no longer see your online status. " +
      "You can still read the existing conversation. Nothing tells them they were blocked.",
  })
  block(
    @CurrentUser("sub") userId: string,
    @Param("userId", new ParseUUIDPipe()) target: string,
  ) {
    return this.safety.block(userId, target);
  }

  @Delete("blocks/:userId")
  @ApiOperation({ summary: "Unblock someone" })
  unblock(
    @CurrentUser("sub") userId: string,
    @Param("userId", new ParseUUIDPipe()) target: string,
  ) {
    return this.safety.unblock(userId, target);
  }

  @Post("reports")
  @ApiOperation({
    summary: "Report someone",
    description:
      "Sends a report to the admins with the last 20 messages of the conversation as evidence (kept even if the messages are later edited or deleted). " +
      "alsoBlock blocks them too. Several different people reporting the same account in a week alerts the admins.",
  })
  report(@CurrentUser("sub") userId: string, @Body() dto: ReportUserDto) {
    return this.safety.report(userId, dto);
  }

  // ── Groups ────────────────────────────────────────────────────────────────

  @Post("groups")
  @ApiOperation({
    summary: "Create a group chat",
    description:
      "Up to 50 people. You become the owner. People who can't be messaged (blocked, private) are skipped and listed.",
  })
  async createGroup(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateGroupDto,
  ) {
    const res = await this.groups.create(userId, dto);
    return res;
  }

  @Get(":id/members")
  @ApiOperation({ summary: "Group members with roles and online status" })
  members(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.groups.members(id, userId);
  }

  @Patch(":id/group")
  @ApiOperation({ summary: "Rename the group or change its picture (admins)" })
  async updateGroup(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateGroupDto,
  ) {
    const res = await this.groups.update(id, userId, dto);
    this.gateway.emitToConversation(id, "groupUpdated", { conversationId: id });
    return res;
  }

  @Post(":id/members")
  @ApiOperation({ summary: "Add people to a group (admins)" })
  async addMembers(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: AddMembersDto,
  ) {
    const res = await this.groups.addMembers(id, userId, dto.memberIds);
    this.gateway.emitToConversation(id, "groupUpdated", { conversationId: id });
    return res;
  }

  @Delete(":id/members/:userId")
  @ApiOperation({
    summary: "Remove someone from a group (admins), or yourself",
  })
  async removeMember(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("userId", new ParseUUIDPipe()) target: string,
    @CurrentUser("sub") userId: string,
  ) {
    const res = await this.groups.removeMember(id, userId, target);
    this.gateway.emitToConversation(id, "groupUpdated", { conversationId: id });
    return res;
  }

  @Patch(":id/members/:userId/role")
  @ApiOperation({ summary: "Make someone an admin, or a member again (owner)" })
  setRole(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("userId", new ParseUUIDPipe()) target: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: SetMemberRoleDto,
  ) {
    return this.groups.setRole(id, userId, target, dto.role);
  }

  @Post(":id/leave")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Leave a group (ownership passes to someone else)" })
  async leave(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    const res = await this.groups.leave(id, userId);
    this.gateway.emitToConversation(id, "groupUpdated", { conversationId: id });
    return res;
  }

  @Get(":id/messages/:messageId/seen")
  @ApiOperation({ summary: "Who has read your message in a group" })
  seenBy(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("messageId", new ParseUUIDPipe()) messageId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.groups.seenBy(id, messageId, userId);
  }

  // ── Edit and delete messages ──────────────────────────────────────────────

  @Patch(":id/messages/:messageId")
  @ApiOperation({
    summary: "Edit your message",
    description:
      "Text messages only, within 24 hours. Shows as edited; earlier versions are kept for moderation.",
  })
  async editMessage(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("messageId", new ParseUUIDPipe()) messageId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: EditMessageDto,
  ) {
    const m = await this.messages.editMessage(id, messageId, userId, dto.body);
    this.gateway.emitToConversation(id, "messageEdited", {
      conversationId: id,
      messageId,
      body: m.body,
      bodyHtml: m.bodyHtml,
      editedAt: m.editedAt,
    });
    return m;
  }

  @Delete(":id/messages/:messageId")
  @ApiOperation({
    summary: "Delete a message",
    description:
      "scope=me hides it for you. scope=everyone removes its content for all (your own messages; group admins can remove anyone's). " +
      "The removed text is kept briefly for moderation.",
  })
  async deleteMessage(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("messageId", new ParseUUIDPipe()) messageId: string,
    @CurrentUser("sub") userId: string,
    @Query() q: DeleteMessageQueryDto,
  ) {
    const scope = q.scope ?? "me";
    const res = await this.messages.deleteMessage(id, messageId, userId, scope);
    if (scope === "everyone")
      this.gateway.emitToConversation(id, "messageDeleted", {
        conversationId: id,
        messageId,
      });
    return res;
  }

  // ── Calls ─────────────────────────────────────────────────────────────────

  @Get("calls/config")
  @ApiOperation({
    summary: "Are calls available on this server?",
    description: "Use to show or hide the phone and video buttons.",
  })
  callConfig() {
    return this.calls.getConfig();
  }

  @Post(":id/call")
  @ApiOperation({
    summary: "Start an audio or video call",
    description:
      "One-to-one. Rings the other person for 45 seconds over the socket (incomingCall event) and returns the LiveKit url and a join token. " +
      "Missed, declined and finished calls are logged in the chat.",
  })
  startCall(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: StartCallDto,
  ) {
    return this.calls.start(id, userId, dto.kind);
  }

  @Post("calls/:callId/accept")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Answer a call (returns the LiveKit url and token)",
  })
  acceptCall(
    @Param("callId", new ParseUUIDPipe()) callId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.calls.accept(callId, userId);
  }

  @Post("calls/:callId/decline")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Decline a call" })
  declineCall(
    @Param("callId", new ParseUUIDPipe()) callId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.calls.decline(callId, userId);
  }

  @Post("calls/:callId/end")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Hang up (cancels a ringing call, or ends one in progress)",
  })
  endCall(
    @Param("callId", new ParseUUIDPipe()) callId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.calls.end(callId, userId);
  }

  @Get("calls/:callId/token")
  @ApiOperation({
    summary: "A fresh join token for a call you're in (after a reconnect)",
  })
  callToken(
    @Param("callId", new ParseUUIDPipe()) callId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.calls.refreshToken(callId, userId);
  }

  @Delete(":id")
  @ApiOperation({
    summary: "Delete conversation (for you only)",
    description:
      "Hides it and its history for you. The other person keeps their copy; a new message brings it back with only new messages.",
  })
  remove(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.inbox.deleteForMe(id, userId);
  }
}
