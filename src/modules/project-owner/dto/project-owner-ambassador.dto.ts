import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from "class-validator";

class PageDto {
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
  @Max(100)
  limit?: number = 12;
}

export class MyProgramsQueryDto extends PageDto {
  @ApiPropertyOptional({ description: "Search name, type or category" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["all", "open", "upcoming", "closed", "draft"],
  })
  @IsOptional()
  @IsIn(["all", "open", "upcoming", "closed", "draft"])
  status?: string;

  @ApiPropertyOptional({
    enum: ["newest", "oldest", "applicants", "ending_soon"],
    default: "newest",
  })
  @IsOptional()
  @IsIn(["newest", "oldest", "applicants", "ending_soon"])
  sort?: string;
}

export class ProgramPeopleQueryDto extends PageDto {
  @ApiPropertyOptional({ description: "Search by name" })
  @IsOptional()
  @IsString()
  search?: string;
}

export class LeaderboardQueryDto extends PageDto {
  @ApiPropertyOptional({ enum: ["month", "all"], default: "month" })
  @IsOptional()
  @IsIn(["month", "all"])
  period?: "month" | "all";

  @ApiPropertyOptional({ description: "Limit to one program" })
  @IsOptional()
  @IsUUID()
  programId?: string;
}

export class AwardPointsDto {
  @ApiProperty({ description: "Points to add (negative to deduct)" })
  @Type(() => Number)
  @IsInt()
  @Min(-10000)
  @Max(10000)
  @NotEquals(0)
  points: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class MessageAmbassadorsDto {
  @ApiPropertyOptional({
    type: [String],
    description: "Application IDs to message. Omit to message all applicants.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  applicationIds?: string[];

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  message: string;
}

export class ScoreApplicationDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  communityReach: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  contentQuality: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  motivationFit: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  technicalKnowledge: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  regionalCoverage: number;
}
