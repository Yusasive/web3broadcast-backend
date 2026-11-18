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
  AnalyticsExportDto,
  AnalyticsRangeDto,
  CampaignStatsQueryDto,
} from "./dto/sender.dto";
import { SenderAnalyticsService } from "./sender-analytics.service";

@ApiTags("Multi Token Sender · Analytics")
@Controller("multi-token-sender/analytics")
@Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
export class SenderAnalyticsController {
  constructor(private readonly analytics: SenderAnalyticsService) {}

  @Get()
  @ApiOperation({
    summary: "Analytics page data (everything above the campaign table)",
    description:
      "KPI cards with sparklines and change vs the prior period, daily volume series (amount + recipients), token breakdown, " +
      "volume by chain, the timing heatmap (7 days × 24 hours, UTC) and generated insights. " +
      "`range` = 7D | 30D | 90D | ALL (ALL has no prior period, so change values are null). USD figures are pro-rated to wallets actually sent to.",
  })
  overview(@CurrentUser("sub") userId: string, @Query() q: AnalyticsRangeDto) {
    return this.analytics.overview(userId, q.range);
  }

  @Get("campaigns")
  @ApiOperation({
    summary: "Campaign Statistics table",
    description:
      "Search by name, sort by amount/recipients/gas/efficiency/success/date, 8 per page. Efficiency = 70% success + 30% gas score (see detail).",
  })
  campaigns(
    @CurrentUser("sub") userId: string,
    @Query() q: CampaignStatsQueryDto,
  ) {
    return this.analytics.campaigns(userId, q);
  }

  @Get("export")
  @ApiOperation({
    summary: "Export Analytics Report (CSV data / PDF summary)",
    description:
      "CSV: one row per campaign (or per transaction with dataset=transactions). PDF: printable HTML summary with KPIs, bar charts, insights and the campaign table. " +
      "PNG chart images are generated in the browser from the chart data of GET /analytics.",
  })
  async export(
    @CurrentUser("sub") userId: string,
    @Query() q: AnalyticsExportDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = await this.analytics.export(userId, q);
    res.setHeader("Content-Type", f.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${f.filename}"`,
    );
    return f.body;
  }

  @Get("campaigns/:id")
  @ApiOperation({
    summary:
      "Campaign detail modal (total amount, recipients, gas, cost/recipient, success rate, efficiency score)",
  })
  campaign(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.analytics.campaign(userId, id);
  }
}
