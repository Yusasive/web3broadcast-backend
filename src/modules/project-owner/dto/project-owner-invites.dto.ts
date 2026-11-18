import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDate,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";

export class EmailInvitesDto {
  @ApiProperty({
    type: [String],
    description: "Recipient email addresses (max 100)",
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsEmail({}, { each: true })
  emails: string[];

  @ApiProperty({ maxLength: 150 })
  @IsString()
  @MaxLength(150)
  subject: string;

  @ApiProperty({ maxLength: 5000 })
  @IsString()
  @MaxLength(5000)
  message: string;

  @ApiPropertyOptional({
    description: "Each recipient gets a unique, tracked link",
  })
  @IsOptional()
  @IsBoolean()
  includePersonalLink?: boolean;

  @ApiPropertyOptional({
    description: "Adds an add-to-calendar (.ics) link to the email",
  })
  @IsOptional()
  @IsBoolean()
  attachCalendar?: boolean;

  @ApiPropertyOptional({ description: "Send a copy of the email to yourself" })
  @IsOptional()
  @IsBoolean()
  copyMe?: boolean;

  @ApiPropertyOptional({
    description: "Remind invitees who haven't registered 24h before the event",
  })
  @IsOptional()
  @IsBoolean()
  sendReminder?: boolean;
}

export class UpdateInviteLinkDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ nullable: true, description: "null = never expires" })
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @Type(() => Date)
  @IsDate()
  @IsOptional()
  expiresAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, description: "null = unlimited" })
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  @IsOptional()
  maxUses?: number | null;
}

export class InviteDirectoryQueryDto {
  @ApiPropertyOptional({ description: "Search name, handle or skills" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: [
      "all",
      "ambassadors",
      "developers",
      "analysts",
      "community",
      "influencers",
    ],
  })
  @IsOptional()
  @IsIn([
    "all",
    "ambassadors",
    "developers",
    "analysts",
    "community",
    "influencers",
  ])
  filter?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}

export class InviteLinkQrQueryDto {
  @ApiPropertyOptional({
    description: "Ticket tier ID for a per-tier QR. Omit for the public link",
  })
  @IsOptional()
  @IsUUID()
  tier?: string;

  @ApiPropertyOptional({ default: 512, minimum: 128, maximum: 1024 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(128)
  @Max(1024)
  size?: number = 512;
}
