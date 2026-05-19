import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators";
import { JwtAuthGuard } from "../../common/guards";
import { Roles, UserRole } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { ProjectOwnerDashboardService } from "./project-owner-dashboard.service";
import { ProjectOwnerArticlesService } from "./project-owner-articles.service";
import { ProjectOwnerApplicationsService } from "./project-owner-applications.service";
import {
  ApplicationsQueryDto,
  ArticlesQueryDto,
  SetInterviewDto,
  UpdateAmbassadorApplicationStatusDto,
  UpdateJobApplicationStageDto,
} from "./dto/project-owner.dto";

@ApiTags("Project Owner")
@Controller("project-owner")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
@ApiBearerAuth("access-token")
@ApiUnauthorizedResponse({ description: "Unauthorized" })
@ApiForbiddenResponse({ description: "Project owner role required" })
export class ProjectOwnerController {
  constructor(
    private readonly dashboardService: ProjectOwnerDashboardService,
    private readonly articlesService: ProjectOwnerArticlesService,
    private readonly applicationsService: ProjectOwnerApplicationsService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  // OVERVIEW
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("dashboard/overview")
  @ApiOperation({
    summary: "Project owner dashboard overview",
    description:
      "Returns KPIs (articles this/last month, published articles, airdrop participants, " +
      "ambassador applicants, job applications), recent activity timeline, active listings " +
      "across all programs (jobs, airdrops, ambassador programs), last 8 applicants, " +
      "and ambassador program progress (count vs cap).",
  })
  @ApiOkResponse({ description: "Dashboard overview returned" })
  async getOverview(@CurrentUser("sub") userId: string) {
    return this.dashboardService.getOverview(userId);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ARTICLES
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("articles")
  @ApiOperation({
    summary: "List project owner's articles",
    description:
      "Paginated list of all articles authored by the project owner. " +
      "Supports full-text search (title / summary / tag) and status filtering.",
  })
  @ApiQuery({
    name: "status",
    enum: ["DRAFT", "PUBLISHED", "SCHEDULED"],
    required: false,
  })
  @ApiOkResponse({ description: "Article list returned" })
  async getArticles(
    @CurrentUser("sub") userId: string,
    @Query() query: ArticlesQueryDto,
  ) {
    return this.articlesService.getArticles(userId, query);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // APPLICATIONS
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("applications")
  @ApiOperation({
    summary: "List all applications across all programs",
    description:
      "Unified paginated view of job applications and ambassador program applications " +
      "for all programs owned by this project owner. " +
      "Filter by type (JOB | AMBASSADOR) and statusGroup (active | completed | rejected). " +
      "Search matches applicant first name, last name, username, or program title.",
  })
  @ApiQuery({ name: "type", enum: ["JOB", "AMBASSADOR"], required: false })
  @ApiQuery({
    name: "statusGroup",
    enum: ["active", "completed", "rejected"],
    required: false,
  })
  @ApiOkResponse({ description: "Applications list returned" })
  async listApplications(
    @CurrentUser("sub") userId: string,
    @Query() query: ApplicationsQueryDto,
  ) {
    return this.applicationsService.listApplications(userId, query);
  }

  @Patch("applications/jobs/:id/stage")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Advance a job application's pipeline stage",
    description:
      "Valid stages: APPLIED → SCREENING → INTERVIEW → OFFER → DECISION. " +
      "Only the job owner may update stages.",
  })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiBody({ type: UpdateJobApplicationStageDto })
  @ApiOkResponse({ description: "Application stage updated" })
  async updateJobApplicationStage(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateJobApplicationStageDto,
  ) {
    return this.applicationsService.updateJobApplicationStage(
      appId,
      userId,
      dto,
    );
  }

  @Patch("applications/jobs/:id/interview")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Schedule an interview for a job application",
    description:
      "Sets interview date and optional location. Automatically moves the stage to INTERVIEW.",
  })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiBody({ type: SetInterviewDto })
  @ApiOkResponse({ description: "Interview scheduled" })
  async setInterview(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: SetInterviewDto,
  ) {
    return this.applicationsService.setInterview(appId, userId, dto);
  }

  @Patch("applications/ambassador/:id/status")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Update an ambassador application's status",
    description:
      "Allowed values: review | accepted | rejected. " +
      "Only the program owner may update status.",
  })
  @ApiParam({ name: "id", description: "AmbassadorApplication UUID" })
  @ApiBody({ type: UpdateAmbassadorApplicationStatusDto })
  @ApiOkResponse({ description: "Ambassador application status updated" })
  async updateAmbassadorApplicationStatus(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateAmbassadorApplicationStatusDto,
  ) {
    return this.applicationsService.updateAmbassadorApplicationStatus(
      appId,
      userId,
      dto,
    );
  }
}
