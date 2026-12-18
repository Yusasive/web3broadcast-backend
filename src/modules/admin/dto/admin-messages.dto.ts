import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export enum AdminMessageFolder {
  INBOX = "INBOX",
  SENT = "SENT",
  ARCHIVED = "ARCHIVED",
}

export enum AdminMessageRoleFilter {
  ALL = "ALL",
  PROJECT_OWNER = "PROJECT_OWNER",
  PUBLISHER = "PUBLISHER",
  RESEARCHER = "RESEARCHER",
  INDIVIDUAL = "INDIVIDUAL",
}

export enum MessagePriority {
  NORMAL = "NORMAL",
  HIGH = "HIGH",
  URGENT = "URGENT",
}

export enum BroadcastDeliveryChannel {
  IN_PLATFORM_AND_EMAIL = "IN_PLATFORM_AND_EMAIL",
  IN_PLATFORM_ONLY = "IN_PLATFORM_ONLY",
  EMAIL_ONLY = "EMAIL_ONLY",
}

export enum DraftKind {
  DIRECT = "DIRECT",
  BROADCAST = "BROADCAST",
}

export class AdminMessagesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: AdminMessageFolder,
    default: AdminMessageFolder.INBOX,
  })
  @IsOptional()
  @IsEnum(AdminMessageFolder)
  folder?: AdminMessageFolder;

  @ApiPropertyOptional({
    enum: AdminMessageRoleFilter,
    default: AdminMessageRoleFilter.ALL,
  })
  @IsOptional()
  @IsEnum(AdminMessageRoleFilter)
  role?: AdminMessageRoleFilter;

  @ApiPropertyOptional({
    description:
      "Search across participant name, email, handle, subject, or message body",
  })
  @IsOptional()
  @IsString()
  search?: string;
}

export class ReplyThreadDto {
  @ApiProperty({ description: "Reply message body" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  body!: string;

  @ApiPropertyOptional({
    description: "Optional array of attachment descriptors",
    type: [Object],
  })
  @IsOptional()
  @IsArray()
  attachments?: Array<Record<string, unknown>>;
}

export class MuteThreadDto {
  @ApiPropertyOptional({
    default: true,
    description: "True to mute, false to unmute",
  })
  @IsOptional()
  @IsBoolean()
  muted?: boolean;
}

export class ArchiveThreadDto {
  @ApiPropertyOptional({
    default: true,
    description: "True to archive, false to unarchive",
  })
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class SendThreadWarningDto {
  @ApiProperty({ example: "Policy Violation" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reason!: string;

  @ApiProperty({ description: "Warning message sent to the user" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message!: string;
}

export class ComposeAdminMessageDto {
  @ApiProperty({
    type: [String],
    description: "One or more recipient user UUIDs",
  })
  @IsArray()
  @IsString({ each: true })
  recipientIds!: string[];

  @ApiProperty({ example: "Important Update: Platform Policy Changes" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(250)
  subject!: string;

  @ApiPropertyOptional({
    enum: MessagePriority,
    default: MessagePriority.NORMAL,
  })
  @IsOptional()
  @IsEnum(MessagePriority)
  priority?: MessagePriority;

  @ApiProperty({ description: "Message body text" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(15000)
  body!: string;

  @ApiPropertyOptional({
    type: [Object],
    description: "Optional attachment metadata array",
  })
  @IsOptional()
  @IsArray()
  attachments?: Array<Record<string, unknown>>;

  @ApiPropertyOptional({
    description: "Optional draft ID to delete once sent",
  })
  @IsOptional()
  @IsString()
  draftId?: string;
}

export class SaveMessageDraftDto {
  @ApiPropertyOptional({ enum: DraftKind, default: DraftKind.DIRECT })
  @IsOptional()
  @IsEnum(DraftKind)
  kind?: DraftKind;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  recipientIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetRoles?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(250)
  subject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(15000)
  body?: string;

  @ApiPropertyOptional({
    enum: MessagePriority,
    default: MessagePriority.NORMAL,
  })
  @IsOptional()
  @IsEnum(MessagePriority)
  priority?: MessagePriority;

  @ApiPropertyOptional({
    enum: BroadcastDeliveryChannel,
    default: BroadcastDeliveryChannel.IN_PLATFORM_AND_EMAIL,
  })
  @IsOptional()
  @IsEnum(BroadcastDeliveryChannel)
  deliveryChannel?: BroadcastDeliveryChannel;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  attachments?: Array<Record<string, unknown>>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;
}

export class SendPlatformBroadcastDto {
  @ApiProperty({
    type: [String],
    example: ["ALL"],
    description:
      "Target audience roles: ['ALL'] or any combination of PROJECT_OWNER, PUBLISHER, RESEARCHER, INDIVIDUAL",
  })
  @IsArray()
  @IsString({ each: true })
  targetRoles!: string[];

  @ApiProperty({ example: "Web3Broadcast Platform Update — April 2025" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(250)
  subject!: string;

  @ApiProperty({ description: "Broadcast message body" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  body!: string;

  @ApiPropertyOptional({
    enum: BroadcastDeliveryChannel,
    default: BroadcastDeliveryChannel.IN_PLATFORM_AND_EMAIL,
  })
  @IsOptional()
  @IsEnum(BroadcastDeliveryChannel)
  deliveryChannel?: BroadcastDeliveryChannel;

  @ApiPropertyOptional({
    description: "Optional ISO timestamp for scheduled broadcast",
  })
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @ApiPropertyOptional({
    description: "Optional draft ID to delete once sent",
  })
  @IsOptional()
  @IsString()
  draftId?: string;
}

export class CreateMessageTemplateDto {
  @ApiProperty({ example: "Welcome Message" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: "👋" })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  icon?: string;

  @ApiPropertyOptional({
    example: "Warm welcome message for newly registered users.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @ApiProperty({ example: "Welcome to Web3Broadcast!" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(250)
  subject!: string;

  @ApiProperty({
    description:
      "Template body supporting {name}, {role}, and {date} placeholders",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(15000)
  body!: string;

  @ApiPropertyOptional({ type: [String], example: ["Onboarding", "Welcome"] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class UpdateMessageTemplateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  icon?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(250)
  subject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(15000)
  body?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
