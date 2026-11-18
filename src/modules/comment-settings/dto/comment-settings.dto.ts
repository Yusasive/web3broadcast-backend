import { ApiPropertyOptional } from "@nestjs/swagger";
import { CommentAudience, SpamSensitivity } from "@prisma/client";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";

const trimLower = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .filter((v) => typeof v === "string")
            .map((v: string) => v.trim().toLowerCase())
            .filter(Boolean),
        ),
      ]
    : value;

export class UpdateCommentSettingsDto {
  @ApiPropertyOptional({
    description: "Master switch for all article comments",
  })
  @IsBoolean()
  @IsOptional()
  commentsEnabled?: boolean;

  @ApiPropertyOptional({
    description: "Close comments N days after publish. null = never",
    nullable: true,
  })
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  @IsOptional()
  closeAfterDays?: number | null;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  moderationEnabled?: boolean;

  @ApiPropertyOptional({
    description: "Users with 3+ approved comments skip the moderation queue",
  })
  @IsBoolean()
  @IsOptional()
  autoApproveTrusted?: boolean;

  @ApiPropertyOptional({ description: "Hold comments containing links" })
  @IsBoolean()
  @IsOptional()
  holdLinks?: boolean;

  @ApiPropertyOptional({ description: "Comments with more links are flagged" })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50)
  @IsOptional()
  maxLinks?: number;

  @ApiPropertyOptional({
    description: "Delete flagged comments after N days. null = never",
    nullable: true,
  })
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  autoDeleteFlaggedAfterDays?: number | null;

  @ApiPropertyOptional({ enum: CommentAudience })
  @IsEnum(CommentAudience)
  @IsOptional()
  whoCanComment?: CommentAudience;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  allowAnonymous?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  allowReplies?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  allowReactions?: boolean;

  @ApiPropertyOptional({ description: "Characters per comment. 0 = unlimited" })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50000)
  @IsOptional()
  maxCommentLength?: number;

  @ApiPropertyOptional({
    description: "Seconds between comments. 0 = no limit",
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(86400)
  @IsOptional()
  cooldownSeconds?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  spamDetection?: boolean;

  @ApiPropertyOptional({ enum: SpamSensitivity })
  @IsEnum(SpamSensitivity)
  @IsOptional()
  spamSensitivity?: SpamSensitivity;

  @ApiPropertyOptional({ type: [String] })
  @Transform(trimLower)
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  @IsOptional()
  blockedWords?: string[];

  @ApiPropertyOptional({ type: [String], example: ["medium.com"] })
  @Transform(trimLower)
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(255, { each: true })
  @IsOptional()
  allowedDomains?: string[];

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  notifyNewComment?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  notifyFlagged?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  notifyEmail?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  notifyDashboard?: boolean;
}

export class CommentOverridesQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number = 20;
}
