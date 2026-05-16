import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsArray,
  IsIn,
  MaxLength,
} from "class-validator";

export const VALID_CATEGORIES = [
  "jobs",
  "airdrops",
  "ambassador",
  "projects",
] as const;
export type SubscriberCategory = (typeof VALID_CATEGORIES)[number];

export class SubscribeDto {
  @ApiPropertyOptional({
    example: "Alice",
    description: "Subscriber display name",
  })
  @IsString()
  @IsOptional()
  @MaxLength(200)
  name?: string;

  @ApiProperty({ example: "alice@example.com" })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiPropertyOptional({
    example: ["jobs", "airdrops"],
    description: "Categories to subscribe to. Defaults to all if omitted.",
    enum: VALID_CATEGORIES,
    isArray: true,
  })
  @IsArray()
  @IsIn(VALID_CATEGORIES, { each: true })
  @IsOptional()
  categories?: SubscriberCategory[];
}

export class MessageResponseDto {
  @ApiProperty()
  message: string;
}
