import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Res,
} from "@nestjs/common";
import { Response } from "express";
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
  ApiAcceptedResponse,
  ApiParam,
  ApiQuery,
} from "@nestjs/swagger";
import { JobsService } from "./jobs.service";
import { JwtAuthGuard, JwtPayload } from "../../common/guards";
import { RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import { CreateJobDto, JobQueryDto, UpdateJobDto } from "./dto/job.dto";
import { ExportsService, ExportFormat } from "../exports/exports.service";
import { ShareService } from "../exports/share.service";

@ApiTags("Jobs")
@Controller("jobs")
export class JobsController {
  constructor(
    private readonly jobsService: JobsService,
    private readonly exportsService: ExportsService,
    private readonly shareService: ShareService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Post a new job listing",
    description:
      "Creates a new job listing. Only Project Owners and Admins can post jobs.",
  })
  @ApiCreatedResponse({ description: "Job listing created successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({
    description: "Forbidden — Project Owner or Admin role required",
  })
  async create(@CurrentUser("sub") userId: string, @Body() data: CreateJobDto) {
    return this.jobsService.create(userId, data);
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: "List job listings",
    description:
      "Returns a paginated list of jobs. Supports filtering by employment type, location type (remote/onsite/hybrid), category, keyword search, and publish status.",
  })
  @ApiOkResponse({ description: "Paginated list of job listings" })
  async findAll(@Query() query: JobQueryDto) {
    return this.jobsService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({
    summary: "Get job details",
    description:
      "Returns the full detail of a single job listing including description, requirements, compensation, and application instructions.",
  })
  @ApiParam({ name: "id", description: "UUID of the job listing" })
  @ApiOkResponse({ description: "Job details returned successfully" })
  @ApiNotFoundResponse({ description: "Job not found" })
  async findOne(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.jobsService.findOne(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update job listing",
    description:
      "Partially updates an existing job listing. The requesting user must be the job owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the job listing" })
  @ApiOkResponse({ description: "Job updated successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Job not found" })
  @ApiForbiddenResponse({
    description: "You can only edit your own job listings",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: UpdateJobDto,
  ) {
    return this.jobsService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Soft delete job listing",
    description:
      "Marks a job listing as deleted. The requesting user must be the job owner or an Admin. Data is not permanently removed.",
  })
  @ApiParam({ name: "id", description: "UUID of the job listing" })
  @ApiOkResponse({ description: "Job deleted successfully" })
  @ApiNotFoundResponse({ description: "Job not found" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async remove(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.jobsService.remove(id, user.sub, user.role);
  }

  @Post(":id/apply")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.INDIVIDUAL, UserRole.PUBLISHER)
  @ApiBearerAuth("access-token")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Submit job application",
    description:
      "Submits an application for the specified job. Available to Individual and Publisher roles only. The request body structure varies per job listing.",
  })
  @ApiParam({ name: "id", description: "UUID of the job listing" })
  @ApiCreatedResponse({ description: "Application submitted successfully" })
  @ApiBadRequestResponse({ description: "Already applied or validation error" })
  @ApiNotFoundResponse({ description: "Job not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — Individual or Publisher role required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async apply(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") userId: string,
    @Body() data: any,
  ) {
    return this.jobsService.apply(id, userId, data);
  }

  @Get(":id/applications")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "List job applicants",
    description:
      "Returns a paginated list of users who have applied to the job listing. Only accessible to the job owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the job listing" })
  @ApiOkResponse({ description: "Paginated list of applicants" })
  @ApiNotFoundResponse({ description: "Job not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — owner or Admin access required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async getApplications(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationQueryDto,
  ) {
    return this.jobsService.getApplications(id, user.sub, user.role, query);
  }

  @Get(":id/export")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Export job applicants",
    description:
      "Exports the full list of applicants as an XLSX spreadsheet or PDF. For large exports (>500 rows) the job is queued and a 202 response is returned with a job ID that can be polled via GET /exports/:jobId/status.",
  })
  @ApiParam({ name: "id", description: "UUID of the job listing" })
  @ApiQuery({
    name: "format",
    enum: ["pdf", "xlsx"],
    required: false,
    description: "Export format. Defaults to xlsx.",
  })
  @ApiOkResponse({
    description: "Export file returned as binary attachment (small exports)",
  })
  @ApiAcceptedResponse({
    description:
      "Export queued — poll /exports/:jobId/status for completion (large exports)",
  })
  @ApiNotFoundResponse({ description: "Job not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — owner or Admin access required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async exportApplicants(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() user: JwtPayload,
    @Query("format") format: ExportFormat = "xlsx",
    @Res() res: Response,
  ) {
    const result = await this.exportsService.exportJobApplicants(
      id,
      user.sub,
      user.role,
      format,
    );
    if (
      typeof result === "object" &&
      !Buffer.isBuffer(result) &&
      (result as any).status === "queued"
    ) {
      return res.status(HttpStatus.ACCEPTED).json(result);
    }
    if (format === "xlsx") {
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="job-applicants-${id}.xlsx"`,
      );
      return res.send(result);
    }
    res.setHeader("Content-Type", "text/html");
    return res.send(result);
  }

  @Get(":id/share")
  @Public()
  @ApiOperation({
    summary: "Get share metadata",
    description:
      "Returns the canonical share URL and Open Graph meta tags (title, description, image) for embedding or social sharing of this job listing.",
  })
  @ApiParam({ name: "id", description: "UUID of the job listing" })
  @ApiOkResponse({ description: "Share metadata returned successfully" })
  @ApiNotFoundResponse({ description: "Job not found" })
  async getShareMeta(@Param("id", new ParseUUIDPipe()) id: string) {
    const job = await this.jobsService.findOne(id);
    return this.shareService.forJob(job);
  }
}
