import { INestApplication } from "@nestjs/common";
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from "@nestjs/swagger";

const DESCRIPTION = `
**Web3Broadcast Backend API** — an all-in-one Web3 platform.

## Getting started
1. \`POST /auth/register\` then \`POST /auth/verify-email\`.
2. \`POST /auth/login\` returns an \`accessToken\` (and sets the refresh cookie).
3. Click **Authorize** (top right) and paste the access token. It persists across reloads.
4. Use \`POST /auth/refresh\` when the token expires.

## Conventions
- **Base path:** \`/api/v1\`. Most endpoints need \`Authorization: Bearer <accessToken>\`; endpoints tagged *Public* need no token.
- **Errors** share one shape: \`{ "success": false, "error": { "code": "BAD_REQUEST", "message": "...", "details": [...] } }\`. Validation failures list field messages in \`details\`.
- **Roles:** protected endpoints are limited to specific roles (shown in each tag). A wrong role returns \`403\`.
- **Rate limits:** 300 requests/minute per client by default (configurable via \`THROTTLE_LIMIT\`); stricter on sensitive routes such as login, register and password reset (3-15/min). Exceeding returns \`429\`.
- **Idempotency:** send \`X-Idempotency-Key\` on retried writes.
- **Pagination:** list endpoints take \`page\` and \`limit\` and return \`meta: { page, limit, total, totalPages }\`.
- **Files:** uploads use presigned URLs from the Storage endpoints; send the returned \`key\` back in your payload.

## Participant tokens (public flows)
Quiz attempts and form drafts are identified by an opaque token issued on start:
send it as **\`x-attempt-token\`** (quizzes) or **\`x-draft-token\`** (general forms, bounties, votes). These are not JWTs.

## More
Detailed module guides live in the repository \`docs/\` folder, e.g. \`MULTI_TOKEN_SENDER.md\` and \`FORMS_QUIZZES.md\`.
`;

const ERROR_SCHEMA = {
  type: "object",
  properties: {
    success: { type: "boolean", example: false },
    error: {
      type: "object",
      properties: {
        code: { type: "string", example: "BAD_REQUEST" },
        message: { type: "string", example: "Validation failed" },
        details: {
          type: "array",
          items: { type: "string" },
          example: ["title must be shorter than or equal to 80 characters"],
        },
      },
      required: ["code", "message"],
    },
  },
  required: ["success", "error"],
};

const ERRORS: Record<string, string> = {
  "400": "Validation error or bad request",
  "401": "Missing or invalid access token",
  "403": "Authenticated but the role or ownership doesn't allow this",
  "404": "Resource not found",
  "429": "Rate limit exceeded",
};

/** Adds the shared error responses to every operation that doesn't document them. */
function addErrorResponses(doc: OpenAPIObject) {
  doc.components ??= {};
  doc.components.schemas ??= {};
  doc.components.schemas["ErrorResponse"] = ERROR_SCHEMA;
  const ref = { $ref: "#/components/schemas/ErrorResponse" };
  const methods = ["get", "post", "put", "patch", "delete"] as const;
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const m of methods) {
      const op = item[m];
      if (!op) continue;
      const secured = Array.isArray(op.security) && op.security.length > 0;
      const want: string[] = ["429"];
      if (op.requestBody || (op.parameters ?? []).length) want.push("400");
      if (secured) want.push("401", "403");
      if (path.includes("{")) want.push("404");
      op.responses ??= {};
      for (const code of want) {
        if (op.responses[code]) continue;
        op.responses[code] = {
          description: ERRORS[code],
          content: { "application/json": { schema: ref } },
        };
      }
    }
  }
}

export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle("Web3Broadcast API")
    .setDescription(DESCRIPTION)
    .setVersion("1.0")
    .setContact(
      "Web3Broadcast",
      "https://web3broadcast.com",
      "support@web3broadcast.com",
    )
    .setExternalDoc("Module guides (docs/)", "https://web3broadcast.com/docs")
    .addBearerAuth(
      {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Paste the accessToken from POST /auth/login",
      },
      "access-token",
    )
    .addCookieAuth("refreshToken", {
      type: "apiKey",
      in: "cookie",
      name: "refreshToken",
    })
    .addTag("Auth", "Authentication & authorization")
    .addTag("Users", "User management")
    .addTag("Articles", "Articles, news & insights")
    .addTag("Events", "Public events listing, details, invite links & calendar")
    .addTag("Jobs", "Job listings")
    .addTag("Airdrops", "Airdrops, bounties & testnets")
    .addTag("Ambassador", "Ambassador programs")
    .addTag("Projects", "Project directory")
    .addTag(
      "Research",
      "Researcher dashboard — KPIs & auth score, paper library with versioning, " +
        "upload & manage papers, academic history (education, awards, linked institutions, grants), " +
        "professional history (career roadmap), and public researcher profiles",
    )
    .addTag("Contact", "Contact form")
    .addTag("Pages", "Static pages CMS")
    .addTag("Banners", "Advertisements & banners")
    .addTag(
      "Messages",
      "Internal messaging — direct conversations, contextual compose (job/airdrop/ambassador/project), " +
        "drafts, and system-generated threads (editorial review, account support, automated notices)",
    )
    .addTag(
      "Notifications",
      "In-app notifications and per-type delivery preferences (in-app/email), gated by a master switch, " +
        "quiet hours, and an optional daily digest",
    )
    .addTag("Storage", "File storage")
    .addTag("Search", "Global search")
    .addTag("Exports", "Data export")
    .addTag("Geo", "Geo-detection")
    .addTag(
      "Admin",
      "Admin dashboard — Overview & Broadcast, Users Management, Verified Badges, Account Actions, Account Recovery, Content Moderation, External Sources & Smart Sync, Reported Content, Synced Content, Admin Team RBAC, Activity Audit, Login History, Messages & Templates, Analytics (User/Content/Engagement/Geographic), Site Settings CMS, Banners, Social & Partners, Footer, Notification Center, and Admin Profile",
    )
    .addTag(
      "Account Recovery",
      "Public account recovery questionnaire retrieval and submission",
    )
    .addTag(
      "Moderation",
      "User-facing article and multi-entity content reporting",
    )
    .addTag(
      "Site Pages",
      "Public delivery of published CMS pages and live sections configured in Admin Site Settings",
    )
    .addTag(
      "Social & Partners",
      "Public delivery of visible social media icons, ecosystem partner logos, display settings, and tracking",
    )
    .addTag(
      "Site Footer",
      "Public delivery of the configured site footer (branding, navigation, newsletter, appearance, legal bar, SEO)",
    )
    .addTag(
      "Individual Dashboard",
      "Personal overview, KPIs, activity feed, recommendations, and activity export (XLSX/PDF)",
    )
    .addTag(
      "Saved Items",
      "Save and manage jobs, airdrops, research papers, startups, and contributors",
    )
    .addTag(
      "Individual Settings",
      "Profile, security, wallet, preferences, privacy, integrations, appearance, danger zone",
    )
    .addTag(
      "Publisher",
      "Publisher dashboard — overview KPIs, analytics, articles, comments, followers, participations, public profile, and publisher-specific settings",
    )
    .addTag(
      "Project Owner",
      "Project owner dashboard — overview KPIs (articles, airdrop participants, ambassador applicants, job applications), " +
        "recent activity, active listings, last applicants, program progress, project lifecycle, verification, " +
        "article management, event ticketing, and unified application management",
    )
    .addTag(
      "Startup Hub",
      "Startup Hub & Talent Directory — browse startups & contributors, startup listing lifecycle (create/autosave draft/publish, roles, team), " +
        "contributor profiles (skills, projects, achievements, availability, compensation), connection requests & threads (express interest, owner outreach, in-line reply, accept/decline), and saved items",
    )
    .addTag(
      "Multi Token Sender",
      "Bulk token/NFT distribution — wallet session (nonce + signature), Overview, create-distribution wizard (draft → recipients → amounts → confirm), batch reporting, retry and check-status",
    )
    .addTag(
      "Multi Token Sender · Upload Wallets",
      "Staging lists for cleaning wallets before use — CSV/paste/manual/campaign import, valid/duplicate/invalid flags, export, and Use in Distribution",
    )
    .addTag(
      "Multi Token Sender · Transaction History",
      "Distribution history — tabs, filters, detail drawer with progress stepper, exports (CSV/JSON/printable PDF)",
    )
    .addTag(
      "Multi Token Sender · Failed Transactions",
      "Failed wallets — failure reasons, attempt history, retry queue, retry preview/start/cancel/schedule, gas health, suggested fixes",
    )
    .addTag(
      "Multi Token Sender · Analytics",
      "Distribution analytics — KPIs with period-over-period change, volume series, token/chain breakdowns, timing heatmap, insights, campaign statistics",
    )
    .addTag(
      "Forms & Quizzes",
      "Form builder (owner) — create draft by type, save steps, review blockers, publish/unpublish, duplicate, delete, My Forms list",
    )
    .addTag(
      "Forms · Participants / Responses",
      "Owner view of responses — type-specific columns, stat cards, drawer, bounty review, exports",
    )
    .addTag(
      "Forms · Quiz Leaderboard",
      "Quiz rankings with period/member/country filters, reward split, flagged-participant handling, notify and export",
    )
    .addTag(
      "Forms · Publish Winners",
      "Configure and publish winners — auto/manual selection, public winners page, display privacy, channels, exports, and payout via Multi Token Sender",
    )
    .addTag(
      "Forms · Saved Questions",
      "Reusable question bank — CRUD, filters, topic tabs, usage tracking, add to draft quizzes, bulk save from the builder",
    )
    .addTag(
      "Forms · Analytics",
      "Per-form and aggregate analytics — hardest questions, score distribution, quorum and approval, countries, best users, reward status",
    )
    .addTag(
      "Public · Take a Quiz",
      "Participant flow for quizzes (no login required) — landing, start, social tasks, answers, tab-switch, submit with sign-up, wallet verification, winners page",
    )
    .addTag(
      "Public · Forms, Bounties & Votes",
      "Participant flow for general forms, bounty submissions and governance votes — autosaved drafts, file upload, weighted-vote wallet verification, submit",
    )
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    operationIdFactory: (controllerKey, methodKey) =>
      `${controllerKey.replace(/Controller$/, "")}_${methodKey}`,
  });
  addErrorResponses(document);

  SwaggerModule.setup("api/docs", app, document, {
    customSiteTitle: "Web3Broadcast API Docs",
    jsonDocumentUrl: "api/docs-json",
    yamlDocumentUrl: "api/docs-yaml",
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: "none",
      filter: true,
      displayRequestDuration: true,
      tryItOutEnabled: true,
      defaultModelsExpandDepth: 0,
      defaultModelExpandDepth: 2,
      showCommonExtensions: true,
    },
    customCss: `
      body, html {
        background-color: #0b0f19 !important;
        color: #f1f5f9 !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
      }
      .swagger-ui {
        background-color: #0b0f19 !important;
        color: #cbd5e1 !important;
      }
      .swagger-ui .topbar { display: none; }
      .swagger-ui .info { margin: 32px 0 24px; }
      .swagger-ui .info .title {
        color: #f8fafc !important;
        font-size: 32px !important;
        font-weight: 700 !important;
        letter-spacing: -0.5px;
      }
      .swagger-ui .info p, .swagger-ui .info li, .swagger-ui .info table {
        color: #94a3b8 !important;
      }
      .swagger-ui .info a { color: #3b82f6 !important; }
      .swagger-ui .info code {
        background: #1e293b !important;
        color: #60a5fa !important;
        border-radius: 4px;
        padding: 2px 6px;
      }
      .swagger-ui .scheme-container {
        background: #111827 !important;
        box-shadow: none !important;
        border-bottom: 1px solid #1e293b !important;
        padding: 16px 0 !important;
      }
      .swagger-ui .schemes-title { color: #94a3b8 !important; }
      .swagger-ui .btn.authorize {
        color: #3b82f6 !important;
        border-color: #3b82f6 !important;
        background: transparent !important;
        border-radius: 8px !important;
        font-weight: 600 !important;
      }
      .swagger-ui .btn.authorize svg { fill: #3b82f6 !important; }
      .swagger-ui .opblock-tag {
        color: #f1f5f9 !important;
        font-size: 20px !important;
        font-weight: 600 !important;
        border-bottom: 1px solid #1e293b !important;
        padding: 16px 0 10px !important;
      }
      .swagger-ui .opblock-tag small {
        color: #64748b !important;
        font-size: 13px !important;
      }
      .swagger-ui .opblock-tag:hover { color: #60a5fa !important; }
      .swagger-ui .opblock {
        border-radius: 10px !important;
        box-shadow: 0 1px 3px rgba(0,0,0,0.3) !important;
        margin: 0 0 12px 0 !important;
        background: #111827 !important;
        border: 1px solid #1e293b !important;
      }
      .swagger-ui .opblock .opblock-summary {
        border-color: transparent !important;
        padding: 8px 16px !important;
      }
      .swagger-ui .opblock .opblock-summary-method {
        border-radius: 6px !important;
        font-weight: 700 !important;
        min-width: 70px !important;
        text-shadow: none !important;
      }
      .swagger-ui .opblock .opblock-summary-path {
        color: #f8fafc !important;
        font-weight: 600 !important;
        font-size: 14px !important;
      }
      .swagger-ui .opblock .opblock-summary-description {
        color: #94a3b8 !important;
        font-size: 13px !important;
      }
      .swagger-ui .opblock-body {
        background: #0b0f19 !important;
        border-top: 1px solid #1e293b !important;
        color: #cbd5e1 !important;
      }
      .swagger-ui .opblock.opblock-get {
        border-color: rgba(59, 130, 246, 0.3) !important;
        background: rgba(59, 130, 246, 0.05) !important;
      }
      .swagger-ui .opblock.opblock-get .opblock-summary-method { background: #2563eb !important; }
      .swagger-ui .opblock.opblock-post {
        border-color: rgba(16, 185, 129, 0.3) !important;
        background: rgba(16, 185, 129, 0.05) !important;
      }
      .swagger-ui .opblock.opblock-post .opblock-summary-method { background: #059669 !important; }
      .swagger-ui .opblock.opblock-patch {
        border-color: rgba(245, 158, 11, 0.3) !important;
        background: rgba(245, 158, 11, 0.05) !important;
      }
      .swagger-ui .opblock.opblock-patch .opblock-summary-method { background: #d97706 !important; }
      .swagger-ui .opblock.opblock-put {
        border-color: rgba(234, 88, 12, 0.3) !important;
        background: rgba(234, 88, 12, 0.05) !important;
      }
      .swagger-ui .opblock.opblock-put .opblock-summary-method { background: #ea580c !important; }
      .swagger-ui .opblock.opblock-delete {
        border-color: rgba(239, 68, 68, 0.3) !important;
        background: rgba(239, 68, 68, 0.05) !important;
      }
      .swagger-ui .opblock.opblock-delete .opblock-summary-method { background: #dc2626 !important; }
      .swagger-ui table thead tr td, .swagger-ui table thead tr th {
        color: #94a3b8 !important;
        border-bottom: 1px solid #1e293b !important;
        font-size: 13px !important;
      }
      .swagger-ui table tbody tr td {
        border-bottom: 1px solid #1e293b !important;
        color: #cbd5e1 !important;
      }
      .swagger-ui .parameter__name {
        color: #f8fafc !important;
        font-weight: 600 !important;
      }
      .swagger-ui .parameter__type { color: #60a5fa !important; }
      .swagger-ui .tabli button { color: #94a3b8 !important; }
      .swagger-ui .tabli.active button { color: #3b82f6 !important; }
      .swagger-ui input[type=text], .swagger-ui input[type=password], .swagger-ui input[type=search], .swagger-ui select, .swagger-ui textarea {
        background: #1e293b !important;
        color: #f8fafc !important;
        border: 1px solid #334155 !important;
        border-radius: 6px !important;
      }
      .swagger-ui input:focus, .swagger-ui textarea:focus, .swagger-ui select:focus {
        border-color: #3b82f6 !important;
        outline: none !important;
      }
      .swagger-ui .highlight-code, .swagger-ui .microlight, .swagger-ui pre {
        background: #0f172a !important;
        color: #e2e8f0 !important;
        border-radius: 6px !important;
        border: 1px solid #1e293b !important;
      }
      .swagger-ui .response-col_status { color: #f8fafc !important; font-weight: 700 !important; }
      .swagger-ui section.models {
        border-color: #1e293b !important;
        background: #111827 !important;
        border-radius: 10px !important;
      }
      .swagger-ui section.models h4 { color: #f1f5f9 !important; }
      .swagger-ui .model-box { background: #0b0f19 !important; color: #cbd5e1 !important; }
      .swagger-ui .model-title { color: #f8fafc !important; }
      .swagger-ui .model { color: #94a3b8 !important; }
      .swagger-ui .btn.execute {
        background: #2563eb !important;
        border-color: #2563eb !important;
        color: #fff !important;
        border-radius: 6px !important;
        font-weight: 600 !important;
      }
      .swagger-ui .btn.cancel {
        background: #475569 !important;
        border-color: #475569 !important;
        color: #fff !important;
        border-radius: 6px !important;
      }
      .swagger-ui .btn.try-out__btn {
        color: #3b82f6 !important;
        border-color: #3b82f6 !important;
        border-radius: 6px !important;
      }
      .swagger-ui .dialog-ux .backdrop-ux { background: rgba(0, 0, 0, 0.75) !important; }
      .swagger-ui .dialog-ux .modal-ux {
        background: #111827 !important;
        border: 1px solid #334155 !important;
        border-radius: 12px !important;
        color: #f8fafc !important;
      }
      .swagger-ui .dialog-ux .modal-ux-header { border-bottom: 1px solid #1e293b !important; }
      .swagger-ui .dialog-ux .modal-ux-header h3 { color: #f8fafc !important; }
    `,
  });
}
