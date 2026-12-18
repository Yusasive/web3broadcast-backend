import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export enum BannerStatus {
  ALL = "ALL",
  LIVE = "LIVE",
  SCHEDULED = "SCHEDULED",
  DRAFT = "DRAFT",
  PAUSED = "PAUSED",
  ENDED = "ENDED",
}

export enum BannerType {
  ALL = "ALL",
  ANNOUNCEMENT = "ANNOUNCEMENT",
  PROMOTIONAL = "PROMOTIONAL",
  FEATURE_LAUNCH = "FEATURE_LAUNCH",
  MAINTENANCE = "MAINTENANCE",
  EVENT = "EVENT",
  EMERGENCY = "EMERGENCY",
}

export enum BannerPriority {
  HIGH = "HIGH",
  MEDIUM = "MEDIUM",
  LOW = "LOW",
}

export enum BannerSortBy {
  NEWEST = "newest",
  MOST_CLICKS = "most_clicks",
  HIGHEST_CTR = "highest_ctr",
  PRIORITY = "priority",
}

export enum BannerTrackEvent {
  IMPRESSION = "IMPRESSION",
  CLICK = "CLICK",
  DISMISS = "DISMISS",
}

export class AdminBannersQueryDto {
  @ApiPropertyOptional({
    description: "Search by banner name, message, type, or placement",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: BannerStatus, default: BannerStatus.ALL })
  @IsOptional()
  @IsEnum(BannerStatus)
  status?: BannerStatus;

  @ApiPropertyOptional({ enum: BannerType, default: BannerType.ALL })
  @IsOptional()
  @IsEnum(BannerType)
  type?: BannerType;

  @ApiPropertyOptional({
    description:
      "Placement filter (e.g. ALL, SITE_WIDE_TOP, HOMEPAGE_ONLY, DASHBOARD)",
  })
  @IsOptional()
  @IsString()
  placement?: string;

  @ApiPropertyOptional({ enum: BannerSortBy, default: BannerSortBy.NEWEST })
  @IsOptional()
  @IsEnum(BannerSortBy)
  sortBy?: BannerSortBy;
}

export class CreateBannerDto {
  @ApiProperty({ example: "Smart Sync Launch Announcement" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({
    enum: BannerType,
    default: BannerType.ANNOUNCEMENT,
  })
  @IsOptional()
  @IsEnum(BannerType)
  type?: BannerType;

  @ApiPropertyOptional({
    enum: BannerPriority,
    default: BannerPriority.HIGH,
  })
  @IsOptional()
  @IsEnum(BannerPriority)
  priority?: BannerPriority;

  @ApiPropertyOptional({ example: "🚀" })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  icon?: string;

  @ApiProperty({
    example:
      "Smart Sync is now live! Discover curated Web3 opportunities automatically.",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  mainMessage!: string;

  @ApiPropertyOptional({
    example:
      "Jobs · Events · Airdrops · Ambassador Programs — all in one place.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  subText?: string;

  @ApiPropertyOptional({ example: "Explore Smart Sync" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  ctaButtonText?: string;

  @ApiPropertyOptional({ example: "/smart-sync" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  ctaLinkUrl?: string;

  @ApiPropertyOptional({ example: "#0f293a" })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  backgroundColor?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ["ALL"],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetAudience?: string[];

  @ApiPropertyOptional({
    type: [String],
    example: ["SITE_WIDE_TOP", "DASHBOARD"],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  placements?: string[];

  @ApiPropertyOptional({
    type: [String],
    example: ["TOP_OF_PAGE"],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  positions?: string[];

  @ApiPropertyOptional({ description: "Scheduled start ISO timestamp" })
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @ApiPropertyOptional({ description: "Scheduled end ISO timestamp" })
  @IsOptional()
  @IsDateString()
  endAt?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  dismissable?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      "True for 'Create & Publish' (sets LIVE or SCHEDULED if startAt is in the future); false for 'Save as Draft'",
  })
  @IsOptional()
  @IsBoolean()
  publishImmediately?: boolean;
}

export class UpdateBannerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional({ enum: BannerType })
  @IsOptional()
  @IsEnum(BannerType)
  type?: BannerType;

  @ApiPropertyOptional({ enum: BannerPriority })
  @IsOptional()
  @IsEnum(BannerPriority)
  priority?: BannerPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  icon?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  mainMessage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  subText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  ctaButtonText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  ctaLinkUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  backgroundColor?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetAudience?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  placements?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  positions?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  dismissable?: boolean;
}

export class PauseBannerDto {
  @ApiPropertyOptional({
    example: "Reviewing performance before continuing...",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateBannerSettingsDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 10, default: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxSimultaneousBanners?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowUsersToDismiss?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  autoDismissAfterScroll?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  animateOnEntry?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  rememberDismissalsPerSession?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  showOnMobile?: boolean;
}

export class TrackBannerEventDto {
  @ApiProperty({ enum: BannerTrackEvent })
  @IsEnum(BannerTrackEvent)
  event!: BannerTrackEvent;
}
