import { Injectable, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { EmailService } from "../email/email.service";

@Injectable()
export class ContactService {
  constructor(
    private prisma: PrismaService,
    private emailService: EmailService,
    private configService: ConfigService,
  ) {}

  async submit(data: any, ipAddress: string) {
    await this.verifyRecaptcha(data.recaptchaToken);

    await this.prisma.contactSubmission.create({
      data: {
        name: data.name,
        email: data.email,
        subject: data.subject,
        message: data.message,
        ipAddress,
      },
    });

    // Send email notification to admin via queue
    const adminEmail = this.configService.get<string>(
      "ADMIN_EMAIL",
      "admin@web3broadcast.com",
    );
    await this.emailService.sendContactAdminEmail(
      adminEmail,
      data.name,
      data.email,
      data.subject,
      data.message,
    );

    return {
      message: "Your message has been sent. We will get back to you soon.",
    };
  }

  /** When reCAPTCHA is configured every submission must carry a valid token; leaving it out is not a bypass. */
  private async verifyRecaptcha(token: string | undefined): Promise<void> {
    const secret = this.configService.get<string>("RECAPTCHA_SECRET_KEY");
    if (!secret) return;
    if (!token) {
      throw new BadRequestException("reCAPTCHA verification failed");
    }
    const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
    });
    const data: any = await res.json();
    if (!data.success || (typeof data.score === "number" && data.score < 0.5)) {
      throw new BadRequestException("reCAPTCHA verification failed");
    }
  }
}
