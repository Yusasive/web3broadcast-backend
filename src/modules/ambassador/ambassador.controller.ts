import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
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
  ApiBody,
  ApiQuery,
} from "@nestjs/swagger";
import { AmbassadorService } from "./ambassador.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import { ExportsService, ExportFormat } from "../exports/exports.service";
import { ShareService } from "../exports/share.service";
import {
  AmbassadorQueryDto,
  CreateAmbassadorProgramDto,
  UpdateAmbassadorProgramDto,
} from "./dto/ambassador.dto";

@ApiTags("Ambassador")
@Controller("ambassador-programs")
export class AmbassadorController {
  constructor(
    private readonly ambassadorService: AmbassadorService,
    private readonly exportsService: ExportsService,
    private readonly shareService: ShareService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Create ambassador program",
    description:
      "Creates a new ambassador program with an optional custom application form schema. Only Project Owners and Admins can create programs.",
  })
  @ApiCreatedResponse({
    description: "Ambassador program created successfully",
  })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({
    description: "Forbidden — Project Owner or Admin role required",
  })
  async create(
    @CurrentUser("sub") userId: string,
    @Body() data: CreateAmbassadorProgramDto,
  ) {
    return this.ambassadorService.create(userId, data);
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: "List ambassador programs",
    description:
      "Returns a paginated list of ambassador programs. Supports filtering by status, blockchain, and search keyword.",
  })
  @ApiOkResponse({ description: "Paginated list of ambassador programs" })
  async findAll(@Query() query: AmbassadorQueryDto) {
    return this.ambassadorService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({
    summary: "Get ambassador program detail",
    description:
      "Returns the full detail of an ambassador program including its custom application form schema (fields, types, and validation rules).",
  })
  @ApiParam({ name: "id", description: "UUID of the ambassador program" })
  @ApiOkResponse({
    description: "Ambassador program detail returned successfully",
  })
  @ApiNotFoundResponse({ description: "Ambassador program not found" })
  async findOne(@Param("id") id: string) {
    return this.ambassadorService.findOne(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update ambassador program",
    description:
      "Partially updates an ambassador program. The requesting user must be the program owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the ambassador program" })
  @ApiOkResponse({ description: "Ambassador program updated successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Ambassador program not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own programs" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async update(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: UpdateAmbassadorProgramDto,
  ) {
    return this.ambassadorService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Soft delete ambassador program",
    description:
      "Marks an ambassador program as deleted. The requesting user must be the program owner or an Admin. Data is not permanently removed.",
  })
  @ApiParam({ name: "id", description: "UUID of the ambassador program" })
  @ApiOkResponse({ description: "Ambassador program deleted successfully" })
  @ApiNotFoundResponse({ description: "Ambassador program not found" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.ambassadorService.remove(id, user.sub, user.role);
  }

  @Post(":id/apply")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.INDIVIDUAL, UserRole.PUBLISHER)
  @ApiBearerAuth("access-token")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Apply to ambassador program",
    description:
      "Submits an application to an ambassador program along with responses to the program's custom form. Available to Individual and Publisher roles only.",
  })
  @ApiParam({ name: "id", description: "UUID of the ambassador program" })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        formResponses: {
          type: "object",
          description: "Key-value map of form field IDs to applicant responses",
          example: { motivation: "I love Web3", experience: "3 years" },
        },
      },
    },
  })
  @ApiCreatedResponse({ description: "Application submitted successfully" })
  @ApiBadRequestResponse({
    description: "Already applied or required form fields missing",
  })
  @ApiNotFoundResponse({ description: "Ambassador program not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — Individual or Publisher role required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async apply(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body("formResponses") formResponses: any,
  ) {
    return this.ambassadorService.apply(id, userId, formResponses);
  }

  @Get(":id/applications")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "List applicants",
    description:
      "Returns a paginated list of users who have applied to the ambassador program. Only accessible to the program owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the ambassador program" })
  @ApiOkResponse({ description: "Paginated list of applicants" })
  @ApiNotFoundResponse({ description: "Ambassador program not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — owner or Admin access required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async getApplications(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationQueryDto,
  ) {
    return this.ambassadorService.getApplications(
      id,
      user.sub,
      user.role,
      query,
    );
  }

  @Patch(":id/applications/:appId")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update application status",
    description:
      "Updates the review status of a specific applicant (e.g. approve, reject, waitlist). Only accessible to the program owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the ambassador program" })
  @ApiParam({ name: "appId", description: "UUID of the application to update" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["status"],
      properties: {
        status: {
          type: "string",
          enum: ["PENDING", "APPROVED", "REJECTED", "WAITLISTED"],
          description: "New application status",
        },
      },
    },
  })
  @ApiOkResponse({ description: "Application status updated successfully" })
  @ApiBadRequestResponse({ description: "Invalid status value" })
  @ApiNotFoundResponse({ description: "Program or application not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — owner or Admin access required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async updateStatus(
    @Param("id") id: string,
    @Param("appId") appId: string,
    @CurrentUser() user: JwtPayload,
    @Body("status") status: string,
  ) {
    return this.ambassadorService.updateApplicationStatus(
      id,
      appId,
      user.sub,
      user.role,
      status,
    );
  }

  @Get(":id/applications/export")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Export ambassador applicants",
    description:
      "Exports the full list of applicants as an XLSX spreadsheet or PDF. For large exports (>500 rows) the job is queued and a 202 response is returned with a job ID that can be polled via GET /exports/:jobId/status.",
  })
  @ApiParam({ name: "id", description: "UUID of the ambassador program" })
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
  @ApiNotFoundResponse({ description: "Ambassador program not found" })
  @ApiForbiddenResponse({
    description: "Forbidden — owner or Admin access required",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async exportApplicants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query("format") format: ExportFormat = "xlsx",
    @Res() res: Response,
  ) {
    const result = await this.exportsService.exportAmbassadorApplicants(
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
        `attachment; filename="ambassador-applicants-${id}.xlsx"`,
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
      "Returns the canonical share URL and Open Graph meta tags (title, description, image) for embedding or social sharing of this ambassador program.",
  })
  @ApiParam({ name: "id", description: "UUID of the ambassador program" })
  @ApiOkResponse({ description: "Share metadata returned successfully" })
  @ApiNotFoundResponse({ description: "Ambassador program not found" })
  async getShareMeta(@Param("id") id: string) {
    const program = await this.ambassadorService.findOne(id);
    return this.shareService.forAmbassador(program);
  }

  // ─── Individual: my applications ──────────────────────────────────────────

  @Get("applications/my")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Get my ambassador applications",
    description:
      "Returns all ambassador program applications submitted by the authenticated user.",
  })
  @ApiOkResponse({
    description: "Paginated list of my ambassador applications",
  })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async getMyApplications(
    @CurrentUser("sub") userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.ambassadorService.getMyApplications(userId, query);
  }

  @Get("applications/:applicationId")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Get ambassador application detail",
    description:
      "Returns full detail of a specific ambassador application including status overview.",
  })
  @ApiParam({
    name: "applicationId",
    description: "UUID of the ambassador application",
  })
  @ApiOkResponse({ description: "Application detail returned" })
  @ApiNotFoundResponse({ description: "Application not found" })
  async getMyApplicationDetail(
    @Param("applicationId") applicationId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.ambassadorService.getMyApplicationDetail(applicationId, userId);
  }

  @Post("applications/:applicationId/withdraw")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Withdraw ambassador application",
    description:
      "Withdraws a pending ambassador application. Reason is optional.",
  })
  @ApiParam({
    name: "applicationId",
    description: "UUID of the ambassador application",
  })
  @ApiOkResponse({ description: "Application withdrawn" })
  @ApiNotFoundResponse({ description: "Application not found" })
  async withdrawApplication(
    @Param("applicationId") applicationId: string,
    @CurrentUser("sub") userId: string,
    @Body("reason") reason?: string,
  ) {
    return this.ambassadorService.withdrawAmbassadorApplication(
      applicationId,
      userId,
      reason,
    );
  }
}
