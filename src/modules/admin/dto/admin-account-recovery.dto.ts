import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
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

export const RECOVERY_TABS = [
  "ALL",
  "AWAITING_ANSWERS",
  "READY_TO_REVIEW",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
] as const;
export type RecoveryTab = (typeof RECOVERY_TABS)[number];

export const RECOVERY_SORTS = [
  "newest",
  "oldest",
  "highest_score",
  "lowest_score",
] as const;
export type RecoverySort = (typeof RECOVERY_SORTS)[number];

export const RECOVERY_RISK_LEVELS = ["LOW", "MEDIUM", "HIGH"] as const;
export type RecoveryRiskLevel = (typeof RECOVERY_RISK_LEVELS)[number];

export const ANSWER_ASSESSMENT_STATUSES = ["PASS", "NEUTRAL", "FAIL"] as const;
export type AnswerAssessmentStatus =
  (typeof ANSWER_ASSESSMENT_STATUSES)[number];

export class AdminRecoveryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: RECOVERY_TABS,
    default: "ALL",
    description: "Filter recovery requests by pipeline stage tab",
  })
  @IsOptional()
  @IsIn(RECOVERY_TABS)
  tab?: RecoveryTab = "ALL";

  @ApiPropertyOptional({
    enum: RECOVERY_SORTS,
    default: "newest",
    description: "Sort order for recovery requests",
  })
  @IsOptional()
  @IsIn(RECOVERY_SORTS)
  sort?: RecoverySort = "newest";
}

export class InitiateRecoveryDto {
  @ApiProperty({
    example: "@jonasb",
    description:
      "Deleted or frozen user's @handle, email address, name, or UUID",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  identifier!: string;

  @ApiPropertyOptional({
    default: true,
    description:
      "Immediately send the recovery questionnaire to the user via email",
  })
  @IsOptional()
  @IsBoolean()
  sendQuestionnaire?: boolean = true;
}

export class AnswerAssessmentDto {
  @ApiProperty()
  @IsString()
  @MaxLength(80)
  questionId!: string;

  @ApiProperty({ enum: ANSWER_ASSESSMENT_STATUSES })
  @IsIn(ANSWER_ASSESSMENT_STATUSES)
  status!: AnswerAssessmentStatus;
}

export class UpdateRecoveryReviewDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  overallScore?: number;

  @ApiPropertyOptional({ enum: RECOVERY_RISK_LEVELS })
  @IsOptional()
  @IsIn(RECOVERY_RISK_LEVELS)
  riskLevel?: RecoveryRiskLevel;

  @ApiPropertyOptional({
    maxLength: 4000,
    description: "Internal admin note (not visible to user)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  adminNotes?: string;

  @ApiPropertyOptional({ type: [AnswerAssessmentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AnswerAssessmentDto)
  answerAssessments?: AnswerAssessmentDto[];

  @ApiPropertyOptional({
    default: true,
    description: "Transition ANSWERS_SUBMITTED request to UNDER_REVIEW",
  })
  @IsOptional()
  @IsBoolean()
  markUnderReview?: boolean;
}

export class ApproveRecoveryDto {
  @ApiPropertyOptional({
    maxLength: 2000,
    description:
      "Optional conditions of reinstatement or warnings sent to the user",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  conditionsOfReinstatement?: string;
}

export class RejectRecoveryDto {
  @ApiPropertyOptional({
    maxLength: 2000,
    description: "Optional reason for rejecting or closing the request",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

export class BulkReviewRecoveryDto {
  @ApiProperty({
    enum: ["APPROVE", "REJECT"],
    description: "Decision to apply to all eligible submitted requests",
  })
  @IsIn(["APPROVE", "REJECT"])
  decision!: "APPROVE" | "REJECT";

  @ApiPropertyOptional({
    type: [String],
    description:
      "Optional list of specific request UUIDs. Omit to apply to all requests with submitted answers (ANSWERS_SUBMITTED / UNDER_REVIEW).",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  requestIds?: string[];

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  conditionsOfReinstatement?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

export class UpdateRecoverySettingsDto {
  @ApiProperty({
    minimum: 1,
    maximum: 90,
    default: 7,
    description: "Days a user has to answer the recovery questionnaire",
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  answerDeadlineDays!: number;

  @ApiProperty({
    minimum: 0,
    maximum: 100,
    default: 60,
    description: "Recommended minimum recovery score (0–100) to approve",
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  minScoreToApprove!: number;
}

export class RecoveryQuestionItemDto {
  @ApiProperty({ example: "q1" })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  id!: string;

  @ApiProperty({
    example:
      "Why was your account suspended or deleted, and do you take responsibility for the reason?",
  })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  text!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

export class SaveRecoveryTemplateDto {
  @ApiProperty({ type: [RecoveryQuestionItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => RecoveryQuestionItemDto)
  questions!: RecoveryQuestionItemDto[];
}

export class SubmitRecoveryAnswerItemDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  questionId!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(4000)
  answer!: string;
}

export class SubmitRecoveryAnswersDto {
  @ApiProperty({ type: [SubmitRecoveryAnswerItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => SubmitRecoveryAnswerItemDto)
  answers!: SubmitRecoveryAnswerItemDto[];
}
