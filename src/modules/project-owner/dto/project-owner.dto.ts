import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from "class-validator";

export const JOB_APPLICATION_STAGES = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "DECISION",
  "REJECTED",
] as const;

// ─── Query DTOs ───────────────────────────────────────────────────────────────

export class ArticlesQueryDto {
  @ApiPropertyOptional({ description: "Search by title, summary, or tag" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ["DRAFT", "PUBLISHED", "SCHEDULED"] })
  @IsOptional()
  @IsIn(["DRAFT", "PUBLISHED", "SCHEDULED"])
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

export class CommentsQueryDto {
  @ApiPropertyOptional({ enum: ["PENDING", "APPROVED", "FLAGGED", "SPAM"] })
  @IsOptional()
  @IsIn(["PENDING", "APPROVED", "FLAGGED", "SPAM"])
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

export class ApplicationsQueryDto {
  @ApiPropertyOptional({
    description: "Search by applicant name, username, or program title",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["JOB", "AMBASSADOR"],
    description: "Filter to a specific application type",
  })
  @IsOptional()
  @IsIn(["JOB", "AMBASSADOR"])
  type?: string;

  @ApiPropertyOptional({
    enum: ["active", "completed", "rejected"],
    description:
      "active = in-progress (pending / review / accepted, not yet finalized); " +
      "completed = final positive outcome (DECISION stage for jobs, accepted for ambassador); " +
      "rejected = declined or withdrawn",
  })
  @IsOptional()
  @IsIn(["active", "completed", "rejected"])
  statusGroup?: string;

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

export class UpdateJobApplicationStageDto {
  @ApiProperty({
    enum: JOB_APPLICATION_STAGES,
    description: "Pipeline stage to assign to the application",
  })
  @IsIn(JOB_APPLICATION_STAGES)
  stage: string;
}

export class SetInterviewDto {
  @ApiProperty({ description: "ISO 8601 datetime string for the interview" })
  @IsDateString()
  interviewDate: string;

  @ApiPropertyOptional({ description: "Physical address or video call link" })
  @IsOptional()
  @IsString()
  interviewLocation?: string;
}

export class UpdateAmbassadorApplicationStatusDto {
  @ApiProperty({
    enum: ["pending", "review", "accepted", "waitlisted", "rejected"],
    description: "New status for the ambassador application",
  })
  @IsIn(["pending", "review", "accepted", "waitlisted", "rejected"])
  status: string;
}

export class FlagCommentDto {
  @ApiPropertyOptional({ description: "Reason for flagging the comment" })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class AddApplicationNoteDto {
  @ApiProperty({ description: "Private internal note text" })
  @IsString()
  body: string;
}

export class ResolveRescheduleDto {
  @ApiProperty({ enum: ["approve", "reject"] })
  @IsIn(["approve", "reject"])
  action: "approve" | "reject";

  @ApiPropertyOptional({
    description:
      "Optional note shown to the applicant, e.g. a rejection reason",
  })
  @IsOptional()
  @IsString()
  responseNote?: string;
}

export class JobApplicantsQueryDto {
  @ApiPropertyOptional({
    description: "Search by applicant name, username, or job title",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: "Filter to a specific job posting" })
  @IsOptional()
  @IsUUID()
  jobId?: string;

  @ApiPropertyOptional({ enum: JOB_APPLICATION_STAGES })
  @IsOptional()
  @IsIn(JOB_APPLICATION_STAGES)
  stage?: string;

  @ApiPropertyOptional({
    enum: ["applied", "applicant", "role", "stage", "matchScore"],
    default: "applied",
    description:
      "Sortable columns: Applicant, Role Applied, Stage, Match Score, Applied",
  })
  @IsOptional()
  @IsIn(["applied", "applicant", "role", "stage", "matchScore"])
  sort?: string;

  @ApiPropertyOptional({ enum: ["asc", "desc"], default: "desc" })
  @IsOptional()
  @IsIn(["asc", "desc"])
  order?: "asc" | "desc";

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
  @Max(100)
  limit?: number = 20;
}

export class EmailApplicantsDto {
  @ApiPropertyOptional({
    description:
      "Specific application IDs to email. If omitted, targets every application matching search/jobId/stage.",
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID(undefined, { each: true })
  applicationIds?: string[];

  @ApiPropertyOptional({ description: "Filter to a specific job posting" })
  @IsOptional()
  @IsUUID()
  jobId?: string;

  @ApiPropertyOptional({ enum: JOB_APPLICATION_STAGES })
  @IsOptional()
  @IsIn(JOB_APPLICATION_STAGES)
  stage?: string;

  @ApiPropertyOptional({
    description: "Search by applicant name, username, or job title",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({ description: "Email subject" })
  @IsString()
  subject: string;

  @ApiProperty({ description: "Email message body" })
  @IsString()
  message: string;
}
