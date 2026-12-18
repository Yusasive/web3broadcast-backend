import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export const SYNC_FREQUENCY_OPTIONS = [15, 30, 60, 120, 180, 360] as const;
export const RETENTION_DAY_OPTIONS = [7, 14, 30, 90, 0] as const;
export const INTEGRATION_METHODS = ["RSS", "API", "ATOM", "JSON"] as const;
export type IntegrationMethod = (typeof INTEGRATION_METHODS)[number];

export const SYNC_CONTENT_TYPES = [
  "ARTICLES_NEWS",
  "JOBS",
  "EVENTS",
  "AIRDROPS",
  "AMBASSADOR_PROGRAMS",
  "BOUNTIES",
] as const;
export type SyncContentType = (typeof SYNC_CONTENT_TYPES)[number];

export const EXTERNAL_SOURCE_STATUS_FILTERS = [
  "ALL",
  "ACTIVE",
  "PAUSED",
  "ERROR",
] as const;
export type ExternalSourceStatusFilter =
  (typeof EXTERNAL_SOURCE_STATUS_FILTERS)[number];

export const EXTERNAL_SOURCE_SORTS = [
  "date_added",
  "name_asc",
  "most_synced",
  "last_sync",
] as const;
export type ExternalSourceSort = (typeof EXTERNAL_SOURCE_SORTS)[number];

export const FEED_ARTICLE_STATUS_FILTERS = [
  "ALL",
  "IMPORTED",
  "PENDING",
  "SKIPPED",
] as const;
export type FeedArticleStatusFilter =
  (typeof FEED_ARTICLE_STATUS_FILTERS)[number];

export const FEED_ARTICLE_SORTS = ["newest", "oldest", "source_asc"] as const;
export type FeedArticleSort = (typeof FEED_ARTICLE_SORTS)[number];

export const SYNC_LOG_STATUS_FILTERS = [
  "ALL",
  "SUCCESS",
  "WARNING",
  "ERROR",
  "PAUSED",
] as const;
export type SyncLogStatusFilter = (typeof SYNC_LOG_STATUS_FILTERS)[number];

export class AdminExternalSourcesQueryDto {
  @ApiPropertyOptional({ description: "Search sources by name or URL" })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({
    enum: EXTERNAL_SOURCE_STATUS_FILTERS,
    default: "ALL",
  })
  @IsOptional()
  @IsIn(EXTERNAL_SOURCE_STATUS_FILTERS)
  status?: ExternalSourceStatusFilter = "ALL";

  @ApiPropertyOptional({
    enum: ["ALL", ...SYNC_CONTENT_TYPES],
    default: "ALL",
  })
  @IsOptional()
  @IsIn(["ALL", ...SYNC_CONTENT_TYPES])
  contentType?: "ALL" | SyncContentType = "ALL";

  @ApiPropertyOptional({
    enum: EXTERNAL_SOURCE_SORTS,
    default: "date_added",
  })
  @IsOptional()
  @IsIn(EXTERNAL_SOURCE_SORTS)
  sort?: ExternalSourceSort = "date_added";
}

export class CreateExternalSourceDto {
  @ApiProperty({ example: "The Defiant" })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: "https://thedefiant.io/feed" })
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(500)
  feedUrl!: string;

  @ApiPropertyOptional({
    enum: INTEGRATION_METHODS,
    default: "RSS",
  })
  @IsOptional()
  @IsIn(INTEGRATION_METHODS)
  integrationMethod?: IntegrationMethod = "RSS";

  @ApiPropertyOptional({
    maxLength: 500,
    description: "Optional Bearer token or API key",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;

  @ApiPropertyOptional({
    enum: SYNC_CONTENT_TYPES,
    isArray: true,
    default: ["ARTICLES_NEWS"],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(SYNC_CONTENT_TYPES, { each: true })
  contentTypes?: SyncContentType[];

  @ApiPropertyOptional({
    enum: SYNC_FREQUENCY_OPTIONS,
    default: 30,
    description: "Sync frequency in minutes (15, 30, 60, 120, 180, or 360)",
  })
  @IsOptional()
  @Type(() => Number)
  @IsIn(SYNC_FREQUENCY_OPTIONS)
  syncFrequencyMinutes?: number = 30;

  @ApiPropertyOptional({
    type: [String],
    example: ["Bitcoin", "Ethereum", "DeFi"],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  categories?: string[];

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  autoImport?: boolean = true;

  @ApiPropertyOptional({
    default: false,
    description: "When true, runs an immediate sync right after creating",
  })
  @IsOptional()
  @IsBoolean()
  syncImmediately?: boolean = false;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(500)
  logoUrl?: string;
}

export class UpdateExternalSourceDto {
  @ApiPropertyOptional({ example: "Cointelegraph" })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: "https://cointelegraph.com/rss" })
  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(500)
  feedUrl?: string;

  @ApiPropertyOptional({ enum: INTEGRATION_METHODS })
  @IsOptional()
  @IsIn(INTEGRATION_METHODS)
  integrationMethod?: IntegrationMethod;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;

  @ApiPropertyOptional({ enum: SYNC_CONTENT_TYPES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(SYNC_CONTENT_TYPES, { each: true })
  contentTypes?: SyncContentType[];

  @ApiPropertyOptional({ enum: SYNC_FREQUENCY_OPTIONS })
  @IsOptional()
  @Type(() => Number)
  @IsIn(SYNC_FREQUENCY_OPTIONS)
  syncFrequencyMinutes?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  categories?: string[];

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoImport?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class TestConnectionDto {
  @ApiProperty({ example: "https://cointelegraph.com/rss" })
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(500)
  feedUrl!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;
}

export class PauseExternalSourceDto {
  @ApiPropertyOptional({
    maxLength: 500,
    example: "Source quality review in progress...",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ResumeExternalSourceDto {
  @ApiPropertyOptional({
    default: true,
    description:
      "Run an immediate sync on resume to catch up on missed content",
  })
  @IsOptional()
  @IsBoolean()
  syncImmediately?: boolean = true;
}

export class TestRetryExternalSourceDto {
  @ApiPropertyOptional({
    example: "https://decrypt.co/feed",
    description: "Optional updated feed URL to test and retry",
  })
  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(500)
  feedUrl?: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description: "Optional updated API key if credentials changed",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;
}

export class AdminFeedArticlesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: "Filter by source UUID" })
  @IsOptional()
  @IsUUID("4")
  sourceId?: string;

  @ApiPropertyOptional({
    enum: FEED_ARTICLE_STATUS_FILTERS,
    default: "ALL",
  })
  @IsOptional()
  @IsIn(FEED_ARTICLE_STATUS_FILTERS)
  status?: FeedArticleStatusFilter = "ALL";

  @ApiPropertyOptional({
    enum: FEED_ARTICLE_SORTS,
    default: "newest",
  })
  @IsOptional()
  @IsIn(FEED_ARTICLE_SORTS)
  sort?: FeedArticleSort = "newest";
}

export class AdminSyncLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: "Filter by source UUID" })
  @IsOptional()
  @IsUUID("4")
  sourceId?: string;

  @ApiPropertyOptional({
    enum: SYNC_LOG_STATUS_FILTERS,
    default: "ALL",
  })
  @IsOptional()
  @IsIn(SYNC_LOG_STATUS_FILTERS)
  status?: SyncLogStatusFilter = "ALL";

  @ApiPropertyOptional({
    default: 24,
    minimum: 1,
    maximum: 720,
    description: "Lookback window in hours (default 24h)",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(720)
  hours?: number = 24;
}

export class UpdateGlobalFeedSettingsDto {
  @ApiPropertyOptional({ enum: SYNC_FREQUENCY_OPTIONS })
  @IsOptional()
  @Type(() => Number)
  @IsIn(SYNC_FREQUENCY_OPTIONS)
  defaultSyncFrequencyMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoImportMode?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  contentReviewRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  duplicateDetection?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  languageFilterEnglishOnly?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoTagging?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  syncFailureAlerts?: boolean;

  @ApiPropertyOptional({
    enum: RETENTION_DAY_OPTIONS,
    description: "Article retention in days (7, 14, 30, 90, or 0 for Forever)",
  })
  @IsOptional()
  @Type(() => Number)
  @IsIn(RETENTION_DAY_OPTIONS)
  articleRetentionDays?: number;
}
