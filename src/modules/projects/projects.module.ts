import { Module } from "@nestjs/common";
import { ProjectsController } from "./projects.controller";
import { ProjectProfileService } from "./project-profile.service";
import { ProjectsService } from "./projects.service";
import { SubscribersModule } from "../subscribers/subscribers.module";
import { NotificationsModule } from "../notifications/notifications.module";

@Module({
  imports: [SubscribersModule, NotificationsModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectProfileService],
  exports: [ProjectsService, ProjectProfileService],
})
export class ProjectsModule {}
