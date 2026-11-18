import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { QuestionDifficulty, SavedQuestionType } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export const DEFAULT_TOPICS = [
  "Protocol & Architecture",
  "Tokenomics",
  "Governance",
  "Security",
  "Staking & Rewards",
  "Community & Ecosystem",
];

export class SavedQuestionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(500)
  text: string;

  @ApiProperty({ enum: SavedQuestionType })
  @IsEnum(SavedQuestionType)
  type: SavedQuestionType;

  @ApiPropertyOptional({ enum: QuestionDifficulty, default: "MEDIUM" })
  @IsOptional()
  @IsEnum(QuestionDifficulty)
  difficulty?: QuestionDifficulty;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  points?: number;

  @ApiPropertyOptional({
    description: `One of ${DEFAULT_TOPICS.join(", ")} or your own`,
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  topic?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      "Multiple choice: 2–8 options. Ignored for True/False and Single Answer",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  options?: string[];

  @ApiProperty({
    description:
      "Multiple choice: the correct option text. True/False: True or False. Single answer: the expected text",
  })
  @IsString()
  @MaxLength(300)
  correct: string;

  @ApiPropertyOptional({
    type: [String],
    description: "With or without #; max 10",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ enum: ["MANUAL", "AI", "BUILDER"] })
  @IsOptional()
  @IsIn(["MANUAL", "AI", "BUILDER"])
  source?: "MANUAL" | "AI" | "BUILDER";
}

export class BulkSaveDto {
  @ApiProperty({
    type: [SavedQuestionDto],
    description:
      "'Save' / 'Save all to Saved Questions' from the quiz builder. Questions already in the bank (same text) are skipped",
  })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SavedQuestionDto)
  questions: SavedQuestionDto[];
}

export class SavedQuestionsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
  @ApiPropertyOptional({ enum: QuestionDifficulty })
  @IsOptional()
  @IsEnum(QuestionDifficulty)
  difficulty?: QuestionDifficulty;
  @ApiPropertyOptional({ enum: SavedQuestionType })
  @IsOptional()
  @IsEnum(SavedQuestionType)
  type?: SavedQuestionType;
  @ApiPropertyOptional({
    enum: ["all", "used", "never"],
    default: "all",
    description: "All Questions / Used before / Never used",
  })
  @IsOptional()
  @IsIn(["all", "used", "never"])
  usage?: "all" | "used" | "never";
  @ApiPropertyOptional({
    enum: ["recent", "most_used", "least_used", "az"],
    default: "recent",
  })
  @IsOptional()
  @IsIn(["recent", "most_used", "least_used", "az"])
  sort?: "recent" | "most_used" | "least_used" | "az";
  @ApiPropertyOptional({ description: "Topic tab; omit for All topics" })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  topic?: string;
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
  @ApiPropertyOptional({ default: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AddToQuizDto {
  @ApiProperty({ description: "Target quiz (must be a draft)" })
  @IsUUID()
  formId: string;
  @ApiProperty({
    type: [String],
    description: "Checked cards, or a single id for the + button",
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  ids: string[];
}
