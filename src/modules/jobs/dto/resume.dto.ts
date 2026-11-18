import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class ResumeExperienceDto {
  @ApiProperty({ example: "Senior Smart Contract Developer" })
  @IsString()
  @MaxLength(120)
  title: string;

  @ApiProperty({ example: "NovaFi Labs" })
  @IsString()
  @MaxLength(120)
  company: string;

  @ApiPropertyOptional({ example: "Remote" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  location?: string;

  @ApiPropertyOptional({ example: 2022 })
  @IsOptional()
  @IsInt()
  @Min(1950)
  @Max(2100)
  startYear?: number;

  @ApiPropertyOptional({ example: 2024, description: "Omit when current" })
  @IsOptional()
  @IsInt()
  @Min(1950)
  @Max(2100)
  endYear?: number;

  @ApiPropertyOptional({ description: "Shown as 'Present'" })
  @IsOptional()
  @IsBoolean()
  current?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  highlights?: string[];
}

export class ResumeEducationDto {
  @ApiProperty({ example: "MSc Computer Science" })
  @IsString()
  @MaxLength(120)
  degree: string;

  @ApiProperty({ example: "TU Berlin" })
  @IsString()
  @MaxLength(120)
  institution: string;

  @IsOptional()
  @IsInt()
  @Min(1950)
  @Max(2100)
  startYear?: number;

  @IsOptional()
  @IsInt()
  @Min(1950)
  @Max(2100)
  endYear?: number;

  @ApiPropertyOptional({ example: "Thesis on ZK-proof optimization." })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

/** Structured resume details the applicant fills in when applying. */
export class ResumeDataDto {
  @ApiPropertyOptional({ type: [ResumeExperienceDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => ResumeExperienceDto)
  experience?: ResumeExperienceDto[];

  @ApiPropertyOptional({ type: [ResumeEducationDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ResumeEducationDto)
  education?: ResumeEducationDto[];
}
