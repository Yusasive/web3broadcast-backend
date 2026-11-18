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
  Put,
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
import { JwtPayload } from "../../common/guards";
import { CurrentUser, UserRole, Auth } from "../../common/decorators";
import { ApplyVerificationDto } from "../publisher/dto/publisher.dto";
import { ProjectOwnerAirdropsService } from "./project-owner-airdrops.service";
import {
  AirdropParticipantsQueryDto,
  AirdropReminderDto,
  ExtendAirdropDto,
  MyAirdropsQueryDto,
} from "./dto/project-owner-airdrops.dto";
import { ProjectOwnerAmbassadorService } from "./project-owner-ambassador.service";
import {
  AwardPointsDto,
  LeaderboardQueryDto,
  MessageAmbassadorsDto,
  MyProgramsQueryDto,
  ProgramPeopleQueryDto,
  ScoreApplicationDto,
} from "./dto/project-owner-ambassador.dto";
import { ProjectOwnerJobsService } from "./project-owner-jobs.service";
import {
  JobListingPeopleQueryDto,
  MessageJobApplicantsDto,
  MyJobListingsQueryDto,
} from "./dto/project-owner-jobs.dto";
import { ProjectOwnerEventsService } from "./project-owner-events.service";
import { UpdateEventDto, UpsertEventDto } from "../events/dto/event.dto";
import {
  CancelEventDto,
  EventAnnouncementDto,
  EventAttendeesQueryDto,
  EventNotesDto,
  MessageAttendeesDto,
  MyEventsQueryDto,
  SetAttendeeStatusDto,
} from "./dto/project-owner-events.dto";
import { ProjectOwnerInvitesService } from "./project-owner-invites.service";
import {
  EmailInvitesDto,
  InviteDirectoryQueryDto,
  InviteLinkQrQueryDto,
  UpdateInviteLinkDto,
} from "./dto/project-owner-invites.dto";
import { ProjectOwnerAttendeesService } from "./project-owner-attendees.service";
import {
  AttendeeNoteDto,
  AttendeesQueryDto,
  BulkCheckInDto,
  DirectMessageDto,
  EmailAttendeesDto,
  InviteAttendeesDto,
  ScanCheckInDto,
  SetRegistrationsStatusDto,
} from "./dto/project-owner-attendees.dto";
import { ProjectOwnerLifecycleService } from "./project-owner-lifecycle.service";
import { ProjectOwnerTeamService } from "./project-owner-team.service";
import { ProjectOwnerProjectService } from "./project-owner-project.service";
import {
  DeleteProjectDto,
  InviteTeamMemberDto,
  SetTeamRoleDto,
  TransferProjectDto,
  ProjectIdQueryDto,
  ReplaceAuditsDto,
  ReplaceInvestorsDto,
  ReplaceRoadmapDto,
  ReplaceTeamDto,
  UpdateProjectProfileDto,
  UpsertProjectDto,
} from "./dto/project-owner-project.dto";
import { ProjectOwnerAmbassadorApplicantsService } from "./project-owner-ambassador-applicants.service";
import {
  AmbassadorApplicantNoteDto,
  AmbassadorApplicantsQueryDto,
  EmailAmbassadorApplicantsDto,
  MarkReadDto,
  MessageAmbassadorApplicantsDto,
  SetAmbassadorApplicantStatusDto,
} from "./dto/project-owner-ambassador-applicants.dto";
import { ProjectOwnerAirdropParticipantsService } from "./project-owner-airdrop-participants.service";
import {
  AirdropParticipantsPageQueryDto,
  AllocationAdjustmentDto,
  BulkIdsMessageDto,
  BulkParticipantStatusDto,
  EmailParticipantsDto,
  OnchainDataDto,
  RefreshOnchainDto,
  SetKycDto,
  SetParticipantStatusV2Dto,
  VerifyTaskDto,
} from "./dto/project-owner-airdrop-participants.dto";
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
    private readonly airdropsService: ProjectOwnerAirdropsService,
    private readonly ambassadorService: ProjectOwnerAmbassadorService,
    private readonly jobsService: ProjectOwnerJobsService,
    private readonly eventsService: ProjectOwnerEventsService,
    private readonly attendeesService: ProjectOwnerAttendeesService,
    private readonly invitesService: ProjectOwnerInvitesService,
    private readonly projectService: ProjectOwnerProjectService,
    private readonly lifecycle: ProjectOwnerLifecycleService,
    private readonly team: ProjectOwnerTeamService,
    private readonly ambassadorApplicants: ProjectOwnerAmbassadorApplicantsService,
    private readonly airdropParticipants: ProjectOwnerAirdropParticipantsService,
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

  @Get("verification")
  @ApiOperation({
    summary: "Get verification status",
    description:
      "VERIFIED, PENDING, REJECTED (with rejectReason) or NOT_APPLIED.",
  })
  @ApiOkResponse({ description: "Verification status returned" })
  async getVerificationStatus(@CurrentUser("sub") userId: string) {
    return this.dashboardService.getVerificationStatus(userId);
  }

  @Post("verification/apply")
  @ApiOperation({
    summary: "Apply for verification",
    description:
      "Submits a verification request for admin review. Fails if already verified or already pending.",
  })
  @ApiOkResponse({ description: "Verification request submitted" })
  async applyForVerification(
    @CurrentUser("sub") userId: string,
    @Body() dto: ApplyVerificationDto,
  ) {
    return this.dashboardService.applyForVerification(userId, dto.note);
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
  // AIRDROPS
  // Create / edit / delete use POST, PATCH and DELETE /airdrops (shared).
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("airdrops")
  @ApiOperation({
    summary: "My Airdrops",
    description:
      "Stats strip (total, participants, tokens allocated, avg fill rate), the featured active " +
      "campaign with countdown, tab counts and a filtered, searched, sorted page of campaigns. " +
      "Status is one of DRAFT, UPCOMING, LIVE, PAUSED, ENDED.",
  })
  @ApiOkResponse({ description: "Airdrops returned" })
  async listAirdrops(
    @CurrentUser("sub") userId: string,
    @Query() query: MyAirdropsQueryDto,
  ) {
    return this.airdropsService.list(userId, query);
  }

  @Get("airdrops/:id")
  @ApiOperation({
    summary: "Airdrop details (Overview + Settings tabs)",
  })
  @ApiOkResponse({ description: "Airdrop details returned" })
  async getAirdrop(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.airdropsService.details(id, user.sub, user.role);
  }

  @Get("airdrops/:id/participants")
  @ApiOperation({
    summary: "Airdrop participants",
    description:
      "Paginated participants with status (PENDING, VERIFIED, REJECTED), search and per-status counts.",
  })
  @ApiOkResponse({ description: "Participants returned" })
  async getAirdropParticipants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: AirdropParticipantsQueryDto,
  ) {
    return this.airdropsService.participants(id, user.sub, user.role, query);
  }

  @Get("airdrops/:id/participants/export")
  @ApiOperation({ summary: "Export participants as CSV" })
  @ApiOkResponse({ description: "CSV file returned" })
  async exportAirdropParticipants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: AirdropParticipantsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.airdropsService.exportParticipantsCsv(
      id,
      user.sub,
      user.role,
      query,
    );
    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="airdrop-participants-${id}.csv"`,
    );
    return res.send(csv);
  }

  @Post("airdrops/:id/pause")
  @ApiOperation({ summary: "Pause a live campaign" })
  async pauseAirdrop(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.airdropsService.pause(id, user.sub, user.role);
  }

  @Post("airdrops/:id/resume")
  @ApiOperation({ summary: "Resume a paused campaign" })
  async resumeAirdrop(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.airdropsService.resume(id, user.sub, user.role);
  }

  @Patch("airdrops/:id/extend")
  @ApiOperation({ summary: "Extend the campaign deadline" })
  async extendAirdrop(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: ExtendAirdropDto,
  ) {
    return this.airdropsService.extendDeadline(
      id,
      user.sub,
      user.role,
      dto.endDate,
    );
  }

  @Post("airdrops/:id/reminder")
  @ApiOperation({
    summary: "Send a reminder to participants",
    description:
      "In-app notification to all non-rejected participants. Requires 'Allow participant messaging'.",
  })
  async remindAirdropParticipants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AirdropReminderDto,
  ) {
    return this.airdropsService.sendReminder(
      id,
      user.sub,
      user.role,
      dto.message,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // AMBASSADOR PROGRAMS
  // Create / edit / delete use POST, PATCH and DELETE /ambassador-programs (shared).
  // Applicant review uses /ambassador-programs/:id/applications.
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("ambassador-programs")
  @ApiOperation({
    summary: "My Programs",
    description:
      "Stats strip (programs, active ambassadors, pending applications, avg retention), " +
      "top ambassadors this month, tab counts and a filtered page of program cards. " +
      "Status is DRAFT, UPCOMING, OPEN or CLOSED.",
  })
  @ApiOkResponse({ description: "Programs returned" })
  async listPrograms(
    @CurrentUser("sub") userId: string,
    @Query() query: MyProgramsQueryDto,
  ) {
    return this.ambassadorService.list(userId, query);
  }

  @Get("ambassador-programs/leaderboard")
  @ApiOperation({
    summary: "Ambassador leaderboard",
    description:
      "Points ranking across your programs. period=month (default) or all.",
  })
  @ApiOkResponse({ description: "Leaderboard returned" })
  async programLeaderboard(
    @CurrentUser("sub") userId: string,
    @Query() query: LeaderboardQueryDto,
  ) {
    return this.ambassadorService.leaderboard(userId, query);
  }

  @Get("ambassador-programs/:id")
  @ApiOperation({
    summary: "Program details (Overview + Perks & Tasks tabs)",
  })
  @ApiOkResponse({ description: "Program details returned" })
  async getProgram(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.ambassadorService.details(id, user.sub, user.role);
  }

  @Get("ambassador-programs/:id/ambassadors")
  @ApiOperation({
    summary: "Program ambassadors tab",
    description:
      "Accepted, still-active ambassadors with tier and points, plus the pending count.",
  })
  async getProgramAmbassadors(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: ProgramPeopleQueryDto,
  ) {
    return this.ambassadorService.ambassadors(id, user.sub, user.role, query);
  }

  @Get("ambassador-programs/:id/applicants")
  @ApiOperation({
    summary: "Applicant picker (Message dialog)",
  })
  async getProgramApplicants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: ProgramPeopleQueryDto,
  ) {
    return this.ambassadorService.applicants(id, user.sub, user.role, query);
  }

  @Post("ambassador-programs/:id/message")
  @ApiOperation({
    summary: "Message applicants / ambassadors",
    description:
      "Sends the message into each recipient's conversation. Omit applicationIds to message all. " +
      "Requires 'Enable direct messaging' on the program.",
  })
  async messageProgramApplicants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: MessageAmbassadorsDto,
  ) {
    return this.ambassadorService.message(id, user.sub, user.role, dto);
  }

  @Post("ambassador-programs/:id/close")
  @ApiOperation({ summary: "Close a program to new applications" })
  async closeProgram(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.ambassadorService.close(id, user.sub, user.role);
  }

  @Post("ambassador-programs/:id/reopen")
  @ApiOperation({ summary: "Reopen a closed program" })
  async reopenProgram(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ambassadorService.reopen(id, user.sub, user.role);
  }

  @Post("ambassador-programs/:id/duplicate")
  @ApiOperation({ summary: "Duplicate a program as a draft" })
  async duplicateProgram(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ambassadorService.duplicate(id, user.sub, user.role);
  }

  @Post("ambassador-programs/:id/ambassadors/:applicationId/points")
  @ApiOperation({
    summary: "Award (or deduct) points",
    description:
      "Adds a point event and updates the ambassador's total and tier.",
  })
  async awardProgramPoints(
    @Param("id") id: string,
    @Param("applicationId") applicationId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AwardPointsDto,
  ) {
    return this.ambassadorService.awardPoints(
      id,
      applicationId,
      user.sub,
      user.role,
      dto,
    );
  }

  @Patch("ambassador-programs/:id/ambassadors/:applicationId/remove")
  @ApiOperation({ summary: "Remove an ambassador from the program" })
  async removeProgramAmbassador(
    @Param("id") id: string,
    @Param("applicationId") applicationId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ambassadorService.removeAmbassador(
      id,
      applicationId,
      user.sub,
      user.role,
    );
  }

  @Patch("ambassador-programs/:id/applications/:applicationId/score")
  @ApiOperation({
    summary: "Score an application",
    description:
      "Weighted by the program's scoring criteria. Applies 'auto-reject below score' if configured.",
  })
  async scoreProgramApplication(
    @Param("id") id: string,
    @Param("applicationId") applicationId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: ScoreApplicationDto,
  ) {
    return this.ambassadorService.scoreApplication(
      id,
      applicationId,
      user.sub,
      user.role,
      dto,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // JOB LISTINGS
  // Create / edit / delete use POST, PATCH and DELETE /jobs (shared).
  // Hiring-pipeline actions use /project-owner/applications/jobs/:id/*.
  // CSV export: GET /project-owner/jobs/applicants/export?jobId=
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("job-listings")
  @ApiOperation({
    summary: "Job Listings",
    description:
      "Stats strip (total, open, applicants, in interview), tab counts and a filtered, searched, " +
      "sorted page of listings. Status is DRAFT, SCHEDULED, OPEN, PAUSED or CLOSED " +
      "(the Drafts tab includes scheduled listings).",
  })
  @ApiOkResponse({ description: "Listings returned" })
  async listJobListings(
    @CurrentUser("sub") userId: string,
    @Query() query: MyJobListingsQueryDto,
  ) {
    return this.jobsService.list(userId, query);
  }

  @Get("job-listings/:id")
  @ApiOperation({ summary: "Listing details (Overview tab)" })
  async getJobListing(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.jobsService.details(id, user.sub, user.role);
  }

  @Get("job-listings/:id/pipeline")
  @ApiOperation({
    summary: "Listing hiring funnel (Pipeline tab)",
    description:
      "New, In Review, Interview, Offer (offer + decision) and Rejected counts with applicants per stage.",
  })
  async getJobListingPipeline(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.jobsService.pipeline(id, user.sub, user.role);
  }

  @Get("job-listings/:id/applicants")
  @ApiOperation({
    summary: "Listing applicants (Applicants tab and Message picker)",
  })
  async getJobListingApplicants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: JobListingPeopleQueryDto,
  ) {
    return this.jobsService.applicants(id, user.sub, user.role, query);
  }

  @Post("job-listings/:id/message")
  @ApiOperation({
    summary: "Message applicants",
    description:
      "Sends the message into each applicant's conversation. Omit applicationIds to message all. " +
      "Requires 'Allow direct messaging' on the listing.",
  })
  async messageJobApplicants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: MessageJobApplicantsDto,
  ) {
    return this.jobsService.message(id, user.sub, user.role, dto);
  }

  @Post("job-listings/:id/pause")
  @ApiOperation({ summary: "Pause a live listing" })
  async pauseJobListing(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.jobsService.pause(id, user.sub, user.role);
  }

  @Post("job-listings/:id/resume")
  @ApiOperation({ summary: "Resume a paused listing" })
  async resumeJobListing(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.jobsService.resume(id, user.sub, user.role);
  }

  @Post("job-listings/:id/duplicate")
  @ApiOperation({ summary: "Duplicate a listing as a draft" })
  async duplicateJobListing(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.jobsService.duplicate(id, user.sub, user.role);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // EVENTS
  // Events are articles with type EVENT plus an event profile. Create/update
  // them here (the wizard). Public registration is POST /articles/:id/register.
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("events")
  @ApiOperation({
    summary: "My Events",
    description:
      "Month header stats, the five status tiles and a filtered, searched page of events " +
      "(soonest first). Status is DRAFT, SCHEDULED, UPCOMING, LIVE, PAST or CANCELLED.",
  })
  @ApiOkResponse({ description: "Events returned" })
  async listEvents(
    @CurrentUser("sub") userId: string,
    @Query() query: MyEventsQueryDto,
  ) {
    return this.eventsService.list(userId, query);
  }

  @Post("events")
  @ApiOperation({
    summary: "Create an event (wizard)",
    description:
      "status DRAFT needs only a name. PUBLISHED or SCHEDULED also needs description, type, format, " +
      "start, location, agenda and speakers.",
  })
  async createEvent(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpsertEventDto,
  ) {
    return this.eventsService.create(userId, dto);
  }

  @Get("events/:id")
  @ApiOperation({
    summary:
      "Event details (Overview, Schedule, Attendees counts, Analytics, Notes)",
  })
  async getEvent(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.eventsService.details(id, user.sub, user.role);
  }

  @Patch("events/:id")
  @ApiOperation({ summary: "Update an event (partial)" })
  async updateEvent(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateEventDto,
  ) {
    return this.eventsService.update(id, user.sub, user.role, dto);
  }

  @Get("events/:id/attendees")
  @ApiOperation({
    summary: "Event attendees",
    description:
      "Registrations with status (Confirmed, Pending, Waitlisted, Cancelled) and counts.",
  })
  async getEventAttendees(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: EventAttendeesQueryDto,
  ) {
    return this.eventsService.attendees(id, user.sub, user.role, query);
  }

  @Patch("events/:id/attendees/status")
  @ApiOperation({
    summary: "Approve / cancel registrations (bulk)",
    description: "Cancelling frees a spot and promotes the waitlist.",
  })
  async setEventAttendeeStatus(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SetAttendeeStatusDto,
  ) {
    return this.eventsService.setAttendeeStatus(
      id,
      user.sub,
      user.role,
      dto.registrationIds,
      dto.status,
    );
  }

  @Get("events/:id/attendees/export")
  @ApiOperation({ summary: "Export attendees as CSV" })
  @ApiOkResponse({ description: "CSV file returned" })
  async exportEventAttendees(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: EventAttendeesQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.eventsService.exportAttendeesCsv(
      id,
      user.sub,
      user.role,
      query,
    );
    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="event-attendees-${id}.csv"`,
    );
    return res.send(csv);
  }

  @Get("events/:id/analytics")
  @ApiOperation({
    summary: "Event metrics",
    description:
      "Page views, registrations, social shares and conversion rate (registrations / views).",
  })
  async getEventAnalytics(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.eventsService.analytics(id, user.sub, user.role);
  }

  @Patch("events/:id/notes")
  @ApiOperation({ summary: "Save private internal notes" })
  async saveEventNotes(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: EventNotesDto,
  ) {
    return this.eventsService.saveNotes(id, user.sub, user.role, dto.notes);
  }

  @Post("events/:id/announce")
  @ApiOperation({
    summary: "Send an announcement",
    description:
      "In-app notification to everyone registered (confirmed, pending or waitlisted).",
  })
  async announceEvent(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: EventAnnouncementDto,
  ) {
    return this.eventsService.announce(id, user.sub, user.role, dto);
  }

  @Post("events/:id/message")
  @ApiOperation({
    summary: "Message attendees",
    description:
      "Opens (or reuses) a one-to-one conversation per attendee. Omit registrationIds for all confirmed.",
  })
  async messageEventAttendees(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: MessageAttendeesDto,
  ) {
    return this.eventsService.message(id, user.sub, user.role, dto);
  }

  @Post("events/:id/cancel")
  @ApiOperation({ summary: "Cancel an event and notify registrants" })
  async cancelEvent(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CancelEventDto,
  ) {
    return this.eventsService.cancel(id, user.sub, user.role, dto);
  }

  @Post("events/:id/duplicate")
  @ApiOperation({ summary: "Duplicate an event as a draft" })
  async duplicateEvent(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.eventsService.duplicate(id, user.sub, user.role);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ATTENDEES (across all of your events)
  // "Check-in mode" is a UI mode; the check-in endpoints below are always available.
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("attendees")
  @ApiOperation({
    summary: "Attendees page",
    description:
      "Event strip, month header, stats (total registered, confirmed, pending, waitlisted, checked in) " +
      "and a page of registrations. Filters: eventId, status (confirmed, checked_in, pending, waitlisted, cancelled), " +
      "type, month and search. Status CHECKED_IN is a confirmed registration that has checked in.",
  })
  async listAttendees(
    @CurrentUser("sub") userId: string,
    @Query() query: AttendeesQueryDto,
  ) {
    return this.attendeesService.overview(userId, query);
  }

  @Get("attendees/export")
  @ApiOperation({
    summary: "Export attendees as CSV (same filters as the list)",
  })
  @ApiOkResponse({ description: "CSV file returned" })
  async exportAttendees(
    @CurrentUser("sub") userId: string,
    @Query() query: AttendeesQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.attendeesService.exportCsv(userId, query);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="attendees-${Date.now()}.csv"`,
    );
    return res.send(csv);
  }

  @Post("attendees/email")
  @ApiOperation({
    summary: "Email attendees (Email All)",
    description:
      "Queues an email to the given registrations, or to everyone matching eventId/status (default confirmed). Max 500 per call.",
  })
  async emailAttendees(
    @CurrentUser("sub") userId: string,
    @Body() dto: EmailAttendeesDto,
  ) {
    return this.attendeesService.emailAll(userId, dto);
  }

  @Post("attendees/check-in")
  @ApiOperation({ summary: "Check in (or undo) several registrations" })
  async checkInAttendees(
    @CurrentUser() user: JwtPayload,
    @Body() dto: BulkCheckInDto,
  ) {
    return this.attendeesService.checkIn(
      dto.registrationIds,
      user.sub,
      user.role,
      dto.undo,
    );
  }

  @Post("attendees/check-in/scan")
  @ApiOperation({
    summary: "Check in by ticket code (QR scan)",
    description:
      "Returns alreadyCheckedIn=true if the ticket was scanned before.",
  })
  async scanCheckIn(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ScanCheckInDto,
  ) {
    return this.attendeesService.scan(
      dto.eventId,
      dto.ticketCode,
      user.sub,
      user.role,
    );
  }

  @Patch("attendees/status")
  @ApiOperation({
    summary: "Change registration status (bulk, across events)",
    description:
      "CONFIRMED, PENDING, WAITLISTED or CANCELLED. Respects capacity; cancelling or waitlisting promotes the waitlist.",
  })
  async setAttendeesStatus(
    @CurrentUser() user: JwtPayload,
    @Body() dto: SetRegistrationsStatusDto,
  ) {
    return this.attendeesService.setStatus(
      dto.registrationIds,
      user.sub,
      user.role,
      dto.status,
    );
  }

  // ── Invite Attendees modal ──────────────────────────────────────────────────

  @Get("events/:id/invite-link")
  @ApiOperation({
    summary: "Share Link tab",
    description:
      "Public registration link with views, registrations via the link, expiry and max uses, plus per-ticket-tier links.",
  })
  async getInviteLink(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.invitesService.linkInfo(id, user.sub, user.role);
  }

  @Patch("events/:id/invite-link")
  @ApiOperation({
    summary: "Save link settings (Expiry, Max uses, enable/disable)",
    description:
      "expiresAt: null = never expires. maxUses: null = unlimited. Applies to the public link only.",
  })
  async updateInviteLink(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateInviteLinkDto,
  ) {
    return this.invitesService.updateLink(id, user.sub, user.role, dto);
  }

  @Get("events/:id/invite-link/qr.png")
  @ApiOperation({
    summary: "QR code PNG for the public link (or a tier link with ?tier=)",
  })
  @ApiOkResponse({ description: "PNG image" })
  async getInviteLinkQr(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: InviteLinkQrQueryDto,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.invitesService.qr(
      id,
      user.sub,
      user.role,
      query.tier,
      query.size,
    );
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.send(buffer);
  }

  @Post("events/:id/invites/email")
  @ApiOperation({
    summary: "Send email invites",
    description:
      "Queues one email per recipient with a link (personal, tracked link if includePersonalLink). " +
      "Skips people already registered. attachCalendar adds an add-to-calendar link (needs API_URL). " +
      "Limited to 200 per event and 500 per organiser per day.",
  })
  async sendEmailInvites(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: EmailInvitesDto,
  ) {
    return this.invitesService.emailInvites(id, user.sub, user.role, dto);
  }

  @Get("events/:id/invites")
  @ApiOperation({
    summary: "Invite tracking",
    description: "Sent, opened and registered counts with one row per invite.",
  })
  async listEventInvites(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.invitesService.listInvites(id, user.sub, user.role);
  }

  @Post("events/:id/invites")
  @ApiOperation({
    summary: "Invite directory users (Send Invites on the Directory tab)",
    description:
      "In-app invite with a tracked link, by user id or username. Skips people already registered. " +
      "Invitees still register themselves.",
  })
  async inviteToEvent(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: InviteAttendeesDto,
  ) {
    return this.invitesService.inviteUsers(id, user.sub, user.role, dto);
  }

  @Get("events/:id/invite-directory")
  @ApiOperation({
    summary: "Directory tab",
    description:
      "Search public profiles to invite. Filters: ambassadors (accepted ambassadors), developers, analysts, " +
      "community (matched on profile title, tagline and expertise), influencers (100+ followers). " +
      "Excludes people already registered and anyone with a private profile.",
  })
  async getInviteDirectory(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: InviteDirectoryQueryDto,
  ) {
    return this.invitesService.directory(id, user.sub, user.role, query);
  }

  @Get("attendees/:registrationId")
  @ApiOperation({
    summary: "Attendee drawer (Overview + Event History)",
    description: "Also returns the quick message templates.",
  })
  async getAttendee(
    @Param("registrationId") registrationId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.attendeesService.detail(registrationId, user.sub, user.role);
  }

  @Get("attendees/:registrationId/ticket")
  @ApiOperation({ summary: "Ticket details (render the code as a QR)" })
  async getAttendeeTicket(
    @Param("registrationId") registrationId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.attendeesService.ticket(registrationId, user.sub, user.role);
  }

  @Post("attendees/:registrationId/message")
  @ApiOperation({ summary: "Send a direct message to an attendee" })
  async messageAttendee(
    @Param("registrationId") registrationId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: DirectMessageDto,
  ) {
    return this.attendeesService.message(
      registrationId,
      user.sub,
      user.role,
      dto.message,
    );
  }

  @Get("attendees/:registrationId/notes")
  @ApiOperation({ summary: "Private notes about an attendee" })
  async getAttendeeNotes(
    @Param("registrationId") registrationId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.attendeesService.notes(registrationId, user.sub, user.role);
  }

  @Post("attendees/:registrationId/notes")
  @ApiOperation({ summary: "Add a private note about an attendee" })
  async addAttendeeNote(
    @Param("registrationId") registrationId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AttendeeNoteDto,
  ) {
    return this.attendeesService.addNote(
      registrationId,
      user.sub,
      user.role,
      dto.body,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PROJECT PROFILE
  // Owner view of the profile. The public page is GET /projects/profile/:slug.
  // Every route takes an optional ?projectId= (default: your first project).
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("project")
  @ApiOperation({
    summary: "My project profile (owner view)",
    description:
      "The full profile plus completeness (score and checklist) and directory stats " +
      "(views, followers, articles, airdrops, programs, job posts, events).",
  })
  async getMyProject(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.projectService.get(user.sub, user.role, q.projectId);
  }

  @Post("project")
  @ApiOperation({
    summary: "Create a project",
    description:
      "status DRAFT needs only a name. PUBLISHED also needs description, category, networks, logo, " +
      "cover banner and tags.",
  })
  async createMyProject(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpsertProjectDto,
  ) {
    return this.projectService.create(userId, dto);
  }

  @Patch("project")
  @ApiOperation({
    summary: "Update the profile (partial)",
    description:
      "Send only the fields of the section being saved: Basic Info, Logo & Cover, Category & Tags, About, " +
      "Tokenomics, Social Links, documents or Visibility & SEO. Changing TVL, price, market cap or " +
      "circulating supply records a snapshot used for the change percentages.",
  })
  async updateMyProject(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: UpdateProjectProfileDto,
  ) {
    return this.projectService.update(user.sub, user.role, dto, q.projectId);
  }

  @Put("project/team")
  @ApiOperation({
    summary: "Save the core team (replaces the list)",
    description:
      "Entries may be people without an account; add userId to link a platform user. Array order is display order.",
  })
  async replaceMyTeam(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: ReplaceTeamDto,
  ) {
    return this.projectService.replaceTeam(
      user.sub,
      user.role,
      dto.members,
      q.projectId,
    );
  }

  @Put("project/investors")
  @ApiOperation({ summary: "Save investors (replaces the list)" })
  async replaceMyInvestors(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: ReplaceInvestorsDto,
  ) {
    return this.projectService.replaceInvestors(
      user.sub,
      user.role,
      dto.investors,
      q.projectId,
    );
  }

  @Put("project/roadmap")
  @ApiOperation({ summary: "Save the roadmap (replaces the list)" })
  async replaceMyRoadmap(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: ReplaceRoadmapDto,
  ) {
    return this.projectService.replaceRoadmap(
      user.sub,
      user.role,
      dto.items,
      q.projectId,
    );
  }

  @Put("project/audits")
  @ApiOperation({ summary: "Save security audits (replaces the list)" })
  async replaceMyAudits(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: ReplaceAuditsDto,
  ) {
    return this.projectService.replaceAudits(
      user.sub,
      user.role,
      dto.audits,
      q.projectId,
    );
  }

  @Post("project/publish")
  @ApiOperation({ summary: "Publish the profile (Publish Project)" })
  async publishMyProject(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.projectService.publish(user.sub, user.role, q.projectId);
  }

  @Post("project/unpublish")
  @ApiOperation({
    summary: "Take the profile out of the directory (back to draft)",
  })
  async unpublishMyProject(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.projectService.unpublish(user.sub, user.role, q.projectId);
  }

  @Post("project/offline")
  @ApiOperation({
    summary: "Take the profile offline",
    description:
      "Hides it from the directory and public visitors. Data is kept; restore with /project/online.",
  })
  async takeMyProjectOffline(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.projectService.takeOffline(user.sub, user.role, q.projectId);
  }

  @Post("project/online")
  @ApiOperation({ summary: "Bring an offline profile back online" })
  async bringMyProjectOnline(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.projectService.bringOnline(user.sub, user.role, q.projectId);
  }

  @Get("project/deletion-preview")
  @ApiOperation({
    summary: "What deleting the project would remove",
    description:
      "Counts of your content and applicant data, whether 'delete content' is allowed (only when this is your only project) and the restore window.",
  })
  async deletionPreview(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.lifecycle.deletionPreview(user.sub, user.role, q.projectId);
  }

  @Delete("project")
  @ApiOperation({
    summary: "Delete the project (Danger Zone)",
    description:
      "Requires the project name and your password. Soft-deletes and can be restored for 30 days, then it is purged. " +
      "deleteContent=true also deletes your articles, events, airdrops, jobs and programs, and is only allowed when this is your only project.",
  })
  async deleteMyProject(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: DeleteProjectDto,
  ) {
    return this.lifecycle.deleteProject(user.sub, user.role, dto, q.projectId);
  }

  @Post("project/restore")
  @ApiOperation({
    summary:
      "Restore a project deleted in the last 30 days (and what was deleted with it)",
  })
  async restoreMyProject(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.lifecycle.restoreProject(user.sub, user.role, q.projectId);
  }

  @Post("project/transfer")
  @ApiOperation({
    summary: "Start a project ownership transfer",
    description:
      "Requires the project name and your password. The recipient (an active project-owner account) must accept within 7 days; " +
      "nothing moves until they do. includeContent also moves your content and is only allowed when this is your only project. " +
      "Roles are not changed.",
  })
  async transferMyProject(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: TransferProjectDto,
  ) {
    return this.lifecycle.initiateTransfer(
      user.sub,
      user.role,
      dto,
      q.projectId,
    );
  }

  @Get("project/transfer")
  @ApiOperation({ summary: "The pending transfer for this project, if any" })
  async pendingTransfer(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.lifecycle.pendingTransferForProject(
      user.sub,
      user.role,
      q.projectId,
    );
  }

  @Delete("project/transfer/:id")
  @ApiOperation({ summary: "Cancel a pending transfer" })
  async cancelTransfer(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.lifecycle.cancelTransfer(id, userId);
  }

  @Post("project/team-invites")
  @ApiOperation({
    summary: "Invite a team member",
    description:
      "By userId, username or email. Existing accounts get an in-app notification; others get an email link. " +
      "The person is added to the team only after they accept (14 days). Invitations are personal: only the invited account can accept.",
  })
  async inviteTeamMember(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: InviteTeamMemberDto,
  ) {
    return this.lifecycle.inviteTeamMember(
      user.sub,
      user.role,
      dto,
      q.projectId,
    );
  }

  @Get("project/team-invites")
  @ApiOperation({ summary: "Team invitations (pending, declined, expired)" })
  async listTeamInvites(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.lifecycle.listTeamInvites(user.sub, user.role, q.projectId);
  }

  @Delete("project/team-invites/:id")
  @ApiOperation({ summary: "Cancel a pending team invitation" })
  async cancelTeamInvite(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.lifecycle.cancelTeamInvite(
      user.sub,
      user.role,
      id,
      q.projectId,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // AMBASSADOR APPLICANTS (across all of your programs)
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("ambassador-applicants/overview")
  @ApiOperation({
    summary:
      "Ambassador Applicants: header, tabs, regional coverage and combined reach",
    description:
      "Stats (total, new, in review, approved, waitlisted, rejected), program tabs with counts, the six regional " +
      "coverage tiles and the combined reach card (sums of self-reported followers, average engagement, distinct languages). " +
      "Accepts the same programId / region / search filters as the list.",
  })
  async ambassadorApplicantsOverview(
    @CurrentUser("sub") userId: string,
    @Query() query: AmbassadorApplicantsQueryDto,
  ) {
    return this.ambassadorApplicants.overview(userId, query);
  }

  @Get("ambassador-applicants")
  @ApiOperation({
    summary: "Applicant cards",
    description:
      "Filters: programId, status (new, in_review, approved, waitlisted, rejected), region, search. Sort: applied, score, reach, name.",
  })
  async listAmbassadorApplicants(
    @CurrentUser("sub") userId: string,
    @Query() query: AmbassadorApplicantsQueryDto,
  ) {
    return this.ambassadorApplicants.list(userId, query);
  }

  @Get("ambassador-applicants/export")
  @ApiOperation({
    summary: "Export applicants as CSV (same filters as the list)",
  })
  @ApiOkResponse({ description: "CSV file returned" })
  async exportAmbassadorApplicants(
    @CurrentUser("sub") userId: string,
    @Query() query: AmbassadorApplicantsQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.ambassadorApplicants.exportCsv(userId, query);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="ambassador-applicants-${Date.now()}.csv"`,
    );
    return res.send(csv);
  }

  @Post("ambassador-applicants/email")
  @ApiOperation({ summary: "Email applicants (Email All). Max 500 per call" })
  async emailAmbassadorApplicants(
    @CurrentUser("sub") userId: string,
    @Body() dto: EmailAmbassadorApplicantsDto,
  ) {
    return this.ambassadorApplicants.emailAll(userId, dto);
  }

  @Post("ambassador-applicants/message")
  @ApiOperation({
    summary: "Message selected applicants",
    description:
      "Skips programs with direct messaging turned off and reports them in `skipped`.",
  })
  async messageAmbassadorApplicants(
    @CurrentUser("sub") userId: string,
    @Body() dto: MessageAmbassadorApplicantsDto,
  ) {
    return this.ambassadorApplicants.message(
      userId,
      dto.applicationIds,
      dto.message,
    );
  }

  @Patch("ambassador-applicants/read")
  @ApiOperation({
    summary: "Mark applications as read",
    description: "Opening an applicant (GET .../:id) also marks it read.",
  })
  async markAmbassadorApplicantsRead(
    @CurrentUser("sub") userId: string,
    @Body() dto: MarkReadDto,
  ) {
    return this.ambassadorApplicants.markRead(userId, dto.applicationIds);
  }

  @Get("ambassador-applicants/:id")
  @ApiOperation({
    summary: "Applicant drawer (Overview + Reach & Platform)",
    description: "Reach figures are self-reported by the applicant.",
  })
  async getAmbassadorApplicant(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.ambassadorApplicants.detail(id, userId);
  }

  @Patch("ambassador-applicants/:id/status")
  @ApiOperation({
    summary: "Update status (New, In Review, Approve, Waitlist, Reject)",
    description:
      "Approving fails when all slots are filled. Notifies the applicant on approve, waitlist and reject.",
  })
  async setAmbassadorApplicantStatus(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: SetAmbassadorApplicantStatusDto,
  ) {
    return this.ambassadorApplicants.setStatus(
      id,
      userId,
      dto.status,
      dto.note,
    );
  }

  @Get("ambassador-applicants/:id/history")
  @ApiOperation({ summary: "Application timeline (oldest first)" })
  async ambassadorApplicantHistory(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.ambassadorApplicants.history(id, userId);
  }

  @Get("ambassador-applicants/:id/notes")
  @ApiOperation({ summary: "Internal notes" })
  async ambassadorApplicantNotes(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.ambassadorApplicants.notes(id, userId);
  }

  @Post("ambassador-applicants/:id/notes")
  @ApiOperation({ summary: "Add an internal note" })
  async addAmbassadorApplicantNote(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: AmbassadorApplicantNoteDto,
  ) {
    return this.ambassadorApplicants.addNote(id, userId, dto.body);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // AIRDROP PARTICIPANTS (across all of your campaigns)
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("airdrop-participants/overview")
  @ApiOperation({
    summary:
      "Airdrop Participants: campaign strip, stats, task completion and allocation breakdown",
    description:
      "Task completion and the allocation ring are for one campaign: the selected airdropId, else your busiest live one. " +
      "Statuses: PENDING (tasks pending), ELIGIBLE, UNDER_REVIEW, CLAIMED, DISQUALIFIED.",
  })
  async airdropParticipantsOverview(
    @CurrentUser("sub") userId: string,
    @Query() query: AirdropParticipantsPageQueryDto,
  ) {
    return this.airdropParticipants.overview(userId, query);
  }

  @Get("airdrop-participants")
  @ApiOperation({
    summary: "Participants table",
    description:
      "Filters: airdropId, status, search (name, username, email, wallet). Sort: joined, score, name, allocation.",
  })
  async listAirdropParticipantsPage(
    @CurrentUser("sub") userId: string,
    @Query() query: AirdropParticipantsPageQueryDto,
  ) {
    return this.airdropParticipants.list(userId, query);
  }

  @Get("airdrop-participants/export")
  @ApiOperation({
    summary: "Export participants as CSV (same filters as the list)",
  })
  @ApiOkResponse({ description: "CSV file returned" })
  async exportAirdropParticipantsPage(
    @CurrentUser("sub") userId: string,
    @Query() query: AirdropParticipantsPageQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.airdropParticipants.exportCsv(userId, query);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="airdrop-participants-${Date.now()}.csv"`,
    );
    return res.send(csv);
  }

  @Post("airdrop-participants/email")
  @ApiOperation({ summary: "Email participants (Email All). Max 500 per call" })
  async emailAirdropParticipants(
    @CurrentUser("sub") userId: string,
    @Body() dto: EmailParticipantsDto,
  ) {
    return this.airdropParticipants.emailAll(userId, dto);
  }

  @Post("airdrop-participants/message")
  @ApiOperation({
    summary: "Message selected participants",
    description:
      "Skips campaigns with participant messaging turned off and lists them in `skipped`.",
  })
  async messageAirdropParticipants(
    @CurrentUser("sub") userId: string,
    @Body() dto: BulkIdsMessageDto,
  ) {
    return this.airdropParticipants.message(
      userId,
      dto.participantIds,
      dto.message,
    );
  }

  @Patch("airdrop-participants/status")
  @ApiOperation({
    summary: "Change status of several participants",
    description:
      "ELIGIBLE, UNDER_REVIEW, CLAIMED and DISQUALIFIED are manual overrides. PENDING hands control back to the " +
      "automatic rules. UNDER_REVIEW and DISQUALIFIED need a reason; CLAIMED only works for eligible participants.",
  })
  async bulkSetAirdropParticipantStatus(
    @CurrentUser("sub") userId: string,
    @Body() dto: BulkParticipantStatusDto,
  ) {
    return this.airdropParticipants.setStatus(
      dto.participantIds,
      userId,
      dto.status,
      {
        reason: dto.reason,
        txHash: dto.txHash,
      },
    );
  }

  @Get("airdrop-participants/:id")
  @ApiOperation({ summary: "Participant drawer (Tasks, Allocation, On-chain)" })
  async getAirdropParticipant(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.airdropParticipants.detail(id, userId);
  }

  @Get("airdrop-participants/:id/history")
  @ApiOperation({ summary: "Activity timeline (oldest first)" })
  async airdropParticipantHistory(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.airdropParticipants.history(id, userId);
  }

  @Patch("airdrop-participants/:id/status")
  @ApiOperation({
    summary: "Mark Eligible / Disqualify / other status for one participant",
  })
  async setAirdropParticipantStatus(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: SetParticipantStatusV2Dto,
  ) {
    await this.airdropParticipants.setStatus([id], userId, dto.status, {
      reason: dto.reason,
      txHash: dto.txHash,
    });
    return this.airdropParticipants.detail(id, userId);
  }

  @Patch("airdrop-participants/:id/tasks/:taskId")
  @ApiOperation({
    summary: "Verify (or un-verify) a task",
    description:
      "Only verified tasks count toward the score. When every required task is verified the participant becomes eligible.",
  })
  async verifyAirdropTask(
    @Param("id") id: string,
    @Param("taskId") taskId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: VerifyTaskDto,
  ) {
    return this.airdropParticipants.verifyTask(
      id,
      taskId,
      userId,
      dto.verified,
    );
  }

  @Patch("airdrop-participants/:id/kyc")
  @ApiOperation({
    summary: "Mark identity verification done (the Verified column)",
  })
  async setAirdropParticipantKyc(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: SetKycDto,
  ) {
    return this.airdropParticipants.setKyc(id, userId, dto.verified);
  }

  @Patch("airdrop-participants/:id/allocation")
  @ApiOperation({
    summary: "Set bonus (e.g. referrals) and penalty for a participant",
  })
  async adjustAirdropAllocation(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: AllocationAdjustmentDto,
  ) {
    return this.airdropParticipants.adjust(id, userId, dto);
  }

  @Put("airdrop-participants/:id/onchain")
  @ApiOperation({
    summary: "Record on-chain data (wallet age, transactions, balance, staked)",
    description: "Entered by the organiser. There is no live chain lookup.",
  })
  async setAirdropParticipantOnchain(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: OnchainDataDto,
  ) {
    return this.airdropParticipants.setOnchain(id, userId, dto);
  }

  @Post("airdrop-participants/onchain/refresh")
  @ApiOperation({
    summary: "Fetch on-chain data for several participants",
    description:
      "Wallet age, transaction count, token balance and staked amount from the chain. Needs ETHERSCAN_API_KEY on the server " +
      "and an EVM network on the campaign. Also re-checks balance-based tasks and the sybil score. Max 50 per call.",
  })
  async refreshAirdropOnchainBulk(
    @CurrentUser("sub") userId: string,
    @Body() dto: RefreshOnchainDto,
  ) {
    return this.airdropParticipants.refreshOnchain(dto.participantIds, userId);
  }

  @Post("airdrop-participants/:id/onchain/refresh")
  @ApiOperation({ summary: "Fetch on-chain data for one participant" })
  async refreshAirdropOnchain(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    await this.airdropParticipants.refreshOnchain([id], userId);
    return this.airdropParticipants.detail(id, userId);
  }

  @Post("airdrop-participants/:id/claim/verify")
  @ApiOperation({
    summary: "Confirm the recorded claim transaction on-chain",
    description:
      "Checks the transaction succeeded and paid the campaign token to the participant's wallet.",
  })
  async verifyAirdropClaim(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.airdropParticipants.verifyClaim(id, userId);
  }

  @Post("airdrop-participants/:id/remind")
  @ApiOperation({
    summary: "Remind a participant to finish their tasks",
    description:
      "In-app notification listing the remaining required tasks. Once per 24 hours per participant.",
  })
  async remindAirdropParticipant(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.airdropParticipants.remind(id, userId);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TEAM (access to the dashboard)
  // Only the project owner can manage the team. Invite with POST project/team-invites.
  // ═══════════════════════════════════════════════════════════════════════════

  @Get("team")
  @ApiOperation({
    summary: "Team members and their roles",
    description:
      "The owner, everyone with a role (ADMIN, EDITOR, VIEWER) or listed without access (role null), and pending invitations. " +
      "Admins manage all content, editors create and edit, viewers are read-only.",
  })
  async getTeam(
    @CurrentUser("sub") userId: string,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.team.list(userId, q.projectId);
  }

  @Patch("team/:memberId")
  @ApiOperation({ summary: "Change a member's role (null removes access)" })
  async setTeamRole(
    @Param("memberId") memberId: string,
    @CurrentUser("sub") userId: string,
    @Query() q: ProjectIdQueryDto,
    @Body() dto: SetTeamRoleDto,
  ) {
    return this.team.setRole(userId, memberId, dto.accessRole, q.projectId);
  }

  @Delete("team/:memberId")
  @ApiOperation({ summary: "Remove a member (access and public listing)" })
  async removeTeamMember(
    @Param("memberId") memberId: string,
    @CurrentUser("sub") userId: string,
    @Query() q: ProjectIdQueryDto,
  ) {
    return this.team.remove(userId, memberId, q.projectId);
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
