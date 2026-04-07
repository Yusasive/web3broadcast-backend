import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsString, IsNumber, IsOptional, MaxLength } from "class-validator";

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

  @ApiPropertyOptional({
    description: "Maximum file size in MB",
    example: 5,
    default: 5,
  })
  @IsOptional()
  @IsNumber()
  maxSizeMb?: number = 5;
}
