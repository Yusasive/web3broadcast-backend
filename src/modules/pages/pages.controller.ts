import { Controller, Get, Patch, Body, Param, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { PagesService } from "./pages.service";
import { JwtAuthGuard, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";

@ApiTags("Pages")
@Controller("pages")
export class PagesController {
  constructor(private readonly pagesService: PagesService) {}

  @Get(":slug")
  @Public()
  @ApiOperation({ summary: "Get static page content by slug" })
  async findBySlug(@Param("slug") slug: string) {
    return this.pagesService.findBySlug(slug);
  }

  @Patch(":slug")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Update static page (Admin only)" })
  async update(
    @Param("slug") slug: string,
    @Body("content") content: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.pagesService.update(slug, content, userId);
  }

  @Get(":slug/versions")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Get page version history (Admin only)" })
  async getVersions(@Param("slug") slug: string) {
    return this.pagesService.getVersions(slug);
  }
}
