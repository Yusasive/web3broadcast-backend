import { Controller, Get, Query } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { Public } from "../../common/decorators";
import { AdminSiteSettingsService } from "./admin-site-settings.service";

@ApiTags("Site Pages")
@Controller("site-pages")
export class SitePagesPublicController {
  constructor(
    private readonly adminSiteSettingsService: AdminSiteSettingsService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: "Get a published site page by URL slug",
    description:
      "Returns the published page metadata, SEO tags, and live visible sections configured in Admin Site Settings.",
  })
  @ApiQuery({ name: "slug", required: false, example: "/" })
  @ApiOkResponse({ description: "Published site page returned" })
  async getPublicPage(@Query("slug") slug = "/") {
    return this.adminSiteSettingsService.getPublicPageBySlug(slug);
  }
}
