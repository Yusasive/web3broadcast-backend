import {
  IsString,
  IsOptional,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { CareerEntryStatus } from "@prisma/client";

export { CareerEntryStatus };

export class CreateCareerRoadmapDto {
  @ApiProperty({
    description:
      "Type of appointment (e.g. Full-time, Visiting, Adjunct, Research Associate)",
  })
  @IsString()
  appointmentType: string;

  @ApiProperty({ description: "Official position title" })
  @IsString()
  positionTitle: string;

  @ApiProperty({ description: "Institution or organization name" })
  @IsString()
  organization: string;

  @ApiProperty({ description: "Start date (ISO 8601, e.g. 2022-09-01)" })
  @IsDateString()
  startDate: string;

  @ApiPropertyOptional({
    description: "End date. Leave empty if isPresent is true",
  })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({
    description: "Set to true if this is your current position",
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isPresent?: boolean;

  @ApiPropertyOptional({
    description:
      "Description of research focus or key contributions in this role",
  })
  @IsOptional()
  @IsString()
  researchFocus?: string;

  @ApiPropertyOptional({
    description: "Official email associated with this position",
  })
  @IsOptional()
  @IsEmail()
  linkEmail?: string;

  @ApiPropertyOptional({
    description: "S3 key for a credential image or badge for this position",
  })
  @IsOptional()
  @IsString()
  imageKey?: string;

  @ApiPropertyOptional({
    enum: CareerEntryStatus,
    description: "DRAFT: not finalized; SAVED: ready for public display",
    default: "DRAFT",
  })
  @IsOptional()
  @IsEnum(CareerEntryStatus)
  status?: CareerEntryStatus;
}

export class UpdateCareerRoadmapDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  appointmentType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  positionTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  organization?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPresent?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  researchFocus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  linkEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageKey?: string;

  @ApiPropertyOptional({ enum: CareerEntryStatus })
  @IsOptional()
  @IsEnum(CareerEntryStatus)
  status?: CareerEntryStatus;
}
