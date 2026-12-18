import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Public } from "../../common/decorators";
import { AdminFooterService } from "./admin-footer.service";

@ApiTags("Site Footer")
@Controller("site-footer")
export class FooterPublicController {
  constructor(private readonly adminFooterService: AdminFooterService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: "Get published Site Footer configuration",
    description:
      "Returns the live footer branding, navigation columns, newsletter settings, appearance, bottom bar (with auto-updated copyright year), SEO schema flags, and visible footer social icons.",
  })
  @ApiOkResponse({ description: "Published footer configuration returned" })
  async getPublicFooter() {
    return this.adminFooterService.getPublicFooter();
  }
}
