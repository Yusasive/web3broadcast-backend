import { IsEnum, IsUUID } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { SavedItemType } from "@prisma/client";

export class SaveItemDto {
  @ApiProperty({ enum: SavedItemType, description: "Type of item to save" })
  @IsEnum(SavedItemType)
  itemType: SavedItemType;

  @ApiProperty({ description: "UUID of the item to save" })
  @IsUUID()
  itemId: string;
}
