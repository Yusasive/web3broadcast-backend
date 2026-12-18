import { ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export enum AdminNotificationTab {
  ALL = "ALL",
  UNREAD = "UNREAD",
  CRITICAL = "CRITICAL",
  SECURITY = "SECURITY",
  USERS = "USERS",
  CONTENT = "CONTENT",
  SYSTEM = "SYSTEM",
  ARCHIVED = "ARCHIVED",
}

export enum AdminNotificationSeverity {
  ALL = "ALL",
  CRITICAL = "CRITICAL",
  WARNING = "WARNING",
  SUCCESS = "SUCCESS",
  ADMIN = "ADMIN",
  INFO = "INFO",
}

export enum AdminNotificationSortBy {
  NEWEST = "newest",
  OLDEST = "oldest",
  CRITICAL_FIRST = "critical_first",
}

export class AdminNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description:
      "Search across title, body, source/category, or notification code",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: AdminNotificationTab,
    default: AdminNotificationTab.ALL,
  })
  @IsOptional()
  @IsEnum(AdminNotificationTab)
  tab?: AdminNotificationTab;

  @ApiPropertyOptional({
    enum: AdminNotificationSeverity,
    default: AdminNotificationSeverity.ALL,
  })
  @IsOptional()
  @IsEnum(AdminNotificationSeverity)
  severity?: AdminNotificationSeverity;

  @ApiPropertyOptional({
    enum: AdminNotificationSortBy,
    default: AdminNotificationSortBy.NEWEST,
  })
  @IsOptional()
  @IsEnum(AdminNotificationSortBy)
  sortBy?: AdminNotificationSortBy;
}

export class ToggleNotificationReadDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isRead?: boolean;
}

export class ToggleNotificationArchiveDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class EscalateNotificationDto {
  @ApiPropertyOptional({
    description: "Optional note sent to the Security Team / Super Admins",
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class BulkNotificationIdsDto {
  @ApiPropertyOptional({
    type: [String],
    description: "Optional subset of notification UUIDs; omit to apply to all",
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ids?: string[];
}

export class UpdateAdminNotificationPreferencesDto {
  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  criticalAlerts?: Record<string, unknown>;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  userActivity?: Record<string, unknown>;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  contentNotifications?: Record<string, unknown>;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  systemPerformance?: Record<string, unknown>;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  quietHours?: Record<string, unknown>;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  deliveryPreferences?: Record<string, unknown>;
}
