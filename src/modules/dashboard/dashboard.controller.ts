import { Controller, Get, Query, Res } from "@nestjs/common";
import { Response } from "express";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiQuery,
} from "@nestjs/swagger";
import { DashboardService } from "./dashboard.service";
import { ExportsService, ExportFormat } from "../exports/exports.service";
import { CurrentUser, Auth } from "../../common/decorators";

@ApiTags("Individual Dashboard")
@Controller("dashboard")
@Auth()
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly exportsService: ExportsService,
  ) {}

  @Get("overview")
  @ApiOperation({
    summary: "Get dashboard overview",
    description:
      "Returns KPIs (applications, saved items, unread messages, upcoming events), " +
      "recent activity feed (last 10), personalized recommendations based on past activity, " +
      "last 5 conversations, and last 6 saved items.",
  })
  @ApiOkResponse({
    description: "Dashboard overview data returned",
    schema: {
      example: {
        kpis: {
          applications: 7,
          savedItems: 23,
          unreadMessages: 3,
          upcomingEvents: 2,
        },
        recentActivity: [
          {
            id: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
            type: "JOB_APPLICATION",
            title: "Applied for Senior Smart Contract Engineer",
            subtitle: "Decentralized Labs",
            status: "pending",
            stage: "SCREENING",
            refId: "job-uuid",
            refSlug: "senior-smart-contract-engineer",
            createdAt: "2026-05-10T09:00:00.000Z",
          },
        ],
        recommendations: [
          {
            type: "JOB",
            id: "job-uuid",
            title: "Solidity Developer",
            subtitle: "ChainVault",
            slug: "solidity-developer",
          },
          {
            type: "AIRDROP",
            id: "airdrop-uuid",
            title: "LayerZero Season 2",
            subtitle: "AIRDROP",
            slug: "layerzero-season-2",
          },
        ],
        messages: [
          {
            conversationId: "conv-uuid",
            participants: [
              {
                id: "user-uuid",
                displayName: "Alice Johnson",
                avatarKey: null,
              },
            ],
            lastMessage: {
              body: "We'd love to schedule an interview.",
              isRead: false,
              createdAt: "2026-05-14T11:00:00.000Z",
            },
            updatedAt: "2026-05-14T11:00:00.000Z",
          },
        ],
        savedItems: [
          {
            savedItemId: "si-uuid",
            itemType: "JOB",
            savedAt: "2026-05-12T07:00:00.000Z",
            item: {
              id: "job-uuid",
              title: "DeFi Developer",
              company: "Nexus Labs",
              slug: "defi-developer",
            },
          },
        ],
      },
    },
  })
  async getOverview(@CurrentUser("sub") userId: string) {
    return this.dashboardService.getOverview(userId);
  }

  @Get("activities")
  @ApiOperation({
    summary: "Get activity feed",
    description:
      "Returns a paginated feed of all individual activities sorted by newest first. " +
      "Use the `filter` query param to scope: `applications` (jobs + ambassador), `participations` (airdrops), `comments` (article comments), `saved` (saved items). Omit filter for all.",
  })
  @ApiQuery({
    name: "filter",
    required: false,
    enum: ["all", "applications", "participations", "comments", "saved"],
    description: "Activity type filter",
  })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiOkResponse({
    description: "Paginated activity feed",
    schema: {
      example: {
        data: [
          {
            id: "uuid",
            type: "JOB_APPLICATION",
            title: "Applied for DeFi Developer",
            subtitle: "NexusLabs",
            status: "pending",
            stage: "APPLIED",
            refId: "job-uuid",
            refSlug: "defi-developer",
            createdAt: "2026-05-10T09:00:00.000Z",
          },
          {
            id: "uuid",
            type: "AIRDROP_PARTICIPATION",
            title: "Joined LayerZero Season 2",
            subtitle: "AIRDROP",
            status: "ACTIVE",
            refId: "airdrop-uuid",
            refSlug: "layerzero-season-2",
            endDate: "2026-08-01T00:00:00.000Z",
            createdAt: "2026-05-08T12:00:00.000Z",
          },
          {
            id: "uuid",
            type: "ARTICLE_COMMENT",
            title: 'Commented on "Top 10 DeFi Protocols 2026"',
            subtitle: "Really insightful breakdown...",
            refId: "article-uuid",
            refSlug: "top-10-defi-protocols-2026",
            createdAt: "2026-05-07T15:00:00.000Z",
          },
        ],
        meta: { page: 1, limit: 20, total: 42, totalPages: 3 },
      },
    },
  })
  async getActivities(
    @CurrentUser("sub") userId: string,
    @Query("filter") filter?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.dashboardService.getActivities(
      userId,
      filter,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  @Get("activities/export")
  @ApiOperation({
    summary: "Export my activities",
    description:
      "Exports the authenticated user's full activity list (applications, participations, comments, saved items) as an XLSX spreadsheet or PDF.",
  })
  @ApiQuery({
    name: "format",
    enum: ["pdf", "xlsx"],
    required: false,
    description: "Export format. Defaults to xlsx.",
  })
  @ApiOkResponse({ description: "Export file returned as binary attachment" })
  async exportActivities(
    @CurrentUser("sub") userId: string,
    @Query("format") format: ExportFormat = "xlsx",
    @Res() res: Response,
  ) {
    const { data } = await this.dashboardService.getActivities(
      userId,
      "all",
      1,
      1000,
    );

    if (format === "xlsx") {
      const buffer = await this.exportsService.buildMyActivitiesXlsx(data);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="my-activities.xlsx"`,
      );
      return res.send(buffer);
    }

    const html = this.exportsService.buildMyActivitiesPdfHtml(data);
    res.setHeader("Content-Type", "text/html");
    return res.send(html);
  }
}
