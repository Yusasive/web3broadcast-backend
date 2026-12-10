import { ApiProperty, ApiPropertyOptional, PartialType } from "@nestjs/swagger";
import { EventFormat, EventKind, EventTicketType } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export class RegisterEventDto {
  @ApiPropertyOptional({ description: "Ticket tier to register for" })
  @IsOptional()
  @IsString()
  tierId?: string;

  @ApiPropertyOptional({
    description: "Wallet address. Falls back to the primary connected wallet",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  walletAddress?: string;

  @ApiPropertyOptional({
    description: "Personal invite token from an invite link",
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  inviteToken?: string;

  @ApiPropertyOptional({
    enum: ["LINK"],
    description:
      "Set to LINK when registering through the public registration link",
  })
  @IsOptional()
  @IsIn(["LINK"])
  source?: "LINK";
}

export class LinkVisitDto {
  @ApiPropertyOptional({
    description: "Personal invite token, if the link had one",
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  inviteToken?: string;
}

export class EventAgendaItemDto {
  @ApiProperty({ example: "14:00", description: "24h HH:mm" })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "time must be HH:mm" })
  time: string;

  @ApiProperty()
  @IsString()
  @MaxLength(150)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  detail?: string;
}

export class EventSpeakerDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: "CTO & Protocol Lead" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatarKey?: string;
}

export class EventTicketTierDto {
  @ApiProperty({ enum: EventTicketType })
  @IsEnum(EventTicketType)
  type: EventTicketType;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({ description: "Spots in this tier" })
  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  @ApiPropertyOptional({ description: "Required for PAID tiers" })
  @ValidateIf((o) => o.type === "PAID" || o.price !== undefined)
  @IsNumber()
  @Min(0)
  price?: number;

  @ApiPropertyOptional({ description: "Required for PAID tiers" })
  @ValidateIf((o) => o.type === "PAID" || o.currency !== undefined)
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ description: "NFT / token contract for gated tiers" })
  @ValidateIf((o) => o.type === "NFT_GATED" || o.type === "TOKEN_GATED")
  @IsString()
  gateContract?: string;
}

export class UpsertEventDto {
  @ApiProperty({ description: "Event name (max 100)" })
  @IsString()
  @MaxLength(100)
  title: string;

  @ApiPropertyOptional({ description: "Short description. Required to launch" })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ description: "Emoji icon" })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  icon?: string;

  @ApiPropertyOptional({ description: "Storage key for a cover image" })
  @IsOptional()
  @IsString()
  coverImageKey?: string;

  @ApiPropertyOptional({ enum: EventKind })
  @IsOptional()
  @IsEnum(EventKind)
  eventKind?: EventKind;

  @ApiPropertyOptional({ enum: EventFormat })
  @IsOptional()
  @IsEnum(EventFormat)
  format?: EventFormat;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ description: "Start date and time" })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startAt?: Date;

  @ApiPropertyOptional({ description: "End date and time" })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endAt?: Date;

  @ApiPropertyOptional({ example: "UTC" })
  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional() @IsBoolean() multiDay?: boolean;

  @ApiPropertyOptional({ description: "Primary platform / venue name" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  platform?: string;

  @IsOptional() @IsUrl() streamUrl?: string;
  @IsOptional() @IsUrl() registrationUrl?: string;

  @ApiPropertyOptional({ description: "Street address for in-person events" })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  venueAddress?: string;

  @ApiPropertyOptional({ type: [EventAgendaItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EventAgendaItemDto)
  agenda?: EventAgendaItemDto[];

  @ApiPropertyOptional({ type: [EventSpeakerDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EventSpeakerDto)
  speakers?: EventSpeakerDto[];

  @ApiPropertyOptional({ description: "Max attendees" })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxAttendees?: number;

  @IsOptional() @IsInt() @Min(1) waitlistLimit?: number;

  @ApiPropertyOptional({ description: "Minimum age. Stored for display only" })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  minAge?: number;

  @IsOptional() @IsBoolean() enableWaitlist?: boolean;
  @IsOptional() @IsBoolean() requireApproval?: boolean;

  @ApiPropertyOptional({ type: [EventTicketTierDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => EventTicketTierDto)
  ticketTiers?: EventTicketTierDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  perks?: string[];

  @IsOptional() @IsBoolean() isPublic?: boolean;
  @IsOptional() @IsBoolean() showAttendeeCount?: boolean;
  @IsOptional() @IsBoolean() enableDirectMessaging?: boolean;
  @IsOptional() @IsBoolean() sendRegistrationConfirmation?: boolean;
  @IsOptional() @IsBoolean() sendReminder24h?: boolean;
  @IsOptional() @IsBoolean() recordAndShareReplay?: boolean;
  @IsOptional() @IsBoolean() requireWallet?: boolean;

  @ApiPropertyOptional({
    enum: ["DRAFT", "PUBLISHED", "SCHEDULED"],
    default: "DRAFT",
  })
  @IsOptional()
  @IsIn(["DRAFT", "PUBLISHED", "SCHEDULED"])
  status?: "DRAFT" | "PUBLISHED" | "SCHEDULED";

  @ApiPropertyOptional({
    description: "When a SCHEDULED event goes live. Defaults to the start date",
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  scheduledAt?: Date;
}

export class UpdateEventDto extends PartialType(UpsertEventDto) {}

export enum EventTimeframe {
  UPCOMING = "upcoming",
  PAST = "past",
  ALL = "all",
}

export class PublicEventListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: EventTimeframe,
    default: EventTimeframe.UPCOMING,
    description:
      "upcoming: not yet ended, including live events (soonest first). " +
      "past: already ended (most recent first). all: every event (newest start first).",
  })
  @IsOptional()
  @IsEnum(EventTimeframe)
  when?: EventTimeframe = EventTimeframe.UPCOMING;

  @ApiPropertyOptional({ enum: EventKind })
  @IsOptional()
  @IsEnum(EventKind)
  kind?: EventKind;

  @ApiPropertyOptional({ enum: EventFormat })
  @IsOptional()
  @IsEnum(EventFormat)
  format?: EventFormat;

  @ApiPropertyOptional({ description: "Only events by this host (user id)" })
  @IsOptional()
  @IsUUID()
  authorId?: string;
}
