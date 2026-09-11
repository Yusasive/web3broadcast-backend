import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { EmailModule } from "../email/email.module";
import { StorageModule } from "../storage/storage.module";
import { ProjectOwnerController } from "./project-owner.controller";
import { ProjectOwnerDashboardService } from "./project-owner-dashboard.service";
import { ProjectOwnerArticlesService } from "./project-owner-articles.service";
import { ProjectOwnerApplicationsService } from "./project-owner-applications.service";
import { ProjectOwnerCommentsService } from "./project-owner-comments.service";
import { ProjectOwnerJobApplicantsService } from "./project-owner-job-applicants.service";
import { ProjectOwnerApplicantDetailService } from "./project-owner-applicant-detail.service";

@Module({
  imports: [PrismaModule, EmailModule, StorageModule],
  controllers: [ProjectOwnerController],
  providers: [
    ProjectOwnerDashboardService,
    ProjectOwnerArticlesService,
    ProjectOwnerApplicationsService,
    ProjectOwnerCommentsService,
    ProjectOwnerJobApplicantsService,
    ProjectOwnerApplicantDetailService,
  ],
})
export class ProjectOwnerModule {}
