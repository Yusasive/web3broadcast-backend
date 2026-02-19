import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ContactService {
    constructor(private prisma: PrismaService) { }

    async submit(data: any, ipAddress: string) {
        // TODO: Verify reCAPTCHA token server-side
        const submission = await this.prisma.contactSubmission.create({
            data: { name: data.name, email: data.email, subject: data.subject, message: data.message, ipAddress },
        });
        // TODO: Send email notification to admin via queue
        return { message: 'Your message has been sent. We will get back to you soon.' };
    }
}
