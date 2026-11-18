import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import { MessagingSafetyService } from "./messaging-safety.service";
import { ReportsQueryDto, ResolveReportDto } from "./dto/inbox.dto";

@ApiTags("Admin")
@Controller("admin/message-reports")
@Auth(UserRole.ADMIN)
export class MessagingAdminController {
  constructor(private readonly safety: MessagingSafetyService) {}

  @Get()
  @ApiOperation({
    summary: "Message abuse reports",
    description:
      "Newest first. Each report carries the reporter, the reported person, their total reports and the copied conversation evidence.",
  })
  list(@Query() q: ReportsQueryDto) {
    return this.safety.adminList(q);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Resolve a report",
    description:
      "DISMISS, WARN (notifies the person) or RESTRICT_MESSAGING (blocks them from sending for N days). Logged in the audit log.",
  })
  resolve(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser("sub") adminId: string,
    @Body() dto: ResolveReportDto,
  ) {
    return this.safety.resolve(id, adminId, dto);
  }
}
