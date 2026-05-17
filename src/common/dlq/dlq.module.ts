import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { DLQ_QUEUE } from "../queue/queue.constants";
import { DlqProcessor } from "./dlq.processor";
import { DlqService } from "./dlq.service";

@Module({
  imports: [BullModule.registerQueue({ name: DLQ_QUEUE })],
  providers: [DlqProcessor, DlqService],
  exports: [DlqService],
})
export class DlqModule {}
