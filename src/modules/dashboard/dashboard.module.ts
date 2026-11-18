import { Module } from "@nestjs/common";
import { DashboardController } from "./dashboard.controller";
import { DashboardService } from "./dashboard.service";
import { ExportsModule } from "../exports/exports.module";
import { MessagingModule } from "../messaging/messaging.module";

@Module({
  imports: [ExportsModule, MessagingModule],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
