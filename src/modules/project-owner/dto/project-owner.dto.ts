import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from "class-validator";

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
    enum: ["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "DECISION"],
    description: "Pipeline stage to assign to the application",
  })
  @IsIn(["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "DECISION"])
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
    enum: ["review", "accepted", "rejected"],
    description: "New status for the ambassador application",
  })
  @IsIn(["review", "accepted", "rejected"])
  status: string;
}
