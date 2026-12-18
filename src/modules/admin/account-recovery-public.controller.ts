import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Public } from "../../common/decorators";
import { AdminAccountRecoveryService } from "./admin-account-recovery.service";
import { SubmitRecoveryAnswersDto } from "./dto/admin-account-recovery.dto";

@ApiTags("Account Recovery")
@Controller("account-recovery")
export class AccountRecoveryPublicController {
  constructor(private readonly recoveryService: AdminAccountRecoveryService) {}

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Get("questionnaire/:token")
  @ApiOperation({
    summary: "Fetch recovery questionnaire by token",
    description:
      "Loads the account recovery questionnaire sent to a suspended or deleted user.",
  })
  @ApiParam({ name: "token", description: "Recovery questionnaire token" })
  @ApiOkResponse({ description: "Questionnaire returned" })
  @ApiNotFoundResponse({ description: "Questionnaire not found" })
  async getQuestionnaire(@Param("token") token: string) {
    return this.recoveryService.getQuestionnaireByToken(token);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("questionnaire/:token")
  @ApiOperation({
    summary: "Submit recovery questionnaire answers",
    description:
      "Submits the user's answers to the recovery questionnaire and moves the request into Ready to Review.",
  })
  @ApiParam({ name: "token", description: "Recovery questionnaire token" })
  @ApiOkResponse({ description: "Answers submitted successfully" })
  @ApiBadRequestResponse({
    description: "Deadline passed or answers already submitted",
  })
  async submitAnswers(
    @Param("token") token: string,
    @Body() dto: SubmitRecoveryAnswersDto,
  ) {
    return this.recoveryService.submitAnswersByToken(token, dto);
  }
}
