import { Module } from "@nestjs/common";
import { ResearchController } from "./research.controller";
import { ResearchService } from "./research.service";
import { ResearcherDashboardService } from "./researcher-dashboard.service";
import { ResearcherLibraryService } from "./researcher-library.service";
import { ResearcherAcademicService } from "./researcher-academic.service";
import { ResearcherCareerService } from "./researcher-career.service";

@Module({
  controllers: [ResearchController],
  providers: [
    ResearchService,
    ResearcherDashboardService,
    ResearcherLibraryService,
    ResearcherAcademicService,
    ResearcherCareerService,
  ],
  exports: [ResearchService],
})
export class ResearchModule {}
