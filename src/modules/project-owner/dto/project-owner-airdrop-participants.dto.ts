import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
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
} from "class-validator";

export const PARTICIPANT_STATUSES = [
  "PENDING",
  "ELIGIBLE",
  "UNDER_REVIEW",
  "CLAIMED",
  "DISQUALIFIED",
] as const;

export class AirdropParticipantsPageQueryDto {
  @ApiPropertyOptional({ description: "Limit to one campaign" })
  @IsOptional()
  @IsUUID()
  airdropId?: string;

  @ApiPropertyOptional({ enum: PARTICIPANT_STATUSES })
  @IsOptional()
  @IsIn(PARTICIPANT_STATUSES as unknown as string[])
  status?: string;

  @ApiPropertyOptional({
    description: "Search name, username, email or wallet",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ["joined", "score", "name", "allocation"],
    default: "joined",
  })
  @IsOptional()
  @IsIn(["joined", "score", "name", "allocation"])
  sort?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 25;
}

export class SetParticipantStatusV2Dto {
  @ApiProperty({ enum: PARTICIPANT_STATUSES })
  @IsIn(PARTICIPANT_STATUSES as unknown as string[])
  status: "PENDING" | "ELIGIBLE" | "UNDER_REVIEW" | "CLAIMED" | "DISQUALIFIED";

  @ApiPropertyOptional({
    description: "Why (required for UNDER_REVIEW and DISQUALIFIED)",
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({ description: "Claim transaction hash (CLAIMED)" })
  @IsOptional()
  @Matches(/^0x[a-fA-F0-9]{64}$|^[A-Za-z0-9]{40,100}$/, {
    message: "txHash looks invalid",
  })
  txHash?: string;
}

export class BulkParticipantStatusDto extends SetParticipantStatusV2Dto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  participantIds: string[];
}

export class VerifyTaskDto {
  @ApiProperty({ description: "true = task done, false = not done" })
  @IsBoolean()
  verified: boolean;
}

export class AllocationAdjustmentDto {
  @ApiPropertyOptional({ description: "Bonus tokens (e.g. referrals)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  bonus?: number;

  @ApiPropertyOptional({ description: "Penalty tokens" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  penalty?: number;
}

export class OnchainDataDto {
  @IsOptional() @IsInt() @Min(0) @Max(100000) walletAgeDays?: number;
  @IsOptional() @IsInt() @Min(0) txCount?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) tokenBalance?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) staked?: number;
}

export class SetKycDto {
  @ApiProperty()
  @IsBoolean()
  verified: boolean;
}

export class BulkIdsMessageDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  participantIds: string[];

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  message: string;
}

export class EmailParticipantsDto {
  @ApiPropertyOptional({
    type: [String],
    description: "Omit to email everyone matching the filters",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  participantIds?: string[];

  @IsOptional() @IsUUID() airdropId?: string;

  @ApiPropertyOptional({ enum: PARTICIPANT_STATUSES })
  @IsOptional()
  @IsIn(PARTICIPANT_STATUSES as unknown as string[])
  status?: string;

  @ApiProperty({ maxLength: 150 })
  @IsString()
  @MaxLength(150)
  subject: string;

  @ApiProperty({ maxLength: 5000 })
  @IsString()
  @MaxLength(5000)
  message: string;
}

export class RefreshOnchainDto {
  @ApiProperty({ type: [String], description: "Up to 50 participants" })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @IsUUID("all", { each: true })
  participantIds: string[];
}
