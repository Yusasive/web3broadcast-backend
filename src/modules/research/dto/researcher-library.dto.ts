import {
  IsString,
  IsOptional,
  IsArray,
  IsEnum,
  IsDateString,
  IsInt,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ResearchPaperStatus,
  ResearchDocumentType,
  ResearchPrivacyLevel,
} from "@prisma/client";

export { ResearchPaperStatus, ResearchDocumentType, ResearchPrivacyLevel };

export class CreateResearchPaperDto {
  @ApiProperty({
    description: "S3 key of the uploaded paper asset (PDF or LaTeX zip)",
  })
  @IsString()
  paperKey: string;

  @ApiProperty({ description: "Research paper title" })
  @IsString()
  title: string;

  @ApiPropertyOptional({ description: "Abstract / summary of the research" })
  @IsOptional()
  @IsString()
  abstract?: string;

  @ApiPropertyOptional({ description: "Research category or field" })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    enum: ResearchPrivacyLevel,
    description: "PRIVATE: only visible to you; PUBLIC: visible to everyone",
    default: "PUBLIC",
  })
  @IsOptional()
  @IsEnum(ResearchPrivacyLevel)
  privacyLevel?: ResearchPrivacyLevel;

  @ApiPropertyOptional({
    description: "Primary author name (defaults to your profile name)",
  })
  @IsOptional()
  @IsString()
  primaryAuthor?: string;

  @ApiPropertyOptional({ type: [String], description: "Co-author names" })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  coAuthors?: string[];

  @ApiPropertyOptional({
    description: "Institutional affiliation for this paper",
  })
  @IsOptional()
  @IsString()
  institutionalAffiliation?: string;

  @ApiPropertyOptional({ type: [String], description: "Keywords / tags" })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @ApiPropertyOptional({
    enum: ResearchDocumentType,
    description: "Document format: PDF, LATEX (zip), or DOCX",
  })
  @IsOptional()
  @IsEnum(ResearchDocumentType)
  documentType?: ResearchDocumentType;

  @ApiPropertyOptional({
    enum: ResearchPaperStatus,
    description: "DRAFT saves without publishing; PUBLISHED makes it live",
    default: "DRAFT",
  })
  @IsOptional()
  @IsEnum(ResearchPaperStatus)
  status?: ResearchPaperStatus;

  @ApiPropertyOptional({ description: "ISO date string for publication date" })
  @IsOptional()
  @IsDateString()
  publicationDate?: string;
}

export class UpdateResearchPaperDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  abstract?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ enum: ResearchPrivacyLevel })
  @IsOptional()
  @IsEnum(ResearchPrivacyLevel)
  privacyLevel?: ResearchPrivacyLevel;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  primaryAuthor?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  coAuthors?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  institutionalAffiliation?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @ApiPropertyOptional({ enum: ResearchPaperStatus })
  @IsOptional()
  @IsEnum(ResearchPaperStatus)
  status?: ResearchPaperStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  publicationDate?: string;
}

export class UploadPaperVersionDto {
  @ApiProperty({ description: "S3 key of the new version file" })
  @IsString()
  paperKey: string;

  @ApiPropertyOptional({
    description: "Description of what changed in this version",
  })
  @IsOptional()
  @IsString()
  changeNote?: string;
}

export class PaperLibraryQueryDto {
  @ApiPropertyOptional({
    enum: ResearchPaperStatus,
    description: "Filter by academic status",
  })
  @IsOptional()
  @IsEnum(ResearchPaperStatus)
  status?: ResearchPaperStatus;

  @ApiPropertyOptional({
    enum: ResearchDocumentType,
    description: "Filter by document type",
  })
  @IsOptional()
  @IsEnum(ResearchDocumentType)
  documentType?: ResearchDocumentType;

  @ApiPropertyOptional({
    description: "Filter by publication year (e.g. 2024)",
  })
  @IsOptional()
  year?: string;

  @ApiPropertyOptional({ description: "Search by title or abstract" })
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ default: 12, maximum: 50 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  @Type(() => Number)
  limit?: number;
}
