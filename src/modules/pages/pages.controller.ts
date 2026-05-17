import { Controller, Get, Patch, Body, Param } from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiParam,
  ApiBody,
} from "@nestjs/swagger";
import { PagesService } from "./pages.service";
import { UserRole, Public, CurrentUser, Auth } from "../../common/decorators";

@ApiTags("Pages")
@Controller("pages")
export class PagesController {
  constructor(private readonly pagesService: PagesService) {}

  @Get(":slug")
  @Public()
  @ApiOperation({
    summary: "Get static page by slug",
    description:
      "Returns the published content of a static CMS page (e.g. 'about', 'privacy-policy', 'terms'). Returns the latest published version.",
  })
  @ApiParam({
    name: "slug",
    description: "URL-safe page slug (e.g. 'about', 'privacy-policy')",
    example: "about",
  })
  @ApiOkResponse({ description: "Page content returned" })
  @ApiNotFoundResponse({ description: "Page not found" })
  async findBySlug(@Param("slug") slug: string) {
    return this.pagesService.findBySlug(slug);
  }

  @Patch(":slug")
  @Auth(UserRole.ADMIN)
  @ApiOperation({
    summary: "Update static page content",
    description:
      "Saves a new version of a static CMS page. Each update creates a version history entry. Admin only.",
  })
  @ApiParam({
    name: "slug",
    description: "URL-safe page slug to update",
    example: "about",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["content"],
      properties: {
        content: {
          type: "string",
          description: "New HTML or Markdown content for the page",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Page updated successfully" })
  @ApiNotFoundResponse({ description: "Page not found" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({ description: "Forbidden — Admin role required" })
  async update(
    @Param("slug") slug: string,
    @Body("content") content: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.pagesService.update(slug, content, userId);
  }

  @Get(":slug/versions")
  @Auth(UserRole.ADMIN)
  @ApiOperation({
    summary: "Get page version history",
    description:
      "Returns a chronological list of all saved versions of a static page, including author and timestamp. Admin only.",
  })
  @ApiParam({
    name: "slug",
    description: "URL-safe page slug",
    example: "about",
  })
  @ApiOkResponse({ description: "Version history returned" })
  @ApiNotFoundResponse({ description: "Page not found" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({ description: "Forbidden — Admin role required" })
  async getVersions(@Param("slug") slug: string) {
    return this.pagesService.getVersions(slug);
  }
}
