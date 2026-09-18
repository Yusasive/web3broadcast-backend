import {
  IsBoolean,
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  Max,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiPropertyOptional, ApiProperty } from "@nestjs/swagger";

// ─── Query DTOs ───────────────────────────────────────────────────────────────

export class ArticlesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["DRAFT", "PENDING_REVIEW", "PUBLISHED", "SCHEDULED"],
  })
  @IsOptional()
  @IsIn(["DRAFT", "PENDING_REVIEW", "PUBLISHED", "SCHEDULED"])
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
  @Max(50)
  limit?: number = 20;
}

export class ParticipationsQueryDto {
  @ApiPropertyOptional({
    enum: ["active", "completed", "rejected"],
    description:
      "active = pending/accepted; completed = finished; rejected = declined/withdrawn",
  })
  @IsOptional()
  @IsIn(["active", "completed", "rejected"])
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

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
  @Max(50)
  limit?: number = 20;
}

export class CommentsQueryDto {
  @ApiPropertyOptional({ enum: ["PENDING", "APPROVED", "FLAGGED", "SPAM"] })
  @IsOptional()
  @IsIn(["PENDING", "APPROVED", "FLAGGED", "SPAM"])
  status?: string;

  @ApiPropertyOptional({
    description: "Search by comment body or commenter username",
  })
  @IsOptional()
  @IsString()
  search?: string;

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
  @Max(50)
  limit?: number = 20;
}

export class AnalyticsQueryDto {
  @ApiPropertyOptional({
    enum: ["7d", "30d", "90d", "12m"],
    default: "30d",
    description: "Time window for analytics aggregation",
  })
  @IsOptional()
  @IsIn(["7d", "30d", "90d", "12m"])
  period?: string = "30d";
}

export class FollowersQueryDto {
  @ApiPropertyOptional({ description: "Search by username or display name" })
  @IsOptional()
  @IsString()
  search?: string;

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
  @Max(50)
  limit?: number = 20;
}

// ─── Mutation DTOs ────────────────────────────────────────────────────────────

export class RecordReadSessionDto {
  @ApiProperty({ description: "Browser-generated session fingerprint" })
  @IsString()
  sessionId: string;

  @ApiProperty({ description: "Seconds the user spent reading" })
  @IsInt()
  @Min(0)
  readTimeSeconds: number;

  @ApiProperty({ description: "0–100 scroll completion percentage" })
  @IsInt()
  @Min(0)
  @Max(100)
  completionPct: number;
}

export class FlagCommentDto {
  @ApiPropertyOptional({ description: "Reason for flagging the comment" })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class ApplyVerificationDto {
  @ApiPropertyOptional({
    description: "Optional note supporting the verification request",
  })
  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdatePublishingRefsDto {
  @ApiPropertyOptional({
    description: "Show verified publisher badge on public profile",
  })
  @IsOptional()
  @IsBoolean()
  displayAsVerified?: boolean;

  @ApiPropertyOptional({
    description: "Allow other publishers to collaborate on articles",
  })
  @IsOptional()
  @IsBoolean()
  allowCollaborators?: boolean;

  @ApiPropertyOptional({
    description: "Automatically publish articles without manual review",
  })
  @IsOptional()
  @IsBoolean()
  autoPublishArticles?: boolean;
}

export class UpdatePublisherPrivacyDto {
  @ApiPropertyOptional({ description: "Make profile publicly visible" })
  @IsOptional()
  @IsBoolean()
  publicProfile?: boolean;

  @ApiPropertyOptional({
    description: "Show connected wallet addresses on public profile",
  })
  @IsOptional()
  @IsBoolean()
  displayWallet?: boolean;

  @ApiPropertyOptional({
    description: "Show activity timeline on public profile",
  })
  @IsOptional()
  @IsBoolean()
  showActivityHistory?: boolean;

  @ApiPropertyOptional({
    description: "Show article metrics (views, likes) publicly",
  })
  @IsOptional()
  @IsBoolean()
  showMetrics?: boolean;
}

export class UpdatePublisherNotificationsDto {
  @ApiPropertyOptional({
    description: "Alerts for likes, comments, and shares on your articles",
  })
  @IsOptional()
  @IsBoolean()
  contentEngagementAlerts?: boolean;

  @ApiPropertyOptional({
    description: "Platform-wide announcements and updates",
  })
  @IsOptional()
  @IsBoolean()
  platformAnnouncements?: boolean;

  @ApiPropertyOptional({
    description: "Invitations to collaborate on projects or articles",
  })
  @IsOptional()
  @IsBoolean()
  collaborationInvitations?: boolean;

  @ApiPropertyOptional({
    description: "Notifications when submitted articles are approved",
  })
  @IsOptional()
  @IsBoolean()
  approvedArticlesAlerts?: boolean;
}
