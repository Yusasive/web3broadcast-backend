import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class WinnersDisplayDto {
  @ApiProperty({ description: "Mask participant names" })
  @IsBoolean()
  maskNames: boolean;
  @ApiProperty() @IsBoolean() showCountry: boolean;
  @ApiProperty() @IsBoolean() showScore: boolean;
  @ApiProperty() @IsBoolean() showReward: boolean;
}

export class WinnersChannelsDto {
  @ApiProperty({ description: "Public winners page" })
  @IsBoolean()
  page: boolean;
  @ApiProperty({ description: "Email winners" }) @IsBoolean() email: boolean;
  @ApiProperty({
    description:
      "Announce on social channel (needs a connected channel — not available yet)",
  })
  @IsBoolean()
  social: boolean;
  @ApiProperty({ description: "Pin to community feed (not available yet)" })
  @IsBoolean()
  feed: boolean;
}

export class WinnersConfigDto {
  @ApiProperty({
    enum: ["AUTO", "MANUAL"],
    description: "Auto from leaderboard / Manual selection",
  })
  @IsIn(["AUTO", "MANUAL"])
  mode: "AUTO" | "MANUAL";
  @ApiPropertyOptional({ description: "AUTO: number of winners" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  count?: number;
  @ApiPropertyOptional({
    type: [String],
    description: "MANUAL: checked response ids",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  selectedIds?: string[];
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  title?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  intro?: string;
  @ApiPropertyOptional({ type: WinnersDisplayDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => WinnersDisplayDto)
  display?: WinnersDisplayDto;
  @ApiPropertyOptional({ type: WinnersChannelsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => WinnersChannelsDto)
  channels?: WinnersChannelsDto;
}

export class WinnersExportQueryDto {
  @ApiProperty({ enum: ["csv", "json", "pdf"] })
  @IsIn(["csv", "json", "pdf"])
  format: "csv" | "json" | "pdf";
}

export class WinnersPayoutDto {
  @ApiProperty({
    description: "Network for the payout, e.g. ETH, BNB, POLYGON",
  })
  @IsString()
  @MaxLength(20)
  chain: string;
  @ApiPropertyOptional({
    description: "ERC-20 contract (omit for the native coin)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  tokenAddress?: string;
  @ApiPropertyOptional({
    description: "Defaults to the unit of the reward pool (e.g. USDT)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tokenSymbol?: string;
  @ApiPropertyOptional({
    description:
      "Also include winners whose wallet is not signature-verified (default: skipped)",
  })
  @IsOptional()
  @IsBoolean()
  includeUnverified?: boolean;
}
