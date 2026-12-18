import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export const ADMIN_ROLE_TEMPLATES = [
  "SUPER_ADMIN",
  "CONTENT_MANAGER",
  "MODERATOR",
  "SUPPORT_ADMIN",
  "ANALYTICS_VIEWER",
  "SYNC_MANAGER",
  "CUSTOM",
] as const;
export type AdminRoleTemplate = (typeof ADMIN_ROLE_TEMPLATES)[number];

export const ADMIN_TEAM_STATUS_FILTERS = [
  "ALL",
  "ACTIVE",
  "PENDING",
  "SUSPENDED",
] as const;
export type AdminTeamStatusFilter = (typeof ADMIN_TEAM_STATUS_FILTERS)[number];

export const ADMIN_TEAM_ROLE_TABS = [
  "ALL",
  "SUPER_ADMIN",
  "CONTENT",
  "MODERATION",
  "SUPPORT",
  "ANALYTICS",
  "SYNC",
] as const;
export type AdminTeamRoleTab = (typeof ADMIN_TEAM_ROLE_TABS)[number];

export class AdminTeamQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ADMIN_TEAM_STATUS_FILTERS,
    default: "ALL",
  })
  @IsOptional()
  @IsIn(ADMIN_TEAM_STATUS_FILTERS)
  status?: AdminTeamStatusFilter = "ALL";

  @ApiPropertyOptional({
    enum: ADMIN_TEAM_ROLE_TABS,
    default: "ALL",
  })
  @IsOptional()
  @IsIn(ADMIN_TEAM_ROLE_TABS)
  roleTab?: AdminTeamRoleTab = "ALL";
}

export class InviteAdminDto {
  @ApiProperty({ example: "newadmin@web3broadcast.io" })
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: ADMIN_ROLE_TEMPLATES, default: "CONTENT_MANAGER" })
  @IsIn(ADMIN_ROLE_TEMPLATES)
  roleTemplate!: AdminRoleTemplate;

  @ApiPropertyOptional({
    type: [String],
    description:
      "Optional custom permissions list. Omit to use the selected roleTemplate preset.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsString({ each: true })
  permissions?: string[];
}

export class UpdateAdminPermissionsDto {
  @ApiProperty({
    type: [String],
    example: ["content.view_all", "content.approve_publish", "content.reject"],
  })
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsString({ each: true })
  permissions!: string[];
}

export class ChangeAdminRoleDto {
  @ApiProperty({ enum: ADMIN_ROLE_TEMPLATES })
  @IsIn(ADMIN_ROLE_TEMPLATES)
  roleTemplate!: AdminRoleTemplate;

  @ApiPropertyOptional({
    default: false,
    description:
      "When true, overwrites current permissions with the new role preset; when false, preserves existing custom permissions.",
  })
  @IsOptional()
  @IsBoolean()
  replacePermissions?: boolean = false;
}

export class SuspendAdminDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 300,
    example: "Policy Violation",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  reason!: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNote?: string;
}
