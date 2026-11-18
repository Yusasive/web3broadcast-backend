import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { EventKind } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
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

export class MyEventsQueryDto {
  @ApiPropertyOptional({ description: "Search name, tag or location" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["all", "live", "upcoming", "past", "draft", "cancelled"],
  })
  @IsOptional()
  @IsIn(["all", "live", "upcoming", "past", "draft", "cancelled"])
  status?: string;

  @ApiPropertyOptional({ enum: EventKind })
  @IsOptional()
  @IsEnum(EventKind)
  type?: EventKind;

  @ApiPropertyOptional({
    example: "2026-04",
    description:
      "Month for the header stats (default: current). Also filters the list when set",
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

  @ApiPropertyOptional({ default: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 12;
}

export class EventAttendeesQueryDto {
  @ApiPropertyOptional({ description: "Search name, username or wallet" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["CONFIRMED", "PENDING", "WAITLISTED", "CANCELLED"],
  })
  @IsOptional()
  @IsIn(["CONFIRMED", "PENDING", "WAITLISTED", "CANCELLED"])
  status?: "CONFIRMED" | "PENDING" | "WAITLISTED" | "CANCELLED";

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}

export class SetAttendeeStatusDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  registrationIds: string[];

  @ApiProperty({ enum: ["CONFIRMED", "CANCELLED"] })
  @IsIn(["CONFIRMED", "CANCELLED"])
  status: "CONFIRMED" | "CANCELLED";
}

export class EventNotesDto {
  @ApiProperty({ maxLength: 5000 })
  @IsString()
  @MaxLength(5000)
  notes: string;
}

export class EventAnnouncementDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MaxLength(1000)
  message: string;
}

export class CancelEventDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class MessageAttendeesDto {
  @ApiPropertyOptional({
    type: [String],
    description: "Registration IDs. Omit to message all confirmed attendees.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  registrationIds?: string[];

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  message: string;
}
