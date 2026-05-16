import { Module } from "@nestjs/common";
import { AirdropsController } from "./airdrops.controller";
import { AirdropsService } from "./airdrops.service";
import { SubscribersModule } from "../subscribers/subscribers.module";

@Module({
  imports: [SubscribersModule],
  controllers: [AirdropsController],
  providers: [AirdropsService],
  exports: [AirdropsService],
})
export class AirdropsModule {}
