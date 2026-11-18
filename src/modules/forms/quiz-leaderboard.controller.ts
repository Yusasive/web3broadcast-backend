import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import { LeaderboardQueryDto } from "./dto/forms.dto";
import { QuizLeaderboardService } from "./quiz-leaderboard.service";

@ApiTags("Forms · Quiz Leaderboard")
@Controller("quiz-leaderboard")
@Auth(UserRole.PROJECT_OWNER, UserRole.PUBLISHER, UserRole.ADMIN)
export class QuizLeaderboardController {
  constructor(private readonly svc: QuizLeaderboardService) {}

  private csv(res: Response, f: { filename: string; body: string }) {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${f.filename}"`,
    );
    return f.body;
  }

  @Get("quizzes")
  @ApiOperation({
    summary: "Left list: your quizzes with status and participant counts",
  })
  list(@CurrentUser("sub") userId: string) {
    return this.svc.list(userId);
  }

  @Get("quizzes/:formId")
  @ApiOperation({
    summary:
      "Leaderboard: header, reward summary, period stats, countries and ranked rows",
    description:
      "period GLOBAL | DAILY (24h) | WEEKLY (7d); members ALL | EXISTING | NEW; country; sort score | time. " +
      "Rank is by score (ties: faster time). Rewards follow the pool split (default 30/20/15/10/10 %) and go to the top eligible finishers: passed, and social tasks done when required.",
  })
  board(
    @CurrentUser("sub") userId: string,
    @Param("formId", ParseUUIDPipe) formId: string,
    @Query() q: LeaderboardQueryDto,
  ) {
    return this.svc.board(userId, formId, q);
  }

  @Get("quizzes/:formId/export")
  @ApiOperation({ summary: "Export Leaderboard (CSV, current view)" })
  async export(
    @CurrentUser("sub") userId: string,
    @Param("formId", ParseUUIDPipe) formId: string,
    @Query() q: LeaderboardQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.csv(res, await this.svc.exportCsv(userId, formId, q));
  }

  @Post("quizzes/:formId/publish-winners")
  @ApiOperation({
    summary: "Publish Winners",
    description:
      "Saves the current view's winners and rewards, notifies them in-app, and returns wallet + amount per winner (ready for a Multi Token Sender distribution).",
  })
  publish(
    @CurrentUser("sub") userId: string,
    @Param("formId", ParseUUIDPipe) formId: string,
    @Body() q: LeaderboardQueryDto,
  ) {
    return this.svc.publishWinners(userId, formId, q);
  }

  @Get("responses/:id")
  @ApiOperation({
    summary:
      "Participant drawer (rank in the current view, result, reward, answers). Pass the same period/filters",
  })
  detail(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: LeaderboardQueryDto,
  ) {
    return this.svc.detail(userId, id, q);
  }

  @Post("responses/:id/notify")
  @ApiOperation({ summary: "Notify Winner" })
  notify(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() q: LeaderboardQueryDto,
  ) {
    return this.svc.notify(userId, id, q);
  }

  @Get("responses/:id/export")
  @ApiOperation({ summary: "Export Result (one participant, CSV)" })
  async exportResult(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.csv(res, await this.svc.exportResult(userId, id));
  }
}
