import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import {
  ResponseFormsQueryDto,
  ResponsesExportQueryDto,
  ResponsesQueryDto,
  ReviewResponseDto,
} from "./dto/forms.dto";
import { FormResponsesService } from "./form-responses.service";

@ApiTags("Forms · Participants / Responses")
@Controller("form-responses")
@Auth(UserRole.PROJECT_OWNER, UserRole.PUBLISHER, UserRole.ADMIN)
export class FormResponsesController {
  constructor(private readonly svc: FormResponsesService) {}

  private csv(res: Response, f: { filename: string; body: string }) {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${f.filename}"`,
    );
    return f.body;
  }

  @Get("forms")
  @ApiOperation({
    summary: "Left panel: published forms with response counts (searchable)",
  })
  forms(@CurrentUser("sub") userId: string, @Query() q: ResponseFormsQueryDto) {
    return this.svc.forms(userId, q.search);
  }

  @Get("forms/:formId/summary")
  @ApiOperation({
    summary:
      "Header stat cards (type-specific) and the status dropdown options",
  })
  summary(
    @CurrentUser("sub") userId: string,
    @Param("formId", ParseUUIDPipe) formId: string,
  ) {
    return this.svc.summary(userId, formId);
  }

  @Get("forms/:formId")
  @ApiOperation({
    summary: "Participants table; columns depend on the form type",
    description:
      "Quiz: score/time/flags. General: satisfaction/fields answered. Governance: vote/voting weight. Bounty: severity/payout status.",
  })
  list(
    @CurrentUser("sub") userId: string,
    @Param("formId", ParseUUIDPipe) formId: string,
    @Query() q: ResponsesQueryDto,
  ) {
    return this.svc.list(userId, formId, q);
  }

  @Get("forms/:formId/export")
  @ApiOperation({ summary: "Export All (CSV). Pass ids for checked rows" })
  async exportAll(
    @CurrentUser("sub") userId: string,
    @Param("formId", ParseUUIDPipe) formId: string,
    @Query() q: ResponsesExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.csv(res, await this.svc.exportAll(userId, formId, q));
  }

  @Get(":id")
  @ApiOperation({
    summary:
      "Response drawer: submission info plus each answer (quiz answers marked CORRECT / FAILED)",
  })
  detail(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.svc.detail(userId, id);
  }

  @Get(":id/export")
  @ApiOperation({ summary: "Export Response (one participant, CSV)" })
  async exportOne(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.csv(res, await this.svc.exportOne(userId, id));
  }

  @Patch(":id/review")
  @ApiOperation({
    summary:
      "Bounty review: approve / reject / back to pending; severity sets the payout from the form's tiers",
  })
  review(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReviewResponseDto,
  ) {
    return this.svc.review(userId, id, dto);
  }

  @Post(":id/mark-paid")
  @ApiOperation({
    summary:
      "Mark an approved bounty as paid (after the payout, e.g. via Multi Token Sender)",
  })
  markPaid(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.svc.markPaid(userId, id);
  }
}
