import { Module } from "@nestjs/common";
import { ArticlesController } from "./articles.controller";
import { ArticlesService } from "./articles.service";
import { MessagingModule } from "../messaging/messaging.module";
import { CommentSettingsModule } from "../comment-settings/comment-settings.module";
import { EventsModule } from "../events/events.module";
import { NotificationsModule } from "../notifications/notifications.module";

@Module({
  imports: [
    MessagingModule,
    NotificationsModule,
    CommentSettingsModule,
    EventsModule,
  ],
  controllers: [ArticlesController],
  providers: [ArticlesService],
  exports: [ArticlesService],
})
export class ArticlesModule {}
