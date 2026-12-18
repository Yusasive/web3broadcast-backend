import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export enum ApiKeyScope {
  FULL_ACCESS = "FULL_ACCESS",
  READ_ONLY = "READ_ONLY",
  WEBHOOKS = "WEBHOOKS",
}

export class UpdateAdminPersonalInfoDto {
  @ApiPropertyOptional({ example: "Super" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @ApiPropertyOptional({ example: "Admin" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @ApiPropertyOptional({ example: "Super Admin" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @ApiPropertyOptional({
    example: "Platform Super Administrator — Root Access",
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  jobTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  bio?: string;

  @ApiPropertyOptional({ example: "Lagos, Nigeria" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @ApiPropertyOptional({ example: "Africa/Lagos (GMT+1)" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  timezone?: string;

  @ApiPropertyOptional({ example: "English (United States)" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  preferredLanguage?: string;

  @ApiPropertyOptional({ description: "Uploaded avatar storage key or URL" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatarKey?: string;

  @ApiPropertyOptional({ description: "Uploaded cover image URL or key" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  coverImageUrl?: string;
}

export class UpdateAdminContactDto {
  @ApiPropertyOptional({ example: "admin@web3broadcast.io" })
  @IsOptional()
  @IsEmail()
  primaryEmail?: string;

  @ApiPropertyOptional({ example: "backup@web3broadcast.io" })
  @IsOptional()
  @IsEmail()
  recoveryEmail?: string;

  @ApiPropertyOptional({ example: "+234 801 234 5678" })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;
}

export class UpdateAdminSocialsDto {
  @ApiPropertyOptional({ example: "@web3broadcast_admin" })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  twitter?: string;

  @ApiPropertyOptional({ example: "linkedin.com/in/w3b-admin" })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  linkedin?: string;

  @ApiPropertyOptional({ example: "@w3broadcast_sa" })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  telegram?: string;

  @ApiPropertyOptional({ example: "https://web3broadcast.io" })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  website?: string;
}

export class ChangeAdminPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;
}

export class CreateAdminApiKeyDto {
  @ApiProperty({ example: "Production API Key" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({
    enum: ApiKeyScope,
    default: ApiKeyScope.FULL_ACCESS,
  })
  @IsOptional()
  @IsEnum(ApiKeyScope)
  scope?: ApiKeyScope;
}

export class UpdateAdminDashboardPreferencesDto {
  @ApiPropertyOptional({ example: "DARK" })
  @IsOptional()
  @IsString()
  dashboardTheme?: string;

  @ApiPropertyOptional({ example: "DEFAULT" })
  @IsOptional()
  @IsString()
  fontSize?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  compactSidebar?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  reduceMotion?: boolean;

  @ApiPropertyOptional({ example: "OVERVIEW" })
  @IsOptional()
  @IsString()
  landingPage?: string;

  @ApiPropertyOptional({ example: "DD/MM/YYYY - 24 hour" })
  @IsOptional()
  @IsString()
  dateTimeFormat?: string;

  @ApiPropertyOptional({ example: "1,234.56 (English)" })
  @IsOptional()
  @IsString()
  numberFormat?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showLivePlatformStats?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoSaveFormChanges?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmDestructiveActions?: boolean;
}
