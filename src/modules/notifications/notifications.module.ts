import { Module } from "@nestjs/common";
import { NotificationsController } from "./notifications.controller";
import { NotificationsService } from "./notifications.service";
import { MentionsService } from "./mentions.service";
import { PushService } from "./push.service";
import { EmailModule } from "../email/email.module";

@Module({
  imports: [EmailModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, PushService, MentionsService],
  exports: [NotificationsService, PushService, MentionsService],
})
export class NotificationsModule {}
