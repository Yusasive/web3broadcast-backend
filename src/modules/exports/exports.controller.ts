import { Controller, Get, Param, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { ExportsService } from "./exports.service";
import { JwtAuthGuard } from "../../common/guards";

@ApiTags("Exports")
@Controller("exports")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Get(":jobId/status")
  @ApiOperation({ summary: "Poll async export job status" })
  async getJobStatus(@Param("jobId") jobId: string) {
    return this.exportsService.getExportJobStatus(jobId);
  }
}
