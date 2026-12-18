import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsEnum, IsOptional, IsString } from "class-validator";

export enum AnalyticsRange {
  DAYS_7 = "7d",
  DAYS_30 = "30d",
  DAYS_90 = "90d",
  YEAR_1 = "1y",
  ALL = "all",
}

export enum AnalyticsSegment {
  ALL = "ALL",
  INDIVIDUAL = "INDIVIDUAL",
  PROJECT_OWNER = "PROJECT_OWNER",
  PUBLISHER = "PUBLISHER",
  RESEARCHER = "RESEARCHER",
}

export enum TopUsersSortBy {
  SCORE = "score",
  CONTENT = "content",
  SESSIONS = "sessions",
  VIEWS = "views",
}

export enum AnalyticsContentType {
  ALL = "ALL",
  ARTICLES = "ARTICLES",
  JOBS = "JOBS",
  EVENTS = "EVENTS",
  AIRDROPS = "AIRDROPS",
  BOUNTIES = "BOUNTIES",
}

export enum AnalyticsHeatmapMetric {
  SESSIONS = "sessions",
  CONTENT_VIEWS = "content_views",
  SIGNUPS = "signups",
}

export enum AnalyticsDrilldownMetric {
  TOTAL_USERS = "total_users",
  NEW_SIGNUPS = "new_signups",
  ACTIVE_USERS = "active_users",
  CHURN_RATE = "churn_rate",
  TOTAL_CONTENT = "total_content",
  TOTAL_VIEWS = "total_views",
  PENDING_REVIEW = "pending_review",
  APPROVAL_RATE = "approval_rate",
  SESSION_DURATION = "session_duration",
  BOUNCE_RATE = "bounce_rate",
  ENGAGEMENT_RATE = "engagement_rate",
}

export class AdminAnalyticsQueryDto {
  @ApiPropertyOptional({
    enum: AnalyticsRange,
    default: AnalyticsRange.DAYS_30,
  })
  @IsOptional()
  @IsEnum(AnalyticsRange)
  range?: AnalyticsRange;

  @ApiPropertyOptional({ description: "Optional custom start date (ISO)" })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: "Optional custom end date (ISO)" })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({
    enum: AnalyticsSegment,
    default: AnalyticsSegment.ALL,
    description: "User role segment filter",
  })
  @IsOptional()
  @IsEnum(AnalyticsSegment)
  segment?: AnalyticsSegment;

  @ApiPropertyOptional({
    description: "Optional country/region filter (e.g. NG, US, GH, or ALL)",
  })
  @IsOptional()
  @IsString()
  region?: string;

  @ApiPropertyOptional({
    enum: TopUsersSortBy,
    default: TopUsersSortBy.SCORE,
  })
  @IsOptional()
  @IsEnum(TopUsersSortBy)
  sortBy?: TopUsersSortBy;

  @ApiPropertyOptional({
    enum: AnalyticsContentType,
    default: AnalyticsContentType.ALL,
  })
  @IsOptional()
  @IsEnum(AnalyticsContentType)
  contentType?: AnalyticsContentType;

  @ApiPropertyOptional({
    enum: AnalyticsHeatmapMetric,
    default: AnalyticsHeatmapMetric.SESSIONS,
  })
  @IsOptional()
  @IsEnum(AnalyticsHeatmapMetric)
  heatmapMetric?: AnalyticsHeatmapMetric;
}
