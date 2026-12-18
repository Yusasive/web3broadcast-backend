import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export const CONTENT_TABS = [
  "ALL",
  "LIVE",
  "REPORTED",
  "HIDDEN",
  "DELETED",
] as const;
export type ContentTab = (typeof CONTENT_TABS)[number];

export const CONTENT_SORTS = [
  "newest",
  "oldest",
  "most_views",
  "author_asc",
  "most_reported",
] as const;
export type ContentSort = (typeof CONTENT_SORTS)[number];

export const CONTENT_BULK_ACTIONS = ["HIDE", "UNHIDE", "DELETE"] as const;
export type ContentBulkAction = (typeof CONTENT_BULK_ACTIONS)[number];

export const POLICY_SEVERITIES = [
  "REQUIREMENT",
  "PROHIBITED",
  "WARNING",
] as const;
export type PolicySeverity = (typeof POLICY_SEVERITIES)[number];

export class AdminContentArticlesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: CONTENT_TABS,
    default: "ALL",
    description: "Filter articles by tab: ALL, LIVE, REPORTED, HIDDEN, DELETED",
  })
  @IsOptional()
  @IsIn(CONTENT_TABS)
  tab?: ContentTab = "ALL";

  @ApiPropertyOptional({
    description: "Optional category ID or slug",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({
    enum: CONTENT_SORTS,
    default: "newest",
    description:
      "Sort order: newest, oldest, most_views, author_asc, most_reported",
  })
  @IsOptional()
  @IsIn(CONTENT_SORTS)
  sort?: ContentSort = "newest";
}

export class HideArticleDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    example: "Violates Financial Content Policy - misleading claims",
    description: "Reason shown to the author when hiding the article",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({
    maxLength: 2000,
    description: "Internal admin note (not visible to author)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNote?: string;
}

export class DeleteArticleDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    example: "Violates platform Terms of Service",
    description: "Deletion reason shown to the author",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}

export class WarnAuthorDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 300,
    example: "Publishing misleading or unverified information",
    description: "Warning reason recorded on the author's account",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  reason!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 3000,
    example:
      "Your article has been flagged for violating our content guidelines. Please review our publishing standards before submitting further content.",
    description: "Warning message delivered to the author",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(3000)
  message!: string;
}

export class BulkContentActionDto {
  @ApiProperty({
    type: [String],
    description: "UUIDs of selected articles (1–200)",
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  articleIds!: string[];

  @ApiProperty({ enum: CONTENT_BULK_ACTIONS })
  @IsIn(CONTENT_BULK_ACTIONS)
  action!: ContentBulkAction;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateAutoModerationRulesDto {
  @ApiProperty()
  @IsBoolean()
  scamKeywordDetection!: boolean;

  @ApiProperty()
  @IsBoolean()
  autoHideOnTenReports!: boolean;

  @ApiProperty()
  @IsBoolean()
  duplicateContentDetection!: boolean;

  @ApiProperty()
  @IsBoolean()
  outboundLinkSafetyScan!: boolean;

  @ApiProperty()
  @IsBoolean()
  newAuthorEnhancedMonitoring!: boolean;

  @ApiProperty()
  @IsBoolean()
  highVelocityReportAlert!: boolean;
}

export class ContentPolicyRuleDto {
  @ApiProperty({ example: "factual-accuracy" })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  id!: string;

  @ApiProperty({ example: "Factual accuracy" })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title!: string;

  @ApiProperty({
    example:
      "Claims must be supported by verifiable sources. Financial projections must include risk disclaimers.",
  })
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  description!: string;

  @ApiProperty({ enum: POLICY_SEVERITIES })
  @IsIn(POLICY_SEVERITIES)
  severity!: PolicySeverity;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateContentPolicyDto {
  @ApiProperty({ type: [ContentPolicyRuleDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ContentPolicyRuleDto)
  rules!: ContentPolicyRuleDto[];
}

export class ReportArticleDto {
  @ApiProperty({
    minLength: 3,
    maxLength: 300,
    example: "Misleading price prediction in headline",
  })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  details?: string;
}
