export type EmailTemplate =
  | "email_verification"
  | "password_reset"
  | "notification"
  | "researcher_invite"
  | "contact_admin"
  | "subscription_confirmation"
  | "subscriber_notification"
  | "login_alert"
  | "account_deletion"
  | "application_status_update"
  | "two_factor_email_code";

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
    /** Set while the subscription still needs confirming (double opt-in). */
    confirmUrl?: string;
  };
  subscriber_notification: {
    category: string;
    title: string;
    description: string;
    link: string;
    unsubscribeUrl: string;
  };
  login_alert: {
    name: string;
    ipAddress: string;
    userAgent: string;
    timestamp: string;
    securityUrl: string;
    location?: string;
    /** This sign-in ended the account's other sessions (one session per account). */
    signedOutOthers?: boolean;
  };
  account_deletion: {
    name: string;
    deletedAt: string;
    recoveryDeadline: string;
    supportEmail: string;
  };
  application_status_update: {
    name: string;
    jobTitle: string;
    company: string;
    stage: string;
    message?: string;
    link: string;
  };
  two_factor_email_code: {
    name: string;
    code: string;
    expiresIn: string;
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

/** Fields that are placed in an href and must be http(s) links. */
const URL_FIELDS = new Set([
  "verifyUrl",
  "resetUrl",
  "inviteUrl",
  "link",
  "unsubscribeUrl",
  "securityUrl",
  "confirmUrl",
]);

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

function unescapeHtml(value: string): string {
  return value.replace(
    /&(amp|lt|gt|quot|#39);/g,
    (m) => Object.entries(HTML_ESCAPES).find(([, e]) => e === m)?.[0] ?? m,
  );
}

function safeUrl(value: string): string {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:"
      ? escapeHtml(u.toString())
      : "#";
  } catch {
    return "#";
  }
}

/** Escapes every value that ends up in the HTML. Text keeps its line breaks; links must be http(s). */
function escapeData<D>(data: D): D {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(
    (data ?? {}) as Record<string, unknown>,
  )) {
    if (typeof v === "string") {
      out[k] = URL_FIELDS.has(k)
        ? safeUrl(v)
        : escapeHtml(v).replace(/\r?\n/g, "<br>");
    } else if (Array.isArray(v)) {
      out[k] = v.map((x) => (typeof x === "string" ? escapeHtml(x) : x));
    } else {
      out[k] = v;
    }
  }
  return out as D;
}

/**
 * Renders an email. All template data is escaped here, once, so user-supplied names, titles and messages can't
 * inject markup or links. The subject is plain text: entities are undone and line breaks removed (header safety).
 */
export function renderTemplate<T extends EmailTemplate>(
  template: T,
  data: EmailTemplateData[T],
): { subject: string; html: string } {
  const r = renderEscaped(template, escapeData(data));
  return {
    subject: unescapeHtml(r.subject.replace(/<br>/g, " "))
      .replace(/[\r\n]+/g, " ")
      .trim(),
    html: r.html,
  };
}

function renderEscaped<T extends EmailTemplate>(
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
        .map(
          (c) =>
            `<li style="color:#94a3b8;padding:4px 0;">${categoryLabels[c] ?? c}</li>`,
        )
        .join("");
      if (d.confirmUrl) {
        return {
          subject: "Confirm your Web3Broadcast subscription",
          html: wrap(
            "Confirm Subscription",
            `
          <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">${greeting} 👋</h2>
          <p style="color:#94a3b8;line-height:1.6;">Someone asked to subscribe this address to Web3Broadcast updates about:</p>
          <ul style="margin:16px 0;padding-left:20px;">${categoryList}</ul>
          <div style="text-align:center;margin:28px 0;">
            <a href="${d.confirmUrl}" style="${btnStyle}">Confirm Subscription</a>
          </div>
          <p style="color:#64748b;font-size:13px;">If this wasn't you, ignore this email and you won't hear from us again.</p>
          `,
          ),
        };
      }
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
    case "login_alert": {
      const d = data as EmailTemplateData["login_alert"];
      return {
        subject: "New Login Detected — Web3Broadcast",
        html: wrap(
          "Security Alert",
          `
          <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">New Login to Your Account</h2>
          <p style="color:#94a3b8;line-height:1.6;">Hi ${d.name}, we detected a new sign-in to your Web3Broadcast account.</p>
          <table style="width:100%;border-collapse:collapse;margin:20px 0;">
            <tr><td style="padding:8px 0;color:#64748b;width:120px;vertical-align:top;">Time:</td><td style="padding:8px 0;color:#e2e8f0;">${d.timestamp}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">IP Address:</td><td style="padding:8px 0;color:#e2e8f0;">${d.ipAddress}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">Device:</td><td style="padding:8px 0;color:#e2e8f0;">${d.userAgent}</td></tr>
            ${d.location ? `<tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">Location:</td><td style="padding:8px 0;color:#e2e8f0;">${d.location}</td></tr>` : ""}
          </table>
          ${d.signedOutOthers ? `<p style="color:#94a3b8;line-height:1.6;">Your account can only be signed in on one device at a time, so your other devices were signed out.</p>` : ""}
          <p style="color:#94a3b8;line-height:1.6;">If this was you, no action is needed. If you didn't sign in, reset your password right away: that signs this device out.</p>
          <div style="text-align:center;margin:28px 0;">
            <a href="${d.securityUrl}" style="${btnStyle}">Review Account Security</a>
          </div>
          `,
        ),
      };
    }
    case "account_deletion": {
      const d = data as EmailTemplateData["account_deletion"];
      return {
        subject: "Your Account Has Been Scheduled for Deletion — Web3Broadcast",
        html: wrap(
          "Account Deletion Notice",
          `
          <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">Account Deletion Initiated</h2>
          <p style="color:#94a3b8;line-height:1.6;">Hi ${d.name}, your Web3Broadcast account has been scheduled for deletion as requested.</p>
          <table style="width:100%;border-collapse:collapse;margin:20px 0;">
            <tr><td style="padding:8px 0;color:#64748b;width:140px;vertical-align:top;">Requested on:</td><td style="padding:8px 0;color:#e2e8f0;">${d.deletedAt}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">Data retained until:</td><td style="padding:8px 0;color:#e2e8f0;">${d.recoveryDeadline}</td></tr>
          </table>
          <p style="color:#94a3b8;line-height:1.6;">Your account and data will be permanently removed after the retention period. If you change your mind, contact our support team before that date to recover your account.</p>
          <p style="color:#64748b;font-size:13px;margin-top:16px;">Support: <a href="mailto:${d.supportEmail}" style="color:#6b7e96;">${d.supportEmail}</a></p>
          `,
        ),
      };
    }
    case "application_status_update": {
      const d = data as EmailTemplateData["application_status_update"];
      const stageLabels: Record<string, string> = {
        APPLIED: "Application Received",
        SCREENING: "Under Screening",
        INTERVIEW: "Interview Scheduled",
        OFFER: "Offer Extended",
        DECISION: "Final Decision",
        WITHDRAWN: "Application Withdrawn",
      };
      const stageLabel = stageLabels[d.stage] ?? d.stage;
      return {
        subject: `Application Update: ${d.jobTitle} at ${d.company} — Web3Broadcast`,
        html: wrap(
          "Application Status Update",
          `
          <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">Application Status Update</h2>
          <p style="color:#94a3b8;line-height:1.6;">Hi ${d.name}, there's an update on your application for <strong style="color:#e2e8f0;">${d.jobTitle}</strong> at <strong style="color:#e2e8f0;">${d.company}</strong>.</p>
          <div style="background:#0B1220;border:1px solid #1c2d44;padding:16px;margin:20px 0;text-align:center;">
            <p style="margin:0;font-size:18px;font-weight:600;color:#a0b0c4;">${stageLabel}</p>
          </div>
          ${d.message ? `<p style="color:#94a3b8;line-height:1.6;">${d.message}</p>` : ""}
          <div style="text-align:center;margin:28px 0;">
            <a href="${d.link}" style="${btnStyle}">View Application</a>
          </div>
          `,
        ),
      };
    }
    case "two_factor_email_code": {
      const d = data as EmailTemplateData["two_factor_email_code"];
      return {
        subject: `${d.code} is your Web3Broadcast verification code`,
        html: wrap(
          "Two-Factor Verification Code",
          `
                    <h2 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">Hi, ${d.name} 👋</h2>
                    <p style="color:#94a3b8;line-height:1.6;">Use the code below to verify your identity.</p>
                    <div style="text-align:center;margin:28px 0;">
                      <span style="display:inline-block;padding:14px 28px;background:#0B1220;border:1px solid #2c3f5a;color:#f1f5f9;font-size:28px;font-weight:700;letter-spacing:8px;">${d.code}</span>
                    </div>
                    <p style="color:#64748b;font-size:13px;">This code expires in <strong>${d.expiresIn}</strong>. If you didn't request this code, you can safely ignore this email.</p>
                `,
        ),
      };
    }
    default:
      throw new Error(`Unknown email template: ${template}`);
  }
}
