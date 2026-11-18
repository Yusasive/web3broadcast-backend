import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Patch,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import {
  AddRecipientsDto,
  ConnectSenderWalletDto,
  CsvTemplateQueryDto,
  ImportCampaignDto,
  UpdateAmountsDto,
  UpdateDistributionDto,
  CreateDistributionDto,
  HealthQueryDto,
  ImportSourcesQueryDto,
  ListDistributionsQueryDto,
  OverviewQueryDto,
  ReportTransactionDto,
  TransactionsQueryDto,
  WalletNonceQueryDto,
} from "./dto/sender.dto";
import { SenderFailedService } from "./sender-failed.service";
import { SenderDraftService } from "./sender-draft.service";
import { SenderDistributionsService } from "./sender-distributions.service";
import { SenderOverviewService } from "./sender-overview.service";
import { SenderWalletService } from "./sender-wallet.service";

@ApiTags("Multi Token Sender")
@Controller("multi-token-sender")
@Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
export class MultiTokenSenderController {
  constructor(
    private readonly overview: SenderOverviewService,
    private readonly wallet: SenderWalletService,
    private readonly distributions: SenderDistributionsService,
    private readonly drafts: SenderDraftService,
    private readonly failed: SenderFailedService,
  ) {}

  // ── Overview ──
  @Get("overview")
  @ApiOperation({
    summary: "Overview page data",
    description:
      "Stats, quick-action counts, 3 recent campaigns, 5 recent transactions, chain breakdown and wallet status. " +
      "Works without a connected wallet. Filter with ?chain=ETH|BNB|POLYGON|ARBITRUM|BASE.",
  })
  getOverview(
    @CurrentUser("sub") userId: string,
    @Query() q: OverviewQueryDto,
  ) {
    return this.overview.getOverview(userId, q.chain);
  }

  // ── Wallet session ──
  @Get("wallet")
  @ApiOperation({
    summary:
      "Current wallet session (connected wallet card / Connect vs Disconnect button)",
  })
  walletStatus(@CurrentUser("sub") userId: string) {
    return this.wallet.getStatus(userId);
  }

  @Get("wallet/nonce")
  @ApiOperation({
    summary: "Get a message to sign (connect or re-verify)",
    description: "Nonce expires after 5 minutes.",
  })
  walletNonce(
    @CurrentUser("sub") userId: string,
    @Query() q: WalletNonceQueryDto,
  ) {
    return this.wallet.getNonce(userId, q.walletAddress);
  }

  @Post("wallet/connect")
  @ApiOperation({
    summary: "Verify signature and open a wallet session",
    description:
      "Also used by 'Re-verify Wallet'. Replaces any existing session. Session lasts 12 hours.",
  })
  connectWallet(
    @CurrentUser("sub") userId: string,
    @Body() dto: ConnectSenderWalletDto,
  ) {
    return this.wallet.connect(userId, dto);
  }

  @Delete("wallet")
  @ApiOperation({
    summary: "Disconnect wallet (close the session)",
    description:
      "Also call this when the wallet extension reports a disconnect, so the dashboard signs out.",
  })
  disconnect(@CurrentUser("sub") userId: string) {
    return this.wallet.disconnect(userId);
  }

  @Get("wallet/health")
  @ApiOperation({
    summary: "Wallet Health panel",
    description:
      "Native balance and next-batch gas estimate need SENDER_RPC_<CHAIN> to be configured; otherwise null.",
  })
  health(@CurrentUser("sub") userId: string, @Query() q: HealthQueryDto) {
    return this.wallet.getHealth(userId, q.chain);
  }

  // ── Import / create ──
  @Get("import-sources")
  @ApiOperation({
    summary:
      "Campaigns to import recipients from (Ambassador programs, Airdrops)",
  })
  importSources(
    @CurrentUser("sub") userId: string,
    @Query() q: ImportSourcesQueryDto,
  ) {
    return this.distributions.listImportSources(userId, q);
  }

  // ── Create Distribution wizard ──
  // Step 1 creates a draft; every later step edits it. "Save Draft" needs no call of its own
  // (each step saves as it goes); "Discard" deletes the draft.

  @Post("distributions")
  @ApiOperation({
    summary: "Step 1: create a draft distribution",
    description:
      "All fields optional so Save Draft works on a half-filled form. Returns the draft id.",
  })
  create(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateDistributionDto,
  ) {
    return this.drafts.create(userId, dto);
  }

  @Patch("distributions/:id")
  @ApiOperation({
    summary: "Step 1: update distribution info (draft only)",
    description:
      "If the network changes, `invalidRecipients` reports wallets invalid on the new network.",
  })
  updateInfo(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateDistributionDto,
  ) {
    return this.drafts.updateInfo(userId, id, dto);
  }

  @Get("distributions/:id/recipients")
  @ApiOperation({
    summary: "Step 2: recipient table (#, wallet, amount, validation)",
  })
  recipients(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.drafts.listRecipients(userId, id);
  }

  @Post("distributions/:id/recipients")
  @ApiOperation({
    summary: "Step 2: add recipients (Enter Manually / Upload CSV)",
    description:
      "Send `recipients` (manual entries or client-parsed rows) and/or raw `csv` text. Max 10,000 per distribution. " +
      "Invalid/duplicate rows are skipped and reported; amounts are optional here.",
  })
  addRecipients(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AddRecipientsDto,
  ) {
    return this.drafts.addRecipients(userId, id, dto);
  }

  @Post("distributions/:id/recipients/import")
  @ApiOperation({
    summary: "Step 2: import from an Ambassador program or Airdrop",
    description:
      "Wallets come from each user's connected wallet (ambassadors) or entered address (airdrop). " +
      "`onlyFailed` re-imports just the wallets whose earlier send failed (Retry Eligible).",
  })
  importCampaign(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ImportCampaignDto,
  ) {
    return this.drafts.importCampaign(userId, id, dto);
  }

  @Delete("distributions/:id/recipients/:recipientId")
  @ApiOperation({ summary: "Step 2: remove one recipient (the red X)" })
  removeRecipient(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("recipientId", ParseUUIDPipe) recipientId: string,
  ) {
    return this.drafts.removeRecipient(userId, id, recipientId);
  }

  @Delete("distributions/:id/recipients")
  @ApiOperation({ summary: "Step 2: Clear All recipients" })
  clearRecipients(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.drafts.clearRecipients(userId, id);
  }

  @Patch("distributions/:id/amounts")
  @ApiOperation({
    summary: "Step 3: method, amounts and schedule",
    description:
      "EQUAL: amountPerRecipient. CUSTOM: per-wallet `items` (or amounts already given in the CSV). " +
      "WEIGHTED: totalBudget split by weights (defaults to ambassador score). NFTs always send 1 per wallet. " +
      "scheduleMode LATER needs a future scheduledAt. Returns the live preview.",
  })
  updateAmounts(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateAmountsDto,
  ) {
    return this.drafts.updateAmounts(userId, id, dto);
  }

  @Get("distributions/:id/preview")
  @ApiOperation({
    summary:
      "Live Preview + Wallet Balance cards, and what still blocks confirming",
    description:
      "`issues` lists blockers; `canConfirm` is true when it is empty. Gas estimate needs SENDER_RPC_<CHAIN>.",
  })
  preview(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.drafts.preview(userId, id);
  }

  @Post("distributions/:id/confirm")
  @ApiOperation({
    summary: "Step 4: confirm (Review & Send)",
    description:
      "Needs an active wallet session. Validates everything, assigns NFT token ids to wallets, then moves the " +
      "distribution to PENDING (send now) or SCHEDULED. The browser wallet then signs batches and reports them " +
      "via POST /distributions/:id/transactions.",
  })
  confirm(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.drafts.confirm(userId, id);
  }

  @Delete("distributions/:id")
  @ApiOperation({ summary: "Discard a draft" })
  discard(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.drafts.discard(userId, id);
  }

  @Get("csv-template")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header(
    "Content-Disposition",
    'attachment; filename="distribution-template.csv"',
  )
  @ApiOperation({ summary: "Download Template (CSV)" })
  csvTemplate(@Query() q: CsvTemplateQueryDto) {
    return this.drafts.csvTemplate(q.kind);
  }

  // ── Read ──
  @Get("distributions")
  @ApiOperation({ summary: "All distributions (Recent Campaigns → View all)" })
  list(
    @CurrentUser("sub") userId: string,
    @Query() q: ListDistributionsQueryDto,
  ) {
    return this.distributions.list(userId, q);
  }

  @Get("distributions/failed-recipients")
  @ApiOperation({ summary: "Wallets with failed sends (Retry Failed)" })
  failedAll(@CurrentUser("sub") userId: string) {
    return this.distributions.failedRecipients(userId);
  }

  @Get("distributions/:id")
  @ApiOperation({
    summary: "Distribution detail with recipients and transactions",
  })
  get(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.distributions.get(userId, id);
  }

  @Get("distributions/:id/failed-recipients")
  @ApiOperation({ summary: "Failed wallets of one distribution" })
  failedOne(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.distributions.failedRecipients(userId, id);
  }

  @Post("distributions/:id/transactions")
  @ApiOperation({
    summary: "Report a broadcast batch result",
    description:
      "Call after the wallet submits a batch (and again when it confirms or fails). Idempotent per txHash. " +
      "Already-sent wallets are rejected; failed wallets can be retried in a new transaction.",
  })
  report(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReportTransactionDto,
  ) {
    return this.distributions.reportTransaction(userId, id, dto);
  }

  @Post("distributions/:id/retry-failed")
  @ApiOperation({
    summary: "Retry N Failed",
    description:
      "Shortcut for the history drawer: retries every eligible failed wallet of this distribution. Needs an active wallet session. " +
      "Returns the wallets grouped for signing (same shape as POST /failed/retry/start); report results via POST /distributions/:id/transactions.",
  })
  retryFailed(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.failed.retryDistribution(userId, id);
  }

  @Post("distributions/:id/check-status")
  @ApiOperation({
    summary: "Check Status of pending transactions",
    description:
      "Asks the chain RPC (SENDER_RPC_<CHAIN>, EVM only) about each pending transaction and settles the ones that mined. " +
      "`unchecked` counts transactions that could not be looked up.",
  })
  checkStatus(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.distributions.checkStatus(userId, id);
  }

  @Get("transactions")
  @ApiOperation({
    summary: "Recent Transactions table (poll every 30s / Refresh)",
  })
  transactions(
    @CurrentUser("sub") userId: string,
    @Query() q: TransactionsQueryDto,
  ) {
    return this.distributions.listTransactions(userId, q);
  }
}
