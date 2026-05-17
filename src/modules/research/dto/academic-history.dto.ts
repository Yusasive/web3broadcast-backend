import {
  IsString,
  IsOptional,
  IsInt,
  IsBoolean,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

const currentYear = new Date().getFullYear();

// ─── Education ────────────────────────────────────────────────────────────────

export class CreateEducationDto {
  @ApiProperty({ description: "Name of the institution" })
  @IsString()
  institution: string;

  @ApiProperty({
    description: "Degree type (e.g. BSc, MSc, PhD, Postdoctoral Fellow)",
  })
  @IsString()
  degreeType: string;

  @ApiPropertyOptional({ description: "Year of graduation" })
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(currentYear + 10)
  @Type(() => Number)
  yearOfGraduation?: number;

  @ApiPropertyOptional({ description: "City/Country of institution" })
  @IsOptional()
  @IsString()
  location?: string;
}

export class UpdateEducationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  institution?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  degreeType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(currentYear + 10)
  @Type(() => Number)
  yearOfGraduation?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location?: string;
}

// ─── Awards ───────────────────────────────────────────────────────────────────

export class CreateAwardDto {
  @ApiProperty({ description: "Name of the award" })
  @IsString()
  awardTitle: string;

  @ApiProperty({ description: "Awarding institution or body" })
  @IsString()
  institution: string;

  @ApiPropertyOptional({ description: "Year the award was received" })
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(currentYear)
  @Type(() => Number)
  yearReceived?: number;

  @ApiPropertyOptional({ description: "Official URL confirming the award" })
  @IsOptional()
  @IsString()
  officialLink?: string;
}

export class UpdateAwardDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  awardTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  institution?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(currentYear)
  @Type(() => Number)
  yearReceived?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  officialLink?: string;
}

// ─── Linked Institutions ──────────────────────────────────────────────────────

export class CreateLinkedInstitutionDto {
  @ApiProperty({ description: "Name of the organization/institution" })
  @IsString()
  organization: string;

  @ApiProperty({
    description:
      "Your role or title at the institution (e.g. Associate Professor, Research Fellow)",
  })
  @IsString()
  roleTitle: string;

  @ApiPropertyOptional({
    description: "Set this as your primary institutional affiliation",
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateLinkedInstitutionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  organization?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  roleTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

// ─── Grants ───────────────────────────────────────────────────────────────────

export class CreateGrantDto {
  @ApiProperty({ description: "Title of the funded research project" })
  @IsString()
  projectTitle: string;

  @ApiProperty({
    description: "Name of the funding body (e.g. NIH, NSF, Wellcome Trust)",
  })
  @IsString()
  fundingBody: string;

  @ApiPropertyOptional({
    description: "Total grant amount (stored securely, not public)",
  })
  @IsOptional()
  @Type(() => Number)
  grantAmount?: number;

  @ApiPropertyOptional({
    description: "Currency code (default: USD)",
    default: "USD",
  })
  @IsOptional()
  @IsString()
  grantCurrency?: string;

  @ApiPropertyOptional({
    description: "URL to verify or reference the grant award",
  })
  @IsOptional()
  @IsString()
  verificationLink?: string;
}

export class UpdateGrantDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  projectTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fundingBody?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  grantAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  grantCurrency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  verificationLink?: string;
}
