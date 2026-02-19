import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
    IsEmail,
    IsEnum,
    IsNotEmpty,
    IsOptional,
    IsString,
    MinLength,
    MaxLength,
    IsUrl,
} from 'class-validator';
import { Role } from '@prisma/client';

export class RegisterDto {
    @ApiProperty({ example: 'user@example.com' })
    @IsEmail()
    @IsNotEmpty()
    email: string;

    @ApiProperty({ example: 'StrongP@ssw0rd', minLength: 8 })
    @IsString()
    @MinLength(8)
    @MaxLength(128)
    password: string;

    @ApiProperty({ example: 'John' })
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    firstName: string;

    @ApiProperty({ example: 'Doe' })
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    lastName: string;

    @ApiPropertyOptional({
        enum: ['INDIVIDUAL', 'PUBLISHER', 'PROJECT_OWNER'],
        default: 'INDIVIDUAL',
    })
    @IsEnum(Role)
    @IsOptional()
    role?: Role = Role.INDIVIDUAL;

    @ApiPropertyOptional({
        description: 'Required for PROJECT_OWNER — must match email domain',
        example: 'https://myproject.com',
    })
    @IsUrl()
    @IsOptional()
    projectWebsite?: string;
}

export class RegisterResearcherDto {
    @ApiProperty({ example: 'researcher@university.edu' })
    @IsEmail()
    @IsNotEmpty()
    email: string;

    @ApiProperty({ minLength: 8 })
    @IsString()
    @MinLength(8)
    @MaxLength(128)
    password: string;

    @ApiProperty()
    @IsString()
    @IsNotEmpty()
    fullName: string;

    @ApiProperty({ description: 'Invite token from admin' })
    @IsString()
    @IsNotEmpty()
    inviteToken: string;
}

export class LoginDto {
    @ApiProperty({ example: 'user@example.com' })
    @IsEmail()
    @IsNotEmpty()
    email: string;

    @ApiProperty({ example: 'StrongP@ssw0rd' })
    @IsString()
    @IsNotEmpty()
    password: string;

    @ApiPropertyOptional({ description: 'TOTP code for admin MFA' })
    @IsString()
    @IsOptional()
    totpCode?: string;
}

export class RefreshTokenDto {
    @ApiProperty({ description: 'Refresh token (or sent via httpOnly cookie)' })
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

export class ForgotPasswordDto {
    @ApiProperty({ example: 'user@example.com' })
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
    @ApiProperty({ description: 'TOTP code to verify setup' })
    @IsString()
    @IsNotEmpty()
    totpCode: string;
}
