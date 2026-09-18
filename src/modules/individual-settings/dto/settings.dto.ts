import {
  IsString,
  IsOptional,
  IsBoolean,
  IsEnum,
  IsIn,
  MinLength,
  MaxLength,
  Matches,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Theme } from "@prisma/client";

// ─── Profile ──────────────────────────────────────────────────────────────────

export class UpdateProfileInfoDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  lastName?: string;

  @ApiPropertyOptional({
    description:
      "Public display name. If omitted, falls back to firstName + lastName.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;

  @ApiPropertyOptional({
    description: "Unique username (alphanumeric + underscores)",
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(/^[a-zA-Z0-9_]+$/, {
    message: "Username may only contain letters, numbers, and underscores",
  })
  username?: string;

  @ApiPropertyOptional({
    description:
      "Publisher professional title (e.g. 'Web3 Analyst', 'DeFi Researcher')",
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  publisherTitle?: string;

  @ApiPropertyOptional({
    description: "Short tagline shown under the publisher name",
    maxLength: 160,
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  tagline?: string;

  @ApiPropertyOptional({
    description:
      "List of expertise/focus areas (e.g. ['DeFi', 'Layer 2', 'NFTs'])",
    type: [String],
  })
  @IsOptional()
  @IsString({ each: true })
  expertiseFocus?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(280)
  bio?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ description: "Twitter/X handle (with or without @)" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  twitter?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  linkedin?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  telegram?: string;

  @ApiPropertyOptional({ description: "Discord username/ID" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  discord?: string;

  @ApiPropertyOptional({ description: "GitHub username" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  github?: string;

  @ApiPropertyOptional({ description: "Medium username or profile URL" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  medium?: string;

  @ApiPropertyOptional({
    description:
      "Storage key of an uploaded avatar image (from /storage/presigned-upload)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatarKey?: string;

  @ApiPropertyOptional({
    description:
      "Selected preset avatar color (hex or theme token) when no photo is uploaded",
  })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  avatarColor?: string;
}

// ─── 2FA ─────────────────────────────────────────────────────────────────────

export class VerifyTotpDto {
  @ApiProperty({ description: "6-digit TOTP code from authenticator app" })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  totpCode: string;
}

export class SetupEmailOtpDto {
  @ApiProperty({
    description: "Current account password, for re-authentication",
  })
  @IsString()
  password: string;
}

export class VerifyEmailOtpDto {
  @ApiProperty({ description: "6-digit code sent to the account email" })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  code: string;
}

export class DisableEmailOtpDto {
  @ApiProperty({
    description: "Current account password, for re-authentication",
  })
  @IsString()
  password: string;
}

// ─── Wallet ───────────────────────────────────────────────────────────────────

export class ConnectWalletDto {
  @ApiProperty({ description: "Wallet address (EVM-compatible)" })
  @IsString()
  walletAddress: string;

  @ApiProperty({
    description:
      "Signature of the nonce message obtained from GET /settings/wallet/nonce, proving ownership of walletAddress",
  })
  @IsString()
  signature: string;

  @ApiPropertyOptional({ example: "METAMASK" })
  @IsOptional()
  @IsString()
  walletType?: string;

  @ApiPropertyOptional({
    description: "Chain ID (e.g. 1 for Ethereum mainnet)",
  })
  @IsOptional()
  chainId?: number;
}

// ─── Notification preferences ─────────────────────────────────────────────────

export class UpdateNotificationPreferenceDto {
  @ApiProperty({ description: "Notification type key" })
  @IsString()
  type: string;

  @ApiProperty()
  @IsBoolean()
  inApp: boolean;

  @ApiProperty()
  @IsBoolean()
  email: boolean;
}

// ─── Preferences ──────────────────────────────────────────────────────────────

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ example: "Africa/Lagos" })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional({ example: "en" })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;
}

// ─── Privacy ──────────────────────────────────────────────────────────────────

export class UpdatePrivacyDto {
  @ApiPropertyOptional({
    description: "When false, your profile is hidden from other users",
  })
  @IsOptional()
  @IsBoolean()
  publicProfile?: boolean;

  @ApiPropertyOptional({
    description:
      "When false, your activity feed is hidden on your public profile",
  })
  @IsOptional()
  @IsBoolean()
  showActivityHistory?: boolean;

  @ApiPropertyOptional({
    description: "Display connected wallet address on your public profile",
  })
  @IsOptional()
  @IsBoolean()
  displayWallet?: boolean;

  @ApiPropertyOptional({
    description:
      "Show engagement metrics (views, downloads) on your public profile",
  })
  @IsOptional()
  @IsBoolean()
  showMetrics?: boolean;
}

// ─── Publishing References ────────────────────────────────────────────────────

export class UpdatePublishingReferencesDto {
  @ApiPropertyOptional({
    description: "Display verified publisher badge on your profile",
  })
  @IsOptional()
  @IsBoolean()
  displayAsVerified?: boolean;

  @ApiPropertyOptional({
    description: "Allow other researchers to collaborate on your papers",
  })
  @IsOptional()
  @IsBoolean()
  allowCollaborators?: boolean;

  @ApiPropertyOptional({
    description: "Automatically publish articles without manual review",
  })
  @IsOptional()
  @IsBoolean()
  autoPublishArticles?: boolean;
}

// ─── Integrations ─────────────────────────────────────────────────────────────

export class ConnectIntegrationDto {
  @ApiProperty({ enum: ["twitter", "discord", "github", "linkedin"] })
  @IsIn(["twitter", "discord", "github", "linkedin"])
  provider: string;

  @ApiProperty({ description: "Username or handle on the provider platform" })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  username: string;
}

// ─── Appearance ───────────────────────────────────────────────────────────────

export class UpdateAppearanceDto {
  @ApiProperty({ enum: Theme })
  @IsEnum(Theme)
  theme: Theme;
}

// ─── Danger Zone ─────────────────────────────────────────────────────────────

export class DeleteAccountDto {
  @ApiPropertyOptional({ description: "Optional reason for account deletion" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
