import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import { PaginationQueryDto } from "@common/dto";

export class ExpressInterestDto {
  @ApiPropertyOptional({
    description:
      "Specific role you're interested in. Omit for general collaboration.",
  })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  message?: string;
}

export class OwnerOutreachDto {
  @ApiProperty({ description: "UUID of the contributor being reached out to" })
  @IsUUID()
  contributorId: string;

  @ApiPropertyOptional({ description: "Role you're inviting them to fill" })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  message?: string;
}

export class ConnectionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ["all", "pending", "sent", "connected"],
    default: "all",
  })
  @IsOptional()
  @IsIn(["all", "pending", "sent", "connected"])
  filter?: "all" | "pending" | "sent" | "connected";

  @ApiPropertyOptional({ description: "Search by counterpart or project name" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["newest", "oldest", "alphabetical"],
    default: "newest",
  })
  @IsOptional()
  @IsIn(["newest", "oldest", "alphabetical"])
  sortBy?: "newest" | "oldest" | "alphabetical";
}

export class SendConnectionMessageDto {
  @ApiProperty({
    example:
      "Looking forward to working through the incentive model with you this sprint.",
  })
  @IsString()
  @MaxLength(4000)
  body: string;
}
