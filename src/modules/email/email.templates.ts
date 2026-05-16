export type EmailTemplate =
  | "email_verification"
  | "password_reset"
  | "notification"
  | "researcher_invite"
  | "contact_admin"
  | "subscription_confirmation"
  | "subscriber_notification";

export interface EmailTemplateData {
  email_verification: { name: string; verifyUrl: string; expiresIn: string };
  password_reset: { name: string; resetUrl: string; expiresIn: string };
  notification: { name: string; title: string; body: string; link?: string };
  researcher_invite: { email: string; inviteUrl: string; expiresIn: string };
  contact_admin: {
    name: string;
    email: string;
    subject: string;
    message: string;
  };
  subscription_confirmation: {
    name?: string;
    categories: string[];
    unsubscribeUrl: string;
  };
  subscriber_notification: {
    category: string;
    title: string;
    description: string;
    link: string;
    unsubscribeUrl: string;
  };
}

const baseStyle = `
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #0B1220; color: #e2e8f0; margin: 0; padding: 0;
`;
const cardStyle = `
  max-width: 580px; margin: 40px auto; background: #0e1628;
  border: 1px solid #1c2d44;
`;
const headerStyle = `
  background: #0B1220; padding: 28px 40px; text-align: center;
  border-bottom: 1px solid #1c2d44;
`;
const bodyStyle = `padding: 32px 40px;`;
const btnStyle = `
  display: inline-block; padding: 12px 28px;
  background: #0B1220; border: 1px solid #2c3f5a;
  color: #e2e8f0; text-decoration: none;
  font-weight: 600; font-size: 14px; margin: 16px 0; letter-spacing: 0.4px;
`;
const footerStyle = `
  padding: 20px 40px; border-top: 1px solid #1c2d44;
  font-size: 12px; color: #4b5a6e; text-align: center;
`;

function wrap(headerTitle: string, content: string): string {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="${baseStyle}">
  <div style="${cardStyle}">
    <div style="${headerStyle}">
      <h1 style="margin:0;font-size:22px;font-weight:700;color:#ffffff;">Web3Broadcast</h1>
      <p style="margin:6px 0 0;font-size:13px;color:#6b7e96;">${headerTitle}</p>
    </div>
    <div style="${bodyStyle}">${content}</div>
    <div style="${footerStyle}">
      © ${new Date().getFullYear()} Web3Broadcast. All rights reserved.<br>
      You received this email because you have an account on Web3Broadcast.
    </div>
  </div>
</body></html>`;
}

export function renderTemplate<T extends EmailTemplate>(
  template: T,
  data: EmailTemplateData[T],
): { subject: string; html: string } {
  switch (template) {
    case "email_verification": {
      const d = data as EmailTemplateData["email_verification"];
      return {
        subject: "Verify Your Email — Web3Broadcast",
        html: wrap(
          "Email Verification",
          `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">Hi, ${d.name} 👋</h2>
                    <p style="color:#94a3b8;line-height:1.6;">Welcome to Web3Broadcast! Please verify your email address to activate your account.</p>
                    <div style="text-align:center;margin:28px 0;">
                      <a href="${d.verifyUrl}" style="${btnStyle}">Verify Email Address</a>
                    </div>
                    <p style="color:#64748b;font-size:13px;">This link expires in <strong>${d.expiresIn}</strong>. If you didn't create an account, you can safely ignore this email.</p>
                `,
        ),
      };
    }
    case "password_reset": {
      const d = data as EmailTemplateData["password_reset"];
      return {
        subject: "Reset Your Password — Web3Broadcast",
        html: wrap(
          "Password Reset",
          `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">Hi, ${d.name} 👋</h2>
                    <p style="color:#94a3b8;line-height:1.6;">We received a request to reset your password. Click the button below to choose a new one.</p>
                    <div style="text-align:center;margin:28px 0;">
                      <a href="${d.resetUrl}" style="${btnStyle}">Reset Password</a>
                    </div>
                    <p style="color:#64748b;font-size:13px;">This link expires in <strong>${d.expiresIn}</strong>. If you didn't request a password reset, please ignore this email and your password will remain unchanged.</p>
                `,
        ),
      };
    }
    case "notification": {
      const d = data as EmailTemplateData["notification"];
      const linkHtml = d.link
        ? `<div style="text-align:center;margin:24px 0;"><a href="${d.link}" style="${btnStyle}">View Details</a></div>`
        : "";
      return {
        subject: `${d.title} — Web3Broadcast`,
        html: wrap(
          "Notification",
          `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">${d.title}</h2>
                    <p style="color:#94a3b8;line-height:1.6;">${d.body}</p>
                    ${linkHtml}
                `,
        ),
      };
    }
    case "researcher_invite": {
      const d = data as EmailTemplateData["researcher_invite"];
      return {
        subject: "You're Invited to Join Web3Broadcast as a Researcher",
        html: wrap(
          "Researcher Invitation",
          `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">You've Been Invited! 🎉</h2>
                    <p style="color:#94a3b8;line-height:1.6;">You have been invited to join Web3Broadcast as a <strong style="color:#a0b0c4;">Researcher</strong>. Use the link below to create your account and start publishing research papers.</p>
                    <div style="text-align:center;margin:28px 0;">
                      <a href="${d.inviteUrl}" style="${btnStyle}">Accept Invitation</a>
                    </div>
                    <p style="color:#64748b;font-size:13px;">This invitation expires in <strong>${d.expiresIn}</strong>. It is single-use and tied to this email address.</p>
                `,
        ),
      };
    }
    case "contact_admin": {
      const d = data as EmailTemplateData["contact_admin"];
      return {
        subject: `Contact Form: ${d.subject}`,
        html: wrap(
          "New Contact Submission",
          `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">New Contact Form Submission</h2>
                    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
                      <tr><td style="padding:8px 0;color:#64748b;width:80px;vertical-align:top;">Name:</td><td style="padding:8px 0;color:#e2e8f0;">${d.name}</td></tr>
                      <tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">Email:</td><td style="padding:8px 0;color:#6366f1;">${d.email}</td></tr>
                      <tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">Subject:</td><td style="padding:8px 0;color:#e2e8f0;">${d.subject}</td></tr>
                    </table>
                    <div style="background:#0B1220;padding:16px;border:1px solid #1c2d44;">
                      <p style="margin:0;color:#cbd5e1;line-height:1.7;white-space:pre-wrap;">${d.message}</p>
                    </div>
                `,
        ),
      };
    }
    case "subscription_confirmation": {
      const d = data as EmailTemplateData["subscription_confirmation"];
      const greeting = d.name ? `Hi, ${d.name}` : "Hi there";
      const categoryLabels: Record<string, string> = {
        jobs: "Job Listings",
        airdrops: "Airdrops & Bounties",
        ambassador: "Ambassador Programs",
        projects: "Web3 Projects",
      };
      const categoryList = d.categories
        .map((c) => `<li style="color:#94a3b8;padding:4px 0;">${categoryLabels[c] ?? c}</li>`)
        .join("");
      return {
        subject: "You're subscribed to Web3Broadcast updates",
        html: wrap(
          "Subscription Confirmed",
          `
          <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">${greeting} 👋</h2>
          <p style="color:#94a3b8;line-height:1.6;">You're now subscribed to Web3Broadcast. You'll receive email updates whenever new content is published in:</p>
          <ul style="margin:16px 0;padding-left:20px;">${categoryList}</ul>
          <p style="color:#64748b;font-size:13px;margin-top:24px;">
            Don't want these emails? <a href="${d.unsubscribeUrl}" style="color:#6b7e96;">Unsubscribe</a>
          </p>
          `,
        ),
      };
    }
    case "subscriber_notification": {
      const d = data as EmailTemplateData["subscriber_notification"];
      const categoryLabels: Record<string, string> = {
        jobs: "New Job",
        airdrops: "New Airdrop",
        ambassador: "New Ambassador Program",
        projects: "New Project",
      };
      const label = categoryLabels[d.category] ?? "New Update";
      return {
        subject: `${label}: ${d.title} — Web3Broadcast`,
        html: wrap(
          label,
          `
          <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">${d.title}</h2>
          <p style="color:#94a3b8;line-height:1.6;">${d.description}</p>
          <div style="text-align:center;margin:28px 0;">
            <a href="${d.link}" style="${btnStyle}">View Details</a>
          </div>
          <p style="color:#64748b;font-size:13px;margin-top:24px;">
            Don't want these emails? <a href="${d.unsubscribeUrl}" style="color:#6b7e96;">Unsubscribe</a>
          </p>
          `,
        ),
      };
    }
    default:
      throw new Error(`Unknown email template: ${template}`);
  }
}
