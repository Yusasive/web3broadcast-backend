import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Role } from "@prisma/client";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export const ADMIN_USER_STATUS_FILTERS = [
  "ACTIVE",
  "PENDING",
  "PENDING_VERIFICATION",
  "FROZEN",
  "HIDDEN",
  "DEACTIVATED",
  "FLAGGED",
] as const;
export type AdminUserStatusFilter = (typeof ADMIN_USER_STATUS_FILTERS)[number];

export const ADMIN_USER_SORT_OPTIONS = [
  "newest",
  "oldest",
  "name_asc",
  "most_active",
] as const;
export type AdminUserSortOption = (typeof ADMIN_USER_SORT_OPTIONS)[number];

export const ADMIN_BULK_ACTIONS = [
  "FREEZE",
  "HIDE",
  "MESSAGE",
  "DELETE",
] as const;
export type AdminBulkAction = (typeof ADMIN_BULK_ACTIONS)[number];

export class AdminUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: Role,
    description: "Filter users by role tab",
  })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({
    enum: ADMIN_USER_STATUS_FILTERS,
    description:
      "Filter by account status (ACTIVE, PENDING, FROZEN, HIDDEN, FLAGGED)",
  })
  @IsOptional()
  @IsIn(ADMIN_USER_STATUS_FILTERS)
  status?: AdminUserStatusFilter;

  @ApiPropertyOptional({
    enum: ADMIN_USER_SORT_OPTIONS,
    default: "newest",
    description: "Sort order for the user list",
  })
  @IsOptional()
  @IsIn(ADMIN_USER_SORT_OPTIONS)
  sort?: AdminUserSortOption = "newest";
}

export class AdminInviteUserDto {
  @ApiProperty({
    example: "alex@web3project.io",
    description: "Email address to send the onboarding invitation link to",
  })
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({
    enum: Role,
    description:
      "Optional target role. When set to RESEARCHER, uses the token-gated researcher invite flow.",
  })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;
}

export class AdminVerifyUserDto {
  @ApiProperty({
    description: "true to grant verified badge, false to revoke",
  })
  @IsBoolean()
  isVerified!: boolean;

  @ApiPropertyOptional({
    maxLength: 60,
    description: "Optional badge type label",
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  badgeType?: string;
}

export class AdminDirectMessageDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 4000,
    example: "Hi! Please update your project documentation.",
    description: "Internal message body sent to the user's inbox",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @ApiPropertyOptional({
    maxLength: 200,
    default: "Message from Web3Broadcast Admin",
    description: "Optional thread subject",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;
}

export class AdminBulkUserActionDto {
  @ApiProperty({
    type: [String],
    description: "UUIDs of the selected user accounts (1–200)",
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  userIds!: string[];

  @ApiProperty({
    enum: ADMIN_BULK_ACTIONS,
    description: "Bulk action to apply to all selected users",
  })
  @IsIn(ADMIN_BULK_ACTIONS)
  action!: AdminBulkAction;

  @ApiPropertyOptional({
    maxLength: 4000,
    description: "Message body (required when action is MESSAGE)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  message?: string;

  @ApiPropertyOptional({
    maxLength: 200,
    default: "Message from Web3Broadcast Admin",
    description: "Optional subject when action is MESSAGE",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;
}
