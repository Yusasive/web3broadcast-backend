import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
} from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators";
import { JwtAuthGuard } from "../../common/guards";
import { Roles, UserRole } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Public } from "../../common/decorators/public.decorator";
import { PublisherService } from "./publisher.service";
import { PublisherAnalyticsService } from "./publisher-analytics.service";
import { PublisherProfileService } from "./publisher-profile.service";
import { PublisherSettingsService } from "./publisher-settings.service";
import {
  AnalyticsQueryDto,
  ArticlesQueryDto,
  CommentsQueryDto,
  FlagCommentDto,
  FollowersQueryDto,
  ParticipationsQueryDto,
  RecordReadSessionDto,
  UpdatePublisherNotificationsDto,
  UpdatePublisherPrivacyDto,
  UpdatePublishingRefsDto,
} from "./dto/publisher.dto";

@ApiTags("Publisher")
@Controller("publisher")
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth("access-token")
@ApiUnauthorizedResponse({ description: "Unauthorized" })
@ApiForbiddenResponse({ description: "Publisher role required" })
export class PublisherController {
  constructor(
    private readonly publisherService: PublisherService,
    private readonly analyticsService: PublisherAnalyticsService,
    private readonly profileService: PublisherProfileService,
    private readonly settingsService: PublisherSettingsService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  // DASHBOARD
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("dashboard/overview")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Publisher dashboard overview",
    description:
      "Returns monthly article KPIs, reader reach, active applications, " +
      "recent activity timeline, recent articles, and top-performing articles " +
      "with monthly view and comment breakdowns.",
  })
  @ApiOkResponse({ description: "Dashboard overview returned" })
  async getOverview(@CurrentUser("sub") userId: string) {
    return this.publisherService.getOverview(userId);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PUBLIC PROFILE
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("profile/:username")
  @Public()
  @ApiOperation({
    summary: "Get publisher public profile",
    description:
      "Returns a publisher's public profile including stats, badges, wallet addresses " +
      "(if displayWallet is enabled), and activity timeline (if showActivityHistory is enabled). " +
      "Respects the publisher's privacy settings.",
  })
  @ApiParam({ name: "username", description: "Publisher username" })
  @ApiOkResponse({ description: "Public profile returned" })
  async getPublicProfile(
    @Param("username") username: string,
    @CurrentUser("sub") viewerId: string,
  ) {
    return this.profileService.getPublicProfile(username, viewerId);
  }

  @Post("profile/:username/follow")
  @HttpCode(HttpStatus.OK)
  @Roles(
    UserRole.PUBLISHER,
    UserRole.INDIVIDUAL,
    UserRole.RESEARCHER,
    UserRole.PROJECT_OWNER,
    UserRole.ADMIN,
  )
  @ApiOperation({
    summary: "Follow or unfollow a publisher",
    description: "Toggles follow state. Returns { following: true/false }.",
  })
  @ApiParam({
    name: "username",
    description: "Publisher username to follow/unfollow",
  })
  @ApiOkResponse({ description: "Follow state toggled" })
  async toggleFollow(
    @Param("username") username: string,
    @CurrentUser("sub") followerId: string,
  ) {
    return this.profileService.toggleFollow(username, followerId);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ARTICLES MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("articles")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "List publisher's articles",
    description:
      "Paginated list of all articles owned by the publisher. Supports search and status filtering.",
  })
  @ApiOkResponse({ description: "Article list returned" })
  async getArticles(
    @CurrentUser("sub") userId: string,
    @Query() query: ArticlesQueryDto,
  ) {
    return this.publisherService.getArticles(userId, query);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ANALYTICS
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("analytics")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Analytics KPI overview",
    description:
      "Returns total reads, unique reads, engagement, and average read time " +
      "with period-over-period change percentages.",
  })
  @ApiQuery({
    name: "period",
    enum: ["7d", "30d", "90d", "12m"],
    required: false,
  })
  @ApiOkResponse({ description: "Analytics KPIs returned" })
  async getAnalyticsOverview(
    @CurrentUser("sub") userId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getOverview(userId, query.period as any);
  }

  @Get("analytics/reads-over-time")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Reads over time (daily chart data)",
    description: "Returns per-day read and unique-read counts for charting.",
  })
  @ApiQuery({
    name: "period",
    enum: ["7d", "30d", "90d", "12m"],
    required: false,
  })
  @ApiOkResponse({ description: "Daily reads chart data returned" })
  async getReadsOverTime(
    @CurrentUser("sub") userId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getReadsOverTime(userId, query.period as any);
  }

  @Get("analytics/content-insights")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Per-article content insights",
    description:
      "Returns per-article breakdown of views, unique readers, avg read time, " +
      "completion rate, comments, and likes.",
  })
  @ApiQuery({
    name: "period",
    enum: ["7d", "30d", "90d", "12m"],
    required: false,
  })
  @ApiOkResponse({ description: "Content insights returned" })
  async getContentInsights(
    @CurrentUser("sub") userId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getContentInsights(
      userId,
      query.period as any,
    );
  }

  @Get("analytics/engagement")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Engagement breakdown",
    description:
      "Breaks down engagement into comments, likes, and shares with change percentages.",
  })
  @ApiQuery({
    name: "period",
    enum: ["7d", "30d", "90d", "12m"],
    required: false,
  })
  @ApiOkResponse({ description: "Engagement breakdown returned" })
  async getEngagement(
    @CurrentUser("sub") userId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getEngagementBreakdown(
      userId,
      query.period as any,
    );
  }

  @Get("analytics/top-articles")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Top performing articles",
    description:
      "Returns the top articles ranked by total views with period-specific view counts.",
  })
  @ApiQuery({
    name: "period",
    enum: ["7d", "30d", "90d", "12m"],
    required: false,
  })
  @ApiOkResponse({ description: "Top articles returned" })
  async getTopArticles(
    @CurrentUser("sub") userId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getTopArticles(userId, query.period as any);
  }

  @Post("articles/:articleId/read")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Record a read session (public)",
    description:
      "Called by the frontend when a reader finishes or leaves an article. " +
      "Records read time and scroll completion for analytics. " +
      "Uses sessionId to deduplicate — subsequent calls update the existing record.",
  })
  @ApiParam({ name: "articleId", description: "Article UUID" })
  @ApiBody({ type: RecordReadSessionDto })
  @ApiOkResponse({ description: "Read session recorded" })
  async recordReadSession(
    @Param("articleId") articleId: string,
    @Body() dto: RecordReadSessionDto,
  ) {
    return this.publisherService.recordReadSession(articleId, dto);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // FOLLOWERS
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("followers")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Get followers list with KPIs",
    description:
      "Returns paginated follower list with full profile details and KPI metrics " +
      "(total, new this month, new last month, growth %).",
  })
  @ApiOkResponse({ description: "Followers list returned" })
  async getFollowers(
    @CurrentUser("sub") userId: string,
    @Query() query: FollowersQueryDto,
  ) {
    return this.publisherService.getFollowers(userId, query);
  }

  @Get("followers/interests")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Audience interest insights",
    description:
      "Infers follower interests from engagement-weighted article tags and categories. " +
      "Useful for understanding what content resonates most.",
  })
  @ApiOkResponse({ description: "Audience interests returned" })
  async getAudienceInterests(@CurrentUser("sub") userId: string) {
    return this.publisherService.getAudienceInterests(userId);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PARTICIPATIONS
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("participations")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Publisher's participations (programs, grants, airdrops)",
    description:
      "Lists ambassador program applications and airdrop/bounty/testnet participations. " +
      "Filter by: active (pending/accepted), completed (finished), rejected (declined/withdrawn).",
  })
  @ApiQuery({
    name: "status",
    enum: ["active", "completed", "rejected"],
    required: false,
  })
  @ApiOkResponse({ description: "Participations list returned" })
  async getParticipations(
    @CurrentUser("sub") userId: string,
    @Query() query: ParticipationsQueryDto,
  ) {
    return this.publisherService.getParticipations(userId, query);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // COMMENTS MODERATION
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("comments")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "List comments on publisher's articles",
    description:
      "Returns paginated comments across all publisher articles with commenter profile. " +
      "Filter by status: PENDING, APPROVED, FLAGGED, SPAM.",
  })
  @ApiQuery({
    name: "status",
    enum: ["PENDING", "APPROVED", "FLAGGED", "SPAM"],
    required: false,
  })
  @ApiOkResponse({ description: "Comments list returned" })
  async getComments(
    @CurrentUser("sub") userId: string,
    @Query() query: CommentsQueryDto,
  ) {
    return this.publisherService.getComments(userId, query);
  }

  @Patch("comments/:id/approve")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({ summary: "Approve a comment" })
  @ApiParam({ name: "id", description: "Comment UUID" })
  @ApiOkResponse({ description: "Comment approved" })
  async approveComment(
    @Param("id") commentId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.publisherService.approveComment(commentId, userId);
  }

  @Patch("comments/:id/flag")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({ summary: "Flag a comment for review" })
  @ApiParam({ name: "id", description: "Comment UUID" })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        reason: { type: "string", example: "Contains misleading information" },
      },
    },
  })
  @ApiOkResponse({ description: "Comment flagged" })
  async flagComment(
    @Param("id") commentId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: FlagCommentDto,
  ) {
    return this.publisherService.flagComment(commentId, userId, dto);
  }

  @Patch("comments/:id/spam")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({ summary: "Mark a comment as spam" })
  @ApiParam({ name: "id", description: "Comment UUID" })
  @ApiOkResponse({ description: "Comment marked as spam" })
  async markCommentSpam(
    @Param("id") commentId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.publisherService.markCommentSpam(commentId, userId);
  }

  @Delete("comments/:id")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({ summary: "Delete a comment from publisher's article" })
  @ApiParam({ name: "id", description: "Comment UUID" })
  @ApiOkResponse({ description: "Comment deleted" })
  async deleteComment(
    @Param("id") commentId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.publisherService.deleteComment(commentId, userId);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SETTINGS — Publisher-specific tabs
  // (Profile Info, Account/Security, Wallet, Appearance, Danger Zone
  //  are handled by /settings/* in the IndividualSettingsModule)
  // ═══════════════════════════════════════════════════════════════════════════

  // ── Publishing References ──────────────────────────────────────────────────

  @Get("settings/publishing")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Get publishing references",
    description:
      "Returns display-as-verified, allow-collaborators, and auto-publish toggles.",
  })
  @ApiOkResponse({ description: "Publishing preferences returned" })
  async getPublishingRefs(@CurrentUser("sub") userId: string) {
    return this.settingsService.getPublishingRefs(userId);
  }

  @Patch("settings/publishing")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Update publishing references",
    description:
      "Toggle Display as Verified Publisher, Allow Collaborators, and Auto Publish Articles.",
  })
  @ApiBody({ type: UpdatePublishingRefsDto })
  @ApiOkResponse({ description: "Publishing preferences updated" })
  async updatePublishingRefs(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdatePublishingRefsDto,
  ) {
    return this.settingsService.updatePublishingRefs(userId, dto);
  }

  // ── Privacy & Visibility (extended for publishers) ─────────────────────────

  @Get("settings/privacy")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Get publisher privacy & visibility settings",
    description:
      "Returns publicProfile, displayWallet, showActivityHistory, and showMetrics toggles.",
  })
  @ApiOkResponse({ description: "Privacy settings returned" })
  async getPublisherPrivacy(@CurrentUser("sub") userId: string) {
    return this.settingsService.getPublisherPrivacy(userId);
  }

  @Patch("settings/privacy")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Update publisher privacy & visibility",
    description:
      "Toggle Public Profile, Display Wallet, Show Activity, and Show Metrics.",
  })
  @ApiBody({ type: UpdatePublisherPrivacyDto })
  @ApiOkResponse({ description: "Privacy settings updated" })
  async updatePublisherPrivacy(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdatePublisherPrivacyDto,
  ) {
    return this.settingsService.updatePublisherPrivacy(userId, dto);
  }

  // ── Notification Preferences (publisher-specific types) ────────────────────

  @Get("settings/notifications")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Get publisher notification preferences",
    description:
      "Controls content engagement alerts, platform announcements, collaboration invitations, " +
      "and approved articles alerts.",
  })
  @ApiOkResponse({ description: "Notification preferences returned" })
  async getPublisherNotifications(@CurrentUser("sub") userId: string) {
    return this.settingsService.getPublisherNotifications(userId);
  }

  @Patch("settings/notifications")
  @Roles(UserRole.PUBLISHER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Update publisher notification preferences",
    description:
      "Toggle notifications for: content engagement, platform announcements, " +
      "collaboration invitations, and approved articles.",
  })
  @ApiBody({ type: UpdatePublisherNotificationsDto })
  @ApiOkResponse({ description: "Notification preferences updated" })
  async updatePublisherNotifications(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdatePublisherNotificationsDto,
  ) {
    return this.settingsService.updatePublisherNotifications(userId, dto);
  }
}
