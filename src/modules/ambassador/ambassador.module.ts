import { Module } from "@nestjs/common";
import { AmbassadorController } from "./ambassador.controller";
import { AmbassadorService } from "./ambassador.service";
import { ExportsModule } from "../exports/exports.module";
import { SubscribersModule } from "../subscribers/subscribers.module";

@Module({
  imports: [ExportsModule, SubscribersModule],
  controllers: [AmbassadorController],
  providers: [AmbassadorService],
  exports: [AmbassadorService],
})
export class AmbassadorModule {}
