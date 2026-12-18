import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from "class-validator";

export enum MoveDirection {
  UP = "UP",
  DOWN = "DOWN",
}

export enum PartnerTier {
  PLATINUM = "PLATINUM",
  GOLD = "GOLD",
  SILVER = "SILVER",
  BRONZE = "BRONZE",
}

export enum SocialIconDisplayStyle {
  ROUNDED_SQUARES = "ROUNDED_SQUARES",
  CIRCLES = "CIRCLES",
  PLAIN_ICONS = "PLAIN_ICONS",
  ICON_PLUS_LABEL = "ICON_PLUS_LABEL",
}

export enum PartnerTrackEvent {
  IMPRESSION = "IMPRESSION",
  CLICK = "CLICK",
}

export class CreateSocialLinkDto {
  @ApiProperty({ example: "X (Twitter)" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  platform!: string;

  @ApiProperty({ example: "@web3broadcast" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  handle!: string;

  @ApiProperty({ example: "https://twitter.com/web3broadcast" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  profileUrl!: string;

  @ApiPropertyOptional({ example: "48.2K" })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  followerCount?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ["FOOTER", "CONTACT_PAGE"],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  placements?: string[];

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  displayOrder?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  visible?: boolean;
}

export class UpdateSocialLinkDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  platform?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  handle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  profileUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  followerCount?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  placements?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  displayOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  visible?: boolean;
}

export class MoveSocialLinkDto {
  @ApiProperty({ enum: MoveDirection })
  @IsEnum(MoveDirection)
  direction!: MoveDirection;
}

export class CreatePartnerDto {
  @ApiProperty({ example: "Ethereum Foundation" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: "https://cdn.web3broadcast.io/eth.png" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoUrl?: string;

  @ApiProperty({ example: "https://ethereum.org" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  websiteUrl!: string;

  @ApiPropertyOptional({ example: "Protocol Partner" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ enum: PartnerTier, default: PartnerTier.PLATINUM })
  @IsOptional()
  @IsEnum(PartnerTier)
  tier?: PartnerTier;

  @ApiPropertyOptional({
    example:
      "Core infrastructure partner powering Web3Broadcast's smart contract ecosystem.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ example: "Mar 2025" })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  sinceLabel?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  showInLogoStrip?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdatePartnerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  websiteUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ enum: PartnerTier })
  @IsOptional()
  @IsEnum(PartnerTier)
  tier?: PartnerTier;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  sinceLabel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showInLogoStrip?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class TogglePartnerFeatureDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isFeatured!: boolean;
}

export class UpdateSocialPartnersSettingsDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  showSocialIconsInHeader?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  showSocialIconsInFooter?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  showFollowerCounts?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  partnerLogoStripOnHomepage?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  featuredPartnerSection?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  openLinksInNewTab?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  showPartnerClickCounts?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  animatePartnerStrip?: boolean;

  @ApiPropertyOptional({
    enum: SocialIconDisplayStyle,
    default: SocialIconDisplayStyle.ROUNDED_SQUARES,
  })
  @IsOptional()
  @IsEnum(SocialIconDisplayStyle)
  iconDisplayStyle?: SocialIconDisplayStyle;
}

export class TrackPartnerEventDto {
  @ApiProperty({ enum: PartnerTrackEvent })
  @IsEnum(PartnerTrackEvent)
  event!: PartnerTrackEvent;
}
