import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

export enum LoginHistoryRange {
  TODAY = "today",
  LAST_7D = "7d",
  LAST_30D = "30d",
  ALL = "all",
}

export enum LoginHistoryStatus {
  ALL = "ALL",
  ACTIVE = "ACTIVE",
  ENDED = "ENDED",
  FAILED = "FAILED",
  SUSPICIOUS = "SUSPICIOUS",
  FORCE_ENDED = "FORCE_ENDED",
}

export enum LoginHistorySort {
  NEWEST = "newest",
  OLDEST = "oldest",
  HIGHEST_RISK = "highest_risk",
  LONGEST_DURATION = "longest_duration",
}

export enum IpBlockScope {
  EXACT_IP = "EXACT_IP",
  SUBNET_24 = "SUBNET_24",
}

export enum IpBlockDuration {
  HOURS_24 = "24H",
  DAYS_7 = "7D",
  DAYS_30 = "30D",
  PERMANENT = "PERMANENT",
}

export class AdminLoginHistoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description:
      "Search by IP address, location, device, browser, admin name/email, or session code",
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
    enum: LoginHistoryRange,
    default: LoginHistoryRange.LAST_7D,
  })
  @IsOptional()
  @IsEnum(LoginHistoryRange)
  range?: LoginHistoryRange;

  @ApiPropertyOptional({
    enum: LoginHistoryStatus,
    default: LoginHistoryStatus.ALL,
  })
  @IsOptional()
  @IsEnum(LoginHistoryStatus)
  status?: LoginHistoryStatus;

  @ApiPropertyOptional({
    enum: LoginHistorySort,
    default: LoginHistorySort.NEWEST,
  })
  @IsOptional()
  @IsEnum(LoginHistorySort)
  sortBy?: LoginHistorySort;
}

export class TerminateSessionDto {
  @ApiProperty({
    example: "Unauthorized location",
    description: "Reason for terminating this session",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reason!: string;

  @ApiPropertyOptional({
    description: "Internal context note for the audit log",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNote?: string;
}

export class RevokeAllSessionsDto {
  @ApiProperty({
    example: "Security breach suspected",
    description: "Emergency reason for revoking all active admin sessions",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason!: string;

  @ApiProperty({
    example: "REVOKE ALL",
    description: "Must be exactly 'REVOKE ALL' to confirm",
  })
  @IsString()
  @IsNotEmpty()
  confirmationText!: string;
}

export class FlagSessionDto {
  @ApiProperty({
    example: "Suspicious location",
    description: "Reason for flagging this session for security review",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reason!: string;

  @ApiPropertyOptional({
    description: "Additional description of what made this session suspicious",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class BlockIpDto {
  @ApiPropertyOptional({
    example: "41.184.21.10",
    description:
      "IP address to block (optional when calling the session-scoped route, which defaults to the session IP)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  ipAddress?: string;

  @ApiProperty({
    enum: IpBlockScope,
    default: IpBlockScope.EXACT_IP,
  })
  @IsEnum(IpBlockScope)
  scope!: IpBlockScope;

  @ApiProperty({
    enum: IpBlockDuration,
    default: IpBlockDuration.HOURS_24,
  })
  @IsEnum(IpBlockDuration)
  duration!: IpBlockDuration;

  @ApiProperty({
    description: "Reason for blocking this IP address",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reason!: string;
}

export class ResetAdmin2faDto {
  @ApiProperty({
    example: "Admin lost access to authenticator device",
    description: "Reason for resetting the admin's 2FA authenticator",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason!: string;

  @ApiPropertyOptional({
    default: true,
    description:
      "Whether the admin must complete government ID re-verification before re-enabling 2FA",
  })
  @IsOptional()
  @IsBoolean()
  requireGovIdReverification?: boolean;
}
