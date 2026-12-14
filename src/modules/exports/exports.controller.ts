import { Controller, Get, Param } from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiParam,
} from "@nestjs/swagger";
import { ExportsService } from "./exports.service";
import { Auth, CurrentUser } from "../../common/decorators";
import { JwtPayload } from "../../common/guards";

@ApiTags("Exports")
@Controller("exports")
@Auth()
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Get(":jobId/status")
  @ApiOperation({
    summary: "Poll async export job status",
    description:
      "Checks the status of a queued export job. When status is 'completed', a signed download URL is included in the response. Poll this endpoint until the job is no longer 'pending' or 'processing'.",
  })
  @ApiParam({
    name: "jobId",
    description: "Export job ID returned from the originating export endpoint",
  })
  @ApiOkResponse({
    description: "Export job status",
    schema: {
      example: {
        jobId: "abc-123",
        status: "completed",
        downloadUrl: "https://cdn.example.com/exports/abc-123.xlsx",
      },
    },
  })
  @ApiNotFoundResponse({ description: "Export job not found" })
  async getJobStatus(
    @Param("jobId") jobId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.exportsService.getExportJobStatus(jobId, user.sub, user.role);
  }
}
