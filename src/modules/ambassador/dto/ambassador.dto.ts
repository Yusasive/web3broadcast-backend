import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ArrayMaxSize,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsDate,
  IsArray,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { AmbassadorCompensation } from "@prisma/client";
import { PaginationQueryDto } from "@common/dto";

export enum PostStatus {
  DRAFT = "DRAFT",
  PUBLISHED = "PUBLISHED",
  SCHEDULED = "SCHEDULED",
}

export const AMBASSADOR_ROLES = [
  "REGIONAL_LEAD",
  "DEVELOPER",
  "CONTENT_CREATOR",
  "EDUCATOR",
  "BD_PARTNER",
] as const;

/** Which items an applicant must submit. Keys double as formResponses keys. */
export class ApplicationRequirementsDto {
  @ApiPropertyOptional({ description: "formResponses.resume" })
  @IsBoolean()
  @IsOptional()
  resume?: boolean;

  @ApiPropertyOptional({ description: "formResponses.motivationLetter" })
  @IsBoolean()
  @IsOptional()
  motivationLetter?: boolean;

  @ApiPropertyOptional({
    description: "Always required. formResponses.socialProfiles",
  })
  @IsBoolean()
  @IsOptional()
  socialProfiles?: boolean;

  @ApiPropertyOptional({ description: "formResponses.portfolio" })
  @IsBoolean()
  @IsOptional()
  portfolio?: boolean;

  @ApiPropertyOptional({ description: "formResponses.videoIntro" })
  @IsBoolean()
  @IsOptional()
  videoIntro?: boolean;

  @ApiPropertyOptional({ description: "formResponses.walletAddress" })
  @IsBoolean()
  @IsOptional()
  walletAddress?: boolean;

  @ApiPropertyOptional({ description: "Applicant must connect Twitter/X" })
  @IsBoolean()
  @IsOptional()
  followerVerification?: boolean;
}

/** Weights (0-100) that must add up to 100. */
export class ScoringCriteriaDto {
  @IsInt() @Min(0) @Max(100) communityReach: number;
  @IsInt() @Min(0) @Max(100) contentQuality: number;
  @IsInt() @Min(0) @Max(100) motivationFit: number;
  @IsInt() @Min(0) @Max(100) technicalKnowledge: number;
  @IsInt() @Min(0) @Max(100) regionalCoverage: number;
}

export class AmbassadorBuilderFieldsDto {
  @ApiPropertyOptional({ description: "Program emoji / icon" })
  @IsString()
  @MaxLength(16)
  @IsOptional()
  icon?: string;

  @ApiPropertyOptional({ enum: AMBASSADOR_ROLES })
  @IsIn(AMBASSADOR_ROLES as unknown as string[])
  @IsOptional()
  ambassadorRole?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  languages?: string[];

  @ApiPropertyOptional({ enum: AmbassadorCompensation })
  @IsEnum(AmbassadorCompensation)
  @IsOptional()
  compensationType?: AmbassadorCompensation;

  @ApiPropertyOptional({ type: [String], description: "Ordered perks" })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @IsOptional()
  perks?: string[];

  @ApiPropertyOptional({ type: [String], description: "Ordered tasks" })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @IsOptional()
  tasks?: string[];

  @ApiPropertyOptional({ type: [String], description: "Required skills" })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @IsOptional()
  skills?: string[];

  @ApiPropertyOptional({ type: ApplicationRequirementsDto })
  @ValidateNested()
  @Type(() => ApplicationRequirementsDto)
  @IsOptional()
  applicationRequirements?: ApplicationRequirementsDto;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @IsOptional()
  customQuestions?: string[];

  @ApiPropertyOptional({ type: ScoringCriteriaDto })
  @ValidateNested()
  @Type(() => ScoringCriteriaDto)
  @IsOptional()
  scoringCriteria?: ScoringCriteriaDto;

  @IsBoolean() @IsOptional() enableDirectMessaging?: boolean;

  @ApiPropertyOptional({
    description:
      "Auto-reject applicants scoring below this (1-100). null = off",
    nullable: true,
  })
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  autoRejectBelowScore?: number | null;

  @IsBoolean() @IsOptional() requireInterviewRound?: boolean;
  @IsBoolean() @IsOptional() allowReapplication?: boolean;
  @IsBoolean() @IsOptional() notifyOnEveryApplication?: boolean;
  @IsBoolean() @IsOptional() showApplicantCount?: boolean;
}

export class CreateAmbassadorProgramDto extends AmbassadorBuilderFieldsDto {
  @ApiProperty({ description: "Program Title (max 80 chars)" })
  @IsString()
  @MaxLength(80)
  title: string;

  @ApiPropertyOptional({
    description:
      "Required to launch or schedule; optional for drafts (max 500)",
  })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  requirements?: string;

  @ApiPropertyOptional({
    description: "Category/content type this program relates to",
  })
  @IsString()
  @IsOptional()
  category?: string;

  @IsString()
  @IsOptional()
  rewards?: string;

  @ApiPropertyOptional({ description: "Numeric reward amount, if structured" })
  @IsNumber()
  @IsOptional()
  rewardAmount?: number;

  @ApiPropertyOptional({ description: "Reward token symbol, e.g. ARB" })
  @IsString()
  @IsOptional()
  rewardToken?: string;

  @IsString()
  @IsOptional()
  coverImageKey?: string;

  @IsArray()
  @IsOptional()
  formFields?: any[];

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  startDate?: Date;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  endDate?: Date;

  @ApiPropertyOptional({ description: "Open Spots" })
  @IsNumber()
  @IsOptional()
  openSpots?: number;

  @ApiPropertyOptional({ description: "Application Deadline" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  applicationDeadline?: Date;

  @ApiPropertyOptional({ description: "Perks & Benefits" })
  @IsString()
  @IsOptional()
  perksAndBenefits?: string;

  @ApiPropertyOptional({ description: "Required Skills" })
  @IsString()
  @IsOptional()
  requiredSkills?: string;

  @ApiPropertyOptional({ description: "Region Tags" })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  regionTags?: string[];

  @ApiPropertyOptional({ description: "Require Application Letter (toggle)" })
  @IsBoolean()
  @IsOptional()
  requireApplicationLetter?: boolean;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @ApiPropertyOptional({ description: "Publish scheduling" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;

  @IsNumber()
  @IsOptional()
  maxParticipants?: number;
}

export class UpdateAmbassadorProgramDto extends AmbassadorBuilderFieldsDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  requirements?: string;

  @ApiPropertyOptional({
    description: "Category/content type this program relates to",
  })
  @IsString()
  @IsOptional()
  category?: string;

  @IsString()
  @IsOptional()
  rewards?: string;

  @ApiPropertyOptional({ description: "Numeric reward amount, if structured" })
  @IsNumber()
  @IsOptional()
  rewardAmount?: number;

  @ApiPropertyOptional({ description: "Reward token symbol, e.g. ARB" })
  @IsString()
  @IsOptional()
  rewardToken?: string;

  @IsString()
  @IsOptional()
  coverImageKey?: string;

  @IsArray()
  @IsOptional()
  formFields?: any[];

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  startDate?: Date;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  endDate?: Date;

  @IsNumber()
  @IsOptional()
  openSpots?: number;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  applicationDeadline?: Date;

  @IsString()
  @IsOptional()
  perksAndBenefits?: string;

  @IsString()
  @IsOptional()
  requiredSkills?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  regionTags?: string[];

  @IsBoolean()
  @IsOptional()
  requireApplicationLetter?: boolean;

  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;

  @IsNumber()
  @IsOptional()
  maxParticipants?: number;
}

export class AmbassadorQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: PostStatus,
    description: "Filter by publish status. Defaults to PUBLISHED if omitted.",
  })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;
}
