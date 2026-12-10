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
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
} from "@nestjs/swagger";
import { Request } from "express";
import { ArticlesService } from "./articles.service";
import { RegisterEventDto } from "../events/dto/event.dto";
import { JwtPayload } from "../../common/guards";
import { UserRole, Public, CurrentUser, Auth } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import {
  ArticleQueryDto,
  CreateArticleDto,
  UpdateArticleDto,
  ArticleResponseDto,
  ArticleListResponseDto,
  ToggleLikeResponseDto,
  ViewCountResponseDto,
  ToggleCommentsResponseDto,
  DeleteArticleResponseDto,
  CreateCommentDto,
  CommentListResponseDto,
  CommentResponseDto,
  CategoryResponseDto,
} from "./dto/article-query.dto";

@ApiTags("Articles")
@Controller("articles")
export class ArticlesController {
  constructor(private readonly articlesService: ArticlesService) {}

  @Post()
  @Auth(UserRole.PUBLISHER, UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: "Create an article" })
  @ApiCreatedResponse({ type: ArticleResponseDto })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  async create(
    @CurrentUser("sub") userId: string,
    @Body() data: CreateArticleDto,
  ) {
    return this.articlesService.create(userId, data);
  }

  @Get("categories")
  @Public()
  @ApiOperation({ summary: "List all article categories" })
  @ApiOkResponse({ type: [CategoryResponseDto] })
  async getCategories() {
    return this.articlesService.getCategories();
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: "List articles (filterable by type, category, author, search)",
    description:
      "Returns PUBLIC articles only; unlisted and private articles are left out. " +
      "EVENT posts are excluded unless type=EVENT is passed (see GET /events).",
  })
  @ApiOkResponse({ type: ArticleListResponseDto })
  async findAll(@Query() query: ArticleQueryDto) {
    return this.articlesService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({ summary: "Get single article by ID" })
  @ApiOkResponse({ type: ArticleResponseDto })
  @ApiNotFoundResponse({ description: "Article not found" })
  async findOne(@Param("id") id: string) {
    return this.articlesService.findOne(id);
  }

  @Patch(":id")
  @Auth(UserRole.PUBLISHER, UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: "Update own article (author or admin)" })
  @ApiOkResponse({ type: ArticleResponseDto })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own articles" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async update(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: UpdateArticleDto,
  ) {
    return this.articlesService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @Auth(UserRole.PUBLISHER, UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: "Soft delete article" })
  @ApiOkResponse({ type: DeleteArticleResponseDto })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.articlesService.remove(id, user.sub, user.role);
  }

  @Post(":id/like")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Toggle like on article" })
  @ApiOkResponse({ type: ToggleLikeResponseDto })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async toggleLike(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.articlesService.toggleLike(id, userId);
  }

  @Post(":id/save")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Toggle save (bookmark) on article",
    description:
      "Saves or unsaves an article for the authenticated user. Returns { saved: true/false }.",
  })
  @ApiOkResponse({ schema: { example: { saved: true } } })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async toggleSave(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.articlesService.toggleSave(id, userId);
  }

  @Post(":id/register")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Toggle event registration",
    description:
      "Registers or unregisters the authenticated user for a published EVENT-type article. Optional body: { tierId, walletAddress }. Returns { registered, status } where status is CONFIRMED, PENDING (approval required) or WAITLISTED. Paid and gated tickets are not supported yet.",
  })
  @ApiOkResponse({ schema: { example: { registered: true } } })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiBadRequestResponse({ description: "Article is not an event" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async toggleEventRegistration(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: RegisterEventDto,
  ) {
    return this.articlesService.toggleEventRegistration(id, userId, dto);
  }

  @Post(":id/view")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Increment view count (debounced per IP per hour)" })
  @ApiOkResponse({ type: ViewCountResponseDto })
  @ApiNotFoundResponse({ description: "Article not found" })
  async incrementView(@Param("id") id: string, @Req() req: Request) {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const user = (req as any).user;
    return this.articlesService.incrementView(id, ip, user?.sub);
  }

  @Get(":id/comments")
  @Public()
  @ApiOperation({ summary: "List threaded comments on article" })
  @ApiOkResponse({ type: CommentListResponseDto })
  @ApiNotFoundResponse({ description: "Article not found" })
  async getComments(
    @Param("id") id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.articlesService.getComments(id, query);
  }

  @Post(":id/comments")
  @Auth()
  @ApiOperation({ summary: "Post comment on article" })
  @ApiCreatedResponse({ type: CommentResponseDto })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiForbiddenResponse({
    description: "Comments are disabled for this article",
  })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async createComment(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.articlesService.createComment(
      id,
      userId,
      dto.body,
      dto.parentId,
      dto.isAnonymous,
    );
  }

  @Post(":id/comments/:commentId/like")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Like / unlike a comment (toggle)" })
  @ApiOkResponse({ description: "Returns { liked, likesCount }" })
  @ApiForbiddenResponse({ description: "Reactions are disabled" })
  async toggleCommentLike(
    @Param("id") id: string,
    @Param("commentId") commentId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.articlesService.toggleCommentLike(id, commentId, userId);
  }

  @Get(":id/preview")
  @Auth(UserRole.PUBLISHER, UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Preview an article (author/admin, any status including drafts)",
  })
  @ApiOkResponse({ type: ArticleResponseDto })
  async preview(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.articlesService.getPreview(id, user.sub, user.role);
  }

  @Get(":id/history")
  @Auth(UserRole.PUBLISHER, UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary:
      "Revision history (explicit saves, schedules and publishes; last 50)",
  })
  async history(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.articlesService.getHistory(id, user.sub, user.role);
  }

  @Get(":id/history/:revisionId")
  @Auth(UserRole.PUBLISHER, UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: "Get a full revision snapshot" })
  async revision(
    @Param("id") id: string,
    @Param("revisionId") revisionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.articlesService.getRevision(
      id,
      revisionId,
      user.sub,
      user.role,
    );
  }

  @Post(":id/history/:revisionId/restore")
  @Auth(UserRole.PUBLISHER, UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Restore a revision (article becomes a draft)" })
  async restore(
    @Param("id") id: string,
    @Param("revisionId") revisionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.articlesService.restoreRevision(
      id,
      revisionId,
      user.sub,
      user.role,
    );
  }

  @Patch(":id/comments-toggle")
  @Auth()
  @ApiOperation({ summary: "Toggle comments on/off for an article" })
  @ApiOkResponse({ type: ToggleCommentsResponseDto })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async toggleComments(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.articlesService.toggleComments(id, user.sub, user.role);
  }
}
