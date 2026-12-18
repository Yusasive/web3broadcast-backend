import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Role } from "@prisma/client";
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export const BADGE_REQUEST_SORTS = ["newest", "oldest", "urgent"] as const;
export type BadgeRequestSort = (typeof BADGE_REQUEST_SORTS)[number];

export const VERIFIED_ACCOUNT_SORTS = ["newest", "oldest", "name_asc"] as const;
export type VerifiedAccountSort = (typeof VERIFIED_ACCOUNT_SORTS)[number];

export class AdminBadgeRequestsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: Role,
    description: "Filter pending verification requests by user role",
  })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({
    enum: BADGE_REQUEST_SORTS,
    default: "newest",
    description: "Sort order: newest, oldest, or urgent",
  })
  @IsOptional()
  @IsIn(BADGE_REQUEST_SORTS)
  sort?: BadgeRequestSort = "newest";
}

export class AdminVerifiedAccountsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: Role,
    description: "Filter verified accounts by role",
  })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({
    enum: VERIFIED_ACCOUNT_SORTS,
    default: "newest",
    description: "Sort order: newest, oldest, or name_asc",
  })
  @IsOptional()
  @IsIn(VERIFIED_ACCOUNT_SORTS)
  sort?: VerifiedAccountSort = "newest";
}

export class AdminRevokedBadgesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: VERIFIED_ACCOUNT_SORTS,
    default: "newest",
    description: "Sort order: newest, oldest, or name_asc",
  })
  @IsOptional()
  @IsIn(VERIFIED_ACCOUNT_SORTS)
  sort?: VerifiedAccountSort = "newest";
}

export class ManualBadgeGrantDto {
  @ApiProperty({
    example: "kwame@example.com",
    description:
      "Target user's email address, @username, or UUID to manually grant a verified badge",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  identifier!: string;

  @ApiPropertyOptional({
    maxLength: 80,
    description:
      "Optional badge label (defaults to role-based label such as 'Verified Publisher')",
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  badgeType?: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description: "Optional internal audit note for the manual grant",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class RevokeBadgeDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    example: "Policy Violation — spam posting",
    description: "Reason for revoking the verified badge",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}
