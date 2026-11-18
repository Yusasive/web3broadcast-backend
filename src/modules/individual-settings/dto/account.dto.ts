import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  currentPassword: string;

  @ApiProperty({ minLength: 12, description: "At least 12 characters" })
  @IsString()
  @MinLength(12, { message: "Password must be at least 12 characters" })
  @MaxLength(128)
  newPassword: string;
}

export class DangerConfirmDto {
  @ApiProperty({
    description: 'The typed confirmation word, e.g. "DEACTIVATE" or "DELETE"',
  })
  @IsString()
  @MaxLength(20)
  confirm: string;

  @ApiProperty({ description: "Your account password (re-authentication)" })
  @IsString()
  @MaxLength(200)
  password: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class PreferredMethodDto {
  @ApiProperty({ enum: ["AUTHENTICATOR", "HARDWARE_KEY", "EMAIL"] })
  @IsIn(["AUTHENTICATOR", "HARDWARE_KEY", "EMAIL"])
  method!: string;
}

export class RegisterKeyDto {
  @ApiProperty({ description: "Result of navigator.credentials.create()" })
  @IsObject()
  response!: Record<string, unknown>;

  @ApiPropertyOptional({ example: "YubiKey 5C" })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @ApiProperty()
  @IsString()
  password!: string;
}

export class PasswordOnlyDto {
  @ApiProperty()
  @IsString()
  password!: string;
}

export class ChangeEmailDto {
  @ApiProperty()
  @IsEmail()
  newEmail!: string;

  @ApiProperty()
  @IsString()
  password!: string;
}

export class ConfirmEmailDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  token!: string;
}
