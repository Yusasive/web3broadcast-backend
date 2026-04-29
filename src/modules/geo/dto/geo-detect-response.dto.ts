import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class GeoDetectResponseDto {
  @ApiProperty({
    description: "ISO 3166-1 alpha-2 country code",
    example: "NG",
  })
  countryCode!: string;

  @ApiProperty({
    description: "Full country name",
    example: "Nigeria",
  })
  countryName!: string;

  @ApiPropertyOptional({
    description: "State or region name",
    example: "Lagos",
    nullable: true,
  })
  state?: string | null;

  @ApiPropertyOptional({
    description: "City name",
    example: "Lagos",
    nullable: true,
  })
  city?: string | null;

  @ApiProperty({
    description: "Suggested locale based on country",
    example: "en",
  })
  suggestedLocale!: string;
}
