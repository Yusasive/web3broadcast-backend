import { ApiProperty, ApiPropertyOptional, PartialType } from "@nestjs/swagger";
import {
  DistributionKind,
  DistributionMethod,
  DistributionStatus,
  DistributionTxStatus,
} from "@prisma/client";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { SENDER_CHAIN_KEYS } from "../sender-chains";

export const MAX_RECIPIENTS = 10_000;

const upper = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim().toUpperCase() : value;

export class OverviewQueryDto {
  @ApiPropertyOptional({
    description: "Chain tab: ALL (default) or a chain key",
    enum: ["ALL", ...SENDER_CHAIN_KEYS],
  })
  @IsOptional()
  @Transform(upper)
  @IsIn(["ALL", ...SENDER_CHAIN_KEYS])
  chain?: string;
}

export class WalletNonceQueryDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  walletAddress: string;
}

export class ConnectSenderWalletDto {
  @ApiProperty({ description: "EVM or Solana address" })
  @IsString()
  @MaxLength(100)
  walletAddress: string;

  @ApiProperty({
    description:
      "Signature of the message from GET /multi-token-sender/wallet/nonce",
  })
  @IsString()
  @MaxLength(400)
  signature: string;

  @ApiPropertyOptional({
    example: "METAMASK",
    description: "METAMASK | COINBASE | WALLETCONNECT | PHANTOM",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn(["METAMASK", "COINBASE", "WALLETCONNECT", "PHANTOM"])
  walletType?: string;

  @ApiPropertyOptional({ description: "Connected chain id, e.g. 1" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  chainId?: number;
}

export class HealthQueryDto {
  @ApiPropertyOptional({ enum: SENDER_CHAIN_KEYS })
  @IsOptional()
  @Transform(upper)
  @IsIn(SENDER_CHAIN_KEYS)
  chain?: string;
}

export class RecipientInputDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  walletAddress: string;

  @ApiPropertyOptional({
    example: "100.5",
    description: "Optional at this step; set later in Set Amounts",
  })
  @IsOptional()
  @IsNumberString({ no_symbols: false })
  amount?: string;

  @ApiPropertyOptional({ description: "NFT token id" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  tokenId?: string;
}

const tokenIdList = ({ value }: { value: unknown }) =>
  typeof value === "string"
    ? value
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean)
    : value;

export class CreateDistributionDto {
  @ApiPropertyOptional({
    example: "Q3 Ambassador Rewards",
    description: "Required to confirm; may be empty in a draft",
  })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional({
    example: "Brief note about what this distribution is for",
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ enum: DistributionKind, default: "TOKEN" })
  @IsOptional()
  @IsEnum(DistributionKind)
  kind?: DistributionKind;

  @ApiPropertyOptional({ enum: SENDER_CHAIN_KEYS, default: "ETH" })
  @IsOptional()
  @Transform(upper)
  @IsIn(SENDER_CHAIN_KEYS)
  chain?: string;

  @ApiPropertyOptional({
    description:
      "Token (ERC-20/BEP-20/SPL...) or NFT contract address. Blank for a fungible native coin.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  tokenAddress?: string;

  @ApiPropertyOptional({
    example: "USDT",
    description: "Fungible token symbol",
  })
  @IsOptional()
  @Transform(upper)
  @IsString()
  @MaxLength(20)
  tokenSymbol?: string;

  @ApiPropertyOptional({
    enum: ["ERC-721", "ERC-1155"],
    description: "NFT token standard",
  })
  @IsOptional()
  @IsIn(["ERC-721", "ERC-1155"])
  tokenStandard?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      "NFT token ids, in recipient order (array or comma-separated string)",
  })
  @IsOptional()
  @Transform(tokenIdList)
  @IsArray()
  @ArrayMaxSize(MAX_RECIPIENTS)
  @IsString({ each: true })
  tokenIds?: string[];
}

export class UpdateDistributionDto extends PartialType(CreateDistributionDto) {}

export class AddRecipientsDto {
  @ApiPropertyOptional({
    type: [RecipientInputDto],
    description: "Manual entries or client-parsed CSV rows",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RECIPIENTS)
  @ValidateNested({ each: true })
  @Type(() => RecipientInputDto)
  recipients?: RecipientInputDto[];

  @ApiPropertyOptional({
    description:
      "Raw CSV text: `address[,amount[,tokenId]]` per line, header optional",
  })
  @IsOptional()
  @IsString()
  @MaxLength(2_000_000)
  csv?: string;
}

export class ImportCampaignDto {
  @ApiProperty({ enum: ["AMBASSADOR", "AIRDROP"] })
  @Transform(upper)
  @IsIn(["AMBASSADOR", "AIRDROP"])
  source: "AMBASSADOR" | "AIRDROP";

  @ApiProperty()
  @IsUUID()
  sourceRefId: string;

  @ApiPropertyOptional({
    description:
      "Import only wallets whose previous send from this campaign failed (Retry Eligible)",
  })
  @IsOptional()
  @IsBoolean()
  onlyFailed?: boolean;
}

export class AmountItemDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  walletAddress: string;

  @ApiPropertyOptional({ description: "Custom amount (CUSTOM method)" })
  @IsOptional()
  @IsNumberString()
  amount?: string;

  @ApiPropertyOptional({ description: "Weight (WEIGHTED method)" })
  @IsOptional()
  @IsNumberString()
  weight?: string;
}

export class UpdateAmountsDto {
  @ApiProperty({ enum: DistributionMethod })
  @IsEnum(DistributionMethod)
  method: DistributionMethod;

  @ApiPropertyOptional({
    description:
      "EQUAL: amount every wallet receives. Ignored for NFTs (always 1).",
  })
  @IsOptional()
  @IsNumberString()
  amountPerRecipient?: string;

  @ApiPropertyOptional({
    description: "WEIGHTED: total split proportionally to weights",
  })
  @IsOptional()
  @IsNumberString()
  totalBudget?: string;

  @ApiPropertyOptional({
    type: [AmountItemDto],
    description: "Per-wallet amounts (CUSTOM) or weights (WEIGHTED)",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RECIPIENTS)
  @ValidateNested({ each: true })
  @Type(() => AmountItemDto)
  items?: AmountItemDto[];

  @ApiPropertyOptional({ enum: ["NOW", "LATER"], default: "NOW" })
  @IsOptional()
  @IsIn(["NOW", "LATER"])
  scheduleMode?: "NOW" | "LATER";

  @ApiPropertyOptional({ description: "Required when scheduleMode is LATER" })
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @ApiPropertyOptional({
    description: "USD value of the whole distribution (client-side price)",
  })
  @IsOptional()
  @IsNumberString()
  usdValue?: string;
}

export class CsvTemplateQueryDto {
  @ApiPropertyOptional({ enum: DistributionKind })
  @IsOptional()
  @IsEnum(DistributionKind)
  kind?: DistributionKind;
}

export class ImportSourcesQueryDto {
  @ApiPropertyOptional({ enum: ["AMBASSADOR", "AIRDROP"] })
  @IsOptional()
  @Transform(upper)
  @IsIn(["AMBASSADOR", "AIRDROP"])
  source?: "AMBASSADOR" | "AIRDROP";
}

export class ListDistributionsQueryDto {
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

  @ApiPropertyOptional({ enum: DistributionStatus })
  @IsOptional()
  @IsEnum(DistributionStatus)
  status?: DistributionStatus;

  @ApiPropertyOptional({ enum: SENDER_CHAIN_KEYS })
  @IsOptional()
  @Transform(upper)
  @IsIn(SENDER_CHAIN_KEYS)
  chain?: string;
}

export class TransactionsQueryDto extends ListDistributionsQueryDto {
  @ApiPropertyOptional({ enum: DistributionTxStatus })
  @IsOptional()
  @IsEnum(DistributionTxStatus)
  txStatus?: DistributionTxStatus;
}

export class WalletFailureDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  walletAddress: string;

  @ApiProperty({ description: "Raw error message for this wallet" })
  @IsString()
  @MaxLength(1000)
  error: string;
}

export class ReportTransactionDto {
  @ApiProperty({ description: "On-chain transaction hash / Solana signature" })
  @IsString()
  @MaxLength(200)
  txHash: string;

  @ApiProperty({ enum: DistributionTxStatus })
  @IsEnum(DistributionTxStatus)
  status: DistributionTxStatus;

  @ApiProperty({
    description: "Recipient wallets covered by this transaction (batch)",
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_RECIPIENTS)
  @IsString({ each: true })
  walletAddresses: string[];

  @ApiPropertyOptional({ description: "Native-coin gas used, e.g. 0.0042" })
  @IsOptional()
  @IsNumberString()
  gasUsed?: string;

  @ApiPropertyOptional({ description: "USD value of the gas" })
  @IsOptional()
  @IsNumberString()
  gasUsd?: string;

  @ApiPropertyOptional({
    description: "Failure reason for the whole batch (status FAILED)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  error?: string;

  @ApiPropertyOptional({
    type: [WalletFailureDto],
    description:
      "Per-wallet errors that override `error` (e.g. a pre-flight invalid-address failure). Failures are auto-classified (gas limit, invalid address, contract rejected, timeout, insufficient balance).",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RECIPIENTS)
  @ValidateNested({ each: true })
  @Type(() => WalletFailureDto)
  failures?: WalletFailureDto[];
}

// ─── Upload Wallets (staging lists) ──────────────────────────────────────────

export const WALLET_ENTRY_STATUSES = ["VALID", "DUPLICATE", "INVALID"] as const;

export class CreateWalletUploadDto {
  @ApiPropertyOptional({ example: "wallets_q3_rewards.csv" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;
}

export class WalletEntryInputDto {
  @ApiProperty()
  @IsString()
  @MaxLength(300)
  walletAddress: string;

  @ApiPropertyOptional({
    description: "Optional; leave empty to apply a uniform amount later",
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  amount?: string;
}

export class AddWalletsDto {
  @ApiProperty({
    enum: ["CSV", "PASTE", "MANUAL"],
    description:
      "CSV = file upload, PASTE = Parse & Validate, MANUAL = Add Wallet modal",
  })
  @Transform(upper)
  @IsIn(["CSV", "PASTE", "MANUAL"])
  source: "CSV" | "PASTE" | "MANUAL";

  @ApiPropertyOptional({
    description:
      "Raw CSV / pasted text, one wallet per line: `address[,amount]`. First row may be a header. Max 5 MB.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(5_000_000)
  csv?: string;

  @ApiPropertyOptional({
    type: [WalletEntryInputDto],
    description: "Already-parsed rows, or the single wallet from Add Wallet",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RECIPIENTS)
  @ValidateNested({ each: true })
  @Type(() => WalletEntryInputDto)
  wallets?: WalletEntryInputDto[];

  @ApiPropertyOptional({ description: "Uploaded file name (CSV)" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  fileName?: string;

  @ApiPropertyOptional({ description: "Uploaded file size in bytes" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  fileSize?: number;
}

export class UpdateWalletEntryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  walletAddress?: string;

  @ApiPropertyOptional({ description: "Empty string clears the amount" })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  amount?: string;
}

export class WalletEntriesQueryDto {
  @ApiPropertyOptional({
    enum: WALLET_ENTRY_STATUSES,
    description: "Omit for All",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn([...WALLET_ENTRY_STATUSES])
  status?: (typeof WALLET_ENTRY_STATUSES)[number];

  @ApiPropertyOptional({ description: "Search address or amount" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 8 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class RemoveWalletsDto {
  @ApiPropertyOptional({ type: [String], description: "Checked rows" })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RECIPIENTS)
  @IsUUID(undefined, { each: true })
  ids?: string[];

  @ApiPropertyOptional({
    enum: ["INVALID", "DUPLICATE"],
    description: "'Remove All Invalid' / 'Remove Duplicates'",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn(["INVALID", "DUPLICATE"])
  filter?: "INVALID" | "DUPLICATE";
}

export class ClearWalletsQueryDto {
  @ApiPropertyOptional({
    enum: ["CSV", "PASTE", "MANUAL", "AMBASSADOR", "AIRDROP"],
    description:
      "Remove only wallets from this source (the uploaded file's Remove button). Omit to clear all.",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn(["CSV", "PASTE", "MANUAL", "AMBASSADOR", "AIRDROP"])
  source?: "CSV" | "PASTE" | "MANUAL" | "AMBASSADOR" | "AIRDROP";
}

export class ExportWalletsQueryDto {
  @ApiPropertyOptional({ enum: WALLET_ENTRY_STATUSES, default: "VALID" })
  @IsOptional()
  @Transform(upper)
  @IsIn([...WALLET_ENTRY_STATUSES])
  status?: (typeof WALLET_ENTRY_STATUSES)[number];
}

export class UseUploadDto {
  @ApiPropertyOptional({
    description: "Add to this existing draft; otherwise a new draft is created",
  })
  @IsOptional()
  @IsUUID()
  distributionId?: string;

  @ApiPropertyOptional({
    enum: SENDER_CHAIN_KEYS,
    description:
      "Network for a new draft (required without distributionId). Wallets invalid on it are excluded.",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn(SENDER_CHAIN_KEYS)
  chain?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional({ enum: DistributionKind })
  @IsOptional()
  @IsEnum(DistributionKind)
  kind?: DistributionKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  tokenAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(upper)
  @IsString()
  @MaxLength(20)
  tokenSymbol?: string;
}

// ─── Transaction History ─────────────────────────────────────────────────────

export const HISTORY_TABS = ["ALL", "COMPLETED", "PENDING", "FAILED"] as const;
export const HISTORY_RANGES = ["ALL", "7D", "30D", "90D"] as const;

export class HistoryFilterDto {
  @ApiPropertyOptional({
    enum: HISTORY_TABS,
    default: "ALL",
    description:
      "COMPLETED | PENDING (pending/processing/scheduled) | FAILED (partial fail + failed)",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn([...HISTORY_TABS])
  tab?: (typeof HISTORY_TABS)[number];

  @ApiPropertyOptional({
    description: "Distribution name, tx hash, token or description",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: SENDER_CHAIN_KEYS,
    description: "Omit for All Chains",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn(SENDER_CHAIN_KEYS)
  chain?: string;

  @ApiPropertyOptional({
    enum: HISTORY_RANGES,
    default: "ALL",
    description: "All Time / Last 7 / 30 / 90 days",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn([...HISTORY_RANGES])
  range?: (typeof HISTORY_RANGES)[number];

  @ApiPropertyOptional({
    description: "Token symbol, or NFT. Omit for All Tokens",
  })
  @IsOptional()
  @Transform(upper)
  @IsString()
  @MaxLength(20)
  token?: string;
}

export class HistoryQueryDto extends HistoryFilterDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 8 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class HistoryExportQueryDto extends HistoryFilterDto {
  @ApiProperty({
    enum: ["csv", "json", "pdf"],
    description:
      "pdf returns a printable HTML report (same convention as the other exports)",
  })
  @Transform(({ value }) =>
    typeof value === "string" ? value.toLowerCase() : value,
  )
  @IsIn(["csv", "json", "pdf"])
  format: "csv" | "json" | "pdf";
}

export class ReportQueryDto {
  @ApiPropertyOptional({ enum: ["csv", "json", "pdf"], default: "pdf" })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === "string" ? value.toLowerCase() : value,
  )
  @IsIn(["csv", "json", "pdf"])
  format?: "csv" | "json" | "pdf";
}

export class HistoryRecipientsQueryDto {
  @ApiPropertyOptional({ enum: ["PENDING", "SENT", "FAILED"] })
  @IsOptional()
  @Transform(upper)
  @IsIn(["PENDING", "SENT", "FAILED"])
  status?: "PENDING" | "SENT" | "FAILED";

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
  @Max(200)
  limit?: number;
}

// ─── Failed Transactions ─────────────────────────────────────────────────────

export const FAILURE_CATEGORY_VALUES = [
  "GAS_LIMIT",
  "INVALID_ADDRESS",
  "CONTRACT_REJECTED",
  "NETWORK_TIMEOUT",
  "INSUFFICIENT_BALANCE",
  "OTHER",
] as const;
export const RETRY_STATUS_VALUES = [
  "NOT_RETRIED",
  "QUEUED",
  "RETRYING",
  "RESOLVED",
  "DISMISSED",
] as const;

export class FailedFilterDto {
  @ApiPropertyOptional({
    description: "Wallet address, distribution name, tx hash or username",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ description: "All Distributions dropdown" })
  @IsOptional()
  @IsUUID()
  distributionId?: string;

  @ApiPropertyOptional({ enum: SENDER_CHAIN_KEYS })
  @IsOptional()
  @Transform(upper)
  @IsIn(SENDER_CHAIN_KEYS)
  chain?: string;

  @ApiPropertyOptional({
    enum: RETRY_STATUS_VALUES,
    description:
      "Not Yet Retried / In Retry Queue / Resolved. Omit for All (dismissed wallets are hidden unless asked for).",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn([...RETRY_STATUS_VALUES])
  status?: (typeof RETRY_STATUS_VALUES)[number];

  @ApiPropertyOptional({
    enum: FAILURE_CATEGORY_VALUES,
    description: "Breakdown card click; omit for 'Show all failures'",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn([...FAILURE_CATEGORY_VALUES])
  category?: (typeof FAILURE_CATEGORY_VALUES)[number];
}

export class FailedQueryDto extends FailedFilterDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 8 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

/** Which failed wallets an action applies to: checked rows, or everything matching the filters ("Select All" / "Retry All"). */
export class FailedScopeDto {
  @ApiPropertyOptional({ type: [String], description: "Checked rows" })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RECIPIENTS)
  @IsUUID(undefined, { each: true })
  ids?: string[];

  @ApiPropertyOptional({
    description:
      "Apply to every failed wallet matching `filters` (Select All / Retry All)",
  })
  @IsOptional()
  @IsBoolean()
  all?: boolean;

  @ApiPropertyOptional({ type: FailedFilterDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => FailedFilterDto)
  filters?: FailedFilterDto;

  @ApiPropertyOptional({
    description:
      "Skip wallets with invalid addresses (they usually fail again)",
  })
  @IsOptional()
  @IsBoolean()
  excludeInvalid?: boolean;
}

export class RetryPreviewDto {
  @ApiProperty({ type: FailedScopeDto })
  @ValidateNested()
  @Type(() => FailedScopeDto)
  scope: FailedScopeDto;
}

export class StartRetryDto {
  @ApiProperty({ type: FailedScopeDto })
  @ValidateNested()
  @Type(() => FailedScopeDto)
  scope: FailedScopeDto;

  @ApiProperty({
    description:
      "'I confirm these wallets are eligible for retry and gas is sufficient' checkbox",
  })
  @IsBoolean()
  confirm: boolean;

  @ApiPropertyOptional({
    description:
      "Gas limit multiplier to sign with (e.g. 1.5 from 'Apply 1.5× gas limit')",
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @Min(1)
  @Max(3)
  gasMultiplier?: number;
}

export class ScheduleRetryDto {
  @ApiProperty({ type: FailedScopeDto })
  @ValidateNested()
  @Type(() => FailedScopeDto)
  scope: FailedScopeDto;

  @ApiPropertyOptional({
    description: "Defaults to the next off-peak window (01:00 UTC)",
  })
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;
}

export class FailedGasQueryDto {
  @ApiPropertyOptional({
    enum: SENDER_CHAIN_KEYS,
    description: "Defaults to the chain with the most failures",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn(SENDER_CHAIN_KEYS)
  chain?: string;
}

// ─── Analytics ───────────────────────────────────────────────────────────────

export const ANALYTICS_RANGES = ["7D", "30D", "90D", "ALL"] as const;

export class AnalyticsRangeDto {
  @ApiPropertyOptional({
    enum: ANALYTICS_RANGES,
    default: "30D",
    description: "7D / 30D / 90D / All Time",
  })
  @IsOptional()
  @Transform(upper)
  @IsIn([...ANALYTICS_RANGES])
  range?: (typeof ANALYTICS_RANGES)[number];
}

export class CampaignStatsQueryDto extends AnalyticsRangeDto {
  @ApiPropertyOptional({ description: "Search campaign name" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: ["amount", "recipients", "gas", "efficiency", "success", "date"],
    default: "amount",
  })
  @IsOptional()
  @IsIn(["amount", "recipients", "gas", "efficiency", "success", "date"])
  sort?: "amount" | "recipients" | "gas" | "efficiency" | "success" | "date";

  @ApiPropertyOptional({ enum: ["asc", "desc"], default: "desc" })
  @IsOptional()
  @IsIn(["asc", "desc"])
  order?: "asc" | "desc";

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 8 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AnalyticsExportDto extends AnalyticsRangeDto {
  @ApiProperty({
    enum: ["csv", "pdf"],
    description:
      "PNG chart images are rendered client-side from the chart data",
  })
  @Transform(({ value }) =>
    typeof value === "string" ? value.toLowerCase() : value,
  )
  @IsIn(["csv", "pdf"])
  format: "csv" | "pdf";

  @ApiPropertyOptional({
    enum: ["campaigns", "transactions"],
    default: "campaigns",
    description:
      "CSV only: one row per campaign, or one row per on-chain transaction",
  })
  @IsOptional()
  @IsIn(["campaigns", "transactions"])
  dataset?: "campaigns" | "transactions";
}
