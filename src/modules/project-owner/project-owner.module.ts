import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { EmailModule } from "../email/email.module";
import { StorageModule } from "../storage/storage.module";
import { ProjectOwnerController } from "./project-owner.controller";
import { ProjectOwnerDashboardService } from "./project-owner-dashboard.service";
import { ProjectOwnerArticlesService } from "./project-owner-articles.service";
import { ProjectOwnerApplicationsService } from "./project-owner-applications.service";
import { ProjectOwnerAmbassadorService } from "./project-owner-ambassador.service";
import { MessagingModule } from "../messaging/messaging.module";
import { ProjectOwnerAmbassadorApplicantsService } from "./project-owner-ambassador-applicants.service";
import { ProjectOwnerAirdropParticipantsService } from "./project-owner-airdrop-participants.service";
import { AirdropsModule } from "../airdrops/airdrops.module";
import { ProjectOwnerTeamService } from "./project-owner-team.service";
import { ProjectOwnerLifecycleService } from "./project-owner-lifecycle.service";
import { ProjectInvitationsController } from "./project-invitations.controller";
import { ProjectOwnerProjectService } from "./project-owner-project.service";
import { ProjectsModule } from "../projects/projects.module";
import { ProjectOwnerInvitesService } from "./project-owner-invites.service";
import { ProjectOwnerAttendeesService } from "./project-owner-attendees.service";
import { ProjectOwnerEventsService } from "./project-owner-events.service";
import { EventsModule } from "../events/events.module";
import { ProjectOwnerJobsService } from "./project-owner-jobs.service";
import { ProjectOwnerAirdropsService } from "./project-owner-airdrops.service";
import { NotificationsModule } from "../notifications/notifications.module";
import { ProjectOwnerCommentsService } from "./project-owner-comments.service";
import { ProjectOwnerJobApplicantsService } from "./project-owner-job-applicants.service";
import { ProjectOwnerApplicantDetailService } from "./project-owner-applicant-detail.service";

@Module({
  imports: [
    PrismaModule,
    EmailModule,
    StorageModule,
    NotificationsModule,
    MessagingModule,
    EventsModule,
    ProjectsModule,
    AirdropsModule,
  ],
  controllers: [ProjectOwnerController, ProjectInvitationsController],
  providers: [
    ProjectOwnerDashboardService,
    ProjectOwnerArticlesService,
    ProjectOwnerApplicationsService,
    ProjectOwnerAirdropsService,
    ProjectOwnerJobsService,
    ProjectOwnerEventsService,
    ProjectOwnerAttendeesService,
    ProjectOwnerInvitesService,
    ProjectOwnerProjectService,
    ProjectOwnerLifecycleService,
    ProjectOwnerTeamService,
    ProjectOwnerAirdropParticipantsService,
    ProjectOwnerAmbassadorApplicantsService,
    ProjectOwnerAmbassadorService,
    ProjectOwnerCommentsService,
    ProjectOwnerJobApplicantsService,
    ProjectOwnerApplicantDetailService,
  ],
})
export class ProjectOwnerModule {}
