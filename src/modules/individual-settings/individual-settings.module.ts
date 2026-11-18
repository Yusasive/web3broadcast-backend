import { Module } from "@nestjs/common";
import { IndividualSettingsController } from "./individual-settings.controller";
import { IndividualSettingsService } from "./individual-settings.service";
import { EmailModule } from "../email/email.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { StorageModule } from "../storage/storage.module";
import { AccountSettingsController } from "./account-settings.controller";
import { AccountSecurityService } from "./account-security.service";
import { EmailConfirmController } from "./email-confirm.controller";
import { AccountDangerService } from "./account-danger.service";

@Module({
  imports: [EmailModule, NotificationsModule, StorageModule],
  controllers: [
    IndividualSettingsController,
    AccountSettingsController,
    EmailConfirmController,
  ],
  providers: [
    IndividualSettingsService,
    AccountSecurityService,
    AccountDangerService,
  ],
  exports: [IndividualSettingsService],
})
export class IndividualSettingsModule {}
