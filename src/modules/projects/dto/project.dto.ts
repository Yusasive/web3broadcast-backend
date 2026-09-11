import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsNumber,
  IsDate,
  IsUrl,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import { PaginationQueryDto } from "@common/dto";

export enum PostStatus {
  DRAFT = "DRAFT",
  PUBLISHED = "PUBLISHED",
  SCHEDULED = "SCHEDULED",
}

export class CreateProjectDto {
  @ApiProperty({ description: "Project Name" })
  @IsString()
  name: string;

  @ApiProperty({ description: "Project Description" })
  @IsString()
  description: string;

  @IsString()
  @IsOptional()
  logoKey?: string;

  @IsString()
  @IsOptional()
  bannerKey?: string;

  @IsString()
  @IsOptional()
  category?: string;

  @IsString()
  @IsOptional()
  blockchain?: string;

  @IsString()
  @IsOptional()
  tokenTicker?: string;

  @IsUrl()
  @IsOptional()
  websiteUrl?: string;

  @IsUrl()
  @IsOptional()
  whitepaperUrl?: string;

  @IsString()
  @IsOptional()
  whitepaperKey?: string;

  @IsUrl()
  @IsOptional()
  introVideoUrl?: string;

  @IsOptional()
  socialLinks?: any;

  @ApiPropertyOptional({ description: "Tagline" })
  @IsString()
  @IsOptional()
  tagline?: string;

  @ApiPropertyOptional({ description: "Launch Date" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  launchDate?: Date;

  @ApiPropertyOptional({ description: "Total Raised" })
  @IsNumber()
  @IsOptional()
  totalRaised?: number;

  @ApiPropertyOptional({ description: "Contact Address" })
  @IsString()
  @IsOptional()
  contactAddress?: string;

  @ApiPropertyOptional({ description: "Investors" })
  @IsString()
  @IsOptional()
  investors?: string;

  @ApiPropertyOptional({ description: "Funding Round" })
  @IsString()
  @IsOptional()
  fundingRound?: string;

  @ApiPropertyOptional({ description: "Funding Date" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  fundingDate?: Date;

  @ApiPropertyOptional({ description: "Funds Allocated" })
  @IsString()
  @IsOptional()
  fundsAllocated?: string;

  @ApiPropertyOptional({ description: "Announcement Link" })
  @IsUrl()
  @IsOptional()
  announcementLink?: string;

  @ApiPropertyOptional({ description: "Security audit firm (e.g. CertiK)" })
  @IsString()
  @IsOptional()
  auditFirm?: string;

  @ApiPropertyOptional({ description: "Date the security audit was completed" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  auditCompletedAt?: Date;

  @ApiPropertyOptional({
    description: "Audit status summary (e.g. 'All issues resolved')",
  })
  @IsString()
  @IsOptional()
  auditStatus?: string;

  @ApiPropertyOptional({ description: "Number of critical-severity findings" })
  @IsInt()
  @Min(0)
  @IsOptional()
  auditCriticalCount?: number;

  @ApiPropertyOptional({ description: "Number of high-severity findings" })
  @IsInt()
  @Min(0)
  @IsOptional()
  auditHighCount?: number;

  @ApiPropertyOptional({ description: "Number of medium-severity findings" })
  @IsInt()
  @Min(0)
  @IsOptional()
  auditMediumCount?: number;

  @ApiPropertyOptional({ description: "Number of low-severity findings" })
  @IsInt()
  @Min(0)
  @IsOptional()
  auditLowCount?: number;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @ApiPropertyOptional({ description: "Publish scheduling" })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;
}

export class UpdateProjectDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  logoKey?: string;

  @IsString()
  @IsOptional()
  bannerKey?: string;

  @IsString()
  @IsOptional()
  category?: string;

  @IsString()
  @IsOptional()
  blockchain?: string;

  @IsString()
  @IsOptional()
  tokenTicker?: string;

  @IsUrl()
  @IsOptional()
  websiteUrl?: string;

  @IsUrl()
  @IsOptional()
  whitepaperUrl?: string;

  @IsString()
  @IsOptional()
  whitepaperKey?: string;

  @IsUrl()
  @IsOptional()
  introVideoUrl?: string;

  @IsOptional()
  socialLinks?: any;

  @IsString()
  @IsOptional()
  tagline?: string;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  launchDate?: Date;

  @IsNumber()
  @IsOptional()
  totalRaised?: number;

  @IsString()
  @IsOptional()
  contactAddress?: string;

  @IsString()
  @IsOptional()
  investors?: string;

  @IsString()
  @IsOptional()
  fundingRound?: string;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  fundingDate?: Date;

  @IsString()
  @IsOptional()
  fundsAllocated?: string;

  @IsUrl()
  @IsOptional()
  announcementLink?: string;

  @IsString()
  @IsOptional()
  auditFirm?: string;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  auditCompletedAt?: Date;

  @IsString()
  @IsOptional()
  auditStatus?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  auditCriticalCount?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  auditHighCount?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  auditMediumCount?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  auditLowCount?: number;

  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;

  @IsDate()
  @Type(() => Date)
  @IsOptional()
  scheduledAt?: Date;
}

export class CreateProjectUpdateDto {
  @ApiProperty({ description: "Update title" })
  @IsString()
  title: string;

  @ApiProperty({ description: "Update content" })
  @IsString()
  content: string;
}

export class AddTeamMemberDto {
  @ApiProperty({
    description: "Email of the platform user to add as a team member",
  })
  @IsEmail()
  email: string;
}

export class AddInvestorDto {
  @ApiProperty({
    description: "Email of the platform user to add as an investor",
  })
  @IsEmail()
  email: string;
}

export class ProjectQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: "Filter by category" })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ description: "Filter by blockchain" })
  @IsString()
  @IsOptional()
  blockchain?: string;

  @ApiPropertyOptional({
    enum: PostStatus,
    description: "Filter by publish status. Defaults to PUBLISHED if omitted.",
  })
  @IsEnum(PostStatus)
  @IsOptional()
  status?: PostStatus;
}
