import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class PresignedUploadDto {
  @ApiProperty({
    description: "S3 folder/path for the upload",
    example: "avatars",
  })
  @IsString()
  @MaxLength(255)
  folder: string;

  @ApiProperty({
    description: "Filename for the upload",
    example: "my-file.jpg",
  })
  @IsString()
  @MaxLength(255)
  filename: string;

  @ApiProperty({
    description: "Content type of the file",
    example: "image/jpeg",
  })
  @IsString()
  @MaxLength(100)
  contentType: string;

  @ApiProperty({
    description:
      "File size in bytes (file.size). Signed into the upload URL, so the upload must match it",
    example: 204800,
  })
  @IsInt()
  @Min(1)
  size: number;

  @ApiPropertyOptional({
    description:
      "Maximum file size in MB. Can only lower the server limit for the content type (images 10, audio 25, PDF 50, video 100)",
    example: 5,
    default: 5,
  })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(100)
  maxSizeMb?: number = 5;
}
