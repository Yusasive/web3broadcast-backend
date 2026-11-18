import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class MyJobListingsQueryDto {
  @ApiPropertyOptional({
    description: "Search title, department, skills or location",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["all", "open", "paused", "closed", "draft"],
    description: "draft also includes scheduled listings",
  })
  @IsOptional()
  @IsIn(["all", "open", "paused", "closed", "draft"])
  status?: string;

  @ApiPropertyOptional({
    enum: ["newest", "applicants", "salary", "title"],
    default: "newest",
  })
  @IsOptional()
  @IsIn(["newest", "applicants", "salary", "title"])
  sort?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 12;
}

export class JobListingPeopleQueryDto {
  @ApiPropertyOptional({ description: "Search by name" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: [
      "APPLIED",
      "SCREENING",
      "INTERVIEW",
      "OFFER",
      "DECISION",
      "REJECTED",
    ],
  })
  @IsOptional()
  @IsIn(["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "DECISION", "REJECTED"])
  stage?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}

export class MessageJobApplicantsDto {
  @ApiPropertyOptional({
    type: [String],
    description: "Application IDs to message. Omit to message all applicants.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  applicationIds?: string[];

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  message: string;
}
