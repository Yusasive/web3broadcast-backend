import { Processor, WorkerHost, OnWorkerEvent } from "@nestjs/bullmq";
import { Job, UnrecoverableError } from "bullmq";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Client as Mailjet } from "node-mailjet";
import { EMAIL_QUEUE } from "../../common/queue/queue.constants";
import { SendEmailJobData } from "./email.service";
import { renderTemplate } from "./email.templates";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service";
import { DlqService } from "../../common/dlq/dlq.service";

const MAILJET_CIRCUIT = "mailjet-api";
const MAILJET_UNRECOVERABLE_STATUSES = new Set([400, 401, 403]);

@Processor(EMAIL_QUEUE)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);
  private readonly mailjet: Mailjet | null;
  private readonly fromEmail: string;
  private readonly fromName: string;
  private readonly devRedirectTo: string | undefined;

  constructor(
    private readonly configService: ConfigService,
    private readonly circuitBreaker: CircuitBreakerService,
    private readonly dlqService: DlqService,
  ) {
    super();
    const apiKey = this.configService.get<string>("MAILJET_API_KEY");
    const apiSecret = this.configService.get<string>("MAILJET_API_SECRET");

    if (apiKey && apiSecret) {
      this.mailjet = new Mailjet({ apiKey, apiSecret });
    } else {
      this.mailjet = null;
      this.logger.warn(
        "MAILJET_API_KEY or MAILJET_API_SECRET not set — emails will be logged to console only",
      );
    }

    this.fromEmail = this.configService.get<string>(
      "MAILJET_FROM_EMAIL",
      "noreply@web3broadcast.com",
    );
    this.fromName = this.configService.get<string>(
      "MAILJET_FROM_NAME",
      "Web3Broadcast",
    );
    this.devRedirectTo = process.env.MAILJET_DEV_REDIRECT_TO || undefined;

    if (this.devRedirectTo) {
      this.logger.warn(
        `MAILJET_DEV_REDIRECT_TO is set — all emails will be redirected to ${this.devRedirectTo}`,
      );
    }
  }

  async process(job: Job<SendEmailJobData>): Promise<void> {
    const { to, template, data } = job.data;
    const { subject, html } = renderTemplate(template as any, data as any);

    if (!this.mailjet) {
      this.logger.debug(`[EMAIL DEV] To: ${to} | Subject: ${subject}`);
      return;
    }

    const recipient = this.devRedirectTo ?? to;
    const devNote = this.devRedirectTo ? ` [redirected from ${to}]` : "";
    const finalSubject = this.devRedirectTo
      ? `[DEV → ${to}] ${subject}`
      : subject;

    await this.circuitBreaker.execute(
      MAILJET_CIRCUIT,
      async () => {
        try {
          await this.mailjet!.post("send", { version: "v3.1" }).request({
            Messages: [
              {
                From: { Email: this.fromEmail, Name: this.fromName },
                To: [{ Email: recipient }],
                Subject: finalSubject,
                HTMLPart: html,
              },
            ],
          });

          this.logger.log(`Email sent: ${template} → ${recipient}${devNote}`);
        } catch (error: any) {
          const status = error?.statusCode as number | undefined;
          this.logger.error(
            `Failed to send email [${template}] to ${to}: ${error?.message ?? error}`,
          );
          if (status && MAILJET_UNRECOVERABLE_STATUSES.has(status)) {
            throw new UnrecoverableError(error.message);
          }
          throw error;
        }
      },
      {
        failureThreshold: 5,
        successThreshold: 2,
        timeoutMs: 30_000,
      },
    );
  }

  @OnWorkerEvent("failed")
  async onJobFailed(job: Job<SendEmailJobData>, error: Error): Promise<void> {
    const maxAttempts = job.opts.attempts ?? 1;
    const isExhausted = job.attemptsMade >= maxAttempts;
    const isUnrecoverable = error instanceof UnrecoverableError;

    if (isExhausted || isUnrecoverable) {
      await this.dlqService
        .add({
          originalQueue: EMAIL_QUEUE,
          jobName: job.name,
          jobData: job.data,
          failedReason: error.message,
          failedAt: new Date().toISOString(),
          attemptsMade: job.attemptsMade,
        })
        .catch((dlqErr) =>
          this.logger.error(`Failed to write to DLQ: ${dlqErr.message}`),
        );
    }
  }
}
