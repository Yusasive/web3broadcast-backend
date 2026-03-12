export type EmailTemplate =
    | 'email_verification'
    | 'password_reset'
    | 'notification'
    | 'researcher_invite'
    | 'contact_admin';

export interface EmailTemplateData {
    email_verification: { name: string; verifyUrl: string; expiresIn: string };
    password_reset: { name: string; resetUrl: string; expiresIn: string };
    notification: { name: string; title: string; body: string; link?: string };
    researcher_invite: { email: string; inviteUrl: string; expiresIn: string };
    contact_admin: { name: string; email: string; subject: string; message: string };
}

const baseStyle = `
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #0f172a; color: #e2e8f0; margin: 0; padding: 0;
`;
const cardStyle = `
  max-width: 580px; margin: 40px auto; background: #1e293b;
  border-radius: 12px; overflow: hidden; border: 1px solid #334155;
`;
const headerStyle = `
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  padding: 32px 40px; text-align: center;
`;
const bodyStyle = `padding: 32px 40px;`;
const btnStyle = `
  display: inline-block; padding: 14px 32px;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  color: #ffffff; text-decoration: none; border-radius: 8px;
  font-weight: 600; font-size: 15px; margin: 16px 0;
`;
const footerStyle = `
  padding: 20px 40px; border-top: 1px solid #334155;
  font-size: 12px; color: #64748b; text-align: center;
`;

function wrap(headerTitle: string, content: string): string {
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="${baseStyle}">
  <div style="${cardStyle}">
    <div style="${headerStyle}">
      <h1 style="margin:0;font-size:22px;font-weight:700;color:#ffffff;">Web3Broadcast</h1>
      <p style="margin:6px 0 0;font-size:14px;color:#c7d2fe;">${headerTitle}</p>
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
        case 'email_verification': {
            const d = data as EmailTemplateData['email_verification'];
            return {
                subject: 'Verify Your Email — Web3Broadcast',
                html: wrap('Email Verification', `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">Hi, ${d.name} 👋</h2>
                    <p style="color:#94a3b8;line-height:1.6;">Welcome to Web3Broadcast! Please verify your email address to activate your account.</p>
                    <div style="text-align:center;margin:28px 0;">
                      <a href="${d.verifyUrl}" style="${btnStyle}">Verify Email Address</a>
                    </div>
                    <p style="color:#64748b;font-size:13px;">This link expires in <strong>${d.expiresIn}</strong>. If you didn't create an account, you can safely ignore this email.</p>
                `),
            };
        }
        case 'password_reset': {
            const d = data as EmailTemplateData['password_reset'];
            return {
                subject: 'Reset Your Password — Web3Broadcast',
                html: wrap('Password Reset', `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">Hi, ${d.name} 👋</h2>
                    <p style="color:#94a3b8;line-height:1.6;">We received a request to reset your password. Click the button below to choose a new one.</p>
                    <div style="text-align:center;margin:28px 0;">
                      <a href="${d.resetUrl}" style="${btnStyle}">Reset Password</a>
                    </div>
                    <p style="color:#64748b;font-size:13px;">This link expires in <strong>${d.expiresIn}</strong>. If you didn't request a password reset, please ignore this email and your password will remain unchanged.</p>
                `),
            };
        }
        case 'notification': {
            const d = data as EmailTemplateData['notification'];
            const linkHtml = d.link
                ? `<div style="text-align:center;margin:24px 0;"><a href="${d.link}" style="${btnStyle}">View Details</a></div>`
                : '';
            return {
                subject: `${d.title} — Web3Broadcast`,
                html: wrap('Notification', `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">${d.title}</h2>
                    <p style="color:#94a3b8;line-height:1.6;">${d.body}</p>
                    ${linkHtml}
                `),
            };
        }
        case 'researcher_invite': {
            const d = data as EmailTemplateData['researcher_invite'];
            return {
                subject: "You're Invited to Join Web3Broadcast as a Researcher",
                html: wrap('Researcher Invitation', `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">You've Been Invited! 🎉</h2>
                    <p style="color:#94a3b8;line-height:1.6;">You have been invited to join Web3Broadcast as a <strong style="color:#818cf8;">Researcher</strong>. Use the link below to create your account and start publishing research papers.</p>
                    <div style="text-align:center;margin:28px 0;">
                      <a href="${d.inviteUrl}" style="${btnStyle}">Accept Invitation</a>
                    </div>
                    <p style="color:#64748b;font-size:13px;">This invitation expires in <strong>${d.expiresIn}</strong>. It is single-use and tied to this email address.</p>
                `),
            };
        }
        case 'contact_admin': {
            const d = data as EmailTemplateData['contact_admin'];
            return {
                subject: `Contact Form: ${d.subject}`,
                html: wrap('New Contact Submission', `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">New Contact Form Submission</h2>
                    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
                      <tr><td style="padding:8px 0;color:#64748b;width:80px;vertical-align:top;">Name:</td><td style="padding:8px 0;color:#e2e8f0;">${d.name}</td></tr>
                      <tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">Email:</td><td style="padding:8px 0;color:#6366f1;">${d.email}</td></tr>
                      <tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">Subject:</td><td style="padding:8px 0;color:#e2e8f0;">${d.subject}</td></tr>
                    </table>
                    <div style="background:#0f172a;border-radius:8px;padding:16px;border:1px solid #334155;">
                      <p style="margin:0;color:#cbd5e1;line-height:1.7;white-space:pre-wrap;">${d.message}</p>
                    </div>
                `),
            };
        }
        default:
            throw new Error(`Unknown email template: ${template}`);
    }
}
