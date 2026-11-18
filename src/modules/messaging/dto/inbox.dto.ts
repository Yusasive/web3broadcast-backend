import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class AttachmentDto {
  @ApiProperty({
    description: "Storage key from POST /storage/presigned-upload",
  })
  @IsString()
  @MaxLength(300)
  key: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  fileName: string;

  @ApiProperty({ example: "image/png" })
  @IsString()
  @MaxLength(100)
  contentType: string;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(50_000_000)
  size: number;

  @ApiPropertyOptional({ description: "Voice notes: length in milliseconds" })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3_600_000)
  durationMs?: number;
}

export class InboxQueryDto {
  @ApiPropertyOptional({ enum: ["all", "unread", "starred"], default: "all" })
  @IsOptional()
  @IsIn(["all", "unread", "starred"])
  filter?: string;

  @ApiPropertyOptional({
    description: "Search people, subject or message text",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: "true lists archived conversations instead",
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  archived?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 30;
}

export class RecipientSearchDto {
  @ApiProperty({ description: "Name or @handle (min 2 characters)" })
  @IsString()
  @MaxLength(60)
  q: string;
}

export class StartDirectMessageDto {
  @ApiProperty({
    type: [String],
    description: "Up to 10 people. Each gets their own conversation",
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(10)
  @IsUUID("all", { each: true })
  recipientIds: string[];

  @ApiProperty({ maxLength: 4000 })
  @IsString()
  @MaxLength(4000)
  body: string;

  @ApiPropertyOptional({ type: [AttachmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments?: AttachmentDto[];

  @ApiPropertyOptional({
    description:
      "Create one group chat with everyone (needs a title) instead of separate one-to-one chats",
  })
  @IsOptional()
  @IsBoolean()
  asGroup?: boolean;

  @ApiPropertyOptional({
    description: "Group title (required when asGroup is true)",
    maxLength: 80,
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  title?: string;
}

export class ConversationSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  starred?: boolean;

  @ApiPropertyOptional({ enum: ["off", "1h", "8h", "24h", "1w", "forever"] })
  @IsOptional()
  @IsIn(["off", "1h", "8h", "24h", "1w", "forever"])
  mute?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class PinMessageDto {
  @ApiProperty()
  @IsUUID()
  messageId: string;
}

export class ReactionDto {
  @ApiProperty({ example: "🔥" })
  @IsString()
  @MaxLength(16)
  @Matches(
    /^\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|‍|️|\p{Extended_Pictographic})*$/u,
    {
      message: "emoji must be a single emoji",
    },
  )
  emoji: string;
}

export class ScheduleCallDto {
  @ApiProperty({ description: "Must be in the future" })
  @Type(() => Date)
  @IsDate()
  scheduledAt: Date;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({ description: "Meeting link (https)" })
  @IsOptional()
  @IsUrl({ protocols: ["https"], require_protocol: true })
  link?: string;
}

export class ContactTagsDto {
  @ApiProperty({
    type: [String],
    description: "Your own labels for this person (max 10)",
  })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags: string[];
}

export class ConversationSearchDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  q: string;
}

export const REPORT_REASONS = [
  "SPAM",
  "HARASSMENT",
  "SCAM",
  "IMPERSONATION",
  "INAPPROPRIATE",
  "OTHER",
] as const;

export class ReportUserDto {
  @ApiProperty()
  @IsUUID()
  userId: string;

  @ApiPropertyOptional({
    description:
      "The conversation the problem happened in (recent messages are attached as evidence)",
  })
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiPropertyOptional({ description: "A specific message" })
  @IsOptional()
  @IsUUID()
  messageId?: string;

  @ApiProperty({ enum: REPORT_REASONS })
  @IsIn(REPORT_REASONS as unknown as string[])
  reason: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;

  @ApiPropertyOptional({ description: "Also block this person" })
  @IsOptional()
  @IsBoolean()
  alsoBlock?: boolean;
}

export class ResolveReportDto {
  @ApiProperty({ enum: ["DISMISS", "WARN", "RESTRICT_MESSAGING"] })
  @IsIn(["DISMISS", "WARN", "RESTRICT_MESSAGING"])
  resolution: "DISMISS" | "WARN" | "RESTRICT_MESSAGING";

  @ApiPropertyOptional({
    description: "Days messaging is restricted (RESTRICT_MESSAGING)",
    default: 7,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  restrictDays?: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ReportsQueryDto {
  @ApiPropertyOptional({ enum: ["OPEN", "RESOLVED"], default: "OPEN" })
  @IsOptional()
  @IsIn(["OPEN", "RESOLVED"])
  status?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class EditMessageDto {
  @ApiProperty({ maxLength: 4000 })
  @IsString()
  @MaxLength(4000)
  body: string;
}

export class DeleteMessageQueryDto {
  @ApiPropertyOptional({ enum: ["me", "everyone"], default: "me" })
  @IsOptional()
  @IsIn(["me", "everyone"])
  scope?: "me" | "everyone";
}

export class CreateGroupDto {
  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MaxLength(80)
  title: string;

  @ApiProperty({ type: [String], description: "Up to 49 people besides you" })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(49)
  @IsUUID("all", { each: true })
  memberIds: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  avatarKey?: string;

  @ApiPropertyOptional({ description: "First message" })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  body?: string;
}

export class UpdateGroupDto {
  @IsOptional() @IsString() @MaxLength(80) title?: string;
  @IsOptional() @IsString() @MaxLength(300) avatarKey?: string;
}

export class AddMembersDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(20)
  @IsUUID("all", { each: true })
  memberIds: string[];
}

export class SetMemberRoleDto {
  @ApiProperty({ enum: ["ADMIN", "MEMBER"] })
  @IsIn(["ADMIN", "MEMBER"])
  role: "ADMIN" | "MEMBER";
}

export class StartCallDto {
  @ApiProperty({ enum: ["AUDIO", "VIDEO"] })
  @IsIn(["AUDIO", "VIDEO"])
  kind: "AUDIO" | "VIDEO";
}
