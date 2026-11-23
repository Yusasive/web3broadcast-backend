import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { PaginationQueryDto } from "@common/dto";
import { PostStatus, StartupStage, StartupTeamStatus } from "@prisma/client";

// ─── Roles ─────────────────────────────────────────────────────────────────

export class StartupRoleInputDto {
  @ApiProperty({ example: "Smart Contract Engineer" })
  @IsString()
  title: string;

  @ApiPropertyOptional({ example: "Mid-Level" })
  @IsOptional()
  @IsString()
  experienceLevel?: string;

  @ApiPropertyOptional({
    example: "Full time",
    description: "Full time | Part time | Contract | Internship",
  })
  @IsOptional()
  @IsString()
  employmentType?: string;

  @ApiPropertyOptional({
    example: "Equity + Token allocation",
    description: "Free-text compensation for this specific role",
  })
  @IsOptional()
  @IsString()
  compensation?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  openings?: number = 1;
}

export class UpdateStartupRoleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  experienceLevel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  employmentType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  compensation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  openings?: number;
}

// ─── Listing ───────────────────────────────────────────────────────────────

export class CreateListingDto {
  @ApiProperty({ example: "Driftnet Protocol" })
  @IsString()
  @MaxLength(60)
  name: string;

  @ApiPropertyOptional({
    example: "DeFi",
    description:
      "DeFi | AI | DePIN | NFT | RWA | Infrastructure | GameFi | Blockchain | Other",
  })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    description: "One paragraph summary of what you're building",
  })
  @IsOptional()
  @IsString()
  shortDescription?: string;

  @ApiPropertyOptional({
    description: "What problem you're solving & for whom",
  })
  @IsOptional()
  @IsString()
  problemStatement?: string;

  @ApiPropertyOptional({
    description:
      "How your project solves it / what makes your approach different",
  })
  @IsOptional()
  @IsString()
  proposedSolution?: string;

  @ApiPropertyOptional({ enum: StartupStage })
  @IsOptional()
  @IsEnum(StartupStage)
  stage?: StartupStage;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  websiteUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  githubUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  gitbookUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  figmaUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  testnetUrl?: string;

  @ApiPropertyOptional({
    description:
      "Storage key of an uploaded pitch video (from /storage/presigned-upload)",
  })
  @IsOptional()
  @IsString()
  pitchVideoKey?: string;

  @ApiPropertyOptional({
    description: "Pasted pitch video link (e.g. YouTube/Loom)",
  })
  @IsOptional()
  @IsUrl()
  pitchVideoUrl?: string;

  @ApiPropertyOptional({ enum: StartupTeamStatus })
  @IsOptional()
  @IsEnum(StartupTeamStatus)
  teamStatus?: StartupTeamStatus;

  @ApiPropertyOptional({
    description: "Team size, when teamStatus is EXISTING_TEAM",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  teamSize?: number;

  @ApiPropertyOptional({
    example: "Bootstrapped",
    description: "Bootstrapped | Grant | Angel | VC",
  })
  @IsOptional()
  @IsString()
  fundingStatus?: string;

  @ApiPropertyOptional({
    example: "No token",
    description: "No token | Planned | Live",
  })
  @IsOptional()
  @IsString()
  tokenStatus?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      "Equity | Token allocation | Revenue share | Paid role | Volunteer",
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(10)
  compensationModel?: string[];

  @ApiPropertyOptional({
    example: "Full time",
    description: "Full time | Part time | Flexible",
  })
  @IsOptional()
  @IsString()
  timeCommitment?: string;

  @ApiPropertyOptional({
    description: "Social links, e.g. { twitter, telegram, linkedin }",
  })
  @IsOptional()
  socialLinks?: Record<string, string>;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({
    type: [StartupRoleInputDto],
    description: "Roles needed, created alongside the listing",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StartupRoleInputDto)
  roles?: StartupRoleInputDto[];
}

export class UpdateListingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  shortDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  problemStatement?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  proposedSolution?: string;

  @ApiPropertyOptional({ enum: StartupStage })
  @IsOptional()
  @IsEnum(StartupStage)
  stage?: StartupStage;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  websiteUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  githubUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  gitbookUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  figmaUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  testnetUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pitchVideoKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  pitchVideoUrl?: string;

  @ApiPropertyOptional({ enum: StartupTeamStatus })
  @IsOptional()
  @IsEnum(StartupTeamStatus)
  teamStatus?: StartupTeamStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  teamSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fundingStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tokenStatus?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(10)
  compensationModel?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  timeCommitment?: string;

  @ApiPropertyOptional()
  @IsOptional()
  socialLinks?: Record<string, string>;

  @ApiPropertyOptional({ enum: PostStatus })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({
    type: [StartupRoleInputDto],
    description: "Roles needed, replaced when provided",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StartupRoleInputDto)
  roles?: StartupRoleInputDto[];
}

export class SetTeamCompleteDto {
  @ApiProperty({
    description: "Mark the listing's team as complete/incomplete",
  })
  @IsBoolean()
  teamComplete: boolean;
}

export class AddStartupTeamMemberDto {
  @ApiProperty({ description: "Email of the user to add to the team" })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({ example: "Backend Engineer" })
  @IsOptional()
  @IsString()
  role?: string;
}

// ─── Queries ───────────────────────────────────────────────────────────────

export class ListingQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: "Comma-separated categories to filter by",
  })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    description: "Comma-separated stages, e.g. MVP,BETA",
  })
  @IsOptional()
  @IsString()
  stage?: string;

  @ApiPropertyOptional({ description: "Comma-separated funding statuses" })
  @IsOptional()
  @IsString()
  fundingStatus?: string;

  @ApiPropertyOptional({ description: "Filter by the owner's country" })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({
    enum: ["newest", "alphabetical", "most_interest"],
    default: "newest",
    description: "most_interest ranks by total interest count, descending",
  })
  @IsOptional()
  @IsIn(["newest", "alphabetical", "most_interest"])
  sortBy?: string;
}

export class MyListingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ["all", "owned", "member"], default: "all" })
  @IsOptional()
  @IsIn(["all", "owned", "member"])
  filter?: "all" | "owned" | "member";

  @ApiPropertyOptional({
    enum: ["newest", "alphabetical", "most_interest"],
    default: "newest",
  })
  @IsOptional()
  @IsIn(["newest", "alphabetical", "most_interest"])
  sortBy?: string;
}
