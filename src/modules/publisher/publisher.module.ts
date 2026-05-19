import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { PublisherController } from "./publisher.controller";
import { PublisherService } from "./publisher.service";
import { PublisherAnalyticsService } from "./publisher-analytics.service";
import { PublisherProfileService } from "./publisher-profile.service";
import { PublisherSettingsService } from "./publisher-settings.service";

@Module({
  imports: [PrismaModule],
  controllers: [PublisherController],
  providers: [
    PublisherService,
    PublisherAnalyticsService,
    PublisherProfileService,
    PublisherSettingsService,
  ],
  exports: [PublisherService],
})
export class PublisherModule {}
