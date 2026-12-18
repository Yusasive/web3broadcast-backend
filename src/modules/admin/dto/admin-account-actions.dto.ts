import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Role } from "@prisma/client";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export const ACCOUNT_ACTION_TABS = [
  "FROZEN",
  "HIDDEN",
  "DELETED",
  "FLAGGED",
] as const;
export type AccountActionTab = (typeof ACCOUNT_ACTION_TABS)[number];

export const ACCOUNT_ACTION_SORTS = ["newest", "oldest", "name_asc"] as const;
export type AccountActionSort = (typeof ACCOUNT_ACTION_SORTS)[number];

export const BULK_ACCOUNT_ACTIONS = [
  "FREEZE",
  "UNFREEZE",
  "HIDE",
  "UNHIDE",
  "DELETE",
  "RESTORE",
] as const;
export type BulkAccountActionType = (typeof BULK_ACCOUNT_ACTIONS)[number];

export class AdminAccountActionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ACCOUNT_ACTION_TABS,
    default: "FROZEN",
    description: "Sub-tab to list: FROZEN, HIDDEN, DELETED, or FLAGGED",
  })
  @IsOptional()
  @IsIn(ACCOUNT_ACTION_TABS)
  tab?: AccountActionTab = "FROZEN";

  @ApiPropertyOptional({
    enum: Role,
    description: "Optional role filter",
  })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({
    enum: ACCOUNT_ACTION_SORTS,
    default: "newest",
    description: "Sort order: newest, oldest, or name_asc",
  })
  @IsOptional()
  @IsIn(ACCOUNT_ACTION_SORTS)
  sort?: AccountActionSort = "newest";
}

export const ACCOUNT_ACTION_LOG_TYPES = [
  "ALL",
  "FREEZE",
  "UNFREEZE",
  "HIDE",
  "UNHIDE",
  "DELETE",
  "RESTORE",
  "FLAG",
] as const;
export type AccountActionLogType = (typeof ACCOUNT_ACTION_LOG_TYPES)[number];

export class AdminAccountActionHistoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ACCOUNT_ACTION_LOG_TYPES,
    default: "ALL",
    description:
      "Filter by action category: ALL, FREEZE, UNFREEZE, HIDE, UNHIDE, DELETE, RESTORE, FLAG",
  })
  @IsOptional()
  @IsIn(ACCOUNT_ACTION_LOG_TYPES)
  actionType?: AccountActionLogType = "ALL";

  @ApiPropertyOptional({
    example: "2026-04-01",
    description: "Inclusive start date (ISO 8601 date or timestamp)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  from?: string;

  @ApiPropertyOptional({
    example: "2026-04-24",
    description: "Inclusive end date (ISO 8601 date or timestamp)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  to?: string;
}

export class AccountActionReasonDto {
  @ApiPropertyOptional({
    maxLength: 500,
    example: "Suspicious login activity from multiple locations",
    description: "Optional reason recorded in the Audit Trail",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class BulkAccountActionDto {
  @ApiProperty({
    enum: BULK_ACCOUNT_ACTIONS,
    description: "Action to apply across selected or all accounts in a tab",
  })
  @IsIn(BULK_ACCOUNT_ACTIONS)
  action!: BulkAccountActionType;

  @ApiPropertyOptional({
    type: [String],
    description:
      "Selected user UUIDs (1–200). Omit when applyToAllInTab is true.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  userIds?: string[];

  @ApiPropertyOptional({
    default: false,
    description:
      "When true, applies the action to all accounts currently in the specified tab (e.g. Unfreeze All, Unhide All, Restore All, Delete All).",
  })
  @IsOptional()
  @IsBoolean()
  applyToAllInTab?: boolean;

  @ApiPropertyOptional({
    enum: ACCOUNT_ACTION_TABS,
    description: "Target tab when applyToAllInTab is true",
  })
  @IsOptional()
  @IsIn(ACCOUNT_ACTION_TABS)
  tab?: AccountActionTab;

  @ApiPropertyOptional({
    maxLength: 500,
    description: "Optional reason recorded in the Audit Trail",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
