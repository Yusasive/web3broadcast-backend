import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import {
  HistoryExportQueryDto,
  HistoryQueryDto,
  HistoryRecipientsQueryDto,
  ReportQueryDto,
} from "./dto/sender.dto";
import { SenderHistoryService } from "./sender-history.service";

interface FilePayload {
  contentType: string;
  filename: string;
  body: string;
}

@ApiTags("Multi Token Sender · Transaction History")
@Controller("multi-token-sender/history")
@Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
export class SenderHistoryController {
  constructor(private readonly history: SenderHistoryService) {}

  private send(res: Response, f: FilePayload) {
    res.setHeader("Content-Type", f.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${f.filename}"`,
    );
    return f.body;
  }

  @Get("stats")
  @ApiOperation({
    summary: "Top stat cards",
    description:
      "Total distributions (+this month), completed (+success rate), pending, failed/partial (+wallets needing retry) " +
      "and total gas. Gas is per native coin; the headline coin is the one with the most USD spend.",
  })
  stats(@CurrentUser("sub") userId: string) {
    return this.history.stats(userId);
  }

  @Get("filters")
  @ApiOperation({
    summary: "Options for the All Chains / All Time / All Tokens dropdowns",
  })
  filters(@CurrentUser("sub") userId: string) {
    return this.history.filters(userId);
  }

  @Get()
  @ApiOperation({
    summary: "Distributions table",
    description:
      "Tabs All/Completed/Pending/Failed, search (name, tx hash, token), chain, time range and token filters; 8 per page. Drafts are excluded.",
  })
  list(@CurrentUser("sub") userId: string, @Query() q: HistoryQueryDto) {
    return this.history.list(userId, q);
  }

  @Get("export")
  @ApiOperation({
    summary: "Export Transaction History (CSV / JSON / PDF)",
    description:
      "Honours the current tab and filters. Max 5,000 rows. `pdf` returns a printable HTML report (print to PDF in the browser), like the other exports.",
  })
  async export(
    @CurrentUser("sub") userId: string,
    @Query() q: HistoryExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.send(
      res,
      await this.history.exportHistory(userId, q, q.format),
    );
  }

  @Get(":id")
  @ApiOperation({
    summary: "Distribution detail drawer",
    description:
      "Progress stepper (Submitted → Signing → On-chain → Confirmed, each DONE/ACTIVE/FAILED/WAITING), info grid, " +
      "failure summary, 5 sample recipients, block-explorer link and `primaryAction` (Retry N Failed / Check Status / New Distribution).",
  })
  detail(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.history.detail(userId, id);
  }

  @Get(":id/recipients")
  @ApiOperation({
    summary: "All recipients of a distribution (paged, filter by status)",
  })
  recipients(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: HistoryRecipientsQueryDto,
  ) {
    return this.history.recipients(userId, id, q);
  }

  @Get(":id/recipients/export")
  @ApiOperation({ summary: "Download full list (CSV)" })
  async recipientsExport(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.send(res, {
      contentType: "text/csv; charset=utf-8",
      filename: "distribution-recipients.csv",
      body: await this.history.recipientsCsv(userId, id),
    });
  }

  @Get(":id/report")
  @ApiOperation({
    summary:
      "Export Report for one distribution (pdf = printable HTML, csv = recipients, json)",
  })
  async report(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: ReportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.send(
      res,
      await this.history.exportReport(userId, id, q.format),
    );
  }
}
