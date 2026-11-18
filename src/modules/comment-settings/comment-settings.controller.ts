import { Body, Controller, Get, Patch, Query } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import { CommentSettingsService } from "./comment-settings.service";
import {
  CommentOverridesQueryDto,
  UpdateCommentSettingsDto,
} from "./dto/comment-settings.dto";

@ApiTags("Comment Settings")
@Controller("comment-settings")
@Auth(UserRole.PROJECT_OWNER, UserRole.PUBLISHER, UserRole.ADMIN)
export class CommentSettingsController {
  constructor(private readonly service: CommentSettingsService) {}

  @Get()
  @ApiOperation({
    summary: "Get comment settings",
    description:
      "Returns the caller's comment settings (defaults are created on first use), " +
      "the pending-review count and the 'Current Settings' summary for the live preview.",
  })
  @ApiOkResponse({ description: "Settings returned" })
  get(@CurrentUser("sub") userId: string) {
    return this.service.get(userId);
  }

  @Patch()
  @ApiOperation({ summary: "Update comment settings (partial)" })
  @ApiOkResponse({ description: "Settings updated" })
  update(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateCommentSettingsDto,
  ) {
    return this.service.update(userId, dto);
  }

  @Get("articles")
  @ApiOperation({
    summary: "Per-article comment overrides",
    description:
      "Paginated articles with status, comment count, pending count and the per-article toggle. " +
      "Toggle with PATCH /articles/:id/comments-toggle.",
  })
  @ApiOkResponse({ description: "Overrides returned" })
  articles(
    @CurrentUser("sub") userId: string,
    @Query() query: CommentOverridesQueryDto,
  ) {
    return this.service.listArticleOverrides(userId, query);
  }
}
