import {
  Body,
  Controller,
  Delete,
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
import {
  FailedFilterDto,
  FailedGasQueryDto,
  FailedQueryDto,
  FailedScopeDto,
  RetryPreviewDto,
  ScheduleRetryDto,
  StartRetryDto,
} from "./dto/sender.dto";
import { SenderFailedService } from "./sender-failed.service";

@ApiTags("Multi Token Sender · Failed Transactions")
@Controller("multi-token-sender/failed")
@Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
export class SenderFailedController {
  constructor(private readonly failed: SenderFailedService) {}

  @Get("summary")
  @ApiOperation({
    summary: "Banner, stat cards and Failure Reason Breakdown",
    description:
      "Failed wallets (+distributions affected), gas errors, invalid addresses, resolved today, and the per-reason " +
      "breakdown (count, % of failures, description). Counts cover unresolved failures only.",
  })
  summary(@CurrentUser("sub") userId: string) {
    return this.failed.summary(userId);
  }

  @Get("filters")
  @ApiOperation({
    summary:
      "Options for the All Distributions / All Chains / All Statuses dropdowns",
  })
  filters(@CurrentUser("sub") userId: string) {
    return this.failed.filters(userId);
  }

  @Get("gas-health")
  @ApiOperation({
    summary: "Gas Health card",
    description:
      "Balance, gas price (gwei), estimated retry cost, balance after retry and congestion. Needs SENDER_RPC_<CHAIN>; fields are null otherwise.",
  })
  gasHealth(@CurrentUser("sub") userId: string, @Query() q: FailedGasQueryDto) {
    return this.failed.gasHealth(userId, q.chain);
  }

  @Get("suggestions")
  @ApiOperation({
    summary:
      "Suggested Fixes cards (each carries the action and scope to send back)",
  })
  suggestions(@CurrentUser("sub") userId: string) {
    return this.failed.suggestions(userId);
  }

  @Get("export")
  @ApiOperation({ summary: "Export Failed / Export CSV (honours the filters)" })
  async export(
    @CurrentUser("sub") userId: string,
    @Query() q: FailedFilterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="failed-transactions.csv"',
    );
    return this.failed.exportCsv(userId, q);
  }

  // ── Retry queue ──
  @Get("queue")
  @ApiOperation({ summary: "Retry Queue panel" })
  queue(@CurrentUser("sub") userId: string) {
    return this.failed.queueList(userId);
  }

  @Post("queue")
  @ApiOperation({
    summary: "Add to queue (+ Queue / Retry Selected)",
    description:
      "Body is a scope: `{ids:[…]}` for checked rows or `{all:true, filters:{…}}` for Select All. Only still-failed wallets are queued.",
  })
  queueAdd(@CurrentUser("sub") userId: string, @Body() scope: FailedScopeDto) {
    return this.failed.queueAdd(userId, scope);
  }

  @Post("queue/remove")
  @ApiOperation({
    summary: "Remove wallets from the queue (the row's Remove / the panel's X)",
  })
  queueRemove(
    @CurrentUser("sub") userId: string,
    @Body() scope: FailedScopeDto,
  ) {
    return this.failed.queueRemove(userId, scope);
  }

  @Delete("queue")
  @ApiOperation({ summary: "Clear the whole queue" })
  queueClear(@CurrentUser("sub") userId: string) {
    return this.failed.queueClear(userId);
  }

  // ── Manual states ──
  @Post("resolve")
  @ApiOperation({ summary: "Mark as resolved (drawer's Resolved button)" })
  resolve(@CurrentUser("sub") userId: string, @Body() scope: FailedScopeDto) {
    return this.failed.resolve(userId, scope);
  }

  @Post("dismiss")
  @ApiOperation({
    summary:
      "Mark as dismissed (e.g. 'Mark 8 as dismissed' for invalid addresses)",
  })
  dismiss(@CurrentUser("sub") userId: string, @Body() scope: FailedScopeDto) {
    return this.failed.dismiss(userId, scope);
  }

  // ── Retry ──
  @Post("retry/preview")
  @ApiOperation({
    summary:
      "Contents of the 'Run retry queue' / 'Retry all failed wallets' confirmation modals",
    description:
      "Totals per failure reason, estimated gas cost, whether gas is sufficient and network congestion. Use `{scope:{all:true}}` for Retry All, or the queued/selected ids.",
  })
  retryPreview(
    @CurrentUser("sub") userId: string,
    @Body() dto: RetryPreviewDto,
  ) {
    return this.failed.retryPreview(userId, dto.scope);
  }

  @Post("retry/start")
  @ApiOperation({
    summary: "Start Retry / Retry Now",
    description:
      "Needs an active wallet session and `confirm: true`. Marks the wallets RETRYING and returns them grouped by distribution " +
      "(plus the gas-limit multiplier to sign with). The wallet signs each batch and reports it via POST /distributions/:id/transactions " +
      "— success resolves the wallet, failure adds another failed attempt.",
  })
  startRetry(@CurrentUser("sub") userId: string, @Body() dto: StartRetryDto) {
    return this.failed.startRetry(
      userId,
      dto.scope,
      dto.confirm,
      dto.gasMultiplier,
    );
  }

  @Post("retry/cancel")
  @ApiOperation({
    summary:
      "Abort a started retry that was never signed (puts wallets back to failed)",
  })
  cancelRetry(
    @CurrentUser("sub") userId: string,
    @Body() scope: FailedScopeDto,
  ) {
    return this.failed.cancelRetry(userId, scope);
  }

  @Post("retry/schedule")
  @ApiOperation({
    summary: "Schedule for off-peak",
    description:
      "Queues the wallets with a due time (default next 01:00 UTC) and reminds the owner then; the wallet must still sign.",
  })
  schedule(@CurrentUser("sub") userId: string, @Body() dto: ScheduleRetryDto) {
    return this.failed.scheduleRetry(userId, dto.scope, dto.scheduledAt);
  }

  // ── Table & drawer ──
  @Get()
  @ApiOperation({
    summary: "Failed Wallets table",
    description:
      "Filters: search, distribution, chain, status (Not Yet Retried / In Retry Queue / Resolved), category (breakdown card). 8 per page. Dismissed wallets are hidden unless status=DISMISSED.",
  })
  list(@CurrentUser("sub") userId: string, @Query() q: FailedQueryDto) {
    return this.failed.list(userId, q);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Failed wallet drawer",
    description:
      "Raw error, plain-language explanation, wallet info, retry history, recommendation and which actions apply.",
  })
  detail(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.failed.detail(userId, id);
  }
}
