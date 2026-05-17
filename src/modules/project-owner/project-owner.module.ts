import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { ProjectOwnerController } from "./project-owner.controller";
import { ProjectOwnerDashboardService } from "./project-owner-dashboard.service";
import { ProjectOwnerArticlesService } from "./project-owner-articles.service";
import { ProjectOwnerApplicationsService } from "./project-owner-applications.service";

@Module({
  imports: [PrismaModule],
  controllers: [ProjectOwnerController],
  providers: [
    ProjectOwnerDashboardService,
    ProjectOwnerArticlesService,
    ProjectOwnerApplicationsService,
  ],
})
export class ProjectOwnerModule {}
