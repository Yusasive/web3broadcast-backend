import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";
import {
  SYNC_CONTENT_TYPES,
  SyncContentType,
} from "./admin-external-sources.dto";

export const SYNCED_CONTENT_STATES = [
  "ALL",
  "PENDING",
  "PREVIEWED",
  "APPROVED",
  "IGNORED",
  "ERROR",
] as const;
export type SyncedContentState = (typeof SYNCED_CONTENT_STATES)[number];

export const SYNCED_CONTENT_SORTS = ["newest", "oldest", "source_asc"] as const;
export type SyncedContentSort = (typeof SYNCED_CONTENT_SORTS)[number];

export class AdminSyncedContentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ["ALL", ...SYNC_CONTENT_TYPES],
    default: "ALL",
  })
  @IsOptional()
  @IsIn(["ALL", ...SYNC_CONTENT_TYPES])
  contentType?: "ALL" | SyncContentType = "ALL";

  @ApiPropertyOptional({
    enum: SYNCED_CONTENT_STATES,
    default: "ALL",
  })
  @IsOptional()
  @IsIn(SYNCED_CONTENT_STATES)
  state?: SyncedContentState = "ALL";

  @ApiPropertyOptional({ description: "Optional source UUID filter" })
  @IsOptional()
  @IsUUID("4")
  sourceId?: string;

  @ApiPropertyOptional({
    enum: SYNCED_CONTENT_SORTS,
    default: "newest",
  })
  @IsOptional()
  @IsIn(SYNCED_CONTENT_SORTS)
  sort?: SyncedContentSort = "newest";
}

export class IgnoreSyncedItemDto {
  @ApiPropertyOptional({
    maxLength: 500,
    example: "Duplicate content, low quality, off-topic...",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ProceedSyncedItemDto {
  @ApiPropertyOptional({
    maxLength: 2000,
    description:
      "Optional extra context or instructions to carry into the create form",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  additionalNotes?: string;
}

export class ApproveSyncedItemDto {
  @ApiPropertyOptional({
    description:
      "UUID of the platform entity created via the create form (optional; if omitted for ARTICLES_NEWS, creates a published news article automatically)",
  })
  @IsOptional()
  @IsUUID("4")
  publishedEntityId?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  publishedSlug?: string;
}

export class BulkIgnoreSyncedDto {
  @ApiPropertyOptional({
    type: [String],
    description:
      "Selected synced item UUIDs. Omit to ignore all pending items matching optional contentType/sourceId.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  ids?: string[];

  @ApiPropertyOptional({ enum: SYNC_CONTENT_TYPES })
  @IsOptional()
  @IsIn(SYNC_CONTENT_TYPES)
  contentType?: SyncContentType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID("4")
  sourceId?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateSyncedFieldsDto {
  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summary?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ maxLength: 600 })
  @IsOptional()
  @IsString()
  @MaxLength(600)
  externalUrl?: string;

  @ApiPropertyOptional({
    description: "Partial key-value map merged into mappedFields",
  })
  @IsOptional()
  @IsObject()
  mappedFields?: Record<string, unknown>;
}

export class PublishSyncedItemDto extends UpdateSyncedFieldsDto {
  @ApiPropertyOptional({
    maxLength: 2000,
    description: "Optional editor final notes recorded in audit log",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  finalNotes?: string;
}

export class PublishAllSyncedDto {
  @ApiPropertyOptional({
    type: [String],
    description: "Optional specific synced item UUIDs to publish",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  ids?: string[];

  @ApiPropertyOptional({ enum: SYNC_CONTENT_TYPES })
  @IsOptional()
  @IsIn(SYNC_CONTENT_TYPES)
  contentType?: SyncContentType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID("4")
  sourceId?: string;
}

export class UpdateReviewQueueSettingsDto {
  @ApiProperty()
  @IsBoolean()
  autoSortByPriority!: boolean;

  @ApiProperty()
  @IsBoolean()
  showDuplicateWarnings!: boolean;

  @ApiProperty()
  @IsBoolean()
  requireAttribution!: boolean;

  @ApiProperty()
  @IsBoolean()
  confirmBeforePublishing!: boolean;

  @ApiProperty()
  @IsBoolean()
  showExternalRedirectNotice!: boolean;
}

export const PUBLISHED_SYNCED_SORTS = [
  "newest_published",
  "oldest_published",
  "most_views",
  "most_clicks",
] as const;
export type PublishedSyncedSort = (typeof PUBLISHED_SYNCED_SORTS)[number];

export class AdminPublishedSyncedQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ["ALL", ...SYNC_CONTENT_TYPES],
    default: "ALL",
  })
  @IsOptional()
  @IsIn(["ALL", ...SYNC_CONTENT_TYPES])
  contentType?: "ALL" | SyncContentType = "ALL";

  @ApiPropertyOptional({ description: "Optional source UUID filter" })
  @IsOptional()
  @IsUUID("4")
  sourceId?: string;

  @ApiPropertyOptional({
    enum: PUBLISHED_SYNCED_SORTS,
    default: "newest_published",
  })
  @IsOptional()
  @IsIn(PUBLISHED_SYNCED_SORTS)
  sort?: PublishedSyncedSort = "newest_published";
}

export class UnpublishSyncedItemDto {
  @ApiPropertyOptional({
    maxLength: 500,
    example: "Content is outdated, job listing expired, event has passed...",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UnpublishAllSyncedDto {
  @ApiPropertyOptional({
    type: [String],
    description: "Optional specific synced item UUIDs to unpublish",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  ids?: string[];

  @ApiPropertyOptional({ enum: SYNC_CONTENT_TYPES })
  @IsOptional()
  @IsIn(SYNC_CONTENT_TYPES)
  contentType?: SyncContentType;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
