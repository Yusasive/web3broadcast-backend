import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEnum,
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsDate,
  IsArray,
} from "class-validator";
import { Type } from "class-transformer";
import { PaginationQueryDto } from "@common/dto";

export enum PostStatus {
  DRAFT = "DRAFT",
  PUBLISHED = "PUBLISHED",
  SCHEDULED = "SCHEDULED",
}

export class CreateAmbassadorProgramDto {
  @ApiProperty({ description: "Program Title" })
  @IsString()
  title: string;

  @ApiProperty({ description: "Program Description" })
  @IsString()
  description: string;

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

export class UpdateAmbassadorProgramDto {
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
