import { Injectable, Logger } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { EMAIL_QUEUE } from "../../common/queue/queue.constants";
import { EmailTemplate, EmailTemplateData } from "./email.templates";

export interface SendEmailJobData<T extends EmailTemplate = EmailTemplate> {
  to: string;
  template: T;
  data: EmailTemplateData[T];
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(@InjectQueue(EMAIL_QUEUE) private readonly emailQueue: Queue) {}

  async sendVerificationEmail(to: string, name: string, verifyUrl: string) {
    return this.enqueue(to, "email_verification", {
      name,
      verifyUrl,
      expiresIn: "24 hours",
    });
  }

  async sendPasswordResetEmail(to: string, name: string, resetUrl: string) {
    return this.enqueue(to, "password_reset", {
      name,
      resetUrl,
      expiresIn: "1 hour",
    });
  }

  async sendNotificationEmail(
    to: string,
    name: string,
    title: string,
    body: string,
    link?: string,
  ) {
    return this.enqueue(to, "notification", { name, title, body, link });
  }

  async sendResearcherInviteEmail(to: string, inviteUrl: string) {
    return this.enqueue(to, "researcher_invite", {
      email: to,
      inviteUrl,
      expiresIn: "7 days",
    });
  }

  async sendSubscriptionConfirmationEmail(
    to: string,
    name: string | undefined,
    categories: string[],
    unsubscribeUrl: string,
    confirmUrl?: string,
  ) {
    return this.enqueue(to, "subscription_confirmation", {
      name,
      categories,
      unsubscribeUrl,
      confirmUrl,
    });
  }

  async sendSubscriberNotificationEmail(
    to: string,
    category: string,
    title: string,
    description: string,
    link: string,
    unsubscribeUrl: string,
  ) {
    return this.enqueue(to, "subscriber_notification", {
      category,
      title,
      description,
      link,
      unsubscribeUrl,
    });
  }

  async sendContactAdminEmail(
    adminEmail: string,
    name: string,
    email: string,
    subject: string,
    message: string,
  ) {
    return this.enqueue(adminEmail, "contact_admin", {
      name,
      email,
      subject,
      message,
    });
  }

  async sendLoginAlertEmail(
    to: string,
    name: string,
    ipAddress: string,
    userAgent: string,
    securityUrl: string,
    extra: { location?: string; signedOutOthers?: boolean } = {},
  ) {
    return this.enqueue(to, "login_alert", {
      name,
      ipAddress,
      userAgent,
      timestamp: new Date().toUTCString(),
      securityUrl,
      location: extra.location,
      signedOutOthers: extra.signedOutOthers,
    });
  }

  async sendAccountDeletionEmail(
    to: string,
    name: string,
    deletedAt: Date,
    supportEmail: string,
  ) {
    const recoveryDeadline = new Date(deletedAt);
    recoveryDeadline.setFullYear(recoveryDeadline.getFullYear() + 10);
    return this.enqueue(to, "account_deletion", {
      name,
      deletedAt: deletedAt.toUTCString(),
      recoveryDeadline: recoveryDeadline.toUTCString(),
      supportEmail,
    });
  }

  async sendApplicationStatusUpdateEmail(
    to: string,
    name: string,
    jobTitle: string,
    company: string,
    stage: string,
    link: string,
    message?: string,
  ) {
    return this.enqueue(to, "application_status_update", {
      name,
      jobTitle,
      company,
      stage,
      link,
      message,
    });
  }

  async sendTwoFactorEmailCode(to: string, name: string, code: string) {
    return this.enqueue(to, "two_factor_email_code", {
      name,
      code,
      expiresIn: "10 minutes",
    });
  }

  private async enqueue<T extends EmailTemplate>(
    to: string,
    template: T,
    data: EmailTemplateData[T],
  ) {
    const QUEUE_TIMEOUT_MS = 5000; // 5 seconds timeout for queuing

    try {
      await Promise.race([
        this.emailQueue.add(
          "send",
          { to, template, data } as SendEmailJobData<T>,
          {
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: 100,
            removeOnFail: 500,
          },
        ),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("Queue timeout exceeded")),
            QUEUE_TIMEOUT_MS,
          ),
        ),
      ]);
      this.logger.log(`Email queued: template=${template} to=${to}`);
    } catch (error) {
      this.logger.error(
        `Failed to queue email: template=${template} to=${to}. Error: ${error.message}`,
      );
    }
  }
}
