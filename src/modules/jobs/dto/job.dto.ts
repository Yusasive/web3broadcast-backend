import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  IsEnum,
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsDate,
  IsUUID,
  IsUrl,
} from "class-validator";
import { Type } from "class-transformer";
import { JobType, LocationType, SalaryPeriod } from "@prisma/client";
import { PaginationQueryDto } from "@common/dto";

export enum PostStatus {
  DRAFT = "DRAFT",
  PUBLISHED = "PUBLISHED",
  SCHEDULED = "SCHEDULED",
}

export class JobApplicationRequirementDto {
  @ApiProperty({
    enum: ["RESUME", "COVER_LETTER", "CUSTOM"],
    description:
      "RESUME needs resumeKey and COVER_LETTER needs coverLetter when applying",
  })
  @IsIn(["RESUME", "COVER_LETTER", "CUSTOM"])
  type: "RESUME" | "COVER_LETTER" | "CUSTOM";

  @ApiProperty({ example: "Updated Resume / CV" })
  @IsString()
  @MaxLength(200)
  label: string;
}

export class JobBuilderFieldsDto {
  @ApiPropertyOptional({ description: "Emoji / icon" })
  @IsString()
  @MaxLength(16)
  @IsOptional()
  icon?: string;

  @ApiPropertyOptional({ description: "About the company" })
  @IsString()
  @MaxLength(1000)
  @IsOptional()
  aboutCompany?: string;

  @ApiPropertyOptional({ enum: SalaryPeriod })
  @IsEnum(SalaryPeriod)
  @IsOptional()
  salaryPeriod?: SalaryPeriod;

  @ApiPropertyOptional({ type: [String], description: "First is primary" })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @IsOptional()
  skills?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @IsOptional()
  preferredSkills?: string[];

  @ApiPropertyOptional({ type: [JobApplicationRequirementDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => JobApplicationRequirementDto)
  @IsOptional()
  applicationRequirements?: JobApplicationRequirementDto[];

  @ApiPropertyOptional({ type: [String], description: "Ordered benefits" })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @IsOptional()
  benefitsList?: string[];

  @ApiPropertyOptional({ description: "Time zone label for the deadline" })
  @IsString()
  @IsOptional()
  timezone?: string;

  @IsBoolean() @IsOptional() showApplicantCount?: boolean;
  @IsBoolean() @IsOptional() showSalary?: boolean;
  @IsBoolean() @IsOptional() notifyOnEveryApplication?: boolean;
  @IsBoolean() @IsOptional() autoCloseWhenFull?: boolean;

  @ApiPropertyOptional({
    description: "Close once this many applications arrive",
  })
  @IsInt()
  @Min(1)
  @Max(100000)
  @IsOptional()
  applicationLimit?: number;

  @IsBoolean() @IsOptional() featuredRequested?: boolean;
}

export class CreateJobDto extends JobBuilderFieldsDto {
  @ApiProperty({ description: "Job Title (max 80 chars)" })
  @IsString()
  @MaxLength(80)
  title: string;

  @ApiPropertyOptional({
    description: "Company name. Defaults to the owner's project name",
  })
  @IsString()
  @IsOptional()
  company?: string;

  @ApiPropertyOptional({
    description: "Required to launch or schedule; optional for drafts",
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: "Job Requirements" })
  @IsString()
  @IsOptional()
  requirements?: string;

  @ApiPropertyOptional({ description: "Job Responsibilities" })
  @IsString()
  @IsOptional()
  responsibilities?: string;

  @ApiPropertyOptional({ description: "Job Benefits" })
  @IsString()
  @IsOptional()
  benefits?: string;

  @ApiPropertyOptional({ description: "Job Category ID" })
  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ enum: JobType })
  @IsEnum(JobType)
  @IsOptional()
  jobType?: JobType;

  @ApiPropertyOptional({ enum: LocationType, description: "Work Mode" })
  @IsEnum(LocationType)
  @IsOptional()
  locationType?: LocationType;

  @ApiPropertyOptional({ description: "Job Location" })
  @IsString()
  @IsOptional()
  location?: string;

  @ApiPropertyOptional({ description: "Minimum Salary" })
  @IsNumber()
  @IsOptional()
  salaryMin?: number;

  @ApiPropertyOptional({ description: "Maximum Salary" })
  @IsNumber()
  @IsOptional()
  salaryMax?: number;

  @ApiPropertyOptional({ description: "Salary Currency (e.g. USD)" })
  @IsString()
  @IsOptional()
  salaryCurrency?: string;

  @ApiPropertyOptional({ description: "External Application URL" })
  @IsUrl()
  @IsOptional()
  applicationUrl?: string;

  @ApiPropertyOptional({ description: "Application Deadline" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  deadline?: Date;

  @ApiPropertyOptional({ description: "Department" })
  @IsString()
  @IsOptional()
  department?: string;

  @ApiPropertyOptional({ description: "Job Levels (Senior, Junior, etc.)" })
  @IsString()
  @IsOptional()
  jobLevels?: string;

  @ApiPropertyOptional({ description: "Candidate Location" })
  @IsString()
  @IsOptional()
  candidateLocation?: string;

  @ApiPropertyOptional({ description: "Required Skills" })
  @IsString()
  @IsOptional()
  requiredSkills?: string;

  @ApiPropertyOptional({ description: "Salary Range (e.g. $100k - $150k)" })
  @IsString()
  @IsOptional()
  salaryRange?: string;

  @ApiPropertyOptional({ description: "Accept Internal Messages (toggle)" })
  @IsBoolean()
  @IsOptional()
  acceptInternalMessages?: boolean;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @ApiPropertyOptional({ description: "Publish scheduling" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;
}

export class UpdateJobDto extends JobBuilderFieldsDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  company?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  requirements?: string;

  @IsString()
  @IsOptional()
  responsibilities?: string;

  @IsString()
  @IsOptional()
  benefits?: string;

  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @IsEnum(JobType)
  @IsOptional()
  jobType?: JobType;

  @IsEnum(LocationType)
  @IsOptional()
  locationType?: LocationType;

  @IsString()
  @IsOptional()
  location?: string;

  @IsNumber()
  @IsOptional()
  salaryMin?: number;

  @IsNumber()
  @IsOptional()
  salaryMax?: number;

  @IsString()
  @IsOptional()
  salaryCurrency?: string;

  @IsUrl()
  @IsOptional()
  applicationUrl?: string;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  deadline?: Date;

  @IsString()
  @IsOptional()
  department?: string;

  @IsString()
  @IsOptional()
  jobLevels?: string;

  @IsString()
  @IsOptional()
  candidateLocation?: string;

  @IsString()
  @IsOptional()
  requiredSkills?: string;

  @IsString()
  @IsOptional()
  salaryRange?: string;

  @IsBoolean()
  @IsOptional()
  acceptInternalMessages?: boolean;

  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;
}

export class JobQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: JobType, description: "Filter by job type" })
  @IsEnum(JobType)
  @IsOptional()
  jobType?: JobType;

  @ApiPropertyOptional({
    enum: LocationType,
    description: "Filter by work mode",
  })
  @IsEnum(LocationType)
  @IsOptional()
  locationType?: LocationType;

  @ApiPropertyOptional({ description: "Filter by category ID" })
  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({
    enum: PostStatus,
    description: "Filter by publish status. Defaults to PUBLISHED if omitted.",
  })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;
}
