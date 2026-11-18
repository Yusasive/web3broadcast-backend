import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { EventKind } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export const ATTENDEE_FILTERS = [
  "confirmed",
  "checked_in",
  "pending",
  "waitlisted",
  "cancelled",
] as const;

export class AttendeesQueryDto {
  @ApiPropertyOptional({ description: "Limit to one event" })
  @IsOptional()
  @IsUUID()
  eventId?: string;

  @ApiPropertyOptional({
    description: "Search name, username, email or wallet",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ATTENDEE_FILTERS,
    description: "confirmed excludes people already checked in",
  })
  @IsOptional()
  @IsIn(ATTENDEE_FILTERS as unknown as string[])
  status?: string;

  @ApiPropertyOptional({ enum: EventKind })
  @IsOptional()
  @IsEnum(EventKind)
  type?: EventKind;

  @ApiPropertyOptional({
    example: "2026-04",
    description: "Header month and event filter",
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: "month must be YYYY-MM" })
  month?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 25;
}

export class BulkCheckInDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  registrationIds: string[];

  @ApiPropertyOptional({ description: "true to undo a check-in" })
  @IsOptional()
  @IsBoolean()
  undo?: boolean;
}

export class ScanCheckInDto {
  @ApiProperty()
  @IsUUID()
  eventId: string;

  @ApiProperty({ description: "Ticket code from the QR / ticket" })
  @IsString()
  @MaxLength(40)
  ticketCode: string;
}

export class SetRegistrationsStatusDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  registrationIds: string[];

  @ApiProperty({ enum: ["CONFIRMED", "PENDING", "WAITLISTED", "CANCELLED"] })
  @IsIn(["CONFIRMED", "PENDING", "WAITLISTED", "CANCELLED"])
  status: "CONFIRMED" | "PENDING" | "WAITLISTED" | "CANCELLED";
}

export class EmailAttendeesDto {
  @ApiPropertyOptional({ description: "Limit to one event" })
  @IsOptional()
  @IsUUID()
  eventId?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      "Specific registrations. Omit to email everyone matching eventId/status",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  registrationIds?: string[];

  @ApiPropertyOptional({ enum: ATTENDEE_FILTERS })
  @IsOptional()
  @IsIn(ATTENDEE_FILTERS as unknown as string[])
  status?: string;

  @ApiProperty({ maxLength: 150 })
  @IsString()
  @MaxLength(150)
  subject: string;

  @ApiProperty({ maxLength: 5000 })
  @IsString()
  @MaxLength(5000)
  message: string;
}

export class DirectMessageDto {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  message: string;
}

export class AttendeeNoteDto {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  body: string;
}

export class InviteAttendeesDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  userIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  usernames?: string[];

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}
