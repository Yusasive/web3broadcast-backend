import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

export enum SitePageGroup {
  CORE_PAGES = "CORE_PAGES",
  CONTENT_PAGES = "CONTENT_PAGES",
  AUTH_LEGAL = "AUTH_LEGAL",
}

export enum SitePageStatus {
  PUBLISHED = "PUBLISHED",
  DRAFT = "DRAFT",
}

export enum SiteSectionType {
  NAVIGATION = "NAVIGATION",
  HERO = "HERO",
  STATS = "STATS",
  FEATURES = "FEATURES",
  CONTENT_GRID = "CONTENT_GRID",
  CTA = "CTA",
  ANNOUNCEMENT = "ANNOUNCEMENT",
  CUSTOM = "CUSTOM",
}

export enum SiteSectionStatus {
  LIVE = "LIVE",
  DRAFT = "DRAFT",
}

export class CreateSitePageDto {
  @ApiProperty({ example: "Leaderboard" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: "/leaderboard" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  slug!: string;

  @ApiPropertyOptional({
    enum: SitePageGroup,
    default: SitePageGroup.CORE_PAGES,
  })
  @IsOptional()
  @IsEnum(SitePageGroup)
  group?: SitePageGroup;
}

export class UpdateSitePageSettingsDto {
  @ApiPropertyOptional({ example: "Web3Broadcast — Discover, Learn & Grow" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  pageTitle?: string;

  @ApiPropertyOptional({
    example:
      "The platform connecting Web3 professionals with opportunities, knowledge, and community worldwide.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  metaDescription?: string;

  @ApiPropertyOptional({ example: "/" })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  slug?: string;

  @ApiPropertyOptional({ enum: SitePageStatus })
  @IsOptional()
  @IsEnum(SitePageStatus)
  status?: SitePageStatus;

  @ApiPropertyOptional({
    description: "Allow search engines (e.g. Google) to crawl this page",
  })
  @IsOptional()
  @IsBoolean()
  indexable?: boolean;
}

export class AddSiteSectionDto {
  @ApiProperty({ enum: SiteSectionType, example: SiteSectionType.CTA })
  @IsEnum(SiteSectionType)
  type!: SiteSectionType;

  @ApiPropertyOptional({ example: "Call to Action" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  visible?: boolean;

  @ApiPropertyOptional({
    enum: SiteSectionStatus,
    default: SiteSectionStatus.DRAFT,
  })
  @IsOptional()
  @IsEnum(SiteSectionStatus)
  status?: SiteSectionStatus;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;
}

export class UpdateSiteSectionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  visible?: boolean;

  @ApiPropertyOptional({ enum: SiteSectionStatus })
  @IsOptional()
  @IsEnum(SiteSectionStatus)
  status?: SiteSectionStatus;

  @ApiPropertyOptional({ example: "#cta-section" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  anchorId?: string;

  @ApiPropertyOptional({ example: "Default" })
  @IsOptional()
  @IsString()
  topPadding?: string;

  @ApiPropertyOptional({ example: "Default" })
  @IsOptional()
  @IsString()
  bottomPadding?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showOnMobile?: boolean;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;
}

export class SavePageSectionsDto {
  @ApiProperty({
    type: [Object],
    description: "Complete ordered array of section blocks for the page",
  })
  @IsArray()
  sections!: Array<Record<string, unknown>>;

  @ApiPropertyOptional({
    example: "Hero headline updated",
    description: "Optional version history summary note",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  summary?: string;
}

export class PublishSitePageDto {
  @ApiPropertyOptional({
    example: "Published updated landing page",
    description: "Optional version note saved to Version History",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  summary?: string;
}
