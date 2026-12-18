import { Body, Controller, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import { Auth, CurrentUser } from "../../common/decorators";
import { AdminContentService } from "./admin-content.service";
import { AdminReportedContentService } from "./admin-reported-content.service";
import { ReportArticleDto } from "./dto/admin-content.dto";
import { CreatePlatformReportDto } from "./dto/admin-reported-content.dto";

@ApiTags("Moderation")
@Controller()
@Auth()
export class ContentReportsController {
  constructor(
    private readonly contentService: AdminContentService,
    private readonly reportedContentService: AdminReportedContentService,
  ) {}

  @Post("articles/:id/report")
  @ApiOperation({
    summary: "Report an article for moderation",
    description:
      "Flags a published article for admin review. If auto-hide on 10+ reports is enabled, automatically hides the article when the 10th unique report arrives.",
  })
  @ApiParam({ name: "id", description: "Article UUID" })
  @ApiOkResponse({ description: "Article reported" })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiConflictResponse({
    description: "You have already reported this article",
  })
  @ApiBadRequestResponse({ description: "Cannot report your own article" })
  async reportArticle(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ReportArticleDto,
    @CurrentUser("sub") userId: string,
  ) {
    return this.contentService.reportArticle(id, userId, dto);
  }

  @Post("reports")
  @ApiOperation({
    summary: "Report any platform content entity",
    description:
      "Flags an ARTICLE, JOB, EVENT, AIRDROP, AMBASSADOR, BOUNTY, RESEARCH, or PROJECT for the admin Reported Content queue.",
  })
  @ApiOkResponse({ description: "Content reported" })
  @ApiNotFoundResponse({ description: "Target content not found" })
  @ApiConflictResponse({
    description: "You have already reported this content",
  })
  @ApiBadRequestResponse({ description: "Cannot report your own content" })
  async createPlatformReport(
    @Body() dto: CreatePlatformReportDto,
    @CurrentUser("sub") userId: string,
  ) {
    return this.reportedContentService.createReport(userId, dto);
  }
}
