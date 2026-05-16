import { Module } from "@nestjs/common";
import { JobsController } from "./jobs.controller";
import { JobsService } from "./jobs.service";
import { ExportsModule } from "../exports/exports.module";
import { SubscribersModule } from "../subscribers/subscribers.module";

@Module({
  imports: [ExportsModule, SubscribersModule],
  controllers: [JobsController],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
