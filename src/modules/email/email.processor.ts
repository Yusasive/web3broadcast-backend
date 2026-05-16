import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job, UnrecoverableError } from "bullmq";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Resend } from "resend";
import { EMAIL_QUEUE } from "../../common/queue/queue.constants";
import { SendEmailJobData } from "./email.service";
import { renderTemplate } from "./email.templates";

@Processor(EMAIL_QUEUE)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);
  private readonly resend: Resend | null;
  private readonly fromAddress: string;
  private readonly devRedirectTo: string | undefined;

  constructor(private readonly configService: ConfigService) {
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
    const devNote = this.devRedirectTo
      ? ` [redirected from ${to}]`
      : "";

    const { error } = await this.resend.emails.send({
      from: this.fromAddress,
      to: recipient,
      subject: this.devRedirectTo ? `[DEV → ${to}] ${subject}` : subject,
      html,
    });

    if (error) {
      this.logger.error(
        `Failed to send email [${template}] to ${to}: ${JSON.stringify(error)}`,
      );
      // Resend returns typed errors — treat anything non-transient as unrecoverable
      const unrecoverable =
        error.name === "validation_error" ||
        error.name === "invalid_api_key" ||
        error.name === "missing_required_field" ||
        error.name === "not_found";

      if (unrecoverable) {
        throw new UnrecoverableError(error.message);
      }
      throw new Error(error.message);
    }

    this.logger.log(`Email sent: ${template} → ${recipient}${devNote}`);
  }
}
