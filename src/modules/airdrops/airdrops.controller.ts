import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiParam,
  ApiBody,
} from "@nestjs/swagger";
import { AirdropsService } from "./airdrops.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import {
  AirdropQueryDto,
  CreateAirdropDto,
  UpdateAirdropDto,
} from "./dto/airdrop.dto";

@ApiTags("Airdrops")
@Controller("airdrops")
export class AirdropsController {
  constructor(private readonly airdropsService: AirdropsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Create airdrop / bounty / testnet listing",
    description:
      "Creates a new airdrop, bounty, or testnet campaign. Only Project Owners and Admins can create listings.",
  })
  @ApiCreatedResponse({ description: "Listing created successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({
    description: "Forbidden — Project Owner or Admin role required",
  })
  async create(
    @CurrentUser("sub") userId: string,
    @Body() data: CreateAirdropDto,
  ) {
    return this.airdropsService.create(userId, data);
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: "List airdrop listings",
    description:
      "Returns a paginated list of airdrops. Supports filtering by type (airdrop, bounty, testnet), timeline status (upcoming, active, ended), blockchain network, and publish status.",
  })
  @ApiOkResponse({ description: "Paginated list of airdrop listings" })
  async findAll(@Query() query: AirdropQueryDto) {
    return this.airdropsService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({
    summary: "Get airdrop details",
    description:
      "Returns the full detail of a single airdrop listing including reward info, requirements, and timeline.",
  })
  @ApiParam({ name: "id", description: "UUID of the airdrop listing" })
  @ApiOkResponse({ description: "Airdrop details returned successfully" })
  @ApiNotFoundResponse({ description: "Airdrop not found" })
  async findOne(@Param("id") id: string) {
    return this.airdropsService.findOne(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update airdrop listing",
    description:
      "Partially updates an existing airdrop listing. The requesting user must be the owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the airdrop listing" })
  @ApiOkResponse({ description: "Airdrop updated successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Airdrop not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own listings" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async update(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: UpdateAirdropDto,
  ) {
    return this.airdropsService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Soft delete airdrop",
    description:
      "Marks an airdrop listing as deleted. The requesting user must be the owner or an Admin. Data is not permanently removed.",
  })
  @ApiParam({ name: "id", description: "UUID of the airdrop listing" })
  @ApiOkResponse({ description: "Airdrop deleted successfully" })
  @ApiNotFoundResponse({ description: "Airdrop not found" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.airdropsService.remove(id, user.sub, user.role);
  }

  @Post(":id/participate")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.INDIVIDUAL, UserRole.PUBLISHER)
  @ApiBearerAuth("access-token")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Register participation in airdrop",
    description:
      "Registers the authenticated user as a participant in the airdrop. Optionally provide a wallet address for reward distribution. Available to Individual and Publisher roles only.",
  })
  @ApiParam({ name: "id", description: "UUID of the airdrop listing" })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        walletAddress: {
          type: "string",
          description: "Wallet address for reward distribution (optional)",
          example: "0xAbC123...",
        },
      },
    },
  })
  @ApiCreatedResponse({ description: "Participation registered successfully" })
  @ApiBadRequestResponse({
    description: "Already participating or airdrop is not active",
  })
  @ApiNotFoundResponse({ description: "Airdrop not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — Individual or Publisher role required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async participate(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body("walletAddress") walletAddress?: string,
  ) {
    return this.airdropsService.participate(id, userId, walletAddress);
  }

  @Get(":id/participants")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "List participants",
    description:
      "Returns a paginated list of users who have registered participation. Only accessible to the listing owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the airdrop listing" })
  @ApiOkResponse({ description: "Paginated list of participants" })
  @ApiNotFoundResponse({ description: "Airdrop not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — owner or Admin access required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async getParticipants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationQueryDto,
  ) {
    return this.airdropsService.getParticipants(id, user.sub, user.role, query);
  }
}
