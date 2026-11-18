import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { FormStatus, FormType } from "@prisma/client";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export const FIELD_TYPES = [
  "short_text",
  "long_text",
  "email",
  "phone",
  "number",
  "wallet",
  "file",
  "multiple_choice",
  "checkbox",
  "dropdown",
  "date",
  "rating",
  "true_false",
] as const;

export class CreateFormDto {
  @ApiProperty({ enum: FormType })
  @IsEnum(FormType)
  type: FormType;
}

export class UpdateFormDto {
  @ApiPropertyOptional({ description: "Max 80 chars" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({
    description: "web3bc.com/<slug>: lowercase letters, digits and hyphens",
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "slug may only contain lowercase letters, digits and hyphens",
  })
  slug?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString()
  startAt?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString()
  endAt?: string | null;

  @ApiPropertyOptional({ nullable: true, description: "null = no limit" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxParticipants?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description: "Auto-submit after N minutes; null = no timer",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(600)
  timerMinutes?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description: "Storage key of the uploaded banner (PNG/JPG ≤ 2MB)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  bannerKey?: string | null;

  @ApiPropertyOptional({
    description:
      "Replaces the whole list. Items: {id?,type,label,required?,options?,correct?,points?}",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  fields?: Array<Record<string, unknown>>;

  @ApiPropertyOptional({
    description:
      "Type-specific. quiz: {passingScore,randomize,tabSwitchMonitoring,source:AI|MANUAL}. " +
      "governance: {quorumPct,votingPowerSource:STAKED|TOKEN_BALANCE|NFT,options:[string]}. " +
      "bounty: {severityTiers:[{severity,payout}]}",
  })
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      "{enabled,type:TOKEN|NFT|POINTS,pool,distribution:AUTOMATIC|MANUAL}",
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  reward?: Record<string, unknown> | null;

  @ApiPropertyOptional({
    description: "{duplicateIp,deviceFingerprint,captcha}",
  })
  @IsOptional()
  @IsObject()
  protection?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: "{enabled,telegram,twitter,linkedin}",
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  socialTasks?: Record<string, unknown> | null;
}

export class SlugCheckDto {
  @ApiProperty()
  @IsString()
  @MaxLength(60)
  slug: string;
}

export class FormsQueryDto {
  @ApiPropertyOptional({ description: "Search title/description" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: FormType,
    description: "All Types when omitted",
  })
  @IsOptional()
  @IsEnum(FormType)
  type?: FormType;

  @ApiPropertyOptional({ enum: FormStatus })
  @IsOptional()
  @IsEnum(FormStatus)
  status?: FormStatus;

  @ApiPropertyOptional({
    enum: ["newest", "responses", "title"],
    default: "newest",
    description: "Newest First / Most Responses / A-Z",
  })
  @IsOptional()
  @IsIn(["newest", "responses", "title"])
  sort?: "newest" | "responses" | "title";

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  limit?: number;
}

export class PublishToggleDto {
  @ApiProperty({ description: "true = Live, false = back to Draft" })
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  published: boolean;
}

// ─── Responses ───────────────────────────────────────────────────────────────

export class ResponseFormsQueryDto {
  @ApiPropertyOptional({ description: "Search your forms" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class ResponsesQueryDto {
  @ApiPropertyOptional({ description: "Search participant name or wallet" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description:
      "Raw status: COMPLETED | FAILED | PARTIAL | PENDING | APPROVED | REJECTED. Omit for All Statuses",
  })
  @IsOptional()
  @IsIn(["COMPLETED", "FAILED", "PARTIAL", "PENDING", "APPROVED", "REJECTED"])
  status?: string;

  @ApiPropertyOptional({
    enum: ["newest", "oldest", "name"],
    default: "newest",
  })
  @IsOptional()
  @IsIn(["newest", "oldest", "name"])
  sort?: "newest" | "oldest" | "name";

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ResponsesExportQueryDto {
  @ApiPropertyOptional({
    description:
      "Comma-separated response ids (checked rows). Omit to export everything matching the filters",
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  ids?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string;
}

export class ReviewResponseDto {
  @ApiProperty({ enum: ["PENDING", "APPROVED", "REJECTED"] })
  @IsIn(["PENDING", "APPROVED", "REJECTED"])
  status: "PENDING" | "APPROVED" | "REJECTED";

  @ApiPropertyOptional({
    description:
      "One of the form's severity tiers; sets the payout from the tier",
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  severity?: string;
}

// ─── Quiz leaderboard ────────────────────────────────────────────────────────

export class LeaderboardQueryDto {
  @ApiPropertyOptional({
    enum: ["GLOBAL", "DAILY", "WEEKLY"],
    default: "GLOBAL",
    description: "Daily = last 24h, Weekly = last 7 days",
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === "string" ? value.toUpperCase() : value,
  )
  @IsIn(["GLOBAL", "DAILY", "WEEKLY"])
  period?: "GLOBAL" | "DAILY" | "WEEKLY";

  @ApiPropertyOptional({
    enum: ["ALL", "EXISTING", "NEW"],
    default: "ALL",
    description: "All Members / Existing Members / New Users Only",
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === "string" ? value.toUpperCase() : value,
  )
  @IsIn(["ALL", "EXISTING", "NEW"])
  members?: "ALL" | "EXISTING" | "NEW";

  @ApiPropertyOptional({ description: "Country name; omit for All Countries" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional({
    description:
      "Let participants flagged for duplicate IP / device win rewards (default: they are skipped)",
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  includeFlagged?: boolean;

  @ApiPropertyOptional({
    enum: ["score", "time"],
    default: "score",
    description: "Highest score / Fastest time",
  })
  @IsOptional()
  @IsIn(["score", "time"])
  sort?: "score" | "time";
}

// ─── Public quiz flow ────────────────────────────────────────────────────────

export class StartAttemptDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  email: string;

  @ApiProperty({
    description: "Wallet for reward distribution; one attempt per wallet",
  })
  @IsString()
  @MaxLength(100)
  walletAddress: string;

  @ApiPropertyOptional({
    description: "Client device fingerprint (for device-match detection)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  deviceId?: string;
}

export class SocialTaskDto {
  @ApiProperty({ enum: ["twitter", "telegram", "linkedin", "discord"] })
  @IsIn(["twitter", "telegram", "linkedin", "discord"])
  platform: "twitter" | "telegram" | "linkedin" | "discord";
}

export class SaveAnswerDto {
  @ApiProperty()
  @IsString()
  @MaxLength(60)
  questionId: string;

  @ApiPropertyOptional({
    description: "String, or string[] for multi-select. null clears (skip)",
    nullable: true,
  })
  @IsOptional()
  answer?: string | string[] | null;
}

export class AccountDto {
  @ApiProperty({ example: "John Doe" })
  @IsString()
  @MaxLength(200)
  fullName: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  email: string;

  @ApiProperty({
    description: "8+ chars with upper, lower, number and special character",
  })
  @IsString()
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/, {
    message:
      "Password needs 8+ characters with uppercase, lowercase, a number and a special character",
  })
  password: string;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  country: string;

  @ApiProperty({ description: "Terms of Service and Privacy Policy" })
  @IsBoolean()
  agree: boolean;
}

export class SubmitAttemptDto {
  @ApiPropertyOptional({
    description:
      "Final answers {questionId: answer}, merged in if still within time",
  })
  @IsOptional()
  @IsObject()
  answers?: Record<string, string | string[] | null>;

  @ApiPropertyOptional({
    type: AccountDto,
    description: "Required when not signed in (the 'Almost There!' form)",
  })
  @IsOptional()
  @IsObject()
  account?: AccountDto;
}

export class VerifyWalletDto {
  @ApiProperty({
    description:
      "Signature of the message from GET /attempts/:id/wallet-nonce (EVM: personal_sign; Solana: signMessage, base64 or base58)",
  })
  @IsString()
  @MaxLength(400)
  signature: string;
}

// ─── Public general / bounty / governance flow ───────────────────────────────

export class SaveDraftDto {
  @ApiProperty({
    description:
      "{fieldId: answer} — merged into the saved draft; null clears a field",
  })
  @IsObject()
  answers: Record<string, unknown>;
}

export class SubmitDraftDto {
  @ApiPropertyOptional({
    description: "Final answers, merged before validating",
  })
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: AccountDto,
    description: "Required when not signed in",
  })
  @IsOptional()
  @IsObject()
  account?: AccountDto;

  @ApiPropertyOptional({
    description:
      "Governance: the chosen option (or put it under the 'vote' key of answers)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  vote?: string;
}

export class UploadUrlDto {
  @ApiProperty() @IsString() @MaxLength(200) filename: string;
  @ApiProperty({ example: "image/png" })
  @IsString()
  @MaxLength(100)
  contentType: string;
}

export class VerifyDraftWalletDto {
  @ApiProperty({
    description:
      "personal_sign signature of the message from GET /drafts/:id/wallet-nonce",
  })
  @IsString()
  @MaxLength(400)
  signature: string;
}

export class DraftWalletNonceQueryDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  walletAddress: string;
}
