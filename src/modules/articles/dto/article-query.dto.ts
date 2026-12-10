import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from "class-validator";
import { Type, Transform } from "class-transformer";
import { VenueType } from "@prisma/client";
import { PaginationQueryDto, PaginationMetaDto } from "../../../common/dto";

export enum ArticleType {
  ARTICLE = "ARTICLE",
  NEWS = "NEWS",
  INSIGHT = "INSIGHT",
  PROJECT_UPDATE = "PROJECT_UPDATE",
  TOKENOMICS = "TOKENOMICS",
  TECHNOLOGY = "TECHNOLOGY",
  COMMUNITY = "COMMUNITY",
  ANNOUNCEMENT = "ANNOUNCEMENT",
  TUTORIAL = "TUTORIAL",
  EVENT = "EVENT",
}

export enum PostStatus {
  DRAFT = "DRAFT",
  PENDING_REVIEW = "PENDING_REVIEW",
  PUBLISHED = "PUBLISHED",
  SCHEDULED = "SCHEDULED",
}

export enum ArticleVisibility {
  PUBLIC = "PUBLIC",
  UNLISTED = "UNLISTED",
  PRIVATE = "PRIVATE",
}

export class ArticleQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ArticleType,
    description:
      "Filter by article type. When omitted, EVENT posts are excluded (use type=EVENT or GET /events for events).",
  })
  @IsEnum(ArticleType)
  @IsOptional()
  type?: ArticleType;

  @ApiPropertyOptional({ description: "Filter by category ID" })
  @Transform(({ value }) => (value === "" ? undefined : value))
  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ description: "Filter by author ID" })
  @IsUUID()
  @IsOptional()
  authorId?: string;

  @ApiPropertyOptional({
    enum: PostStatus,
    description: "Filter by publish status. Defaults to PUBLISHED if omitted.",
  })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;
}

export class CreateArticleDto {
  @ApiPropertyOptional({
    enum: ArticleType,
    default: ArticleType.ARTICLE,
    description: "Article type",
  })
  @IsEnum(ArticleType)
  @IsOptional()
  type?: ArticleType;

  @ApiProperty({ description: "Article title" })
  @IsString()
  title!: string;

  @ApiProperty({ description: "Full article content" })
  @IsString()
  content!: string;

  @ApiPropertyOptional({ description: "Short summary of the article" })
  @IsString()
  @IsOptional()
  summary?: string;

  @ApiPropertyOptional({ description: "Short excerpt of the article" })
  @IsString()
  @IsOptional()
  excerpt?: string;

  @ApiPropertyOptional({ description: "Storage key for cover image" })
  @IsString()
  @IsOptional()
  coverImageKey?: string;

  @ApiPropertyOptional({ description: "Category UUID" })
  @Transform(({ value }) => (value === "" ? undefined : value))
  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ description: "List of tags", type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional({
    description:
      "Original source of the content, e.g. 'Original' or 'Coindesk'",
  })
  @IsString()
  @IsOptional()
  source?: string;

  @ApiPropertyOptional({
    enum: ArticleVisibility,
    default: ArticleVisibility.PUBLIC,
    description: "Who can view the published article",
  })
  @IsEnum(ArticleVisibility)
  @IsOptional()
  visibility?: ArticleVisibility;

  @ApiPropertyOptional({
    description: "Toggle to allow comments",
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  commentsEnabled?: boolean;

  @ApiPropertyOptional({
    description: "Allow links inside comments on this article",
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  allowCommentLinks?: boolean;

  @ApiPropertyOptional({
    description: "Require moderation before publishing",
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  moderateBeforePublish?: boolean;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @ApiPropertyOptional({
    description: "When to publish (for SCHEDULED status)",
  })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;

  @ApiPropertyOptional({
    description: "Event date/time (only relevant when type is EVENT)",
  })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  eventDate?: Date;

  @ApiPropertyOptional({ enum: VenueType, description: "Online or offline" })
  @IsEnum(VenueType)
  @IsOptional()
  venueType?: VenueType;

  @ApiPropertyOptional({
    description: "Venue name/address or meeting link",
  })
  @IsString()
  @IsOptional()
  venue?: string;

  @ApiPropertyOptional({ description: "Registration deadline" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  registrationDeadline?: Date;

  @ApiPropertyOptional({ description: "Maximum number of attendees" })
  @IsInt()
  @Min(1)
  @IsOptional()
  capacity?: number;

  @ApiPropertyOptional({ description: "Custom URL slug (lowercase, hyphens)" })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "slug must be lowercase letters, numbers and hyphens",
  })
  @MaxLength(120)
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional({ description: "SEO title override (max 60 chars)" })
  @IsString()
  @MaxLength(60)
  @IsOptional()
  seoTitle?: string;

  @ApiPropertyOptional({
    description: "Meta description override (max 160 chars)",
  })
  @IsString()
  @MaxLength(160)
  @IsOptional()
  metaDescription?: string;

  @ApiPropertyOptional({ description: "SEO focus keyword" })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  focusKeyword?: string;

  @ApiPropertyOptional({ description: "Storage key for Open Graph image" })
  @IsString()
  @IsOptional()
  ogImageKey?: string;

  @ApiPropertyOptional({ description: "Pin to featured section" })
  @IsBoolean()
  @IsOptional()
  isFeatured?: boolean;

  @ApiPropertyOptional({
    description: "Notify followers when this article is published",
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  notifyFollowers?: boolean;
}

export class UpdateArticleDto {
  @ApiPropertyOptional({ enum: ArticleType, description: "Article type" })
  @IsEnum(ArticleType)
  @IsOptional()
  type?: ArticleType;

  @ApiPropertyOptional({ description: "Article title" })
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({ description: "Full article content" })
  @IsString()
  @IsOptional()
  content?: string;

  @ApiPropertyOptional({ description: "Short summary of the article" })
  @IsString()
  @IsOptional()
  summary?: string;

  @ApiPropertyOptional({ description: "Short excerpt of the article" })
  @IsString()
  @IsOptional()
  excerpt?: string;

  @ApiPropertyOptional({ description: "Storage key for cover image" })
  @IsString()
  @IsOptional()
  coverImageKey?: string;

  @ApiPropertyOptional({ description: "Category UUID" })
  @Transform(({ value }) => (value === "" ? undefined : value))
  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ description: "List of tags", type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional({
    description:
      "Original source of the content, e.g. 'Original' or 'Coindesk'",
  })
  @IsString()
  @IsOptional()
  source?: string;

  @ApiPropertyOptional({
    enum: ArticleVisibility,
    description: "Who can view the published article",
  })
  @IsEnum(ArticleVisibility)
  @IsOptional()
  visibility?: ArticleVisibility;

  @ApiPropertyOptional({ description: "Toggle to allow comments" })
  @IsBoolean()
  @IsOptional()
  commentsEnabled?: boolean;

  @ApiPropertyOptional({
    description: "Allow links inside comments on this article",
  })
  @IsBoolean()
  @IsOptional()
  allowCommentLinks?: boolean;

  @ApiPropertyOptional({ description: "Require moderation before publishing" })
  @IsBoolean()
  @IsOptional()
  moderateBeforePublish?: boolean;

  @ApiPropertyOptional({ enum: PostStatus })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @ApiPropertyOptional({
    description: "When to publish (for SCHEDULED status)",
  })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;

  @ApiPropertyOptional({
    description: "Event date/time (only relevant when type is EVENT)",
  })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  eventDate?: Date;

  @ApiPropertyOptional({ enum: VenueType, description: "Online or offline" })
  @IsEnum(VenueType)
  @IsOptional()
  venueType?: VenueType;

  @ApiPropertyOptional({
    description: "Venue name/address or meeting link",
  })
  @IsString()
  @IsOptional()
  venue?: string;

  @ApiPropertyOptional({ description: "Registration deadline" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  registrationDeadline?: Date;

  @ApiPropertyOptional({ description: "Maximum number of attendees" })
  @IsInt()
  @Min(1)
  @IsOptional()
  capacity?: number;

  @ApiPropertyOptional({ description: "Custom URL slug (lowercase, hyphens)" })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "slug must be lowercase letters, numbers and hyphens",
  })
  @MaxLength(120)
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional({ description: "SEO title override (max 60 chars)" })
  @IsString()
  @MaxLength(60)
  @IsOptional()
  seoTitle?: string;

  @ApiPropertyOptional({
    description: "Meta description override (max 160 chars)",
  })
  @IsString()
  @MaxLength(160)
  @IsOptional()
  metaDescription?: string;

  @ApiPropertyOptional({ description: "SEO focus keyword" })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  focusKeyword?: string;

  @ApiPropertyOptional({ description: "Storage key for Open Graph image" })
  @IsString()
  @IsOptional()
  ogImageKey?: string;

  @ApiPropertyOptional({ description: "Pin to featured section" })
  @IsBoolean()
  @IsOptional()
  isFeatured?: boolean;

  @ApiPropertyOptional({
    description: "Notify followers when this article is published",
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  notifyFollowers?: boolean;
}

export class ArticleAuthorProfileDto {
  @ApiProperty()
  firstName: string;

  @ApiPropertyOptional()
  lastName?: string;

  @ApiPropertyOptional()
  displayName?: string;

  @ApiPropertyOptional()
  avatarKey?: string;
}

export class ArticleAuthorDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiPropertyOptional({ type: ArticleAuthorProfileDto })
  profile?: ArticleAuthorProfileDto;
}

export class ArticleCategoryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;
}

export class ArticleCountDto {
  @ApiProperty()
  likes: number;

  @ApiProperty()
  comments: number;
}

export class ArticleResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  authorId: string;

  @ApiProperty({ enum: ArticleType })
  type: ArticleType;

  @ApiProperty()
  title: string;

  @ApiProperty()
  slug: string;

  @ApiPropertyOptional()
  summary?: string;

  @ApiProperty()
  content: string;

  @ApiPropertyOptional()
  excerpt?: string;

  @ApiPropertyOptional()
  coverImageKey?: string;

  @ApiPropertyOptional()
  categoryId?: string;

  @ApiProperty({ type: [String] })
  tags: string[];

  @ApiPropertyOptional()
  source?: string;

  @ApiProperty({ enum: ArticleVisibility })
  visibility: ArticleVisibility;

  @ApiProperty()
  isFeatured: boolean;

  @ApiPropertyOptional()
  featuredAt?: Date;

  @ApiProperty()
  viewCount: number;

  @ApiProperty()
  likesCount: number;

  @ApiProperty()
  commentsEnabled: boolean;

  @ApiProperty()
  allowCommentLinks: boolean;

  @ApiProperty()
  moderateBeforePublish: boolean;

  @ApiProperty({ enum: PostStatus })
  status: PostStatus;

  @ApiPropertyOptional()
  eventDate?: Date;

  @ApiPropertyOptional({ enum: VenueType })
  venueType?: VenueType;

  @ApiPropertyOptional()
  venue?: string;

  @ApiPropertyOptional()
  registrationDeadline?: Date;

  @ApiPropertyOptional()
  capacity?: number;

  @ApiPropertyOptional()
  publishedAt?: Date;

  @ApiPropertyOptional()
  scheduledAt?: Date;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiPropertyOptional()
  deletedAt?: Date;

  @ApiProperty({ type: ArticleAuthorDto })
  author: ArticleAuthorDto;

  @ApiPropertyOptional({ type: ArticleCategoryDto })
  category?: ArticleCategoryDto;

  @ApiProperty({ type: ArticleCountDto })
  _count: ArticleCountDto;
}

export class ArticleListResponseDto {
  @ApiProperty({ type: [ArticleResponseDto] })
  data: ArticleResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class ToggleLikeResponseDto {
  @ApiProperty()
  liked: boolean;
}

export class ViewCountResponseDto {
  @ApiProperty()
  viewCount: number;
}

export class ToggleCommentsResponseDto {
  @ApiProperty()
  commentsEnabled: boolean;
}

export class DeleteArticleResponseDto {
  @ApiProperty({ example: "Article deleted" })
  message: string;
}

export class CreateCommentDto {
  @ApiProperty({ description: "Comment body text" })
  @IsString()
  body: string;

  @ApiPropertyOptional({
    description: "Parent comment ID for threaded replies",
  })
  @IsUUID()
  @IsOptional()
  parentId?: string;

  @ApiPropertyOptional({
    description: "Post anonymously (only if the article owner allows it)",
  })
  @IsBoolean()
  @IsOptional()
  isAnonymous?: boolean;
}

export class CommentAuthorDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiPropertyOptional({ type: ArticleAuthorProfileDto })
  profile?: ArticleAuthorProfileDto;
}

export class CommentResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  articleId: string;

  @ApiProperty()
  userId: string;

  @ApiProperty()
  body: string;

  @ApiPropertyOptional()
  parentId?: string;

  @ApiProperty({ enum: ["PENDING", "APPROVED", "REJECTED"] })
  status: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ type: CommentAuthorDto })
  user: CommentAuthorDto;

  @ApiPropertyOptional({ type: [CommentResponseDto] })
  replies?: CommentResponseDto[];
}

export class CommentListResponseDto {
  @ApiProperty({ type: [CommentResponseDto] })
  data: CommentResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class CategoryResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  isCustom: boolean;
}
