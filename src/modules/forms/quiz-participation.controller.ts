import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { Public } from "../../common/decorators";
import {
  AccountDto,
  SaveAnswerDto,
  SocialTaskDto,
  StartAttemptDto,
  SubmitAttemptDto,
  VerifyWalletDto,
} from "./dto/forms.dto";
import { QuizParticipationService } from "./quiz-participation.service";
import { WinnersService } from "./winners.service";

const TOKEN = "x-attempt-token";

@ApiTags("Public · Take a Quiz")
@Controller("public/quizzes")
@Public()
@ApiHeader({
  name: "x-attempt-token",
  required: false,
  description:
    "Attempt token returned by POST /public/quizzes/:slug/start. Required on /attempts/* endpoints.",
})
export class QuizParticipationController {
  constructor(
    private readonly svc: QuizParticipationService,
    private readonly winners: WinnersService,
  ) {}

  // Attempt routes are declared before the slug route so they are never captured by it.

  @Get("attempts/:id")
  @ApiOperation({
    summary:
      "Resume: attempt state (questions in this participant's order, saved answers, time left, review grid data)",
    description: `Send the attempt token in the ${TOKEN} header.`,
  })
  get(@Param("id", ParseUUIDPipe) id: string, @Headers(TOKEN) token?: string) {
    return this.svc.get(id, token);
  }

  @Post("attempts/:id/social")
  @ApiOperation({
    summary: "Mark a social task done (Already Following / after following)",
    description:
      "Self-reported — a follow can't be verified without the platform's OAuth.",
  })
  social(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SocialTaskDto,
    @Headers(TOKEN) token?: string,
  ) {
    return this.svc.social(id, token, dto.platform);
  }

  @Put("attempts/:id/answer")
  @ApiOperation({
    summary: "Save (or clear, to skip) one answer — call on Next Question",
  })
  answer(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveAnswerDto,
    @Headers(TOKEN) token?: string,
  ) {
    return this.svc.saveAnswer(id, token, dto);
  }

  @Post("attempts/:id/tab-switch")
  @ApiOperation({
    summary: "Report a tab switch. The third one auto-submits the quiz",
  })
  tab(@Param("id", ParseUUIDPipe) id: string, @Headers(TOKEN) token?: string) {
    return this.svc.tabSwitch(id, token);
  }

  @Post("attempts/:id/submit")
  @ApiOperation({
    summary: "Submit Quiz / Create Account & Submit",
    description:
      "Signed-in users (Bearer token) submit directly; guests send the 'Almost There!' `account` (an email-verification mail goes out). " +
      "Scores server-side and returns score, pass/fail, correct count and rank. Idempotent.",
  })
  submit(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SubmitAttemptDto,
    @Headers(TOKEN) token?: string,
    @Headers("authorization") auth?: string,
  ) {
    return this.svc.submit(id, token, dto, auth);
  }

  @Get("attempts/:id/wallet-nonce")
  @ApiOperation({
    summary:
      "Message to sign to prove wallet ownership (needed to receive a reward)",
    description:
      "Not needed when the wallet is one already connected to the signed-in account (`walletVerified` is true).",
  })
  walletNonce(
    @Param("id", ParseUUIDPipe) id: string,
    @Headers(TOKEN) token?: string,
  ) {
    return this.svc.walletNonce(id, token);
  }

  @Post("attempts/:id/verify-wallet")
  @ApiOperation({
    summary:
      "Verify wallet ownership by signature; saves it to the account when there is one",
  })
  verifyWallet(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: VerifyWalletDto,
    @Headers(TOKEN) token?: string,
  ) {
    return this.svc.verifyWallet(id, token, dto.signature);
  }

  @Post("attempts/:id/claim-account")
  @ApiOperation({
    summary:
      "Attach an account to a quiz that auto-submitted (tab limit or timer) before sign-up",
  })
  claim(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AccountDto,
    @Headers(TOKEN) token?: string,
    @Headers("authorization") auth?: string,
  ) {
    return this.svc.claim(id, token, dto, auth);
  }

  @Get(":slug/winners")
  @ApiOperation({
    summary:
      "Public winners page (only when published with the public-page channel on). Names, country, score and reward follow the owner's display settings",
  })
  winnersPage(@Param("slug") slug: string) {
    return this.winners.publicPage(slug);
  }

  @Get(":slug")
  @ApiOperation({
    summary:
      "Quiz landing page: banner, facts, 'Before you begin' rules, social tasks, participant count",
  })
  landing(
    @Param("slug") slug: string,
    @Headers("authorization") auth?: string,
  ) {
    return this.svc.landing(slug, auth);
  }

  @Post(":slug/start")
  @ApiOperation({
    summary:
      "Start Quiz: email + wallet. One attempt per wallet and per email. Starts the timer",
    description:
      "Returns the attempt token (keep it client-side) and the questions — correct answers are never included.",
  })
  start(
    @Param("slug") slug: string,
    @Body() dto: StartAttemptDto,
    @Req() req: Request,
  ) {
    return this.svc.start(slug, dto, req.ip);
  }
}
