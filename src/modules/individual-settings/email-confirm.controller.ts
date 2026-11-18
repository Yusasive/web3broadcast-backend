import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { AccountSecurityService } from "./account-security.service";
import { ConfirmEmailDto } from "./dto/account.dto";

/** Opened from the link in the email, so no sign-in is needed. */
@ApiTags("Settings")
@Controller("settings/email")
export class EmailConfirmController {
  constructor(private readonly security: AccountSecurityService) {}

  @Post("confirm")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @ApiOperation({
    summary: "Confirm a new email address",
    description: "Signs out every device.",
  })
  confirm(@Body() dto: ConfirmEmailDto) {
    return this.security.confirmEmailChange(dto.token);
  }
}
