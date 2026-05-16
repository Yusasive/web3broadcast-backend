import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiUnauthorizedResponse,
  ApiParam,
  ApiQuery,
  ApiBody,
} from "@nestjs/swagger";
import { SavedItemsService } from "./saved-items.service";
import { JwtAuthGuard } from "../../common/guards";
import { CurrentUser } from "../../common/decorators";
import { SaveItemDto } from "./dto/saved-item.dto";
import { PaginationQueryDto } from "../../common/dto";
import { SavedItemType } from "@prisma/client";

@ApiTags("Saved Items")
@Controller("saved-items")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class SavedItemsController {
  constructor(private readonly savedItemsService: SavedItemsService) {}

  @Post()
  @ApiOperation({
    summary: "Save an item",
    description:
      "Saves a job, airdrop, or research paper to the user's personal saved list. Returns 409 if item is already saved.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["itemType", "itemId"],
      properties: {
        itemType: {
          type: "string",
          enum: ["JOB", "AIRDROP", "RESEARCH"],
          example: "AIRDROP",
        },
        itemId: {
          type: "string",
          format: "uuid",
          example: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: "Item saved successfully",
    schema: {
      example: {
        id: "si-uuid",
        userId: "user-uuid",
        itemType: "AIRDROP",
        itemId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        createdAt: "2026-05-16T10:00:00.000Z",
      },
    },
  })
  @ApiConflictResponse({ description: "Item already saved" })
  @ApiNotFoundResponse({ description: "Item not found" })
  async save(@CurrentUser("sub") userId: string, @Body() dto: SaveItemDto) {
    return this.savedItemsService.save(userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: "List saved items",
    description:
      "Returns a paginated list of saved items with hydrated item data. Optionally filter by type.",
  })
  @ApiQuery({
    name: "itemType",
    required: false,
    enum: SavedItemType,
    description: "Filter by item type",
  })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 12 })
  @ApiOkResponse({
    description: "Saved items returned",
    schema: {
      example: {
        data: [
          {
            id: "si-uuid",
            itemType: "AIRDROP",
            savedAt: "2026-05-16T10:00:00.000Z",
            item: {
              id: "airdrop-uuid",
              title: "LayerZero Season 2",
              type: "AIRDROP",
              slug: "layerzero-season-2",
              blockchain: "Multi-chain",
              endDate: "2026-08-01T00:00:00.000Z",
            },
          },
          {
            id: "si-uuid-2",
            itemType: "JOB",
            savedAt: "2026-05-14T08:00:00.000Z",
            item: {
              id: "job-uuid",
              title: "DeFi Developer",
              company: "Nexus Labs",
              slug: "defi-developer",
              jobType: "FULL_TIME",
              locationType: "REMOTE",
            },
          },
        ],
        meta: { page: 1, limit: 12, total: 23, totalPages: 2 },
      },
    },
  })
  async findAll(
    @CurrentUser("sub") userId: string,
    @Query() query: PaginationQueryDto,
    @Query("itemType") itemType?: SavedItemType,
  ) {
    return this.savedItemsService.findAll(userId, query, itemType);
  }

  @Get("check")
  @ApiOperation({
    summary: "Check if item is saved",
    description: "Returns whether a specific item is in the user's saved list.",
  })
  @ApiQuery({ name: "itemType", enum: SavedItemType })
  @ApiQuery({ name: "itemId", type: String })
  @ApiOkResponse({ description: "Check result returned" })
  async check(
    @CurrentUser("sub") userId: string,
    @Query("itemType") itemType: SavedItemType,
    @Query("itemId") itemId: string,
  ) {
    return this.savedItemsService.check(userId, itemType, itemId);
  }

  @Delete(":id")
  @ApiOperation({
    summary: "Remove saved item",
    description: "Removes an item from the user's saved list.",
  })
  @ApiParam({ name: "id", description: "UUID of the saved item record" })
  @ApiOkResponse({ description: "Item removed from saved" })
  @ApiNotFoundResponse({ description: "Saved item not found" })
  async remove(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.savedItemsService.remove(id, userId);
  }
}
