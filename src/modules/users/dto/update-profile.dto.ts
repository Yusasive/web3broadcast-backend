import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, MaxLength, IsUrl } from "class-validator";

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: "John", description: "First name" })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: "Doe", description: "Last name" })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: "johndoe", description: "Display name" })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  displayName?: string;

  @ApiPropertyOptional({
    example: "Blockchain enthusiast",
    description: "Short bio",
  })
  @IsString()
  @IsOptional()
  @MaxLength(1000)
  bio?: string;

  @ApiPropertyOptional({
    example: "Nigeria",
    description: "Country of residence",
  })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional({
    example: "+2348012345678",
    description: "Phone number",
  })
  @IsString()
  @IsOptional()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ example: "@johndoe", description: "Telegram handle" })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  telegram?: string;

  @ApiPropertyOptional({ example: "@johndoe", description: "Twitter handle" })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  twitter?: string;

  @ApiPropertyOptional({
    example: "https://linkedin.com/in/johndoe",
    description: "LinkedIn profile URL",
  })
  @IsUrl()
  @IsOptional()
  linkedin?: string;

  @ApiPropertyOptional({
    example: "https://johndoe.com",
    description: "Personal website URL",
  })
  @IsUrl()
  @IsOptional()
  website?: string;
}
