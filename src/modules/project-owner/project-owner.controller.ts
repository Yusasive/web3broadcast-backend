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
  Res,
} from "@nestjs/common";
import {
  ApiForbiddenResponse,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Response } from "express";
import { CurrentUser, UserRole, Auth } from "../../common/decorators";
import { ProjectOwnerDashboardService } from "./project-owner-dashboard.service";
import { ProjectOwnerArticlesService } from "./project-owner-articles.service";
import { ProjectOwnerApplicationsService } from "./project-owner-applications.service";
import { ProjectOwnerCommentsService } from "./project-owner-comments.service";
import { ProjectOwnerJobApplicantsService } from "./project-owner-job-applicants.service";
import { ProjectOwnerApplicantDetailService } from "./project-owner-applicant-detail.service";
import {
  AddApplicationNoteDto,
  ApplicationsQueryDto,
  ArticlesQueryDto,
  CommentsQueryDto,
  EmailApplicantsDto,
  FlagCommentDto,
  JobApplicantsQueryDto,
  ResolveRescheduleDto,
  SetInterviewDto,
  UpdateAmbassadorApplicationStatusDto,
  UpdateJobApplicationStageDto,
} from "./dto/project-owner.dto";

@ApiTags("Project Owner")
@Controller("project-owner")
@Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
@ApiUnauthorizedResponse({ description: "Unauthorized" })
@ApiForbiddenResponse({ description: "Project owner role required" })
export class ProjectOwnerController {
  constructor(
    private readonly dashboardService: ProjectOwnerDashboardService,
    private readonly articlesService: ProjectOwnerArticlesService,
    private readonly applicationsService: ProjectOwnerApplicationsService,
    private readonly commentsService: ProjectOwnerCommentsService,
    private readonly jobApplicantsService: ProjectOwnerJobApplicantsService,
    private readonly applicantDetailService: ProjectOwnerApplicantDetailService,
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
      "ambassador program progress (count vs cap), recent messages (last 5 conversations " +
      "with unread counts), and recent posts & publish activity (last 5 articles).",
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

  // ═══════════════════════════════════════════════════════════════════════════
  // JOB APPLICANT DETAIL
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("applications/jobs/:id")
  @ApiOperation({
    summary: "Get full applicant detail",
    description:
      "Returns applicant contact info, stage, match score/breakdown, skills " +
      "match, cover letter, resume key, interview info, and conversation ID " +
      "— everything needed for the applicant detail drawer.",
  })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiOkResponse({ description: "Applicant detail returned" })
  async getApplicantDetail(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.applicantDetailService.getDetail(appId, userId);
  }

  @Get("applications/jobs/:id/resume")
  @ApiOperation({
    summary: "Get a presigned download URL for the applicant's resume",
  })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiOkResponse({ description: "Presigned resume URL returned" })
  async getApplicantResume(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.applicantDetailService.getResumeUrl(appId, userId);
  }

  @Patch("applications/jobs/:id/advance")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Advance an application to the next pipeline stage",
    description: "APPLIED → SCREENING → INTERVIEW → OFFER → DECISION.",
  })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiOkResponse({ description: "Application advanced" })
  async advanceApplication(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.applicantDetailService.advanceStage(appId, userId);
  }

  @Patch("applications/jobs/:id/check-in")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mark an interview applicant as checked in" })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiOkResponse({ description: "Applicant checked in" })
  async checkInApplicant(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.applicantDetailService.checkIn(appId, userId);
  }

  @Patch("applications/jobs/:id/reschedule/:rescheduleId")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Approve or reject an applicant's interview reschedule request",
    description:
      "Approving updates the application's interview date to the requested date " +
      "and resets the check-in flag. Rejecting leaves the current interview date unchanged.",
  })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiParam({ name: "rescheduleId", description: "InterviewReschedule UUID" })
  @ApiBody({ type: ResolveRescheduleDto })
  @ApiOkResponse({ description: "Reschedule request resolved" })
  async resolveReschedule(
    @Param("id") appId: string,
    @Param("rescheduleId") rescheduleId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: ResolveRescheduleDto,
  ) {
    return this.applicantDetailService.resolveReschedule(
      appId,
      rescheduleId,
      userId,
      dto,
    );
  }

  @Get("applications/jobs/:id/notes")
  @ApiOperation({ summary: "List internal notes on an application" })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiOkResponse({ description: "Notes returned" })
  async listApplicantNotes(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.applicantDetailService.listNotes(appId, userId);
  }

  @Post("applications/jobs/:id/notes")
  @ApiOperation({ summary: "Add an internal note to an application" })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiBody({ type: AddApplicationNoteDto })
  @ApiOkResponse({ description: "Note added" })
  async addApplicantNote(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: AddApplicationNoteDto,
  ) {
    return this.applicantDetailService.addNote(appId, userId, dto);
  }

  @Get("applications/jobs/:id/history")
  @ApiOperation({
    summary: "List the stage/activity history of an application",
  })
  @ApiParam({ name: "id", description: "JobApplication UUID" })
  @ApiOkResponse({ description: "History returned" })
  async getApplicantHistory(
    @Param("id") appId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.applicantDetailService.listHistory(appId, userId);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // JOB APPLICANTS
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("jobs/applicants/overview")
  @ApiOperation({
    summary: "Job applicants dashboard overview",
    description:
      "Returns stat bucket counts (all, new, in review, interviewing, offer " +
      "extended, rejected) and a per-job breakdown with applicant counts, " +
      "for all of the owner's job postings.",
  })
  @ApiOkResponse({ description: "Overview returned" })
  async getJobApplicantsOverview(@CurrentUser("sub") userId: string) {
    return this.jobApplicantsService.getOverview(userId);
  }

  @Get("jobs/applicants")
  @ApiOperation({
    summary: "List job applicants across all of the owner's job postings",
    description:
      "Paginated, searchable, filterable (by job or stage) table of applicants " +
      "with match score, location, and contact email.",
  })
  @ApiQuery({ name: "jobId", required: false })
  @ApiQuery({
    name: "stage",
    enum: [
      "APPLIED",
      "SCREENING",
      "INTERVIEW",
      "OFFER",
      "DECISION",
      "REJECTED",
    ],
    required: false,
  })
  @ApiOkResponse({ description: "Applicants list returned" })
  async listJobApplicants(
    @CurrentUser("sub") userId: string,
    @Query() query: JobApplicantsQueryDto,
  ) {
    return this.jobApplicantsService.listApplicants(userId, query);
  }

  @Get("jobs/applicants/export")
  @ApiOperation({
    summary: "Export job applicants as CSV",
    description:
      "Exports the applicants matching the given search/jobId/stage filters as a CSV file.",
  })
  @ApiQuery({ name: "jobId", required: false })
  @ApiQuery({
    name: "stage",
    enum: [
      "APPLIED",
      "SCREENING",
      "INTERVIEW",
      "OFFER",
      "DECISION",
      "REJECTED",
    ],
    required: false,
  })
  @ApiOkResponse({ description: "CSV file returned" })
  async exportJobApplicants(
    @CurrentUser("sub") userId: string,
    @Query() query: JobApplicantsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.jobApplicantsService.exportCsv(userId, query);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="job-applicants-${Date.now()}.csv"`,
    );
    return res.send(csv);
  }

  @Post("jobs/applicants/email")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Bulk email applicants",
    description:
      "Sends the given subject/message to a specific set of applicants " +
      "(applicationIds) or to everyone matching search/jobId/stage.",
  })
  @ApiBody({ type: EmailApplicantsDto })
  @ApiOkResponse({ description: "Emails queued" })
  async emailJobApplicants(
    @CurrentUser("sub") userId: string,
    @Body() dto: EmailApplicantsDto,
  ) {
    return this.jobApplicantsService.emailApplicants(userId, dto);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // COMMENTS MODERATION
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("comments")
  @ApiOperation({
    summary: "List comments on the project owner's articles",
    description:
      "Returns paginated comments across all of the owner's articles with commenter profile. " +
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
    return this.commentsService.getComments(userId, query);
  }

  @Patch("comments/:id/approve")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Approve a comment",
    description:
      "Makes a PENDING comment visible publicly. Used when the article has " +
      '"Review comments before they appear publicly" enabled.',
  })
  @ApiParam({ name: "id", description: "Comment UUID" })
  @ApiOkResponse({ description: "Comment approved" })
  async approveComment(
    @Param("id") commentId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.commentsService.approveComment(commentId, userId);
  }

  @Patch("comments/:id/flag")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Flag a comment for review" })
  @ApiParam({ name: "id", description: "Comment UUID" })
  @ApiBody({ type: FlagCommentDto })
  @ApiOkResponse({ description: "Comment flagged" })
  async flagComment(
    @Param("id") commentId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: FlagCommentDto,
  ) {
    return this.commentsService.flagComment(commentId, userId, dto);
  }

  @Patch("comments/:id/spam")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mark a comment as spam" })
  @ApiParam({ name: "id", description: "Comment UUID" })
  @ApiOkResponse({ description: "Comment marked as spam" })
  async markCommentSpam(
    @Param("id") commentId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.commentsService.markCommentSpam(commentId, userId);
  }

  @Delete("comments/:id")
  @ApiOperation({ summary: "Delete a comment from the owner's article" })
  @ApiParam({ name: "id", description: "Comment UUID" })
  @ApiOkResponse({ description: "Comment deleted" })
  async deleteComment(
    @Param("id") commentId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.commentsService.deleteComment(commentId, userId);
  }
}
