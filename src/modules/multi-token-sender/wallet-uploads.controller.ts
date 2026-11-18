import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import {
  AddWalletsDto,
  ClearWalletsQueryDto,
  CreateWalletUploadDto,
  ExportWalletsQueryDto,
  ImportCampaignDto,
  RemoveWalletsDto,
  UpdateWalletEntryDto,
  UseUploadDto,
  WalletEntriesQueryDto,
} from "./dto/sender.dto";
import { WalletUploadsService } from "./wallet-uploads.service";

@ApiTags("Multi Token Sender · Upload Wallets")
@Controller("multi-token-sender/wallet-uploads")
@Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
export class WalletUploadsController {
  constructor(private readonly service: WalletUploadsService) {}

  @Post()
  @ApiOperation({
    summary: "Start a wallet list",
    description:
      "Create one when the Upload Wallets screen opens (or on first upload) and keep adding to it.",
  })
  create(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateWalletUploadDto,
  ) {
    return this.service.create(userId, dto.name);
  }

  @Get()
  @ApiOperation({ summary: "Recent Uploads card" })
  recent(@CurrentUser("sub") userId: string) {
    return this.service.recent(userId);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Upload Summary, Issues Found and Ready-to-distribute data",
    description:
      "Counts of total / valid / duplicate / invalid, average amount, sources and total to distribute (valid wallets only).",
  })
  summary(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.service.summary(userId, id);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete the whole list" })
  deleteList(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.service.deleteList(userId, id);
  }

  @Post(":id/wallets")
  @ApiOperation({
    summary: "Add wallets: Upload CSV, Paste → Parse & Validate, Add Wallet",
    description:
      "Send raw `csv` text and/or parsed `wallets`. Invalid and duplicate rows are kept and flagged (not dropped), " +
      "so the user decides. Max 10,000 per list. Returns the refreshed summary.",
  })
  add(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AddWalletsDto,
  ) {
    return this.service.add(userId, id, dto);
  }

  @Post(":id/wallets/import")
  @ApiOperation({
    summary:
      "Import from Campaign (ambassadors / airdrops, optionally only failed wallets)",
  })
  importCampaign(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ImportCampaignDto,
  ) {
    return this.service.importCampaign(userId, id, dto);
  }

  @Get(":id/wallets")
  @ApiOperation({
    summary: "Wallet List table",
    description:
      "Filter All/Valid/Duplicates/Error via `status`, search address or amount, 8 per page. `row` is the stable position in the full list.",
  })
  list(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: WalletEntriesQueryDto,
  ) {
    return this.service.listEntries(userId, id, q);
  }

  @Post(":id/wallets/remove")
  @ApiOperation({
    summary: "Remove checked rows, 'Remove All Invalid' or 'Remove Duplicates'",
    description:
      "Send `ids` and/or `filter` (INVALID | DUPLICATE). The list is re-validated afterwards.",
  })
  bulkRemove(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RemoveWalletsDto,
  ) {
    return this.service.bulkRemove(userId, id, dto);
  }

  @Delete(":id/wallets")
  @ApiOperation({
    summary: "Clear All (or remove one source's wallets)",
    description:
      "?source=CSV removes only the uploaded file's wallets (the file card's Remove button).",
  })
  clear(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: ClearWalletsQueryDto,
  ) {
    return this.service.clear(userId, id, q.source);
  }

  @Patch(":id/wallets/:entryId")
  @ApiOperation({ summary: "Edit Wallet (address / amount)" })
  update(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("entryId", ParseUUIDPipe) entryId: string,
    @Body() dto: UpdateWalletEntryDto,
  ) {
    return this.service.updateEntry(userId, id, entryId, dto);
  }

  @Delete(":id/wallets/:entryId")
  @ApiOperation({ summary: "Remove one wallet (red X)" })
  remove(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("entryId", ParseUUIDPipe) entryId: string,
  ) {
    return this.service.removeEntry(userId, id, entryId);
  }

  @Post(":id/revalidate")
  @ApiOperation({ summary: "Re-validate" })
  revalidate(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.service.revalidate(userId, id);
  }

  @Get(":id/export")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="cleaned-wallets.csv"')
  @ApiOperation({
    summary: "Export / Export Cleaned List (CSV; valid wallets by default)",
  })
  exportCsv(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: ExportWalletsQueryDto,
  ) {
    return this.service.exportCsv(userId, id, q.status);
  }

  @Post(":id/use")
  @ApiOperation({
    summary: "Use in Distribution",
    description:
      "Moves the valid wallets into a draft distribution (new one — pass `chain` — or an existing draft via `distributionId`). " +
      "Duplicates/invalid rows are excluded. Returns `distributionId` to continue the wizard at step 3.",
  })
  use(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UseUploadDto,
  ) {
    return this.service.use(userId, id, dto);
  }
}
