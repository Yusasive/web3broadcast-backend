# Research Module API

Base path: `/api/v1`  
Controller prefix: `/research`

The Research module covers the full researcher experience: dashboard KPIs, paper library with versioning, academic history, professional career roadmap, and public researcher profiles.

---

## Table of Contents

- [Researcher Dashboard](#1-researcher-dashboard)
- [Research Library (My Papers)](#2-research-library-my-papers)
- [Papers — Public](#3-papers--public)
- [Papers — Upload & Manage](#4-papers--upload--manage)
- [Paper Versions](#5-paper-versions)
- [Researcher Profile](#6-researcher-profile)
- [Academic History — Education](#7-academic-history--education)
- [Academic History — Awards](#8-academic-history--awards)
- [Academic History — Linked Institutions](#9-academic-history--linked-institutions)
- [Academic History — Grants](#10-academic-history--grants)
- [Professional History — Career Roadmap](#11-professional-history--career-roadmap)

---

## 1. Researcher Dashboard

### Overview

**`GET /research/overview`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Returns KPIs, recent activity feed, and account completion status for the researcher dashboard.

**Response `200`:**
```json
{
  "kpis": {
    "publishedPapers": 4,
    "totalDownloads": 312,
    "activityViews": 1450,
    "authScore": 75
  },
  "recentActivity": [
    {
      "id": "uuid",
      "type": "PAPER_UPLOADED",
      "title": "Quantum Entanglement in DeFi",
      "subtitle": "Status: PUBLISHED",
      "createdAt": "2026-05-10T09:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "CAREER_ENTRY_ADDED",
      "title": "Research Scientist at Protocol Labs",
      "subtitle": "Career Roadmap",
      "createdAt": "2026-05-08T14:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "EDUCATION_ADDED",
      "title": "PhD — MIT",
      "subtitle": "Education History",
      "createdAt": "2026-05-06T10:00:00.000Z"
    }
  ],
  "accountCompletion": {
    "percentage": 62,
    "items": [
      { "label": "Profile Picture", "completed": true },
      { "label": "Biography", "completed": false },
      { "label": "ORCID ID", "completed": false },
      { "label": "Institutional Affiliation", "completed": true },
      { "label": "Education History", "completed": true },
      { "label": "Social Links", "completed": false },
      { "label": "Career Entry", "completed": true },
      { "label": "Published Paper", "completed": true }
    ]
  }
}
```

#### KPI Definitions

| KPI | Description |
|-----|-------------|
| `publishedPapers` | Count of papers with `status: PUBLISHED` |
| `totalDownloads` | Sum of `downloadCount` across all papers |
| `activityViews` | Sum of `viewCount` across all papers |
| `authScore` | Profile credibility score out of 100 (see below) |

#### Auth Score Calculation (out of 100)

The auth score is computed dynamically across 11 signals:

| Signal | Points |
|--------|--------|
| Profile picture uploaded | +10 |
| Biography written | +10 |
| ORCID ID provided | +10 |
| Institutional affiliation set | +10 |
| At least 1 education entry | +10 |
| At least 1 published paper | +15 |
| At least 1 approved institution link | +10 |
| At least 1 career entry | +10 |
| Social links provided | +5 |
| At least 1 award | +5 |
| At least 1 registered grant | +5 |
| **Total** | **100** |

#### Activity Types

| Type | Trigger |
|------|---------|
| `PAPER_UPLOADED` | New research paper created |
| `CAREER_ENTRY_ADDED` | Career roadmap entry created |
| `EDUCATION_ADDED` | Education entry created |

---

## 2. Research Library (My Papers)

**`GET /research/library`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Returns the authenticated researcher's own papers with full filtering support. Includes the latest version number for each paper.

**Query Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `status` | string | Filter by `DRAFT`, `UNDER_REVIEW`, `PUBLISHED`, `ARCHIVED` |
| `documentType` | string | Filter by `PDF`, `LATEX`, `DOCX` |
| `year` | string | Filter by publication year (e.g. `2024`) |
| `search` | string | Full-text search in title and abstract |
| `page` | number | Page number (default `1`) |
| `limit` | number | Items per page (default `12`, max `50`) |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "paper-uuid",
      "title": "Quantum Entanglement in DeFi",
      "abstract": "This paper examines...",
      "status": "PUBLISHED",
      "privacyLevel": "PUBLIC",
      "documentType": "PDF",
      "category": "Cryptography",
      "primaryAuthor": "Dr. Yusuf Abdulahi",
      "coAuthors": ["Dr. Alice Smith"],
      "institutionalAffiliation": "Protocol Labs",
      "keywords": ["DeFi", "Quantum", "Cryptography"],
      "downloadCount": 142,
      "viewCount": 890,
      "publicationDate": "2026-01-15T00:00:00.000Z",
      "createdAt": "2026-01-10T09:00:00.000Z",
      "versions": [{ "versionNumber": 2, "createdAt": "2026-03-01T10:00:00.000Z" }]
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 5, "totalPages": 1 }
}
```

#### Paper Statuses

| Status | Description |
|--------|-------------|
| `DRAFT` | Not yet submitted — only visible to the author |
| `UNDER_REVIEW` | Submitted for editorial review |
| `PUBLISHED` | Publicly available (if `privacyLevel: PUBLIC`) |
| `ARCHIVED` | No longer active — hidden from public listings |

---

## 3. Papers — Public

### List Published Papers

**`GET /research/papers`** — Public

Returns all published public papers. Supports keyword search.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `12` | Items per page |
| `search` | string | — | Search in title and abstract |

> Only papers with `status: PUBLISHED` and `privacyLevel: PUBLIC` are returned.

**Response `200`:**
```json
{
  "data": [
    {
      "id": "paper-uuid",
      "title": "Quantum Entanglement in DeFi",
      "abstract": "This paper examines...",
      "keywords": ["DeFi", "Quantum"],
      "downloadCount": 142,
      "viewCount": 890,
      "publicationDate": "2026-01-15T00:00:00.000Z",
      "researcher": {
        "fullName": "Dr. Yusuf Abdulahi",
        "affiliation": "Protocol Labs",
        "profilePictureKey": "avatars/yusuf.jpg"
      }
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 50, "totalPages": 5 }
}
```

---

### Get Paper Detail

**`GET /research/papers/:id`** — Public

Returns full metadata for a single published public paper. Increments `viewCount` on each call.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Paper UUID |

**Response `200`:** Full paper object including researcher profile.

**Error Responses:**
- `404` — Paper not found or not publicly available

---

### Record Download

**`POST /research/papers/:id/download`** — Public

Increments the paper's `downloadCount` and returns the S3 key so the client can fetch a pre-signed download URL.

> Use the returned `paperKey` with `GET /storage/presigned-download?key=<paperKey>` to get the actual download URL.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Paper UUID |

**Response `200`:**
```json
{ "paperKey": "papers/paper-uuid/quantum-defi-v2.pdf" }
```

**Error Responses:**
- `404` — Paper not found
- `403` — Paper is not publicly available (`PRIVATE` or not `PUBLISHED`)

---

## 4. Papers — Upload & Manage

### Upload Paper

**`POST /research/papers`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Creates a new research paper. Automatically records **version 1** of the paper file.

> Upload the file to S3 first via `POST /storage/presigned-upload` (folder: `papers`), then pass the returned `key` as `paperKey`.

**Request Body:**
```json
{
  "paperKey": "papers/paper-uuid/quantum-defi.pdf",
  "title": "Quantum Entanglement in DeFi",
  "abstract": "This paper examines the parallels between quantum entanglement and liquidity pool dynamics...",
  "category": "Cryptography",
  "privacyLevel": "PUBLIC",
  "primaryAuthor": "Dr. Yusuf Abdulahi",
  "coAuthors": ["Dr. Alice Smith", "Prof. Bob Jones"],
  "institutionalAffiliation": "Protocol Labs",
  "keywords": ["DeFi", "Quantum", "Cryptography"],
  "documentType": "PDF",
  "status": "DRAFT",
  "publicationDate": "2026-01-15T00:00:00.000Z"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `paperKey` | string | **Yes** | S3 key of the uploaded paper file |
| `title` | string | **Yes** | Research paper title |
| `abstract` | string | No | Abstract / summary |
| `category` | string | No | Research field or subject area |
| `privacyLevel` | string | No | `PUBLIC` (default) or `PRIVATE` |
| `primaryAuthor` | string | No | Primary author display name (defaults to your profile name) |
| `coAuthors` | string[] | No | Array of co-author names |
| `institutionalAffiliation` | string | No | Affiliated institution for this paper (defaults to your profile affiliation) |
| `keywords` | string[] | No | Keywords / tags |
| `documentType` | string | No | `PDF`, `LATEX`, or `DOCX` |
| `status` | string | No | `DRAFT` (default) or `PUBLISHED` |
| `publicationDate` | ISO date | No | Official publication date |

**Response `201`:** Created paper object.

**Error Responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Researcher or Admin role required

---

### Update Paper Metadata

**`PATCH /research/papers/:id`** — 🔒 Bearer Token (Author or ADMIN)

Updates metadata only. To upload a new file, use `POST /research/papers/:id/versions`.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Paper UUID |

**Request Body** (all fields optional):
```json
{
  "title": "Updated Title",
  "abstract": "Updated abstract...",
  "status": "PUBLISHED",
  "privacyLevel": "PUBLIC",
  "keywords": ["defi", "blockchain"]
}
```

**Response `200`:** Updated paper object.

**Error Responses:**
- `403` — Must be the paper author or Admin
- `404` — Paper not found

---

### Delete Paper

**`DELETE /research/papers/:id`** — 🔒 Bearer Token (Author or ADMIN)

Soft-deletes the paper. It is immediately hidden from all public listings and the researcher's library.

**Response `200`:**
```json
{ "message": "Paper deleted" }
```

**Error Responses:**
- `403` — Must be the paper author or Admin
- `404` — Paper not found

---

## 5. Paper Versions

Every uploaded file is versioned. Version 1 is created automatically when the paper is first uploaded. Each subsequent call to the versions endpoint adds a new version and updates the paper's active `paperKey`.

### Upload New Version

**`POST /research/papers/:id/versions`** — 🔒 Bearer Token (Author or ADMIN)

Uploads a new version of an existing paper. The version counter auto-increments and the paper's active `paperKey` is updated to the new file.

> Upload the new file to S3 first, then pass the returned `key` as `paperKey`.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Paper UUID |

**Request Body:**
```json
{
  "paperKey": "papers/paper-uuid/quantum-defi-v2.pdf",
  "changeNote": "Revised methodology section and added appendix B"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `paperKey` | string | **Yes** | S3 key of the new version file |
| `changeNote` | string | No | Description of what changed in this version |

**Response `201`:**
```json
{
  "id": "version-uuid",
  "paperId": "paper-uuid",
  "versionNumber": 2,
  "paperKey": "papers/paper-uuid/quantum-defi-v2.pdf",
  "changeNote": "Revised methodology section and added appendix B",
  "uploadedById": "user-uuid",
  "createdAt": "2026-03-01T10:00:00.000Z"
}
```

---

### List Paper Versions

**`GET /research/papers/:id/versions`** — 🔒 Bearer Token (Author or ADMIN)

Returns the full version history for a paper, ordered most recent first.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Paper UUID |

**Response `200`:**
```json
[
  {
    "id": "version-uuid",
    "versionNumber": 2,
    "paperKey": "papers/paper-uuid/quantum-defi-v2.pdf",
    "changeNote": "Revised methodology and added appendix B",
    "createdAt": "2026-03-01T10:00:00.000Z",
    "uploadedBy": {
      "id": "user-uuid",
      "profile": { "displayName": "Dr. Yusuf Abdulahi", "avatarKey": "avatars/yusuf.jpg" }
    }
  },
  {
    "id": "version-uuid-1",
    "versionNumber": 1,
    "paperKey": "papers/paper-uuid/quantum-defi.pdf",
    "changeNote": "Initial upload",
    "createdAt": "2026-01-10T09:00:00.000Z",
    "uploadedBy": { "id": "user-uuid", "profile": { "displayName": "Dr. Yusuf Abdulahi", "avatarKey": null } }
  }
]
```

---

## 6. Researcher Profile

### Get Public Researcher Profile

**`GET /research/researchers/:id`** — Public

Returns a researcher's public profile. Respects the researcher's visibility settings — hidden fields are omitted. Accepts either a **user UUID** or a **profile UUID**.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | User UUID or Researcher Profile UUID |

**Response `200`:**
```json
{
  "id": "profile-uuid",
  "userId": "user-uuid",
  "fullName": "Dr. Yusuf Abdulahi",
  "profilePictureKey": "avatars/yusuf.jpg",
  "orcid": "0000-0002-1825-0097",
  "affiliation": "Protocol Labs",
  "biography": "Researcher specializing in blockchain economics and cryptographic systems.",
  "telegram": "@yusuf_research",
  "socialLinks": {
    "twitter": "https://twitter.com/yusuf_web3",
    "linkedin": "https://linkedin.com/in/yusuf"
  },
  "educationHistory": [
    { "id": "edu-uuid", "institution": "MIT", "degreeType": "PhD", "yearOfGraduation": 2020, "location": "Cambridge, MA" }
  ],
  "awardsHistory": [
    { "id": "award-uuid", "awardTitle": "Best Paper Award", "institution": "IEEE", "yearReceived": 2024 }
  ],
  "linkedInstitutions": [
    { "id": "inst-uuid", "organization": "Protocol Labs", "roleTitle": "Research Scientist", "isPrimary": true, "requestStatus": "APPROVED" }
  ],
  "careerRoadmap": [
    {
      "id": "career-uuid",
      "appointmentType": "Full-time",
      "positionTitle": "Research Scientist",
      "organization": "Protocol Labs",
      "startDate": "2021-01-01",
      "endDate": null,
      "isPresent": true,
      "researchFocus": "Zero-knowledge proofs and privacy-preserving computation"
    }
  ],
  "papers": [
    {
      "id": "paper-uuid",
      "title": "Quantum Entanglement in DeFi",
      "abstract": "...",
      "keywords": ["DeFi", "Quantum"],
      "publicationDate": "2026-01-15T00:00:00.000Z",
      "downloadCount": 142,
      "viewCount": 890
    }
  ]
}
```

> **Visibility:** Fields hidden by the researcher (`visibility` settings on profile) are omitted entirely. Grants are never included in public profiles. Career entries with `status: DRAFT` are not shown.

**Error Responses:**
- `404` — Researcher not found

---

### Update Own Researcher Profile

**`PATCH /research/researchers/profile`** — 🔒 Bearer Token

Updates the authenticated researcher's profile. All fields are optional — only provided fields are updated.

> To upload a profile picture, use `POST /storage/presigned-upload` (folder: `avatars`) and pass the returned key as `profilePictureKey`.

**Request Body:**
```json
{
  "fullName": "Dr. Yusuf Abdulahi",
  "profilePictureKey": "avatars/user-uuid/photo.jpg",
  "biography": "Researcher specializing in blockchain economics and cryptographic systems.",
  "affiliation": "Protocol Labs",
  "orcid": "0000-0002-1825-0097",
  "phone": "+2348012345678",
  "telegram": "@yusuf_research",
  "socialLinks": {
    "twitter": "https://twitter.com/yusuf_web3",
    "linkedin": "https://linkedin.com/in/yusuf",
    "website": "https://yusuf.dev"
  },
  "visibility": {
    "biography": true,
    "phone": false,
    "telegram": true,
    "socialLinks": true,
    "education": true,
    "awards": true,
    "workExperience": true,
    "institutions": true
  }
}
```

| Field | Type | Description |
|-------|------|-------------|
| `fullName` | string | Full display name |
| `profilePictureKey` | string | S3 key for profile picture |
| `biography` | string | Professional biography |
| `affiliation` | string | Primary institutional affiliation |
| `orcid` | string | ORCID identifier |
| `phone` | string | Phone number |
| `telegram` | string | Telegram handle |
| `socialLinks` | object | Social media links (twitter, linkedin, website, etc.) |
| `visibility` | object | Per-field visibility toggles (`true` = show on public profile) |

**Response `200`:** Updated researcher profile object.

---

## 7. Academic History — Education

Full CRUD for education history entries. All endpoints require RESEARCHER or ADMIN role.

### List Education

**`GET /research/academic/education`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Returns all education entries ordered by graduation year descending.

**Response `200`:**
```json
[
  {
    "id": "edu-uuid",
    "institution": "Massachusetts Institute of Technology",
    "degreeType": "PhD",
    "yearOfGraduation": 2020,
    "location": "Cambridge, MA, USA",
    "createdAt": "2026-05-01T10:00:00.000Z"
  }
]
```

---

### Add Education Entry

**`POST /research/academic/education`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Request Body:**
```json
{
  "institution": "Massachusetts Institute of Technology",
  "degreeType": "PhD",
  "yearOfGraduation": 2020,
  "location": "Cambridge, MA, USA"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `institution` | string | **Yes** | Name of the institution |
| `degreeType` | string | **Yes** | Degree type (e.g. `BSc`, `MSc`, `PhD`, `Postdoctoral Fellow`) |
| `yearOfGraduation` | integer | No | Year of graduation |
| `location` | string | No | City/country of institution |

**Response `201`:** Created education entry object.

---

### Update Education Entry

**`PATCH /research/academic/education/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

All fields optional.

**Path Parameters:** `id` — UUID of the education entry

**Response `200`:** Updated entry object.

**Error Responses:**
- `404` — Entry not found

---

### Delete Education Entry

**`DELETE /research/academic/education/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Path Parameters:** `id` — UUID of the education entry

**Response `200`:**
```json
{ "message": "Education entry deleted" }
```

---

## 8. Academic History — Awards

Full CRUD for award and recognition entries.

### List Awards

**`GET /research/academic/awards`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Returns all awards ordered by year received descending.

**Response `200`:**
```json
[
  {
    "id": "award-uuid",
    "awardTitle": "Best Paper Award",
    "institution": "IEEE",
    "yearReceived": 2024,
    "officialLink": "https://ieee.org/awards/2024/best-paper",
    "createdAt": "2026-04-10T09:00:00.000Z"
  }
]
```

---

### Add Award

**`POST /research/academic/awards`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Request Body:**
```json
{
  "awardTitle": "Best Paper Award",
  "institution": "IEEE",
  "yearReceived": 2024,
  "officialLink": "https://ieee.org/awards/2024/best-paper"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `awardTitle` | string | **Yes** | Name of the award |
| `institution` | string | **Yes** | Awarding body or institution |
| `yearReceived` | integer | No | Year the award was received |
| `officialLink` | string | No | URL confirming the award |

**Response `201`:** Created award object.

---

### Update Award

**`PATCH /research/academic/awards/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Path Parameters:** `id` — UUID of the award

**Response `200`:** Updated award object.

**Error Responses:**
- `404` — Award not found

---

### Delete Award

**`DELETE /research/academic/awards/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Response `200`:**
```json
{ "message": "Award deleted" }
```

---

## 9. Academic History — Linked Institutions

Researchers can request affiliation with institutions. Each request starts as `PENDING` and is approved or rejected by an admin.

### List Linked Institutions

**`GET /research/academic/institutions`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Returns all institution links with their current request status.

**Response `200`:**
```json
[
  {
    "id": "inst-uuid",
    "organization": "Protocol Labs",
    "roleTitle": "Research Scientist",
    "isPrimary": true,
    "requestStatus": "APPROVED",
    "createdAt": "2026-03-15T12:00:00.000Z"
  },
  {
    "id": "inst-uuid-2",
    "organization": "Stanford University",
    "roleTitle": "Visiting Fellow",
    "isPrimary": false,
    "requestStatus": "PENDING",
    "createdAt": "2026-05-10T08:00:00.000Z"
  }
]
```

#### Request Status Values

| Status | Description |
|--------|-------------|
| `PENDING` | Request submitted, awaiting admin approval |
| `APPROVED` | Affiliation confirmed — shown on public profile |
| `REJECTED` | Request declined |

---

### Request Institution Affiliation

**`POST /research/academic/institutions`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Submits a new affiliation request. Status starts as `PENDING`.

> Setting `isPrimary: true` will automatically unset the current primary affiliation.

**Request Body:**
```json
{
  "organization": "Stanford University",
  "roleTitle": "Visiting Fellow",
  "isPrimary": false
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `organization` | string | **Yes** | Name of the institution or organization |
| `roleTitle` | string | **Yes** | Your role or title (e.g. `Research Scientist`, `Associate Professor`) |
| `isPrimary` | boolean | No | Set as primary affiliation (default `false`) |

**Response `201`:** Created institution link with `requestStatus: "PENDING"`.

---

### Update Institution Link

**`PATCH /research/academic/institutions/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Update organization name, role, or toggle as primary.

**Path Parameters:** `id` — UUID of the institution link

**Response `200`:** Updated institution link object.

**Error Responses:**
- `404` — Institution link not found

---

### Remove Institution Link

**`DELETE /research/academic/institutions/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Response `200`:**
```json
{ "message": "Institution link removed" }
```

---

## 10. Academic History — Grants

Private grant registry. Grant data is **never exposed on public profiles** and is only accessible by the grant owner or an admin.

### List Grants

**`GET /research/academic/grants`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Response `200`:**
```json
[
  {
    "id": "grant-uuid",
    "projectTitle": "Privacy-Preserving Smart Contract Auditing",
    "fundingBody": "National Science Foundation",
    "grantAmount": "750000.00",
    "grantCurrency": "USD",
    "verificationLink": "https://nsf.gov/awardsearch/showAward?AWD_ID=2312345",
    "createdAt": "2026-02-20T11:00:00.000Z"
  }
]
```

---

### Register Grant

**`POST /research/academic/grants`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Request Body:**
```json
{
  "projectTitle": "Privacy-Preserving Smart Contract Auditing",
  "fundingBody": "National Science Foundation",
  "grantAmount": 750000,
  "grantCurrency": "USD",
  "verificationLink": "https://nsf.gov/awardsearch/showAward?AWD_ID=2312345"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `projectTitle` | string | **Yes** | Title of the funded project |
| `fundingBody` | string | **Yes** | Funding organization (e.g. `NIH`, `NSF`, `Wellcome Trust`) |
| `grantAmount` | number | No | Total grant amount (stored securely) |
| `grantCurrency` | string | No | Currency code — defaults to `USD` |
| `verificationLink` | string | No | URL to publicly verify the grant award |

**Response `201`:** Created grant object.

---

### Update Grant

**`PATCH /research/academic/grants/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Path Parameters:** `id` — UUID of the grant

**Response `200`:** Updated grant object.

**Error Responses:**
- `404` — Grant not found

---

### Delete Grant

**`DELETE /research/academic/grants/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Response `200`:**
```json
{ "message": "Grant deleted" }
```

---

## 11. Professional History — Career Roadmap

Full CRUD for career roadmap entries. Career entries with `status: SAVED` are shown on the public profile; `status: DRAFT` entries are private.

### List Career Roadmap

**`GET /research/career`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

Returns all career entries ordered by start date descending.

**Response `200`:**
```json
[
  {
    "id": "career-uuid",
    "appointmentType": "Full-time",
    "positionTitle": "Research Scientist",
    "organization": "Protocol Labs",
    "startDate": "2021-01-01T00:00:00.000Z",
    "endDate": null,
    "isPresent": true,
    "researchFocus": "Zero-knowledge proofs and privacy-preserving computation",
    "linkEmail": "yusuf@protocol.ai",
    "imageKey": "careers/career-uuid/badge.png",
    "status": "SAVED",
    "createdAt": "2026-01-05T08:00:00.000Z"
  }
]
```

---

### Add Career Entry

**`POST /research/career`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Request Body:**
```json
{
  "appointmentType": "Full-time",
  "positionTitle": "Research Scientist",
  "organization": "Protocol Labs",
  "startDate": "2021-01-01",
  "isPresent": true,
  "researchFocus": "Zero-knowledge proofs and privacy-preserving computation",
  "linkEmail": "yusuf@protocol.ai",
  "imageKey": "careers/career-uuid/badge.png",
  "status": "SAVED"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `appointmentType` | string | **Yes** | Type of appointment (e.g. `Full-time`, `Visiting`, `Adjunct`, `Research Associate`) |
| `positionTitle` | string | **Yes** | Official position title |
| `organization` | string | **Yes** | Institution or organization name |
| `startDate` | ISO date | **Yes** | Start date (e.g. `2021-01-01`) |
| `endDate` | ISO date | No | End date — omit or leave null if `isPresent: true` |
| `isPresent` | boolean | No | `true` = current position; automatically clears `endDate` |
| `researchFocus` | string | No | Description of research focus or key contributions |
| `linkEmail` | string | No | Official email for this position |
| `imageKey` | string | No | S3 key for a credential image or badge |
| `status` | string | No | `DRAFT` (hidden, default) or `SAVED` (visible on public profile) |

**Response `201`:** Created career entry object.

---

### Update Career Entry

**`PATCH /research/career/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

All fields optional. Setting `isPresent: true` automatically sets `endDate` to `null`.

**Path Parameters:** `id` — UUID of the career entry

**Response `200`:** Updated career entry object.

**Error Responses:**
- `404` — Career entry not found

---

### Delete Career Entry

**`DELETE /research/career/:id`** — 🔒 Bearer Token (RESEARCHER or ADMIN)

**Response `200`:**
```json
{ "message": "Career entry deleted" }
```

---

## Error Responses (Common)

| Status | Meaning |
|--------|---------|
| `400` | Validation error |
| `401` | Missing or invalid Bearer token |
| `403` | Authenticated but wrong role or not the resource owner |
| `404` | Resource not found |

---

## File Upload Flow

All file uploads (paper assets, profile pictures, career badge images) use the pre-signed S3 flow:

1. `POST /storage/presigned-upload` → returns `{ uploadUrl, key }`
2. `PUT <uploadUrl>` with the file binary (direct to S3 — no server upload)
3. Pass the `key` to the relevant Research API field (`paperKey`, `profilePictureKey`, `imageKey`)

See [STORAGE.md](./STORAGE.md) for full details.
