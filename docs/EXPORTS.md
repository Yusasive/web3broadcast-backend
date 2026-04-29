# Async Exports API Documentation

Base path: `/api/v1`

---

## Overview

The Exports API handles asynchronous export operations for large datasets. When export endpoints (such as job applicants or ambassador applicants) receive requests for more than 500 rows, the export is queued as a background job and returns a `202 Accepted` response. Clients must then poll the status endpoint to check progress and retrieve the download URL when complete.

---

## Export Endpoints

### Get Export Job Status
**`GET /exports/:jobId/status`** — 🔒 Requires Bearer Token

Polls the status of an asynchronous export job. Returns the current job status and additional data when applicable.

**Path Parameters:**
| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `jobId` | string | Yes | Unique identifier for the export job |

**Response `200` (Pending):**
```json
{
  "status": "pending",
  "jobId": "abc123-def456-ghi789"
}
```

**Response `200` (Processing):**
```json
{
  "status": "processing",
  "jobId": "abc123-def456-ghi789",
  "progress": 45
}
```

**Response `200` (Completed):**
```json
{
  "status": "completed",
  "jobId": "abc123-def456-ghi789",
  "downloadUrl": "https://storage.example.com/exports/job-applicants-2026-04-07.xlsx?signature=..."
}
```

**Response `200` (Failed):**
```json
{
  "status": "failed",
  "jobId": "abc123-def456-ghi789",
  "error": "Export failed due to database timeout"
}
```

**Error responses:**
- `401` — Unauthorized (invalid or missing Bearer token)
- `404` — Job not found

---

## Async Export Flow

### Step-by-Step Process

1. **Trigger Export**: Make a request to an export endpoint, e.g., `GET /jobs/:id/export?format=xlsx`
2. **Check Response**: If the dataset is large (>500 rows), receive a `202 Accepted` response:
   ```json
   {
     "status": "queued",
     "jobId": "abc123-def456-ghi789",
     "message": "Export queued for processing. Check status at /api/v1/exports/abc123-def456-ghi789/status"
   }
   ```
3. **Poll Status**: Query `GET /exports/:jobId/status` every 2-5 seconds until completion
4. **Download File**: When status is `completed`, use the provided `downloadUrl` (signed URL) to download the exported file

### Status Values

| Status | Description |
|--------|-------------|
| `pending` | Job is queued and waiting to be processed |
| `processing` | Job is currently being executed (may include progress percentage) |
| `completed` | Job finished successfully, download URL available |
| `failed` | Job encountered an error, check error message |

### Best Practices

- Poll at reasonable intervals (2-5 seconds) to avoid rate limiting
- Implement exponential backoff if polling too frequently
- Signed download URLs have a limited expiration time (typically 1 hour)
- Handle all status values appropriately in client applications