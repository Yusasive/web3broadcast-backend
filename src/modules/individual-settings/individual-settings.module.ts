import { Module } from "@nestjs/common";
import { IndividualSettingsController } from "./individual-settings.controller";
import { IndividualSettingsService } from "./individual-settings.service";
import { EmailModule } from "../email/email.module";

@Module({
  imports: [EmailModule],
  controllers: [IndividualSettingsController],
  providers: [IndividualSettingsService],
  exports: [IndividualSettingsService],
})
export class IndividualSettingsModule {}
