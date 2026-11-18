import { ApiPropertyOptional } from "@nestjs/swagger";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export const AMBASSADOR_REGIONS = [
  "AMERICAS",
  "AFRICA",
  "APAC",
  "EUROPE",
  "MENA",
  "GLOBAL",
] as const;
export const AMBASSADOR_PLATFORMS = [
  "TWITTER",
  "DISCORD",
  "TELEGRAM",
  "YOUTUBE",
  "OTHER",
] as const;

const COUNT = 2_000_000_000;

/** Reach and background an applicant provides when applying. Self-reported. */
export class AmbassadorApplicantProfileDto {
  @ApiPropertyOptional({
    enum: AMBASSADOR_REGIONS,
    description:
      "Derived from the country when one is given. Send GLOBAL for worldwide reach, or a region when no country applies",
  })
  @IsOptional()
  @IsIn(AMBASSADOR_REGIONS as unknown as string[])
  region?: string;

  @ApiPropertyOptional({
    example: "LATAM",
    description: "Finer label shown on the card",
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  subRegion?: string;

  @ApiPropertyOptional({ example: "Mexico City" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiPropertyOptional({
    example: "MX",
    description: "ISO two-letter code or English country name",
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  country?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  languages?: string[];

  @ApiPropertyOptional({ enum: AMBASSADOR_PLATFORMS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsIn(AMBASSADOR_PLATFORMS as unknown as string[], { each: true })
  platforms?: string[];

  @IsOptional() @IsInt() @Min(0) @Max(COUNT) twitterFollowers?: number;
  @IsOptional() @IsInt() @Min(0) @Max(COUNT) discordMembers?: number;
  @IsOptional() @IsInt() @Min(0) @Max(COUNT) telegramMembers?: number;
  @IsOptional() @IsInt() @Min(0) @Max(COUNT) youtubeSubscribers?: number;

  @ApiPropertyOptional({ description: "Percent, 0-100" })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  engagementRate?: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  about?: string;
}
