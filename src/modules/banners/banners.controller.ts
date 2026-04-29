import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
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
  ApiParam,
  ApiQuery,
  ApiBody,
} from "@nestjs/swagger";
import { Request } from "express";
import { BannersService } from "./banners.service";
import { JwtAuthGuard, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public } from "../../common/decorators";

@ApiTags("Banners")
@Controller("banners")
export class BannersController {
  constructor(private readonly bannersService: BannersService) {}

  @Get()
  @Public()
  @ApiOperation({
    summary: "Get active banner for a slot",
    description:
      "Returns the currently active banner for the specified page and position slot. Returns null if no active banner matches.",
  })
  @ApiQuery({
    name: "page",
    required: false,
    description: "Page slug the banner is targeting (e.g. 'home', 'airdrops')",
  })
  @ApiQuery({
    name: "position",
    required: false,
    description: "Position slot on the page (e.g. 'top', 'sidebar', 'inline')",
  })
  @ApiOkResponse({
    description: "Active banner returned (or null if no match)",
  })
  async findActive(
    @Query("page") page: string,
    @Query("position") position: string,
  ) {
    return this.bannersService.findActive(page, position);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Create banner",
    description:
      "Creates a new ad banner with targeting options (page, position, date range). Admin only.",
  })
  @ApiCreatedResponse({ description: "Banner created successfully" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({ description: "Forbidden — Admin role required" })
  async create(@Body() data: any) {
    return this.bannersService.create(data);
  }

  @Get("all")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "List all banners",
    description:
      "Returns all banners (active and inactive) for admin management. Admin only.",
  })
  @ApiOkResponse({ description: "Full list of banners returned" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({ description: "Forbidden — Admin role required" })
  async findAll() {
    return this.bannersService.findAll();
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update banner",
    description:
      "Partially updates a banner's content, targeting, or schedule. Admin only.",
  })
  @ApiParam({ name: "id", description: "UUID of the banner" })
  @ApiOkResponse({ description: "Banner updated successfully" })
  @ApiNotFoundResponse({ description: "Banner not found" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({ description: "Forbidden — Admin role required" })
  async update(@Param("id") id: string, @Body() data: any) {
    return this.bannersService.update(id, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Delete banner",
    description: "Permanently removes a banner. Admin only.",
  })
  @ApiParam({ name: "id", description: "UUID of the banner" })
  @ApiOkResponse({ description: "Banner deleted successfully" })
  @ApiNotFoundResponse({ description: "Banner not found" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({ description: "Forbidden — Admin role required" })
  async remove(@Param("id") id: string) {
    return this.bannersService.remove(id);
  }

  @Post(":id/impression")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Track banner impression",
    description:
      "Records a view impression for the banner. Impressions are debounced per IP address to prevent duplicate counting within a session.",
  })
  @ApiParam({ name: "id", description: "UUID of the banner" })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        sessionId: {
          type: "string",
          description: "Optional client session ID for deduplication",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Impression recorded" })
  @ApiNotFoundResponse({ description: "Banner not found" })
  async trackImpression(
    @Param("id") id: string,
    @Req() req: Request,
    @Body("sessionId") sessionId?: string,
  ) {
    const ip = req.ip || "unknown";
    return this.bannersService.trackImpression(id, "view", ip, sessionId);
  }

  @Post(":id/click")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Track banner click",
    description:
      "Records a click event for the banner. Used for CTR analytics.",
  })
  @ApiParam({ name: "id", description: "UUID of the banner" })
  @ApiOkResponse({ description: "Click recorded" })
  @ApiNotFoundResponse({ description: "Banner not found" })
  async trackClick(@Param("id") id: string, @Req() req: Request) {
    const ip = req.ip || "unknown";
    return this.bannersService.trackImpression(id, "click", ip);
  }
}
