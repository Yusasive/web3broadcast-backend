import { Module } from "@nestjs/common";
import { AirdropsController } from "./airdrops.controller";
import { OnchainService } from "./onchain.service";
import { AirdropEligibilityService } from "./airdrop-eligibility.service";
import { AirdropsService } from "./airdrops.service";
import { SubscribersModule } from "../subscribers/subscribers.module";
import { NotificationsModule } from "../notifications/notifications.module";

@Module({
  imports: [SubscribersModule, NotificationsModule],
  controllers: [AirdropsController],
  providers: [AirdropsService, AirdropEligibilityService, OnchainService],
  exports: [AirdropsService, AirdropEligibilityService, OnchainService],
})
export class AirdropsModule {}
