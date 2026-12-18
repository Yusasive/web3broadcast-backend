import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { ReportSeverity, ReportTargetType } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export const REPORTED_CONTENT_SORTS = [
  "newest",
  "oldest",
  "most_reported",
  "highest_severity",
] as const;
export type ReportedContentSort = (typeof REPORTED_CONTENT_SORTS)[number];

export const HIDE_DURATIONS = ["UNTIL_REVIEWED", "24H", "72H", "7D"] as const;
export type HideDuration = (typeof HIDE_DURATIONS)[number];

export const ASSIGN_REVIEWER_SCOPES = [
  "ALL_PENDING",
  "CRITICAL_ONLY",
  "SELECTED",
] as const;
export type AssignReviewerScope = (typeof ASSIGN_REVIEWER_SCOPES)[number];

export class AdminReportedContentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ReportTargetType,
    description:
      "Filter by content type: ARTICLE, JOB, EVENT, AIRDROP, AMBASSADOR, BOUNTY, RESEARCH, PROJECT",
  })
  @IsOptional()
  @IsEnum(ReportTargetType)
  targetType?: ReportTargetType;

  @ApiPropertyOptional({
    enum: ReportSeverity,
    description: "Filter by severity: CRITICAL, HIGH, MEDIUM, LOW",
  })
  @IsOptional()
  @IsEnum(ReportSeverity)
  severity?: ReportSeverity;

  @ApiPropertyOptional({
    description: "Optional filter by report reason substring",
  })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  reason?: string;

  @ApiPropertyOptional({
    enum: REPORTED_CONTENT_SORTS,
    default: "newest",
  })
  @IsOptional()
  @IsIn(REPORTED_CONTENT_SORTS)
  sort?: ReportedContentSort = "newest";
}

export class RemoveReportedContentDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    example: "Violates Community Guidelines - Misinformation",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNotes?: string;

  @ApiPropertyOptional({
    default: false,
    description: "Also freeze the content author's account",
  })
  @IsOptional()
  @IsBoolean()
  alsoFreezeAuthor?: boolean = false;
}

export class HideReportedContentDto {
  @ApiProperty({
    enum: HIDE_DURATIONS,
    default: "UNTIL_REVIEWED",
  })
  @IsIn(HIDE_DURATIONS)
  duration!: HideDuration;

  @ApiProperty({
    minLength: 1,
    maxLength: 1000,
    example:
      "Your content has been temporarily hidden from public view while our moderation team reviews it.",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}

export class DismissReportedContentDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class WarnReportedAuthorDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 300,
    example: "Posting misleading or false information",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  reason!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 3000,
    example:
      "Your recent content has been flagged by our moderation team for violating our Community Guidelines.",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(3000)
  message!: string;
}

export class ReportTargetRefDto {
  @ApiProperty({ enum: ReportTargetType })
  @IsEnum(ReportTargetType)
  targetType!: ReportTargetType;

  @ApiProperty()
  @IsUUID("4")
  targetId!: string;
}

export class AssignReviewerDto {
  @ApiProperty({ description: "UUID of the admin to assign" })
  @IsUUID("4")
  adminId!: string;

  @ApiProperty({ enum: ASSIGN_REVIEWER_SCOPES, default: "ALL_PENDING" })
  @IsIn(ASSIGN_REVIEWER_SCOPES)
  scope!: AssignReviewerScope;

  @ApiPropertyOptional({
    type: [ReportTargetRefDto],
    description: "Required when scope is SELECTED",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReportTargetRefDto)
  targets?: ReportTargetRefDto[];

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateReportModerationRulesDto {
  @ApiProperty({ minimum: 1, maximum: 500, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  autoEscalateToCriticalReports!: number;

  @ApiProperty({ minimum: 1, maximum: 500, default: 15 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  autoHideCriticalReports!: number;

  @ApiProperty({ minimum: 1, maximum: 20, default: 3 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  autoFreezeAfterWarnings!: number;

  @ApiProperty({ minimum: 1, maximum: 200, default: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  alertAdminScamReportsIn1h!: number;

  @ApiProperty({ minimum: 1, maximum: 72, default: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(72)
  priorityReviewWindowHours!: number;
}

export class CreatePlatformReportDto {
  @ApiProperty({ enum: ReportTargetType })
  @IsEnum(ReportTargetType)
  targetType!: ReportTargetType;

  @ApiProperty()
  @IsUUID("4")
  targetId!: string;

  @ApiProperty({
    minLength: 3,
    maxLength: 300,
    example: "Scam / Fraudulent",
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
