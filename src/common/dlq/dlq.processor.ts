import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { Job } from "bullmq";
import { DLQ_QUEUE } from "../queue/queue.constants";

export interface DeadLetterPayload {
  originalQueue: string;
  jobName: string;
  jobData: unknown;
  failedReason: string;
  failedAt: string;
  attemptsMade: number;
}

@Processor(DLQ_QUEUE)
export class DlqProcessor extends WorkerHost {
  private readonly logger = new Logger(DlqProcessor.name);

  async process(job: Job<DeadLetterPayload>): Promise<void> {
    const { originalQueue, jobName, failedReason, failedAt, attemptsMade } =
      job.data;
    this.logger.error(
      `[DLQ] Dead letter received — queue=${originalQueue} job=${jobName} attempts=${attemptsMade} failedAt=${failedAt} reason="${failedReason}"`,
    );
    // Extension point: forward to Slack/PagerDuty, persist to DB, etc.
  }
}
