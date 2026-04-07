import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsNotEmpty, MaxLength } from "class-validator";

export class PresignedDownloadDto {
  @ApiProperty({
    description: "S3 object key/path",
    example: "avatars/user-123/photo.jpg",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  key: string;
}
