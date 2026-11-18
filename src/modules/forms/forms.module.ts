import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { FormResponsesController } from "./form-responses.controller";
import { FormResponsesService } from "./form-responses.service";
import { FormsController } from "./forms.controller";
import { FormsService } from "./forms.service";
import { QuizLeaderboardController } from "./quiz-leaderboard.controller";
import { QuizLeaderboardService } from "./quiz-leaderboard.service";
import { PublicFormsController } from "./public-forms.controller";
import { PublicFormsService } from "./public-forms.service";
import { StorageModule } from "../storage/storage.module";
import { SavedQuestionsController } from "./saved-questions.controller";
import { SavedQuestionsService } from "./saved-questions.service";
import { FormAnalyticsController } from "./form-analytics.controller";
import { FormAnalyticsService } from "./form-analytics.service";
import { MultiTokenSenderModule } from "../multi-token-sender/multi-token-sender.module";
import { GovernancePowerService } from "./governance-power.service";
import { WinnersController } from "./winners.controller";
import { WinnersService } from "./winners.service";
import { QuizParticipationController } from "./quiz-participation.controller";
import { QuizParticipationService } from "./quiz-participation.service";

@Module({
  imports: [
    NotificationsModule,
    AuthModule,
    StorageModule,
    MultiTokenSenderModule,
  ],
  controllers: [
    FormsController,
    FormResponsesController,
    QuizLeaderboardController,
    QuizParticipationController,
    PublicFormsController,
    SavedQuestionsController,
    WinnersController,
    FormAnalyticsController,
  ],
  providers: [
    FormsService,
    FormResponsesService,
    QuizLeaderboardService,
    QuizParticipationService,
    PublicFormsService,
    SavedQuestionsService,
    WinnersService,
    FormAnalyticsService,
    GovernancePowerService,
  ],
  exports: [FormsService],
})
export class FormsModule {}
