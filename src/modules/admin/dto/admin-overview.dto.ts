import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Role } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export const ADMIN_TIME_RANGES = ["today", "7d", "30d", "all"] as const;
export type AdminTimeRange = (typeof ADMIN_TIME_RANGES)[number];

export const MODERATION_ENTITY_TYPES = [
  "article",
  "research",
  "job",
  "airdrop",
  "ambassador",
  "project",
] as const;
export type ModerationEntityType = (typeof MODERATION_ENTITY_TYPES)[number];

export const PLATFORM_ACTIVITY_CATEGORIES = [
  "BADGE",
  "CONTENT",
  "RESEARCH",
  "SYSTEM",
  "FLAG",
  "AUDIT",
] as const;
export type PlatformActivityCategory =
  (typeof PLATFORM_ACTIVITY_CATEGORIES)[number];

export class AdminOverviewQueryDto {
  @ApiPropertyOptional({
    enum: ADMIN_TIME_RANGES,
    default: "30d",
    description: "Time range filter for KPI deltas and counts",
  })
  @IsOptional()
  @IsIn(ADMIN_TIME_RANGES)
  range?: AdminTimeRange = "30d";

  @ApiPropertyOptional({
    default: 14,
    minimum: 7,
    maximum: 90,
    description: "Number of days to return in the user registration trend",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(7)
  @Max(90)
  trendDays?: number = 14;
}

export class ModerationQueueQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: MODERATION_ENTITY_TYPES,
    description: "Optional filter by content entity type",
  })
  @IsOptional()
  @IsIn(MODERATION_ENTITY_TYPES)
  entityType?: ModerationEntityType;
}

export class ReviewModerationItemDto {
  @ApiProperty({
    enum: ["APPROVE", "REJECT"],
    description: "Moderation decision to apply",
  })
  @IsIn(["APPROVE", "REJECT"])
  decision!: "APPROVE" | "REJECT";

  @ApiPropertyOptional({
    maxLength: 2000,
    description: "Optional note or rejection reason sent to the author",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class BroadcastMessageDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 4000,
    example: "Scheduled maintenance will occur tonight at 02:00 UTC.",
    description: "Platform-wide internal message body",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @ApiPropertyOptional({
    maxLength: 200,
    default: "Platform Announcement",
    description: "Optional subject shown in the recipient inbox thread",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  @ApiPropertyOptional({
    enum: Role,
    isArray: true,
    description:
      "Optional list of target roles. Omit to broadcast to all active users across every role.",
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(Role, { each: true })
  roles?: Role[];
}

export class PlatformActivityQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: PLATFORM_ACTIVITY_CATEGORIES,
    description: "Filter platform activity by category",
  })
  @IsOptional()
  @IsIn(PLATFORM_ACTIVITY_CATEGORIES)
  category?: PlatformActivityCategory;
}
