import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import {
  WinnersConfigDto,
  WinnersExportQueryDto,
  WinnersPayoutDto,
} from "./dto/winners.dto";
import { WinnersService } from "./winners.service";

@ApiTags("Forms · Publish Winners")
@Controller("publish-winners")
@Auth(UserRole.PROJECT_OWNER, UserRole.PUBLISHER, UserRole.ADMIN)
export class WinnersController {
  constructor(private readonly svc: WinnersService) {}

  @Get("quizzes")
  @ApiOperation({
    summary:
      "Left list: quizzes with participants and Published / Not published",
  })
  list(@CurrentUser("sub") u: string) {
    return this.svc.list(u);
  }

  @Get("quizzes/:formId")
  @ApiOperation({
    summary:
      "Editor state: banner, saved config, ranked candidates (selected flags), live preview, public link",
    description: "Draft quizzes return the 'No leaderboard yet' empty state.",
  })
  state(
    @CurrentUser("sub") u: string,
    @Param("formId", ParseUUIDPipe) id: string,
  ) {
    return this.svc.state(u, id);
  }

  @Post("quizzes/:formId/preview")
  @ApiOperation({
    summary:
      "Live preview for unsaved settings (send the form as it is now; nothing is stored)",
  })
  preview(
    @CurrentUser("sub") u: string,
    @Param("formId", ParseUUIDPipe) id: string,
    @Body() dto: WinnersConfigDto,
  ) {
    return this.svc.state(u, id, dto);
  }

  @Put("quizzes/:formId/config")
  @ApiOperation({ summary: "Save the configuration without publishing" })
  save(
    @CurrentUser("sub") u: string,
    @Param("formId", ParseUUIDPipe) id: string,
    @Body() dto: WinnersConfigDto,
  ) {
    return this.svc.saveConfig(u, id, dto);
  }

  @Post("quizzes/:formId/publish")
  @ApiOperation({
    summary: "Publish Winners",
    description:
      "Freezes the winners, notifies them in-app (and by email when enabled), turns on the public page when enabled. Social and community-feed channels are reported as skipped.",
  })
  publish(
    @CurrentUser("sub") u: string,
    @Param("formId", ParseUUIDPipe) id: string,
    @Body() dto: WinnersConfigDto,
  ) {
    return this.svc.publish(u, id, dto);
  }

  @Post("quizzes/:formId/create-payout")
  @ApiOperation({
    summary:
      "Send rewards: create a Multi Token Sender draft from the published winners",
    description:
      "Verified winners only by default. Winners flip to Paid automatically once the distribution sends to their wallet.",
  })
  payout(
    @CurrentUser("sub") u: string,
    @Param("formId", ParseUUIDPipe) id: string,
    @Body() dto: WinnersPayoutDto,
  ) {
    return this.svc.createPayout(u, id, dto);
  }

  @Post("quizzes/:formId/unpublish")
  @ApiOperation({ summary: "Take the winners page down" })
  unpublish(
    @CurrentUser("sub") u: string,
    @Param("formId", ParseUUIDPipe) id: string,
  ) {
    return this.svc.unpublish(u, id);
  }

  @Get("quizzes/:formId/export")
  @ApiOperation({
    summary: "Export CSV / JSON / PDF (printable HTML) of the selected winners",
  })
  async export(
    @CurrentUser("sub") u: string,
    @Param("formId", ParseUUIDPipe) id: string,
    @Query() q: WinnersExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = await this.svc.export(u, id, q.format);
    res.setHeader("Content-Type", f.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${f.filename}"`,
    );
    return f.body;
  }
}
