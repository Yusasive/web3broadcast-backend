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
  ApiQuery,
} from "@nestjs/swagger";
import { AmbassadorService } from "./ambassador.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import { ExportsService, ExportFormat } from "../exports/exports.service";
import { ShareService } from "../exports/share.service";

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
  @ApiOperation({ summary: "Create ambassador program" })
  async create(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.ambassadorService.create(userId, data);
  }

  @Get()
  @Public()
  @ApiOperation({ summary: "List ambassador programs" })
  async findAll(@Query() query: PaginationQueryDto) {
    return this.ambassadorService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({ summary: "Program detail + form schema" })
  async findOne(@Param("id") id: string) {
    return this.ambassadorService.findOne(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Edit program" })
  async update(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: any,
  ) {
    return this.ambassadorService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Soft delete program" })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.ambassadorService.remove(id, user.sub, user.role);
  }

  @Post(":id/apply")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.INDIVIDUAL, UserRole.PUBLISHER)
  @ApiBearerAuth("access-token")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Submit application + form responses" })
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
  @ApiOperation({ summary: "List applicants (Owner/Admin)" })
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
  @ApiOperation({ summary: "Update applicant status" })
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
  @ApiOperation({ summary: "Export ambassador applicants (PDF or XLSX)" })
  @ApiQuery({ name: "format", enum: ["pdf", "xlsx"], required: false })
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
    summary: "Get share link and Open Graph meta for this ambassador program",
  })
  async getShareMeta(@Param("id") id: string) {
    const program = await this.ambassadorService.findOne(id);
    return this.shareService.forAmbassador(program);
  }
}
