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
  ApiBadRequestResponse,
} from "@nestjs/swagger";
import { Request } from "express";
import { ArticlesService } from "./articles.service";
import { JwtAuthGuard, JwtPayload } from "../../common/guards";
import { RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    UserRole.PUBLISHER,
    UserRole.PROJECT_OWNER,
    UserRole.RESEARCHER,
    UserRole.ADMIN,
  )
  @ApiBearerAuth("access-token")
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
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Update own article (author or admin)" })
  @ApiOkResponse({ type: ArticleResponseDto })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own articles" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async update(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() data: UpdateArticleDto,
  ) {
    return this.articlesService.update(id, userId, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Soft delete article" })
  @ApiOkResponse({ type: DeleteArticleResponseDto })
  @ApiNotFoundResponse({ description: "Article not found" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.articlesService.remove(id, user.sub, user.role);
  }

  @Post(":id/like")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
    );
  }

  @Patch(":id/comments-toggle")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
