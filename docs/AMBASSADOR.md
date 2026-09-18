# Ambassador Programs Documentation

## Overview

The Ambassador Programs module allows Web3 projects to create and manage ambassador programs with standardized application forms. Users can apply to become ambassadors by submitting their information and relevant experience.

---

## Table of Contents

- [Program Management](#program-management)
- [Application Process](#application-process)
- [Application Management](#application-management)
- [Standard Application Fields](#standard-application-fields)
- [Individual Application Management](#individual-application-management)
  - [My Ambassador Applications](#my-ambassador-applications)
  - [Ambassador Application Detail](#ambassador-application-detail)
  - [Withdraw Ambassador Application](#withdraw-ambassador-application)
- [API Reference](#api-reference)
- [Testing Examples](#testing-examples)

---

## Program Management

### Create Ambassador Program

**Endpoint:** `POST /api/v1/ambassador-programs`

**Authentication:** Required (PROJECT_OWNER or ADMIN)

**Description:** Create a new ambassador program for your Web3 project.

**Request Body:**
```json
{
  "title": "Web3Broadcast Ambassador Program 2024",
  "description": "Join our global community of Web3 advocates and help spread awareness about decentralized technologies.",
  "requirements": "- Active on social media\n- Passionate about Web3\n- Good communication skills",
  "category": "Content Creation",
  "rewards": "- Monthly stipend in tokens\n- Exclusive NFTs\n- Early access to features\n- Direct communication with team",
  "rewardAmount": 500,
  "rewardToken": "ARB",
  "coverImageKey": "ambassadors/cover-2024.jpg",
  "startDate": "2024-01-01T00:00:00Z",
  "endDate": "2024-12-31T23:59:59Z",
  "applicationDeadline": "2024-03-31T23:59:59Z",
  "openSpots": 50,
  "perksAndBenefits": "Exclusive swag, token bonuses...",
  "requiredSkills": ["Social Media", "Community Management"],
  "regionTags": ["Africa", "EU"],
  "requireApplicationLetter": true,
  "status": "PUBLISHED"
}
```

**Required Fields:**
| Field | Type | Description | Validation |
|-------|------|-------------|------------|
| `title` | string | Program title | Max 200 characters |
| `description` | string | Program description | Required |

**Optional Fields:**
| Field | Type | Description |
|-------|------|-------------|
| `requirements` | string | Program requirements |
| `category` | string | Category/content type this program relates to (e.g. "Content Creation", "Community") |
| `rewards` | string | Free-text benefits and rewards. Used as a fallback for non-numeric rewards (e.g. `"TBA"`, `"Credential NFT"`) or as human-readable extra detail alongside `rewardAmount`/`rewardToken` |
| `rewardAmount` | number | Structured numeric reward amount (stored as `Decimal(20, 8)`), e.g. `500` |
| `rewardToken` | string | Token symbol for `rewardAmount`, e.g. `"ARB"` |
| `coverImageKey` | string | S3 key for cover image |
| `startDate` | datetime | Program start date |
| `endDate` | datetime | Program end date |
| `maxParticipants` | number | Maximum number of ambassadors |

> **Note:** `rewardAmount`/`rewardToken` are optional structured fields for numeric, on-chain-style rewards. The free-text `rewards` field remains available and should be used when the reward isn't a simple number/token pair (e.g. "TBA", "Credential NFT", or a multi-line list of perks).

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Web3Broadcast Ambassador Program 2024",
    "slug": "web3broadcast-ambassador-program-2024",
    "description": "Join our global community...",
    "requirements": "- Active on social media...",
    "category": "Content Creation",
    "rewards": "- Monthly stipend in tokens...",
    "rewardAmount": "500",
    "rewardToken": "ARB",
    "coverImageKey": "ambassadors/cover-2024.jpg",
    "startDate": "2024-01-01T00:00:00.000Z",
    "endDate": "2024-12-31T23:59:59.000Z",
    "maxParticipants": 100,
    "viewCount": 0,
    "createdAt": "2024-01-15T10:00:00.000Z",
    "owner": {
      "id": "uuid",
      "email": "owner@project.com",
      "profile": {
        "firstName": "Alice",
        "lastName": "Johnson"
      }
    }
  }
}
```

---

### List Ambassador Programs

**Endpoint:** `GET /api/v1/ambassador-programs`

**Authentication:** Public

**Query Parameters:**
| Parameter | Type | Description | Default |
|-----------|------|-------------|---------|
| `page` | number | Page number | 1 |
| `limit` | number | Items per page | 12 |
| `search` | string | Search in title/description | - |
| `sort` | string | Sort field | createdAt |
| `order` | string | Sort order (asc/desc) | desc |

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "title": "Web3Broadcast Ambassador Program 2024",
      "slug": "web3broadcast-ambassador-program-2024",
      "description": "Join our global community...",
      "coverImageKey": "ambassadors/cover-2024.jpg",
      "startDate": "2024-01-01T00:00:00.000Z",
      "endDate": "2024-12-31T23:59:59.000Z",
      "maxParticipants": 100,
      "viewCount": 1250,
      "_count": {
        "applications": 45
      },
      "owner": {
        "profile": {
          "firstName": "Alice",
          "lastName": "Johnson"
        }
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 12,
    "total": 25,
    "totalPages": 3
  }
}
```

---

### Get Program Details

**Endpoint:** `GET /api/v1/ambassador-programs/:id`

**Authentication:** Public

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Web3Broadcast Ambassador Program 2024",
    "slug": "web3broadcast-ambassador-program-2024",
    "description": "Join our global community of Web3 advocates...",
    "requirements": "- Active on social media\n- Passionate about Web3",
    "category": "Content Creation",
    "rewards": "- Monthly stipend in tokens\n- Exclusive NFTs",
    "rewardAmount": "500",
    "rewardToken": "ARB",
    "coverImageKey": "ambassadors/cover-2024.jpg",
    "startDate": "2024-01-01T00:00:00.000Z",
    "endDate": "2024-12-31T23:59:59.000Z",
    "maxParticipants": 100,
    "viewCount": 1250,
    "_count": {
      "applications": 45
    },
    "owner": {
      "id": "uuid",
      "email": "owner@project.com",
      "profile": {
        "firstName": "Alice",
        "lastName": "Johnson"
      }
    }
  }
}
```

---

## Application Process

### Standard Application Fields

All ambassador applications include the following standardized fields:

| Field | Type | Description | Required | Validation |
|-------|------|-------------|----------|------------|
| `fullName` | string | Applicant's full name | Yes | Max 200 characters |
| `email` | string | Contact email address | Yes | Valid email format |
| `country` | string | Country of residence | Yes | Max 100 characters |
| `twitterHandle` | string | Twitter/X username | Yes | Max 50 characters |
| `telegramHandle` | string | Telegram username | Yes | Max 50 characters |
| `discordId` | string | Discord username#tag | Yes | Max 50 characters |
| `whyAmbassador` | string | Why you want to be an ambassador | Yes | Max 1000 characters |
| `relevantExperience` | string | Previous relevant experience | Yes | Max 2000 characters |

---

### Submit Application

**Endpoint:** `POST /api/v1/ambassador-programs/:id/apply`

**Authentication:** Required (INDIVIDUAL or PUBLISHER)

**Request Body:**
```json
{
  "formResponses": {
    "fullName": "John Doe",
    "email": "john.doe@example.com",
    "country": "Nigeria",
    "twitterHandle": "@johndoe",
    "telegramHandle": "@johndoe_tg",
    "discordId": "johndoe#1234",
    "whyAmbassador": "I am passionate about Web3 technology and have been actively involved in the blockchain community for over 3 years. I want to help spread awareness about decentralized technologies and onboard new users to the ecosystem.",
    "relevantExperience": "- Community Manager at XYZ Protocol (2022-2023)\n- Organized 5 Web3 meetups in Lagos\n- Created educational content with 10K+ views\n- Active contributor to multiple DAOs"
  }
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "programId": "uuid",
    "applicantId": "uuid",
    "formResponses": {
      "fullName": "John Doe",
      "email": "john.doe@example.com",
      "country": "Nigeria",
      "twitterHandle": "@johndoe",
      "telegramHandle": "@johndoe_tg",
      "discordId": "johndoe#1234",
      "whyAmbassador": "I am passionate about Web3 technology...",
      "relevantExperience": "- Community Manager at XYZ Protocol..."
    },
    "status": "pending",
    "conversationId": "uuid",
    "createdAt": "2024-01-15T10:30:00.000Z",
    "applicant": {
      "id": "uuid",
      "email": "john.doe@example.com",
      "profile": {
        "firstName": "John",
        "lastName": "Doe"
      }
    }
  },
  "message": "Application submitted successfully. The project owner will review your application."
}
```

**Notification:** On submission, the program owner is notified via `notificationsService.notify()` with type `APPLICATION_SUBMITTED` (title: "New ambassador application received"). This uses the standard notification pipeline (respects the recipient's notification preferences) instead of writing directly to the notifications table.

---

## Application Management

### List Applications (Owner/Admin Only)

**Endpoint:** `GET /api/v1/ambassador-programs/:id/applications`

**Authentication:** Required (Program Owner or ADMIN)

**Query Parameters:**
| Parameter | Type | Description | Default |
|-----------|------|-------------|---------|
| `page` | number | Page number | 1 |
| `limit` | number | Items per page | 25 |
| `status` | string | Filter by status | - |

**Status Options:** `pending`, `shortlisted`, `selected`, `rejected`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "programId": "uuid",
      "applicantId": "uuid",
      "formResponses": {
        "fullName": "John Doe",
        "email": "john.doe@example.com",
        "country": "Nigeria",
        "twitterHandle": "@johndoe",
        "telegramHandle": "@johndoe_tg",
        "discordId": "johndoe#1234",
        "whyAmbassador": "I am passionate about Web3 technology...",
        "relevantExperience": "- Community Manager at XYZ Protocol..."
      },
      "status": "pending",
      "createdAt": "2024-01-15T10:30:00.000Z",
      "applicant": {
        "id": "uuid",
        "email": "john.doe@example.com",
        "profile": {
          "firstName": "John",
          "lastName": "Doe",
          "country": "Nigeria"
        }
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 25,
    "total": 45,
    "totalPages": 2
  }
}
```

---

### Update Application Status

**Endpoint:** `PATCH /api/v1/ambassador-programs/:id/applications/:appId`

**Authentication:** Required (Program Owner or ADMIN)

**Request Body:**
```json
{
  "status": "shortlisted"
}
```

**Valid Status Values:**
- `pending` - Initial status
- `shortlisted` - Moved to shortlist
- `selected` - Accepted as ambassador
- `rejected` - Application rejected

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "programId": "uuid",
    "applicantId": "uuid",
    "status": "shortlisted",
    "updatedAt": "2024-01-16T14:20:00.000Z",
    "applicant": {
      "id": "uuid",
      "email": "john.doe@example.com",
      "profile": {
        "firstName": "John",
        "lastName": "Doe"
      }
    }
  },
  "message": "Application status updated successfully"
}
```

**Notification:** When `status` changes to `selected` or `rejected`, the applicant is notified via `notificationsService.notify()`:
- `selected` → type `APPLICATION_APPROVED`, title: `Your application to "<program title>" was approved`
- `rejected` → type `APPLICATION_REJECTED`, title: `Your application to "<program title>" was not selected`

No notification is sent for the `pending` or `shortlisted` transitions.

---

### Update Program

**Endpoint:** `PATCH /api/v1/ambassador-programs/:id`

**Authentication:** Required (Program Owner or ADMIN)

**Request Body:**
```json
{
  "title": "Updated Ambassador Program Title",
  "description": "Updated description",
  "category": "Community",
  "rewardAmount": 750,
  "rewardToken": "USDC",
  "maxParticipants": 150
}
```

Accepts the same optional fields as create, including `category`, `rewardAmount`, and `rewardToken`.

---

### Delete Program

**Endpoint:** `DELETE /api/v1/ambassador-programs/:id`

**Authentication:** Required (Program Owner or ADMIN)

**Response:**
```json
{
  "success": true,
  "message": "Ambassador program deleted"
}
```

---

### Export Applicants

**Endpoint:** `GET /api/v1/ambassador-programs/:id/applications/export`

**Authentication:** Required (Program Owner or ADMIN)

Exports the full applicant list as an XLSX spreadsheet or PDF.

> **Large exports:** If the applicant count exceeds the sync threshold, the export is queued and a `202 Accepted` response is returned. Poll `GET /exports/:jobId/status` until `status` is `completed`, then use the `downloadUrl` from that response.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `format` | `"xlsx"` \| `"pdf"` | `"xlsx"` | Export format |

**Response `200`:** Binary file attachment.

**Response `202`** (large export queued):
```json
{
  "status": "queued",
  "jobId": "export-job-uuid",
  "message": "Export is being processed. Poll /exports/export-job-uuid/status for the download link."
}
```

---

### Get Share Metadata

**Endpoint:** `GET /api/v1/ambassador-programs/:id/share`

**Authentication:** Public

Returns Open Graph metadata for embedding this program in social media or link previews.

**Response `200`:**
```json
{
  "url": "https://web3broadcast.com/ambassador-programs/uuid",
  "title": "Web3Broadcast Ambassador Program 2024",
  "description": "Join our global community of Web3 advocates...",
  "image": "https://cdn.web3broadcast.com/ambassadors/cover-2024.jpg"
}
```

---

---

## Individual Application Management

These endpoints are for authenticated individual users to view and manage ambassador applications they have submitted. All require a Bearer Token.

---

### My Ambassador Applications

**`GET /ambassador-programs/applications/my`** — 🔒 Bearer Token

Returns a paginated list of all ambassador applications submitted by the authenticated user, across all programs.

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
      "programId": "program-uuid",
      "status": "pending",
      "createdAt": "2026-05-09T14:00:00.000Z",
      "program": {
        "id": "program-uuid",
        "title": "Web3Broadcast Ambassador Program 2026",
        "slug": "web3broadcast-ambassador-2026",
        "endDate": "2026-12-31T23:59:59.000Z"
      }
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 2, "totalPages": 1 }
}
```

---

### Ambassador Application Detail

**`GET /ambassador-programs/applications/:applicationId`** — 🔒 Bearer Token

Returns the full detail of a specific ambassador application.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `applicationId` | UUID of the application |

**Response `200`:**
```json
{
  "id": "app-uuid",
  "programId": "program-uuid",
  "status": "shortlisted",
  "createdAt": "2026-05-09T14:00:00.000Z",
  "program": {
    "id": "program-uuid",
    "title": "Web3Broadcast Ambassador Program 2026",
    "slug": "web3broadcast-ambassador-2026",
    "startDate": "2026-06-01T00:00:00.000Z",
    "endDate": "2026-12-31T23:59:59.000Z"
  },
  "formResponses": {
    "fullName": "Yusuf Abdulahi",
    "email": "yusuf@example.com",
    "country": "Nigeria",
    "twitterHandle": "@yusuf_web3",
    "telegramHandle": "@yusuf_tg",
    "discordId": "yusuf#4321",
    "whyAmbassador": "I am passionate about Web3 and want to help grow the community.",
    "relevantExperience": "Organized multiple Web3 events in Lagos and managed online communities."
  }
}
```

**Error Responses:**
- `404` — Application not found or does not belong to the authenticated user

---

### Withdraw Ambassador Application

**`POST /ambassador-programs/applications/:applicationId/withdraw`** — 🔒 Bearer Token

Withdraws a pending ambassador application. Cannot withdraw an application that has already been withdrawn.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `applicationId` | UUID of the application |

**Request Body:**
```json
{
  "reason": "I am no longer available for the program period."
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

## API Reference

### Response Codes

| Status Code | Description |
|-------------|-------------|
| `200` | Success |
| `201` | Created successfully |
| `400` | Bad request (validation errors) |
| `401` | Unauthorized (authentication required) |
| `403` | Forbidden (insufficient permissions) |
| `404` | Resource not found |
| `409` | Conflict (duplicate application) |
| `500` | Internal server error |

---

### Error Response Format

```json
{
  "success": false,
  "error": {
    "statusCode": 400,
    "message": "Validation failed",
    "details": [
      {
        "field": "email",
        "message": "Invalid email format"
      }
    ]
  }
}
```

---

## Testing Examples

### Create Program (cURL)
```bash
curl -X POST http://localhost:3000/api/v1/ambassador-programs \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -d '{
    "title": "Web3Broadcast Ambassador Program 2024",
    "description": "Join our global community of Web3 advocates",
    "requirements": "Active on social media, passionate about Web3",
    "category": "Content Creation",
    "rewards": "Monthly stipend, exclusive NFTs, early access",
    "rewardAmount": 500,
    "rewardToken": "ARB",
    "startDate": "2024-01-01T00:00:00Z",
    "endDate": "2024-12-31T23:59:59Z",
    "maxParticipants": 100
  }'
```

### Submit Application (cURL)
```bash
curl -X POST http://localhost:3000/api/v1/ambassador-programs/PROGRAM_ID/apply \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -d '{
    "formResponses": {
      "fullName": "John Doe",
      "email": "john.doe@example.com",
      "country": "Nigeria",
      "twitterHandle": "@johndoe",
      "telegramHandle": "@johndoe_tg",
      "discordId": "johndoe#1234",
      "whyAmbassador": "I am passionate about Web3 technology and want to help spread awareness.",
      "relevantExperience": "Community Manager at XYZ Protocol, organized 5 Web3 meetups"
    }
  }'
```

### List Applications (cURL)
```bash
curl -X GET "http://localhost:3000/api/v1/ambassador-programs/PROGRAM_ID/applications?status=pending&page=1&limit=25" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

### Update Application Status (cURL)
```bash
curl -X PATCH http://localhost:3000/api/v1/ambassador-programs/PROGRAM_ID/applications/APP_ID \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -d '{
    "status": "shortlisted"
  }'
```

---

## Features

### Automatic Conversation Thread
When a user applies to an ambassador program, a conversation thread is automatically created between the applicant and the program owner. This allows for direct communication regarding the application.

### Duplicate Prevention
Users can only submit one application per program. Attempting to apply again will result in a 409 Conflict error.

### Caching
Program listings are cached for 60 seconds to improve performance. Cache is automatically invalidated when programs are created, updated, or deleted.

### Soft Deletes
Deleted programs are soft-deleted (marked with `deletedAt` timestamp) rather than permanently removed from the database.

### Notifications
Ambassador application events are delivered through the shared `NotificationsService.notify()` pipeline rather than direct `prisma.notification.create()` calls, so recipients' notification preferences are respected.

| Type | Recipient | Trigger |
|------|-----------|---------|
| `APPLICATION_SUBMITTED` | Program owner | A user applies to their program (`POST /ambassador-programs/:id/apply`) |
| `APPLICATION_APPROVED` | Applicant | Owner/admin sets application status to `selected` |
| `APPLICATION_REJECTED` | Applicant | Owner/admin sets application status to `rejected` |

---

## Validation Rules

### Application Fields

- **fullName:** Required, max 200 characters
- **email:** Required, valid email format
- **country:** Required, max 100 characters
- **twitterHandle:** Required, max 50 characters
- **telegramHandle:** Required, max 50 characters
- **discordId:** Required, max 50 characters
- **whyAmbassador:** Required, max 1000 characters
- **relevantExperience:** Required, max 2000 characters

---

## FAQ

**Q: Can I apply to multiple ambassador programs?**  
A: Yes, you can apply to as many programs as you like, but only once per program.

**Q: What happens after I submit my application?**  
A: The program owner will review your application and update its status. You'll be able to communicate with them through the conversation thread.

**Q: Can I edit my application after submission?**  
A: No, applications cannot be edited after submission. Contact the program owner through the conversation thread if you need to provide additional information.

**Q: Who can create ambassador programs?**  
A: Only users with PROJECT_OWNER or ADMIN roles can create ambassador programs.

**Q: How do I know if my application was accepted?**  
A: You'll receive a notification (`APPLICATION_APPROVED` or `APPLICATION_REJECTED`) when your application status changes to `selected` or `rejected`. Check your notifications or the conversation thread for updates.

---

## Support

For ambassador program questions:
- **Email:** support@web3broadcast.com
- **Documentation:** https://docs.web3broadcast.com/ambassador
- **Community:** https://discord.gg/web3broadcast
