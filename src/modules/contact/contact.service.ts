import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';

@Injectable()
export class ContactService {
    constructor(
        private prisma: PrismaService,
        private emailService: EmailService,
        private configService: ConfigService,
    ) { }

    async submit(data: any, ipAddress: string) {
        // TODO: Verify reCAPTCHA token server-side
        const submission = await this.prisma.contactSubmission.create({
            data: { name: data.name, email: data.email, subject: data.subject, message: data.message, ipAddress },
        });

        // Send email notification to admin via queue
        const adminEmail = this.configService.get<string>('ADMIN_EMAIL', 'admin@web3broadcast.com');
        await this.emailService.sendContactAdminEmail(
            adminEmail,
            data.name,
            data.email,
            data.subject,
            data.message,
        );

        return { message: 'Your message has been sent. We will get back to you soon.' };
    }
}
