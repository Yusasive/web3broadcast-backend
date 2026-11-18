import { Module } from "@nestjs/common";
import { CommentSettingsController } from "./comment-settings.controller";
import { CommentSettingsService } from "./comment-settings.service";

@Module({
  controllers: [CommentSettingsController],
  providers: [CommentSettingsService],
  exports: [CommentSettingsService],
})
export class CommentSettingsModule {}
