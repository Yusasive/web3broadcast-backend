import { Injectable, Logger } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue, Job } from "bullmq";
import { DLQ_QUEUE } from "../queue/queue.constants";
import { DeadLetterPayload } from "./dlq.processor";

@Injectable()
export class DlqService {
  private readonly logger = new Logger(DlqService.name);

  constructor(@InjectQueue(DLQ_QUEUE) private readonly dlqQueue: Queue) {}

  async add(payload: DeadLetterPayload): Promise<void> {
    await this.dlqQueue.add("dead-letter", payload, {
      attempts: 1,
      removeOnComplete: 1000,
      removeOnFail: false,
    });
    this.logger.warn(
      `[DLQ] ${payload.originalQueue}:${payload.jobName} moved to dead-letter (attempt ${payload.attemptsMade})`,
    );
  }

  async getAll(start = 0, end = 99): Promise<Job[]> {
    return this.dlqQueue.getJobs(
      ["waiting", "failed", "completed"],
      start,
      end,
    );
  }

  async retry(jobId: string): Promise<boolean> {
    const job = await Job.fromId(this.dlqQueue, jobId);
    if (!job) return false;
    await job.retry("failed");
    return true;
  }

  async discard(jobId: string): Promise<boolean> {
    const job = await Job.fromId(this.dlqQueue, jobId);
    if (!job) return false;
    await job.remove();
    return true;
  }

  async getStats(): Promise<{
    waiting: number;
    failed: number;
    completed: number;
    total: number;
  }> {
    const [waiting, failed, completed] = await Promise.all([
      this.dlqQueue.getWaitingCount(),
      this.dlqQueue.getFailedCount(),
      this.dlqQueue.getCompletedCount(),
    ]);
    return { waiting, failed, completed, total: waiting + failed };
  }
}
