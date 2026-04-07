import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEnum,
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsDate,
  IsUrl,
  IsArray,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { AirdropType } from "@prisma/client";
import { PaginationQueryDto } from "@common/dto";

export enum PostStatus {
  DRAFT = "DRAFT",
  PUBLISHED = "PUBLISHED",
  SCHEDULED = "SCHEDULED",
}

export class AirdropTaskDto {
  @IsString()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUrl()
  @IsOptional()
  url?: string;

  @IsNumber()
  @IsOptional()
  sortOrder?: number;
}

export class CreateAirdropDto {
  @ApiProperty({ description: "Airdrop name" })
  @IsString()
  title: string;

  @IsString()
  description: string;

  @ApiPropertyOptional({ enum: AirdropType, default: AirdropType.AIRDROP })
  @IsEnum(AirdropType)
  @IsOptional()
  type?: AirdropType;

  @IsString()
  @IsOptional()
  blockchain?: string;

  @IsString()
  @IsOptional()
  tokenName?: string;

  @IsString()
  @IsOptional()
  rewardAmount?: string;

  @ApiPropertyOptional({
    description: "Reward type: Token, NFT, Point or Mixed",
  })
  @IsString()
  @IsOptional()
  rewardType?: string;

  @IsUrl()
  @IsOptional()
  websiteUrl?: string;

  @IsString()
  @IsOptional()
  coverImageKey?: string;

  @ApiProperty({ description: "Start Date" })
  @IsDate()
  @Type(() => Date)
  startDate: Date;

  @ApiPropertyOptional({ description: "End Date" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  endDate?: Date;

  @ApiPropertyOptional({ description: "Total Supply / Amount" })
  @IsNumber()
  @IsOptional()
  totalSupply?: number;

  @ApiPropertyOptional({ description: "Per Participant Cap" })
  @IsNumber()
  @IsOptional()
  perParticipantCap?: number;

  @ApiPropertyOptional({ description: "Max Participants" })
  @IsNumber()
  @IsOptional()
  maxParticipants?: number;

  @ApiPropertyOptional({ description: "Require Wallet Address (toggle)" })
  @IsBoolean()
  @IsOptional()
  requireWalletAddress?: boolean;

  @ApiPropertyOptional({ description: "Require Social Follow (toggle)" })
  @IsBoolean()
  @IsOptional()
  requireSocialFollow?: boolean;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @ApiPropertyOptional({ description: "Publish scheduling" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AirdropTaskDto)
  @IsOptional()
  tasks?: AirdropTaskDto[];
}

export class UpdateAirdropDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsEnum(AirdropType)
  @IsOptional()
  type?: AirdropType;

  @IsString()
  @IsOptional()
  blockchain?: string;

  @IsString()
  @IsOptional()
  tokenName?: string;

  @IsString()
  @IsOptional()
  rewardAmount?: string;

  @IsString()
  @IsOptional()
  rewardType?: string;

  @IsUrl()
  @IsOptional()
  websiteUrl?: string;

  @IsString()
  @IsOptional()
  coverImageKey?: string;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  startDate?: Date;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  endDate?: Date;

  @IsNumber()
  @IsOptional()
  totalSupply?: number;

  @IsNumber()
  @IsOptional()
  perParticipantCap?: number;

  @IsNumber()
  @IsOptional()
  maxParticipants?: number;

  @IsBoolean()
  @IsOptional()
  requireWalletAddress?: boolean;

  @IsBoolean()
  @IsOptional()
  requireSocialFollow?: boolean;

  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AirdropTaskDto)
  @IsOptional()
  tasks?: AirdropTaskDto[];
}

export class AirdropQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: AirdropType,
    description: "Filter by airdrop type",
  })
  @IsEnum(AirdropType)
  @IsOptional()
  type?: AirdropType;

  @ApiPropertyOptional({ description: "Filter by blockchain" })
  @IsString()
  @IsOptional()
  blockchain?: string;

  @ApiPropertyOptional({
    enum: ["ongoing", "upcoming", "ended"],
    description: "Filter by timeline status",
  })
  @IsString()
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({
    enum: PostStatus,
    description: "Filter by publish status. Defaults to PUBLISHED if omitted.",
  })
  @IsEnum(PostStatus)
  @IsOptional()
  publishStatus?: PostStatus;
}
