import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEmail,
  IsNotEmpty,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
  MaxLength,
  IsUrl,
  IsArray,
  ValidateIf,
} from "class-validator";
import { Role } from "@prisma/client";

/** Roles anyone may pick when signing up. */
export const SELF_REGISTER_ROLES: Role[] = [
  Role.INDIVIDUAL,
  Role.PUBLISHER,
  Role.PROJECT_OWNER,
];

export class RegisterDto {
  @ApiProperty({ example: "John", description: "First name of the user" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ example: "Doe", description: "Last name of the user" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ example: "user@example.com", description: "Email address" })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({
    example: "StrongP@ssw0rd",
    minLength: 8,
    description: "Password (min 8 characters)",
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiProperty({ example: "Nigeria", description: "Country of residence" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  country: string;

  @ApiProperty({
    enum: ["INDIVIDUAL", "PUBLISHER", "PROJECT_OWNER"],
    default: "INDIVIDUAL",
    description: "User role type",
  })
  // Only self-service roles: ADMIN is never self-assigned and RESEARCHER needs an invite.
  @IsIn(SELF_REGISTER_ROLES, {
    message: `role must be one of: ${SELF_REGISTER_ROLES.join(", ")}`,
  })
  @IsNotEmpty()
  role: Role;

  // Publisher-specific fields
  @ApiPropertyOptional({
    description: "Required for PUBLISHER — Array of previous work URLs",
    example: [
      "https://medium.com/@user/article1",
      "https://blog.example.com/post",
    ],
    type: [String],
  })
  @ValidateIf((o) => o.role === Role.PUBLISHER)
  @IsArray()
  @IsUrl({}, { each: true })
  @IsNotEmpty()
  previousWorkLinks?: string[];

  // Project Owner-specific fields
  @ApiPropertyOptional({
    description: "Required for PROJECT_OWNER — Position/title in the project",
    example: "CEO",
  })
  @ValidateIf((o) => o.role === Role.PROJECT_OWNER)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  position?: string;

  @ApiPropertyOptional({
    description: "Required for PROJECT_OWNER — Name of the project",
    example: "Web3Broadcast",
  })
  @ValidateIf((o) => o.role === Role.PROJECT_OWNER)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  projectName?: string;

  @ApiPropertyOptional({
    description: "Required for PROJECT_OWNER — Project website URL",
    example: "https://web3broadcast.com",
  })
  @ValidateIf((o) => o.role === Role.PROJECT_OWNER)
  @IsUrl()
  @IsNotEmpty()
  projectWebsite?: string;

  @ApiPropertyOptional({
    description: "Required for PROJECT_OWNER — Project contact email",
    example: "contact@web3broadcast.com",
  })
  @ValidateIf((o) => o.role === Role.PROJECT_OWNER)
  @IsEmail()
  @IsNotEmpty()
  projectEmail?: string;

  @ApiPropertyOptional({
    description: "Optional for PROJECT_OWNER — Project logo (S3 key or URL)",
    example: "logos/project-logo.png",
  })
  @IsString()
  @IsOptional()
  projectLogo?: string;
}

export class RegisterResearcherDto {
  @ApiProperty({
    example: "Dr. Jane Smith",
    description: "Full name of the researcher",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName: string;

  @ApiProperty({
    example: "researcher@university.edu",
    description: "Email address",
  })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({
    example: "StrongP@ssw0rd",
    minLength: 8,
    description: "Password (min 8 characters)",
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiProperty({
    example: "MIT",
    description: "Academic or research institution affiliation",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  affiliation: string;

  @ApiProperty({
    example: "United States",
    description: "Country of residence",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  country: string;

  @ApiProperty({
    example:
      "Blockchain researcher specializing in consensus mechanisms and scalability solutions.",
    description: "Professional biography",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  bio: string;

  @ApiProperty({
    example:
      '[{"degree": "PhD in Computer Science", "institution": "MIT", "year": 2020}]',
    description: "Educational background (JSON array)",
    type: "string",
  })
  @IsString()
  @IsNotEmpty()
  education: string;

  @ApiPropertyOptional({
    example: "0000-0002-1825-0097",
    description: "ORCID identifier (optional)",
  })
  @IsString()
  @IsOptional()
  @MaxLength(50)
  orcid?: string;

  @ApiProperty({
    example: "a1b2c3d4e5f6...",
    description: "Invite token sent by admin via email",
  })
  @IsString()
  @IsNotEmpty()
  inviteToken: string;
}

export class LoginDto {
  @ApiProperty({ example: "user@example.com" })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: "StrongP@ssw0rd" })
  @IsString()
  @IsNotEmpty()
  password: string;

  @ApiPropertyOptional({ description: "TOTP code for admin MFA" })
  @IsString()
  @IsOptional()
  totpCode?: string;
}

export class RefreshTokenDto {
  @ApiProperty({ description: "Refresh token (or sent via httpOnly cookie)" })
  @IsString()
  @IsOptional()
  refreshToken?: string;
}

export class VerifyEmailDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token: string;
}

export class ResendVerificationDto {
  @ApiProperty({ example: "user@example.com" })
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: "user@example.com" })
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
}

export class SetupMfaDto {
  @ApiProperty({ description: "TOTP code to verify setup" })
  @IsString()
  @IsNotEmpty()
  totpCode: string;
}

export class AuthUserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({
    enum: ["INDIVIDUAL", "PUBLISHER", "PROJECT_OWNER", "RESEARCHER", "ADMIN"],
  })
  role: string;

  @ApiProperty()
  isEmailVerified: boolean;
}

export class AuthResponseDto {
  @ApiProperty({ description: "JWT access token" })
  accessToken: string;

  @ApiProperty({ type: AuthUserDto })
  user: AuthUserDto;
}

export class RegisterResponseDto {
  @ApiProperty({
    example: "Registration successful. Please verify your email.",
  })
  message: string;

  @ApiProperty({ type: AuthUserDto })
  user: AuthUserDto;
}

export class MessageResponseDto {
  @ApiProperty()
  message: string;
}

export class MfaSetupResponseDto {
  @ApiProperty({ description: "OTP auth URI for QR code generation" })
  otpAuthUrl: string;

  @ApiProperty({ description: "Base32 secret for manual entry" })
  secret: string;
}

export class MfaVerifyResponseDto {
  @ApiProperty({ example: "MFA enabled successfully" })
  message: string;
}

export class MfaTokenDto {
  @ApiProperty({ description: "mfaToken from the login response" })
  @IsString()
  @MaxLength(100)
  mfaToken: string;
}

export class MfaChallengeDto extends MfaTokenDto {
  @ApiProperty({ enum: ["AUTHENTICATOR", "EMAIL", "HARDWARE_KEY"] })
  @IsIn(["AUTHENTICATOR", "EMAIL", "HARDWARE_KEY"])
  method: "AUTHENTICATOR" | "EMAIL" | "HARDWARE_KEY";

  @ApiPropertyOptional({ description: "6-digit code (AUTHENTICATOR or EMAIL)" })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  code?: string;

  @ApiPropertyOptional({
    description:
      "WebAuthn assertion from navigator.credentials.get (HARDWARE_KEY)",
  })
  @IsOptional()
  response?: any;
}
