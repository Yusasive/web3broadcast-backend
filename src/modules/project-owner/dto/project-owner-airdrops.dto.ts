import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class MyAirdropsQueryDto {
  @ApiPropertyOptional({
    description: "Search title, category, token or network",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["all", "live", "upcoming", "ended", "draft", "paused"],
  })
  @IsOptional()
  @IsIn(["all", "live", "upcoming", "ended", "draft", "paused"])
  status?: string;

  @ApiPropertyOptional({
    enum: ["newest", "oldest", "participants", "ending_soon"],
    default: "newest",
  })
  @IsOptional()
  @IsIn(["newest", "oldest", "participants", "ending_soon"])
  sort?: string;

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

export class AirdropParticipantsQueryDto {
  @ApiPropertyOptional({ description: "Search name, username or wallet" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["PENDING", "ELIGIBLE", "UNDER_REVIEW", "CLAIMED", "DISQUALIFIED"],
  })
  @IsOptional()
  @IsIn(["PENDING", "ELIGIBLE", "UNDER_REVIEW", "CLAIMED", "DISQUALIFIED"])
  status?: "PENDING" | "ELIGIBLE" | "UNDER_REVIEW" | "CLAIMED" | "DISQUALIFIED";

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
  @Max(100)
  limit?: number = 20;
}

export class ExtendAirdropDto {
  @ApiProperty({
    description: "New end date/time (must be later than the current one)",
  })
  @Type(() => Date)
  @IsDate()
  endDate: Date;
}

export class AirdropReminderDto {
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MaxLength(500)
  message: string;
}
