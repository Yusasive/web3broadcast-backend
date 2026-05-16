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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  bio?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  location?: string;
}

// ─── 2FA ─────────────────────────────────────────────────────────────────────

export class VerifyTotpDto {
  @ApiProperty({ description: "6-digit TOTP code from authenticator app" })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  totpCode: string;
}

// ─── Wallet ───────────────────────────────────────────────────────────────────

export class ConnectWalletDto {
  @ApiProperty({ description: "Wallet address (EVM-compatible)" })
  @IsString()
  walletAddress: string;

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
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  publicProfile?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showActivityHistory?: boolean;
}

// ─── Integrations ─────────────────────────────────────────────────────────────

export class ConnectIntegrationDto {
  @ApiProperty({ enum: ["twitter", "discord", "github"] })
  @IsIn(["twitter", "discord", "github"])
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
