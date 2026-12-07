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
  IsInt,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import {
  AirdropDistribution,
  AirdropTaskType,
  AirdropType,
} from "@prisma/client";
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

  @ApiPropertyOptional({ enum: AirdropTaskType, default: "CUSTOM" })
  @IsEnum(AirdropTaskType)
  @IsOptional()
  type?: AirdropTaskType;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  isRequired?: boolean;

  @ApiPropertyOptional({
    default: 10,
    description: "Points toward the participant score",
  })
  @IsInt()
  @Min(0)
  @Max(1000)
  @IsOptional()
  points?: number;

  @IsNumber()
  @IsOptional()
  sortOrder?: number;
}

export class CreateAirdropDto {
  @ApiProperty({ description: "Airdrop name (max 80 chars)" })
  @IsString()
  @MaxLength(80)
  title: string;

  @ApiPropertyOptional({
    description: "Required to launch or schedule; optional for drafts",
  })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ enum: AirdropType, default: AirdropType.AIRDROP })
  @IsEnum(AirdropType)
  @IsOptional()
  type?: AirdropType;

  @IsString()
  @IsOptional()
  blockchain?: string;

  @ApiPropertyOptional({
    description:
      "Reward token symbol, e.g. ARB (required to launch when rewardType is Token). Send the contract address in `tokenContract`.",
    example: "ARB",
  })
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

  @ApiPropertyOptional({
    description:
      "Start date/time. Required to launch or schedule; optional for drafts",
  })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  startDate?: Date;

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
  @ApiPropertyOptional({ description: "Campaign category, e.g. Beta Testing" })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ description: "Campaign emoji / icon" })
  @IsString()
  @MaxLength(16)
  @IsOptional()
  icon?: string;

  @ApiPropertyOptional({ enum: AirdropDistribution })
  @IsEnum(AirdropDistribution)
  @IsOptional()
  distributionMethod?: AirdropDistribution;

  @ApiPropertyOptional({ description: "Minimum entries required" })
  @IsInt()
  @Min(1)
  @IsOptional()
  minEntries?: number;

  @ApiPropertyOptional({ description: "One entry per wallet address" })
  @IsBoolean()
  @IsOptional()
  oneEntryPerWallet?: boolean;

  @ApiPropertyOptional({ description: "Require KYC / identity verification" })
  @IsBoolean()
  @IsOptional()
  requireKyc?: boolean;

  @ApiPropertyOptional({ description: "Block participants from some regions" })
  @IsBoolean()
  @IsOptional()
  geoRestricted?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: "Blocked country names or ISO codes",
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  restrictedRegions?: string[];

  @ApiPropertyOptional({ description: "Show participant count publicly" })
  @IsBoolean()
  @IsOptional()
  showParticipantCount?: boolean;

  @ApiPropertyOptional({
    description: "Allow messaging/reminders to participants",
  })
  @IsBoolean()
  @IsOptional()
  allowParticipantMessaging?: boolean;

  @ApiPropertyOptional({
    description: "Notify followers when the campaign goes live",
  })
  @IsBoolean()
  @IsOptional()
  sendLaunchNotification?: boolean;

  @ApiPropertyOptional({
    description: "Close automatically once max participants is reached",
  })
  @IsBoolean()
  @IsOptional()
  autoCloseWhenFull?: boolean;

  @ApiPropertyOptional({
    description:
      "Request a featured spot in the Airdrop Directory (admin approves)",
  })
  @IsBoolean()
  @IsOptional()
  featuredRequested?: boolean;

  @ApiPropertyOptional({
    description:
      "EVM chain id for live on-chain lookups. Derived from the network name when omitted",
  })
  @IsInt()
  @Min(1)
  @IsOptional()
  chainId?: number;

  @ApiPropertyOptional({
    description:
      "Token contract address (balance checks and claim verification)",
  })
  @Matches(/^0x[0-9a-fA-F]{40}$/, {
    message: "tokenContract must be an EVM address",
  })
  @IsOptional()
  tokenContract?: string;

  @ApiPropertyOptional({ default: 18 })
  @IsInt()
  @Min(0)
  @Max(36)
  @IsOptional()
  tokenDecimals?: number;

  @ApiPropertyOptional({
    description: "Staking contract exposing balanceOf(address)",
  })
  @Matches(/^0x[0-9a-fA-F]{40}$/, {
    message: "stakingContract must be an EVM address",
  })
  @IsOptional()
  stakingContract?: string;

  @ApiPropertyOptional({ description: "Tokens added per qualified referral" })
  @IsNumber()
  @Min(0)
  @IsOptional()
  referralBonus?: number;

  @ApiPropertyOptional({
    description: "Most a participant can earn from referrals",
  })
  @IsNumber()
  @Min(0)
  @IsOptional()
  referralBonusCap?: number;

  @ApiPropertyOptional({
    description: "Snapshot date for allocations. Defaults to the end date",
  })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  snapshotAt?: Date;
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

  @ApiPropertyOptional({
    description:
      "Reward token symbol, e.g. ARB (required to launch when rewardType is Token). Send the contract address in `tokenContract`.",
    example: "ARB",
  })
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
  @ApiPropertyOptional({ description: "Campaign category, e.g. Beta Testing" })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ description: "Campaign emoji / icon" })
  @IsString()
  @MaxLength(16)
  @IsOptional()
  icon?: string;

  @ApiPropertyOptional({ enum: AirdropDistribution })
  @IsEnum(AirdropDistribution)
  @IsOptional()
  distributionMethod?: AirdropDistribution;

  @ApiPropertyOptional({ description: "Minimum entries required" })
  @IsInt()
  @Min(1)
  @IsOptional()
  minEntries?: number;

  @ApiPropertyOptional({ description: "One entry per wallet address" })
  @IsBoolean()
  @IsOptional()
  oneEntryPerWallet?: boolean;

  @ApiPropertyOptional({ description: "Require KYC / identity verification" })
  @IsBoolean()
  @IsOptional()
  requireKyc?: boolean;

  @ApiPropertyOptional({ description: "Block participants from some regions" })
  @IsBoolean()
  @IsOptional()
  geoRestricted?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: "Blocked country names or ISO codes",
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  restrictedRegions?: string[];

  @ApiPropertyOptional({ description: "Show participant count publicly" })
  @IsBoolean()
  @IsOptional()
  showParticipantCount?: boolean;

  @ApiPropertyOptional({
    description: "Allow messaging/reminders to participants",
  })
  @IsBoolean()
  @IsOptional()
  allowParticipantMessaging?: boolean;

  @ApiPropertyOptional({
    description: "Notify followers when the campaign goes live",
  })
  @IsBoolean()
  @IsOptional()
  sendLaunchNotification?: boolean;

  @ApiPropertyOptional({
    description: "Close automatically once max participants is reached",
  })
  @IsBoolean()
  @IsOptional()
  autoCloseWhenFull?: boolean;

  @ApiPropertyOptional({
    description:
      "Request a featured spot in the Airdrop Directory (admin approves)",
  })
  @IsBoolean()
  @IsOptional()
  featuredRequested?: boolean;

  @ApiPropertyOptional({
    description:
      "EVM chain id for live on-chain lookups. Derived from the network name when omitted",
  })
  @IsInt()
  @Min(1)
  @IsOptional()
  chainId?: number;

  @ApiPropertyOptional({
    description:
      "Token contract address (balance checks and claim verification)",
  })
  @Matches(/^0x[0-9a-fA-F]{40}$/, {
    message: "tokenContract must be an EVM address",
  })
  @IsOptional()
  tokenContract?: string;

  @ApiPropertyOptional({ default: 18 })
  @IsInt()
  @Min(0)
  @Max(36)
  @IsOptional()
  tokenDecimals?: number;

  @ApiPropertyOptional({
    description: "Staking contract exposing balanceOf(address)",
  })
  @Matches(/^0x[0-9a-fA-F]{40}$/, {
    message: "stakingContract must be an EVM address",
  })
  @IsOptional()
  stakingContract?: string;

  @ApiPropertyOptional({ description: "Tokens added per qualified referral" })
  @IsNumber()
  @Min(0)
  @IsOptional()
  referralBonus?: number;

  @ApiPropertyOptional({
    description: "Most a participant can earn from referrals",
  })
  @IsNumber()
  @Min(0)
  @IsOptional()
  referralBonusCap?: number;

  @ApiPropertyOptional({
    description: "Snapshot date for allocations. Defaults to the end date",
  })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  snapshotAt?: Date;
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
