import { Module } from "@nestjs/common";
import { StartupHubController } from "./startup-hub.controller";
import { StartupHubService } from "./startup-hub.service";
import { ContributorProfileController } from "./contributor-profile.controller";
import { ContributorProfileService } from "./contributor-profile.service";
import { StartupInterestController } from "./startup-interest.controller";
import { StartupInterestService } from "./startup-interest.service";

@Module({
  controllers: [
    StartupHubController,
    ContributorProfileController,
    StartupInterestController,
  ],
  providers: [
    StartupHubService,
    ContributorProfileService,
    StartupInterestService,
  ],
})
export class StartupHubModule {}
