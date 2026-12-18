import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export enum AuditDateRange {
  TODAY = "today",
  LAST_24H = "24h",
  LAST_7D = "7d",
  LAST_30D = "30d",
  LAST_90D = "90d",
  ALL = "all",
}

export enum AuditCategory {
  ALL = "ALL",
  USERS = "USERS",
  CONTENT = "CONTENT",
  PERMISSIONS = "PERMISSIONS",
  SECURITY = "SECURITY",
  MESSAGING = "MESSAGING",
  SYSTEM = "SYSTEM",
}

export enum AuditSeverity {
  ALL = "ALL",
  CRITICAL = "CRITICAL",
  HIGH = "HIGH",
  WARNING = "WARNING",
  SUCCESS = "SUCCESS",
  ADMIN = "ADMIN",
  NORMAL = "NORMAL",
  INFO = "INFO",
}

export enum AuditExportFormat {
  CSV = "CSV",
  JSON = "JSON",
}

export enum FlagSeverityAssessment {
  LOW = "LOW",
  MEDIUM = "MEDIUM",
  HIGH = "HIGH",
  CRITICAL = "CRITICAL",
}

export enum FormalReviewScope {
  TODAY = "TODAY",
  LAST_7D = "LAST_7D",
  CRITICAL_ONLY = "CRITICAL_ONLY",
  ALL = "ALL",
}

export enum FormalReviewSlaPriority {
  URGENT_4H = "URGENT_4H",
  HIGH_24H = "HIGH_24H",
  NORMAL_48H = "NORMAL_48H",
}

export class AdminAuditQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description:
      "Search across action, event code, admin name/email, target, or details",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by admin UUID (or 'all' for all admins)",
  })
  @IsOptional()
  @IsString()
  adminId?: string;

  @ApiPropertyOptional({
    enum: AuditDateRange,
    default: AuditDateRange.TODAY,
    description: "Date range filter",
  })
  @IsOptional()
  @IsEnum(AuditDateRange)
  range?: AuditDateRange;

  @ApiPropertyOptional({
    enum: AuditCategory,
    default: AuditCategory.ALL,
    description: "Category tab filter",
  })
  @IsOptional()
  @IsEnum(AuditCategory)
  category?: AuditCategory;

  @ApiPropertyOptional({
    enum: AuditSeverity,
    default: AuditSeverity.ALL,
    description: "Severity filter",
  })
  @IsOptional()
  @IsEnum(AuditSeverity)
  severity?: AuditSeverity;

  @ApiPropertyOptional({
    description: "Only show flagged events when 'true'",
  })
  @IsOptional()
  @IsString()
  flaggedOnly?: string;
}

export class ExportAuditLogDto {
  @ApiPropertyOptional({
    enum: AuditExportFormat,
    default: AuditExportFormat.CSV,
  })
  @IsOptional()
  @IsEnum(AuditExportFormat)
  format?: AuditExportFormat;

  @ApiPropertyOptional({
    enum: AuditDateRange,
    default: AuditDateRange.TODAY,
  })
  @IsOptional()
  @IsEnum(AuditDateRange)
  range?: AuditDateRange;

  @ApiPropertyOptional({ description: "Optional admin UUID filter" })
  @IsOptional()
  @IsString()
  adminId?: string;

  @ApiPropertyOptional({ enum: AuditCategory })
  @IsOptional()
  @IsEnum(AuditCategory)
  category?: AuditCategory;

  @ApiPropertyOptional({ enum: AuditSeverity })
  @IsOptional()
  @IsEnum(AuditSeverity)
  severity?: AuditSeverity;

  @ApiPropertyOptional({ description: "Optional search query" })
  @IsOptional()
  @IsString()
  search?: string;
}

export class FlagAuditEventDto {
  @ApiPropertyOptional({
    example: "Suspicious admin behaviour",
    description: "Reason for flagging the audit event",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @ApiPropertyOptional({
    enum: FlagSeverityAssessment,
    default: FlagSeverityAssessment.MEDIUM,
    description: "Severity or priority assessment for security review",
  })
  @IsOptional()
  @IsEnum(FlagSeverityAssessment)
  severity?: FlagSeverityAssessment;

  @ApiPropertyOptional({
    enum: FlagSeverityAssessment,
    description: "Alias for severity (Priority Level in Analytics Audit Logs)",
  })
  @IsOptional()
  @IsEnum(FlagSeverityAssessment)
  priority?: FlagSeverityAssessment;

  @ApiPropertyOptional({
    description: "Additional notes for the security reviewer",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    description: "Alias for notes (Review Note in Analytics Audit Logs)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reviewNote?: string;

  @ApiPropertyOptional({
    example: "ALL_SUPER_ADMINS",
    description:
      "Notification target: 'NONE', 'ALL_SUPER_ADMINS', or a specific admin UUID",
  })
  @IsOptional()
  @IsString()
  notify?: string;
}

export class EscalateAuditEventDto {
  @ApiPropertyOptional({
    description:
      "Justification explaining why this event warrants Critical severity and immediate response",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  justification?: string;

  @ApiPropertyOptional({
    description:
      "Alias for justification (Escalating Reason in Analytics Audit Logs)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  notifySuperAdmins?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  createIncidentTicket?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  freezeAffectedAdmin?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  initiateIpInvestigation?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  alertPlatformOwner?: boolean;
}

export class FlagQueueFormalReviewDto {
  @ApiProperty({
    enum: FormalReviewScope,
    default: FormalReviewScope.TODAY,
    description: "Scope of audit events included in the formal review package",
  })
  @IsEnum(FormalReviewScope)
  scope!: FormalReviewScope;

  @ApiProperty({
    description:
      "Description of the specific concern requiring formal security/compliance review",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  concernDescription!: string;

  @ApiProperty({
    example: "SECURITY_TEAM_LEAD",
    description:
      "Assigned reviewer: 'SECURITY_TEAM_LEAD', 'PLATFORM_OWNER', or a specific admin UUID",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  reviewerId!: string;

  @ApiProperty({
    enum: FormalReviewSlaPriority,
    default: FormalReviewSlaPriority.NORMAL_48H,
    description: "SLA priority window for reviewer acknowledgement",
  })
  @IsEnum(FormalReviewSlaPriority)
  slaPriority!: FormalReviewSlaPriority;
}

export class UpdateAuditAlertRulesDto {
  @ApiPropertyOptional({
    description: "Alert after 3+ failed 2FA attempts in 10 minutes from one IP",
  })
  @IsOptional()
  @IsBoolean()
  multipleFailed2fa?: boolean;

  @ApiPropertyOptional({
    description: "Alert whenever any admin gains new section access",
  })
  @IsOptional()
  @IsBoolean()
  permissionEscalation?: boolean;

  @ApiPropertyOptional({
    description: "Alert when 10 or more items are deleted within 5 minutes",
  })
  @IsOptional()
  @IsBoolean()
  bulkContentDeletion?: boolean;

  @ApiPropertyOptional({
    description: "Require confirmation for large-scale broadcasts (10k+ users)",
  })
  @IsOptional()
  @IsBoolean()
  largePlatformBroadcast?: boolean;

  @ApiPropertyOptional({
    description: "Alert on admin authentication from an unrecognised country",
  })
  @IsOptional()
  @IsBoolean()
  firstLoginNewCountry?: boolean;

  @ApiPropertyOptional({
    description: "Alert whenever a permanent account deletion occurs",
  })
  @IsOptional()
  @IsBoolean()
  permanentUserDeletion?: boolean;

  @ApiPropertyOptional({
    description: "Alert on admin logins between 11 PM - 6 AM local time",
  })
  @IsOptional()
  @IsBoolean()
  accessOutsideWorkingHours?: boolean;

  @ApiPropertyOptional({
    description: "Alert on any change to Super Admin-level permissions",
  })
  @IsOptional()
  @IsBoolean()
  rootPermissionModified?: boolean;

  @ApiPropertyOptional({
    description:
      "Alert on 5+ brute-force login failures in 5 minutes from same IP",
  })
  @IsOptional()
  @IsBoolean()
  bruteForceLoginAttempts?: boolean;

  @ApiPropertyOptional({
    description: "Alert when an admin logs in from a new IP/location",
  })
  @IsOptional()
  @IsBoolean()
  adminLoginNewIp?: boolean;

  @ApiPropertyOptional({
    description: "Alert when more than 10 items are deleted in 60 seconds",
  })
  @IsOptional()
  @IsBoolean()
  massContentDeletion?: boolean;

  @ApiPropertyOptional({
    description: "Alert when any API client exceeds hourly rate limit",
  })
  @IsOptional()
  @IsBoolean()
  apiRateLimitExceeded?: boolean;

  @ApiPropertyOptional({
    description: "Alert when any external feed fails 3 consecutive syncs",
  })
  @IsOptional()
  @IsBoolean()
  feedSyncFailure?: boolean;

  @ApiPropertyOptional({
    description: "Alert when a new Super Admin or Moderator account is added",
  })
  @IsOptional()
  @IsBoolean()
  newAdminAccountCreated?: boolean;
}

export class UpdateLogRetentionDto {
  @ApiProperty({
    enum: [30, 60, 90, 365],
    example: 90,
    description: "Retention period in days (30, 60, 90, or 365)",
  })
  @IsInt()
  @IsIn([30, 60, 90, 365])
  retentionDays!: number;
}
