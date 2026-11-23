import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Min,
  ValidateNested,
} from "class-validator";
import { PostStatus } from "@prisma/client";
import { PaginationQueryDto } from "@common/dto";

export class ContributorProjectInputDto {
  @ApiProperty({ example: "Solstice DAO" })
  @IsString()
  projectName: string;

  @ApiPropertyOptional({ example: "Product Designer" })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  link?: string;
}

export class ContributorCertificationInputDto {
  @ApiProperty({ example: "Certified Blockchain Developer" })
  @IsString()
  title: string;

  @ApiPropertyOptional({ example: "Blockchain Council" })
  @IsOptional()
  @IsString()
  institute?: string;
}

export class UpsertContributorProfileDto {
  @ApiPropertyOptional({ example: "0xJohn" })
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ example: "Smart Contract Security Auditor" })
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @ApiPropertyOptional({
    description:
      "Development | Design | Growth & Marketing | Community | Business Dev | Tokenomics | Security | Content | Growth Strategy",
  })
  @IsOptional()
  @IsString()
  coreCategory?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skills?: string[];

  @ApiPropertyOptional({ type: [String], example: ["English", "Hindi"] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  languages?: string[];

  @ApiPropertyOptional({ description: "Beginner | Intermediate | Advanced" })
  @IsOptional()
  @IsString()
  experienceLevel?: string;

  @ApiPropertyOptional({ example: "MIT" })
  @IsOptional()
  @IsString()
  school?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  portfolioUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  githubUrl?: string;

  @ApiPropertyOptional({
    description:
      "Open to Opportunities | Currently Engaged | Taking a Break | Unavailable",
  })
  @IsOptional()
  @IsString()
  availability?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  availableHours?: number;

  @ApiPropertyOptional({
    type: [String],
    description:
      "Equity | Token allocation | Revenue share | Paid role | Volunteer",
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  compensationPreference?: string[];

  @ApiPropertyOptional({ description: "e.g. { twitter, linkedin }" })
  @IsOptional()
  socialLinks?: Record<string, string>;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({
    type: [ContributorProjectInputDto],
    description:
      "Full replacement of previous Web3 projects — omit the field entirely to leave unchanged, or pass [] to clear",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ContributorProjectInputDto)
  projects?: ContributorProjectInputDto[];

  @ApiPropertyOptional({
    type: [String],
    description: "Full replacement of achievements",
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  achievements?: string[];

  @ApiPropertyOptional({
    type: [ContributorCertificationInputDto],
    description: "Full replacement of certifications",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ContributorCertificationInputDto)
  certifications?: ContributorCertificationInputDto[];
}

// ─── Discover ────────────────────────────────────────────────────────────────

export class ContributorQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: "Search by name, job title, or skill",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: "Comma-separated core categories" })
  @IsOptional()
  @IsString()
  coreCategory?: string;

  @ApiPropertyOptional({ description: "Comma-separated experience levels" })
  @IsOptional()
  @IsString()
  experienceLevel?: string;

  @ApiPropertyOptional({
    description:
      "Minimum available hours/week (matches profiles at or above this)",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minAvailableHours?: number;

  @ApiPropertyOptional({ description: "Filter by country" })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ description: "Filter by school" })
  @IsOptional()
  @IsString()
  school?: string;

  @ApiPropertyOptional({
    enum: ["newest", "alphabetical"],
    default: "newest",
  })
  @IsOptional()
  @IsIn(["newest", "alphabetical"])
  sortBy?: string;
}
