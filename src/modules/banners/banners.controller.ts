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
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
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
  @ApiOperation({ summary: "Get active banner for a slot" })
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
  @ApiOperation({ summary: "Create banner (Admin only)" })
  async create(@Body() data: any) {
    return this.bannersService.create(data);
  }

  @Get("all")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "List all banners (Admin only)" })
  async findAll() {
    return this.bannersService.findAll();
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Update banner (Admin only)" })
  async update(@Param("id") id: string, @Body() data: any) {
    return this.bannersService.update(id, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Delete banner (Admin only)" })
  async remove(@Param("id") id: string) {
    return this.bannersService.remove(id);
  }

  @Post(":id/impression")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Track banner impression (debounced)" })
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
  @ApiOperation({ summary: "Track banner click" })
  async trackClick(@Param("id") id: string, @Req() req: Request) {
    const ip = req.ip || "unknown";
    return this.bannersService.trackImpression(id, "click", ip);
  }
}
