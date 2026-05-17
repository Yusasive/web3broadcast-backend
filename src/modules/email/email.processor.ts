import {
  Processor,
  WorkerHost,
  OnWorkerEvent,
} from "@nestjs/bullmq";
import { Job, UnrecoverableError } from "bullmq";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Resend } from "resend";
import { EMAIL_QUEUE } from "../../common/queue/queue.constants";
import { SendEmailJobData } from "./email.service";
import { renderTemplate } from "./email.templates";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service";
import { DlqService } from "../../common/dlq/dlq.service";

const RESEND_CIRCUIT = "resend-api";
const RESEND_UNRECOVERABLE = new Set([
  "validation_error",
  "invalid_api_key",
  "missing_required_field",
  "not_found",
]);

@Processor(EMAIL_QUEUE)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);
  private readonly resend: Resend | null;
  private readonly fromAddress: string;
  private readonly devRedirectTo: string | undefined;

  constructor(
    private readonly configService: ConfigService,
    private readonly circuitBreaker: CircuitBreakerService,
    private readonly dlqService: DlqService,
  ) {
    super();
    const apiKey = this.configService.get<string>("RESEND_API_KEY");
    if (apiKey) {
      this.resend = new Resend(apiKey);
    } else {
      this.resend = null;
      this.logger.warn(
        "RESEND_API_KEY is not set — emails will be logged to console only",
      );
    }
    const fromName = this.configService.get<string>(
      "RESEND_FROM_NAME",
      "Web3Broadcast",
    );
    const fromEmail = this.configService.get<string>(
      "RESEND_FROM_EMAIL",
      "noreply@web3broadcast.com",
    );
    this.fromAddress = `${fromName} <${fromEmail}>`;
    this.devRedirectTo = process.env.RESEND_DEV_REDIRECT_TO || undefined;
    if (this.devRedirectTo) {
      this.logger.warn(
        `RESEND_DEV_REDIRECT_TO is set — all emails will be redirected to ${this.devRedirectTo}`,
      );
    }
  }

  async process(job: Job<SendEmailJobData>): Promise<void> {
    const { to, template, data } = job.data;
    const { subject, html } = renderTemplate(template as any, data as any);

    if (!this.resend) {
      this.logger.debug(`[EMAIL DEV] To: ${to} | Subject: ${subject}`);
      return;
    }

    const recipient = this.devRedirectTo ?? to;
    const devNote = this.devRedirectTo ? ` [redirected from ${to}]` : "";

    await this.circuitBreaker.execute(
      RESEND_CIRCUIT,
      async () => {
        const { error } = await this.resend!.emails.send({
          from: this.fromAddress,
          to: recipient,
          subject: this.devRedirectTo ? `[DEV → ${to}] ${subject}` : subject,
          html,
        });

        if (error) {
          this.logger.error(
            `Failed to send email [${template}] to ${to}: ${JSON.stringify(error)}`,
          );
          if (RESEND_UNRECOVERABLE.has(error.name)) {
            throw new UnrecoverableError(error.message);
          }
          throw new Error(error.message);
        }

        this.logger.log(`Email sent: ${template} → ${recipient}${devNote}`);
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
