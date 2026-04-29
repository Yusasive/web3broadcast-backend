import { IsString, IsBoolean } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class UpdatePreferenceDto {
  @ApiProperty({ description: "Notification type" })
  @IsString()
  type: string;

  @ApiProperty({ description: "Enable in-app notifications" })
  @IsBoolean()
  inApp: boolean;

  @ApiProperty({ description: "Enable email notifications" })
  @IsBoolean()
  email: boolean;
}
