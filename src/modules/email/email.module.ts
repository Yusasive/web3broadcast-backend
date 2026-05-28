import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { EMAIL_QUEUE } from "../../common/queue/queue.constants";
import { QueueModule } from "../../common/queue/queue.module";
import { DlqModule } from "../../common/dlq/dlq.module";
import { EmailService } from "./email.service";
import { EmailProcessor } from "./email.processor";

@Module({
  imports: [
    QueueModule,
    BullModule.registerQueue({ name: EMAIL_QUEUE }),
    DlqModule,
  ],
  providers: [EmailService, EmailProcessor],
  exports: [EmailService],
})
export class EmailModule {}
