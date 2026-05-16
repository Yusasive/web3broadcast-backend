# Jobs & Careers API Documentation

Base path: `/api/v1`

The Jobs module allows Web3 projects to post career opportunities and manage candidate applications directly on the platform.

---

## Table of Contents

- [Job & Location Types](#job--location-types)
- [Endpoints](#endpoints)
  - [Post a Job](#post-a-job)
  - [List Jobs](#list-jobs)
  - [Get Job](#get-job)
  - [Update Job](#update-job)
  - [Delete Job](#delete-job)
  - [Submit Application](#submit-application)
  - [List Applicants](#list-applicants)
  - [Export Applicants](#export-applicants)
  - [Share Metadata](#share-metadata)
- [Individual Application Management](#individual-application-management)
  - [My Applications](#my-applications)
  - [Application Detail](#application-detail)
  - [Withdraw Application](#withdraw-application)
  - [Request Interview Reschedule](#request-interview-reschedule)

---

## Job & Location Types

| Field | Values |
|-------|--------|
| `jobType` | `FULL_TIME`, `PART_TIME`, `CONTRACT`, `INTERNSHIP`, `FREELANCE` |
| `locationType` | `REMOTE`, `ONSITE`, `HYBRID` |
| `status` | `DRAFT`, `PUBLISHED`, `SCHEDULED` |

---

## Endpoints

### Post a Job

**`POST /jobs`** — 🔒 Requires Bearer Token (PROJECT_OWNER or ADMIN)

Creates a new job listing.

**Request Body:**
```json
{
  "title": "Senior Smart Contract Engineer",
  "company": "Decentralized Labs",
  "department": "Engineering",
  "description": "We are looking for an expert Solidity developer to build and audit our DeFi protocols...",
  "jobType": "FULL_TIME",
  "locationType": "REMOTE",
  "candidateLocation": "Anywhere (GMT-5 to GMT+5)",
  "jobLevels": ["Senior", "Lead"],
  "salaryRange": "$120k - $180k",
  "applicationEmail": "careers@example.com",
  "applicationLink": "https://careers.example.com/jobs/123",
  "acceptInternalMessages": true,
  "coverImageKey": "jobs/smart-contract-eng.jpg",
  "tags": ["solidity", "defi", "evm"],
  "status": "PUBLISHED"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | Yes | Job title. Max 200 characters |
| `company` | string | Yes | Company or project name |
| `department` | string | No | Department (e.g. Engineering, Marketing) |
| `description` | string | Yes | Full job description (rich text) |
| `jobType` | `JobType` | No | Employment type. Defaults to `FULL_TIME` |
| `locationType` | `LocationType` | No | Remote/onsite/hybrid. Defaults to `REMOTE` |
| `candidateLocation` | string | No | Geographic preference (e.g. `"Europe"`, `"Worldwide"`) |
| `jobLevels` | string[] | No | Seniority levels (e.g. `["Junior", "Mid"]`) |
| `salaryRange` | string | No | Compensation display string |
| `applicationEmail` | string | No | External email address for applicants |
| `applicationLink` | string | No | External application URL |
| `acceptInternalMessages` | boolean | No | Allow platform users to message the owner about the job |
| `coverImageKey` | string | No | S3 storage key for job cover image |
| `tags` | string[] | No | Array of skill/tech tags |
| `status` | `PostStatus` | No | Defaults to `DRAFT` |

**Response `201`:** The created job listing object.

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — PROJECT_OWNER or ADMIN role required

---

### List Jobs

**`GET /jobs`** — Public

Returns a paginated list of job listings.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `12` | Items per page |
| `jobType` | `JobType` | — | Filter by employment type |
| `locationType` | `LocationType` | — | Filter by location type |
| `category` | string | — | Filter by department or category |
| `search` | string | — | Full-text search in title and description |
| `status` | `PostStatus` | — | Filter by publish status |
| `sort` | string | `createdAt` | Sort field |
| `order` | string | `desc` | Sort direction |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "title": "Senior Smart Contract Engineer",
      "company": "Decentralized Labs",
      "jobType": "FULL_TIME",
      "locationType": "REMOTE",
      "salaryRange": "$120k - $180k",
      "tags": ["solidity", "defi"],
      "createdAt": "2026-01-01T00:00:00.000Z",
      "owner": { "profile": { "firstName": "Alice", "lastName": "Johnson" } }
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 85, "totalPages": 8 }
}
```

---

### Get Job

**`GET /jobs/:id`** — Public

Returns the full detail of a single job listing.

**Response `200`:** Full job object including description, requirements, compensation, and application instructions.

**Error responses:**
- `400` — Invalid UUID format
- `404` — Job not found

---

### Update Job

**`PATCH /jobs/:id`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Partially updates a job listing. All fields are optional.

**Request Body** (any subset of create fields):
```json
{
  "title": "Updated Job Title",
  "salaryRange": "$130k - $190k",
  "status": "DRAFT"
}
```

**Error responses:**
- `400` — Validation error or invalid UUID
- `401` — Unauthorized
- `403` — Not the job owner
- `404` — Job not found

---

### Delete Job

**`DELETE /jobs/:id`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Soft-deletes a job listing. The listing will no longer appear in public results.

**Response `200`:**
```json
{ "message": "Job deleted successfully" }
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient permissions
- `404` — Job not found

---

### Submit Application

**`POST /jobs/:id/apply`** — 🔒 Requires Bearer Token (INDIVIDUAL or PUBLISHER)

Submits an application for a job. Only `INDIVIDUAL` and `PUBLISHER` roles can apply. The request body is flexible and varies per job listing.

**Request Body** (example):
```json
{
  "resumeKey": "resumes/john-doe-resume.pdf",
  "coverLetter": "I am excited to apply for this position...",
  "portfolioUrl": "https://github.com/johndoe",
  "linkedinUrl": "https://linkedin.com/in/johndoe"
}
```

**Response `201`:** The created application object.

**Error responses:**
- `400` — Already applied for this job
- `401` — Unauthorized
- `403` — INDIVIDUAL or PUBLISHER role required
- `404` — Job not found

---

### List Applicants

**`GET /jobs/:id/applications`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Returns a paginated list of applicants for a job. Only the job owner or an Admin can access this.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `25` | Items per page |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "createdAt": "2026-01-15T10:00:00.000Z",
      "applicant": {
        "id": "uuid",
        "email": "john@example.com",
        "profile": { "firstName": "John", "lastName": "Doe", "country": "Nigeria" }
      },
      "resumeKey": "resumes/john-doe-resume.pdf",
      "coverLetter": "I am excited to apply..."
    }
  ],
  "meta": { "page": 1, "limit": 25, "total": 63, "totalPages": 3 }
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Forbidden — owner or Admin access required
- `404` — Job not found

---

### Export Applicants

**`GET /jobs/:id/export`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Exports the full applicant list as an XLSX or PDF file.

> **Large exports:** If the applicant count exceeds the sync threshold, the export is queued and a `202 Accepted` response is returned. Poll `GET /exports/:jobId/status` until `status` is `completed`, then use the `downloadUrl` from that response.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `format` | `"xlsx"` \| `"pdf"` | `"xlsx"` | Output format |

**Response `200`:** Binary file attachment (XLSX or PDF).

**Response `202`** (large export queued):
```json
{
  "status": "queued",
  "jobId": "export-job-uuid",
  "message": "Export is being processed. Poll /exports/export-job-uuid/status for the download link."
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Forbidden — owner or Admin access required
- `404` — Job not found

---

### Share Metadata

**`GET /jobs/:id/share`** — Public

Returns Open Graph metadata for embedding this job listing in social media or link previews.

**Response `200`:**
```json
{
  "url": "https://web3broadcast.com/jobs/uuid",
  "title": "Senior Smart Contract Engineer — Decentralized Labs",
  "description": "We are looking for an expert Solidity developer...",
  "image": "https://cdn.web3broadcast.com/jobs/smart-contract-eng.jpg"
}
```

**Error responses:**
- `404` — Job not found

---

## Individual Application Management

These endpoints are for authenticated individual users to manage the applications they have submitted. All require a Bearer Token.

---

### My Applications

**`GET /jobs/applications/my`** — 🔒 Bearer Token

Returns a paginated list of all job applications submitted by the authenticated user.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `10` | Items per page |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "app-uuid",
      "jobId": "job-uuid",
      "status": "pending",
      "currentStage": "SCREENING",
      "createdAt": "2026-05-10T09:00:00.000Z",
      "job": {
        "id": "job-uuid",
        "title": "Senior Smart Contract Engineer",
        "company": "Decentralized Labs",
        "slug": "senior-smart-contract-engineer",
        "jobType": "FULL_TIME",
        "locationType": "REMOTE"
      }
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 3, "totalPages": 1 }
}
```

---

### Application Detail

**`GET /jobs/applications/:applicationId`** — 🔒 Bearer Token

Returns the full detail of a single job application including a progress timeline and current status overview.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `applicationId` | UUID of the application |

**Response `200`:**
```json
{
  "id": "app-uuid",
  "jobId": "job-uuid",
  "status": "pending",
  "currentStage": "INTERVIEW",
  "interviewDate": "2026-05-25T14:00:00.000Z",
  "interviewLocation": "Google Meet",
  "createdAt": "2026-05-10T09:00:00.000Z",
  "job": {
    "id": "job-uuid",
    "title": "Senior Smart Contract Engineer",
    "company": "Decentralized Labs",
    "slug": "senior-smart-contract-engineer"
  },
  "statusOverview": {
    "currentStage": "INTERVIEW",
    "nextStage": "OFFER",
    "interviewDate": "2026-05-25T14:00:00.000Z",
    "interviewLocation": "Google Meet"
  },
  "progressTimeline": [
    { "stage": "APPLIED", "label": "Applied", "completed": true, "date": "2026-05-10T09:00:00.000Z" },
    { "stage": "SCREENING", "label": "Screening", "completed": true, "date": null },
    { "stage": "INTERVIEW", "label": "Interview", "completed": false, "date": "2026-05-25T14:00:00.000Z" },
    { "stage": "OFFER", "label": "Offer", "completed": false, "date": null },
    { "stage": "DECISION", "label": "Decision", "completed": false, "date": null }
  ]
}
```

### Progress Timeline Stages

| Stage | Description |
|-------|-------------|
| `APPLIED` | Application submitted |
| `SCREENING` | Under initial review |
| `INTERVIEW` | Interview scheduled |
| `OFFER` | Offer extended |
| `DECISION` | Final decision made |

**Error Responses:**
- `404` — Application not found or does not belong to the authenticated user

---

### Withdraw Application

**`POST /jobs/applications/:applicationId/withdraw`** — 🔒 Bearer Token

Withdraws a submitted application. Cannot withdraw an application that has already been withdrawn.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `applicationId` | UUID of the application |

**Request Body:**
```json
{
  "reason": "I have accepted another offer."
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `reason` | string | No | Optional reason for withdrawal |

**Response `200`:**
```json
{ "message": "Application withdrawn" }
```

**Error Responses:**
- `400` — Application already withdrawn
- `404` — Application not found

---

### Request Interview Reschedule

**`POST /jobs/applications/:applicationId/reschedule`** — 🔒 Bearer Token

Submits a reschedule request for an interview. The application must be in the `INTERVIEW` stage.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `applicationId` | UUID of the application |

**Request Body:**
```json
{
  "requestedDate": "2026-06-01T10:00:00.000Z",
  "reason": "I have a prior commitment on the originally scheduled date."
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `requestedDate` | string (ISO 8601) | Yes | Proposed new interview date/time |
| `reason` | string | No | Optional reason for the reschedule request |

**Response `201`:**
```json
{
  "id": "reschedule-uuid",
  "applicationId": "app-uuid",
  "requestedDate": "2026-06-01T10:00:00.000Z",
  "reason": "I have a prior commitment on the originally scheduled date.",
  "createdAt": "2026-05-16T12:00:00.000Z"
}
```

**Error Responses:**
- `400` — Application is not at the INTERVIEW stage
- `404` — Application not found
