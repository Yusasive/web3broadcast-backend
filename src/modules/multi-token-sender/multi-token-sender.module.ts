import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module";
import { MultiTokenSenderController } from "./multi-token-sender.controller";
import { SenderDraftService } from "./sender-draft.service";
import { SenderDistributionsService } from "./sender-distributions.service";
import { SenderOverviewService } from "./sender-overview.service";
import { SenderAnalyticsController } from "./sender-analytics.controller";
import { SenderAnalyticsService } from "./sender-analytics.service";
import { SenderFailedController } from "./sender-failed.controller";
import { SenderFailedService } from "./sender-failed.service";
import { SenderRemindersService } from "./sender-reminders.service";
import { SenderHistoryController } from "./sender-history.controller";
import { SenderHistoryService } from "./sender-history.service";
import { WalletUploadsController } from "./wallet-uploads.controller";
import { WalletUploadsService } from "./wallet-uploads.service";
import { SenderWalletService } from "./sender-wallet.service";

@Module({
  imports: [NotificationsModule],
  controllers: [
    MultiTokenSenderController,
    WalletUploadsController,
    SenderHistoryController,
    SenderFailedController,
    SenderAnalyticsController,
  ],
  providers: [
    SenderWalletService,
    SenderOverviewService,
    SenderDistributionsService,
    SenderDraftService,
    WalletUploadsService,
    SenderHistoryService,
    SenderFailedService,
    SenderRemindersService,
    SenderAnalyticsService,
  ],
  exports: [SenderDraftService],
})
export class MultiTokenSenderModule {}
