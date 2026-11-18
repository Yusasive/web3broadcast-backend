import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
} from "@nestjs/common";
import { ApiOperation, ApiPropertyOptional, ApiTags } from "@nestjs/swagger";
import { IsIn, IsOptional, IsUUID } from "class-validator";
import type { Response } from "express";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import { FormAnalyticsService } from "./form-analytics.service";

class AnalyticsExportQuery {
  @ApiPropertyOptional({ description: "Omit for All forms" })
  @IsOptional()
  @IsUUID()
  formId?: string;
  @ApiPropertyOptional({ enum: ["csv", "pdf"], default: "pdf" })
  @IsOptional()
  @IsIn(["csv", "pdf"])
  format?: "csv" | "pdf";
}

@ApiTags("Forms · Analytics")
@Controller("form-analytics")
@Auth(UserRole.PROJECT_OWNER, UserRole.PUBLISHER, UserRole.ADMIN)
export class FormAnalyticsController {
  constructor(private readonly svc: FormAnalyticsService) {}

  @Get("forms")
  @ApiOperation({
    summary: "Left list: your published/live forms with response counts",
  })
  forms(@CurrentUser("sub") u: string) {
    return this.svc.forms(u);
  }

  @Get("overview")
  @ApiOperation({
    summary:
      "'All forms' view: totals, responses by category, top forms, countries (share), best users, reward status",
  })
  overview(@CurrentUser("sub") u: string) {
    return this.svc.overview(u);
  }

  @Get("export")
  @ApiOperation({
    summary:
      "Export Report (CSV, or printable HTML for PDF) for one form or all",
  })
  async export(
    @CurrentUser("sub") u: string,
    @Query() q: AnalyticsExportQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = await this.svc.export(u, q.formId, q.format ?? "pdf");
    res.setHeader("Content-Type", f.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${f.filename}"`,
    );
    return f.body;
  }

  @Get("forms/:id")
  @ApiOperation({
    summary:
      "One form: type-specific cards, last-7-days chart, hardest questions / most-skipped fields / quorum / status breakdown, score distribution, countries, best users, reward status",
  })
  detail(
    @CurrentUser("sub") u: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.svc.detail(u, id);
  }
}
