import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EMAIL_QUEUE } from '../../common/queue/queue.constants';
import { SendEmailJobData } from './email.service';
import { renderTemplate } from './email.templates';
import * as sgMail from '@sendgrid/mail';

@Processor(EMAIL_QUEUE)
export class EmailProcessor extends WorkerHost {
    private readonly logger = new Logger(EmailProcessor.name);
    private readonly fromEmail: string;
    private readonly fromName: string;

    constructor(private readonly configService: ConfigService) {
        super();
        const apiKey = this.configService.get<string>('SENDGRID_API_KEY');
        if (apiKey) {
            sgMail.setApiKey(apiKey);
        } else {
            this.logger.warn('SENDGRID_API_KEY is not set — emails will be logged to console only');
        }
        this.fromEmail = this.configService.get<string>('SENDGRID_FROM_EMAIL', 'noreply@web3broadcast.com');
        this.fromName = this.configService.get<string>('SENDGRID_FROM_NAME', 'Web3Broadcast');
    }

    async process(job: Job<SendEmailJobData>): Promise<void> {
        const { to, template, data } = job.data;
        try {
            const { subject, html } = renderTemplate(template as any, data as any);
            const apiKey = this.configService.get<string>('SENDGRID_API_KEY');

            if (apiKey) {
                await sgMail.send({
                    to,
                    from: { email: this.fromEmail, name: this.fromName },
                    subject,
                    html,
                });
                this.logger.log(`Email sent: ${template} → ${to}`);
            } else {
                // Dev fallback: log to console
                this.logger.debug(`[EMAIL MOCK] To: ${to} | Subject: ${subject}`);
            }
        } catch (error) {
            const errorMessage = error.response?.body
                ? JSON.stringify(error.response.body, null, 2)
                : error.message;
            this.logger.error(`Failed to send email [${template}] to ${to}: ${errorMessage}`);
            throw error; // Re-throw so BullMQ retries the job
        }
    }
}
