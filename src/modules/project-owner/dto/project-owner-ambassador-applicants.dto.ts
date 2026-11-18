import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayNotEmpty,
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

export const APPLICANT_STATUS_FILTERS = [
  "new",
  "in_review",
  "approved",
  "waitlisted",
  "rejected",
] as const;
const REGIONS = ["AMERICAS", "AFRICA", "APAC", "EUROPE", "MENA", "GLOBAL"];

export class AmbassadorApplicantsQueryDto {
  @ApiPropertyOptional({ description: "Limit to one program" })
  @IsOptional()
  @IsUUID()
  programId?: string;

  @ApiPropertyOptional({ enum: APPLICANT_STATUS_FILTERS })
  @IsOptional()
  @IsIn(APPLICANT_STATUS_FILTERS as unknown as string[])
  status?: string;

  @ApiPropertyOptional({
    enum: REGIONS,
    description: "Regional coverage filter",
  })
  @IsOptional()
  @IsIn(REGIONS)
  region?: string;

  @ApiPropertyOptional({ description: "Search name, email, city or program" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["applied", "score", "reach", "name"],
    default: "applied",
  })
  @IsOptional()
  @IsIn(["applied", "score", "reach", "name"])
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
  @Max(100)
  limit?: number = 12;
}

export class SetAmbassadorApplicantStatusDto {
  @ApiProperty({
    enum: ["pending", "review", "accepted", "waitlisted", "rejected"],
  })
  @IsIn(["pending", "review", "accepted", "waitlisted", "rejected"])
  status: "pending" | "review" | "accepted" | "waitlisted" | "rejected";

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class AmbassadorApplicantNoteDto {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  body: string;
}

export class MessageAmbassadorApplicantsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  applicationIds: string[];

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  message: string;
}

export class EmailAmbassadorApplicantsDto {
  @ApiPropertyOptional({
    type: [String],
    description: "Omit to email everyone matching the filters",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  applicationIds?: string[];

  @IsOptional() @IsUUID() programId?: string;

  @ApiPropertyOptional({ enum: APPLICANT_STATUS_FILTERS })
  @IsOptional()
  @IsIn(APPLICANT_STATUS_FILTERS as unknown as string[])
  status?: string;

  @ApiProperty({ maxLength: 150 })
  @IsString()
  @MaxLength(150)
  subject: string;

  @ApiProperty({ maxLength: 5000 })
  @IsString()
  @MaxLength(5000)
  message: string;
}

export class MarkReadDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  applicationIds: string[];
}
