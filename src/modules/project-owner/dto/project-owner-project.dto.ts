import { ApiProperty, ApiPropertyOptional, PartialType } from "@nestjs/swagger";
import { ProjectStage, RoadmapStatus } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsBoolean,
  IsEmail,
  IsArray,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";

/** A domain / URL, or an @handle. Rejects anything else (e.g. javascript: URLs). */
export const LINK_PATTERN =
  /^(https?:\/\/)?[A-Za-z0-9.-]+\.[A-Za-z]{2,}([/?#][^\s]*)?$|^@?[A-Za-z0-9_.-]{1,60}$/;
const LINK_MESSAGE = "must be a URL, domain or @handle";

export class ProjectSocialLinksDto {
  @ApiPropertyOptional({ example: "nkl.finance" })
  @IsOptional()
  @Matches(LINK_PATTERN, { message: `website ${LINK_MESSAGE}` })
  website?: string;

  @ApiPropertyOptional({ example: "@novakrestlabs" })
  @IsOptional()
  @Matches(LINK_PATTERN, { message: `twitter ${LINK_MESSAGE}` })
  twitter?: string;

  @ApiPropertyOptional({ example: "discord.gg/nkl" })
  @IsOptional()
  @Matches(LINK_PATTERN, { message: `discord ${LINK_MESSAGE}` })
  discord?: string;

  @ApiPropertyOptional({ example: "github.com/novakrest" })
  @IsOptional()
  @Matches(LINK_PATTERN, { message: `github ${LINK_MESSAGE}` })
  github?: string;

  @ApiPropertyOptional({ example: "t.me/novakrestlabs" })
  @IsOptional()
  @Matches(LINK_PATTERN, { message: `telegram ${LINK_MESSAGE}` })
  telegram?: string;

  @IsOptional()
  @Matches(LINK_PATTERN, { message: `linkedin ${LINK_MESSAGE}` })
  linkedin?: string;

  @IsOptional()
  @Matches(LINK_PATTERN, { message: `medium ${LINK_MESSAGE}` })
  medium?: string;

  @IsOptional()
  @Matches(LINK_PATTERN, { message: `youtube ${LINK_MESSAGE}` })
  youtube?: string;
}

export const LICENSES = [
  "MIT",
  "Apache 2.0",
  "GPL-3.0",
  "BSL 1.1",
  "Proprietary",
] as const;
export const TEAM_SIZES = [
  "1 - 5",
  "6 - 20",
  "21 - 50",
  "51 - 100",
  "100+",
] as const;
export const TOKEN_STANDARDS = ["ERC-20", "SPL", "BEP-20", "ERC-721"] as const;

export class TokenDistributionItemDto {
  @ApiProperty({ example: "Community & Ecosystem" })
  @IsString()
  @MaxLength(60)
  label: string;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  percent: number;
}

export class UpsertProjectDto {
  // ── Basic info ──
  @ApiProperty({ description: "Project name (max 60)" })
  @IsString()
  @MaxLength(60)
  name: string;

  @ApiPropertyOptional({ example: "NKL" })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{1,12}$/, {
    message: "tokenTicker must be 1-12 letters/numbers",
  })
  tokenTicker?: string;

  @ApiPropertyOptional({ description: "Profile URL slug" })
  @IsOptional()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "slug must be lowercase letters, numbers and hyphens",
  })
  @MaxLength(80)
  slug?: string;

  @ApiPropertyOptional({ description: "Tagline (max 120)" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  tagline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1990)
  @Max(2100)
  foundedYear?: number;

  @ApiPropertyOptional({ enum: ProjectStage })
  @IsOptional()
  @IsEnum(ProjectStage)
  stage?: ProjectStage;

  @ApiPropertyOptional({ type: [String], example: ["Ethereum", "Solana"] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  networks?: string[];

  // ── Logo & cover ──
  @IsOptional() @IsString() logoKey?: string;

  @ApiPropertyOptional({ description: "Shown when no logo is uploaded" })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  logoEmoji?: string;

  @ApiPropertyOptional({
    enum: [
      "tech-blue",
      "web3-purple",
      "vibrant",
      "growth",
      "sunset",
      "premium-dark",
      "neon-web3",
      "gold-accent",
    ],
  })
  @IsOptional()
  @IsIn([
    "tech-blue",
    "web3-purple",
    "vibrant",
    "growth",
    "sunset",
    "premium-dark",
    "neon-web3",
    "gold-accent",
  ])
  logoTheme?: string;

  @IsOptional() @IsString() bannerKey?: string;

  // ── Category & tags ──
  @ApiPropertyOptional({ example: "DeFi" })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @ApiPropertyOptional({ type: [String], description: "Up to 3" })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  subCategories?: string[];

  @ApiPropertyOptional({ type: [String], description: "Up to 15" })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags?: string[];

  // ── About + key facts ──
  @ApiPropertyOptional({ description: "Card description (max 220)" })
  @IsOptional()
  @IsString()
  @MaxLength(220)
  shortDescription?: string;

  @ApiPropertyOptional({ description: "Full description (max 2000)" })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) tvl?: number;
  @IsOptional() @IsString() @MaxLength(30) protocolVersion?: string;
  @ApiPropertyOptional({ enum: LICENSES })
  @IsOptional()
  @IsIn(LICENSES as unknown as string[])
  license?: string;
  @IsOptional() @IsString() @MaxLength(80) hqRegion?: string;

  @ApiPropertyOptional({ enum: TEAM_SIZES })
  @IsOptional()
  @IsIn(TEAM_SIZES as unknown as string[])
  teamSize?: string;

  // ── Tokenomics ──
  @ApiPropertyOptional({ example: "Nova Krest Labs Token" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  tokenName?: string;

  @ApiPropertyOptional({ enum: TOKEN_STANDARDS })
  @IsOptional()
  @IsIn(TOKEN_STANDARDS as unknown as string[])
  tokenStandard?: string;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) tokenPrice?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) totalSupply?: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  circulatingSupply?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) marketCap?: number;

  @ApiPropertyOptional({
    type: [TokenDistributionItemDto],
    description: "Percentages must add up to 100",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => TokenDistributionItemDto)
  tokenDistribution?: TokenDistributionItemDto[];

  // ── Links, documents ──
  @ApiPropertyOptional({ type: ProjectSocialLinksDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProjectSocialLinksDto)
  socialLinks?: ProjectSocialLinksDto;

  @IsOptional() @IsString() whitepaperKey?: string;
  @IsOptional() @IsString() whitepaperUrl?: string;
  @IsOptional() @IsString() pitchDeckKey?: string;
  @IsOptional() @IsString() pitchDeckUrl?: string;
  @IsOptional() @IsString() introVideoUrl?: string;

  // ── Visibility & SEO ──
  @ApiPropertyOptional({ enum: ["PUBLIC", "UNLISTED", "PRIVATE"] })
  @IsOptional()
  @IsIn(["PUBLIC", "UNLISTED", "PRIVATE"])
  visibility?: "PUBLIC" | "UNLISTED" | "PRIVATE";

  @ApiPropertyOptional({
    description: "Master switch. Off = private (offline)",
  })
  @IsOptional()
  @IsBoolean()
  publicProfile?: boolean;

  @ApiPropertyOptional({
    description:
      "Appear in directory search. Off = unlisted (reachable by link)",
  })
  @IsOptional()
  @IsBoolean()
  showInSearch?: boolean;

  @IsOptional() @IsBoolean() showApplicantCounts?: boolean;
  @IsOptional() @IsBoolean() showTeam?: boolean;
  @IsOptional() @IsBoolean() showTokenomics?: boolean;
  @IsOptional() @IsBoolean() allowWatchlist?: boolean;

  @IsOptional() @IsString() @MaxLength(60) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(160) seoDescription?: string;
  @IsOptional() @IsString() ogImageKey?: string;

  @ApiPropertyOptional({ enum: ["DRAFT", "PUBLISHED"], default: "DRAFT" })
  @IsOptional()
  @IsIn(["DRAFT", "PUBLISHED"])
  status?: "DRAFT" | "PUBLISHED";
}

export class UpdateProjectProfileDto extends PartialType(UpsertProjectDto) {}

// ── List sections (PUT replaces the whole list) ──

export class PersonLinksDto {
  @IsOptional() @Matches(LINK_PATTERN) twitter?: string;
  @IsOptional() @Matches(LINK_PATTERN) linkedin?: string;
  @IsOptional() @Matches(LINK_PATTERN) github?: string;
  @IsOptional() @Matches(LINK_PATTERN) discord?: string;
  @IsOptional() @Matches(LINK_PATTERN) telegram?: string;
  @IsOptional() @Matches(LINK_PATTERN) website?: string;
}

export class ProjectPersonDto {
  @ApiPropertyOptional({ description: "Existing entry to keep" })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiPropertyOptional({ description: "Link to a platform user (optional)" })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: "Co-Founder & CEO" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string;

  @IsOptional() @IsString() avatarKey?: string;

  @ApiPropertyOptional({ type: PersonLinksDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonLinksDto)
  links?: PersonLinksDto;
}

export class ReplaceTeamDto {
  @ApiProperty({ type: [ProjectPersonDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProjectPersonDto)
  members: ProjectPersonDto[];
}

export class ReplaceInvestorsDto {
  @ApiProperty({ type: [ProjectPersonDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProjectPersonDto)
  investors: ProjectPersonDto[];
}

export class RoadmapItemDto {
  @IsOptional() @IsUUID() id?: string;

  @ApiProperty({ example: "Q3 '24" })
  @IsString()
  @MaxLength(20)
  period: string;

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  title: string;

  @IsOptional() @IsString() @MaxLength(600) description?: string;

  @ApiProperty({ enum: RoadmapStatus })
  @IsEnum(RoadmapStatus)
  status: RoadmapStatus;
}

export class ReplaceRoadmapDto {
  @ApiProperty({
    type: [RoadmapItemDto],
    description: "Order in the array is the display order",
  })
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => RoadmapItemDto)
  items: RoadmapItemDto[];
}

export class AuditDto {
  @IsOptional() @IsUUID() id?: string;

  @ApiProperty({ example: "CertiK" })
  @IsString()
  @MaxLength(80)
  firm: string;

  @IsOptional() @Type(() => Date) @IsDate() completedAt?: Date;
  @IsOptional() @IsString() @MaxLength(80) status?: string;
  @IsOptional() @Matches(LINK_PATTERN) reportUrl?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsInt() @Min(0) critical?: number;
  @IsOptional() @IsInt() @Min(0) high?: number;
  @IsOptional() @IsInt() @Min(0) medium?: number;
  @IsOptional() @IsInt() @Min(0) low?: number;
}

export class ReplaceAuditsDto {
  @ApiProperty({ type: [AuditDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AuditDto)
  audits: AuditDto[];
}

export class DeleteProjectDto {
  @ApiProperty({ description: "Type the project name to confirm" })
  @IsString()
  confirmName: string;

  @ApiProperty({ description: "Your account password (re-authentication)" })
  @IsString()
  @MaxLength(200)
  password: string;

  @ApiPropertyOptional({
    default: false,
    description:
      "Also delete your articles, events, airdrops, jobs, ambassador programs and their applicant data. Only allowed when this is your only project",
  })
  @IsOptional()
  @IsBoolean()
  deleteContent?: boolean;
}

export class TransferProjectDto {
  @ApiProperty({
    description:
      "Username or email of the new owner (must be an active project-owner account)",
  })
  @IsString()
  @MaxLength(200)
  recipient: string;

  @ApiProperty({ description: "Type the project name to confirm" })
  @IsString()
  confirmName: string;

  @ApiProperty({ description: "Your account password (re-authentication)" })
  @IsString()
  @MaxLength(200)
  password: string;

  @ApiPropertyOptional({
    default: false,
    description:
      "Also move your articles, events, airdrops, jobs and ambassador programs. Only allowed when this is your only project",
  })
  @IsOptional()
  @IsBoolean()
  includeContent?: boolean;
}

export class InviteTeamMemberDto {
  @ApiPropertyOptional({
    enum: ["ADMIN", "EDITOR", "VIEWER"],
    default: "EDITOR",
    description:
      "Admins manage all content, editors create and edit, viewers read only",
  })
  @IsOptional()
  @IsIn(["ADMIN", "EDITOR", "VIEWER"])
  accessRole?: "ADMIN" | "EDITOR" | "VIEWER";

  @ApiPropertyOptional({ description: "Platform user id" })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: "Platform username" })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  username?: string;

  @ApiPropertyOptional({
    description: "Email, for people without an account (or to find one)",
  })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ description: "Display name shown on the team card" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ example: "Head of Design" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string;
}

export class ProjectIdQueryDto {
  @ApiPropertyOptional({ description: "Defaults to your first project" })
  @IsOptional()
  @IsUUID()
  projectId?: string;
}

export class SetTeamRoleDto {
  @ApiProperty({
    enum: ["ADMIN", "EDITOR", "VIEWER"],
    nullable: true,
    description: "null removes dashboard access but keeps the public listing",
  })
  @ValidateIf((_, v) => v !== null)
  @IsIn(["ADMIN", "EDITOR", "VIEWER"])
  accessRole: "ADMIN" | "EDITOR" | "VIEWER" | null;
}
