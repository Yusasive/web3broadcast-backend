# Notifications API

Base path: `/api/v1`  
Controller prefix: `/notifications`  
Authentication: Bearer Token required on all endpoints

---

## Overview

The Notifications module handles in-app notification delivery for all user roles. Notifications are created automatically by other modules when relevant events occur. Users read and manage them through the endpoints below.

---

## Notification Types

### Received by all authenticated users

| `type` | Trigger |
|---|---|
| `NEW_MESSAGE` | A new message was sent to a conversation you participate in |
| `SYSTEM_ANNOUNCEMENT` | Platform-wide announcement from admins |

### Received by Project Owners

| `type` | Trigger | `data` payload |
|---|---|---|
| `NEW_JOB_APPLICATION` | Someone applied to one of your job listings | `{ jobId, applicationId }` |
| `NEW_AMBASSADOR_APPLICATION` | Someone applied to one of your ambassador programs | `{ programId, applicationId }` |
| `NEW_AIRDROP_PARTICIPANT` | Someone joined one of your airdrops / bounties / testnets | `{ airdropId, participantId }` |

### Received by applicants / participants

| `type` | Trigger |
|---|---|
| `JOB_APPLICATION_UPDATE` | Your job application status or stage changed |
| `AMBASSADOR_APPLICATION_UPDATE` | Your ambassador application status changed |
| `AIRDROP_STATUS_CHANGE` | An airdrop you joined changed status |

### Received by Publishers

| `type` | Trigger |
|---|---|
| `ARTICLE_COMMENT` | A comment was posted on one of your articles |
| `ARTICLE_LIKE` | One of your articles was liked |

---

## Endpoints

### GET /notifications

🔒 Bearer Token

Paginated list of all notifications for the authenticated user, ordered by most recent first.

**Query params:**

| Param | Type | Default | Description |
|---|---|---|---|
| `page` | integer | `1` | Page number |
| `limit` | integer | `12` | Items per page (max 100) |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "type": "NEW_JOB_APPLICATION",
      "title": "New job application received",
      "body": "Someone applied to \"Senior Solidity Engineer\"",
      "data": {
        "jobId": "uuid",
        "applicationId": "uuid"
      },
      "isRead": false,
      "readAt": null,
      "createdAt": "2026-05-17T10:30:00.000Z"
    },
    {
      "id": "uuid",
      "type": "NEW_MESSAGE",
      "title": "New message",
      "body": null,
      "data": {},
      "isRead": true,
      "readAt": "2026-05-16T14:00:00.000Z",
      "createdAt": "2026-05-16T13:55:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 12,
    "total": 28,
    "totalPages": 3
  }
}
```

---

### GET /notifications/unread-count

🔒 Bearer Token

Returns the number of unread notifications. Used to drive the notification bell badge.

**Response `200`:**
```json
{ "unreadCount": 5 }
```

---

### PATCH /notifications/:id/read

🔒 Bearer Token

Marks a single notification as read. The notification must belong to the authenticated user.

**Path params:** `:id` — notification UUID

**Response `200`:** Updated notification object with `isRead: true` and `readAt` timestamp.

**Errors:**

| Status | Reason |
|---|---|
| `404` | Notification not found or does not belong to this user |

---

### PATCH /notifications/read-all

🔒 Bearer Token

Marks every unread notification for the authenticated user as read in a single operation.

**Response `200`:**
```json
{ "message": "All notifications marked as read" }
```

---

### GET /notifications/preferences

🔒 Bearer Token

Returns the authenticated user's per-notification-type preferences. Each preference record controls whether notifications of that type are delivered in-app and/or by email.

**Response `200`:**
```json
[
  {
    "id": "uuid",
    "userId": "uuid",
    "type": "NEW_JOB_APPLICATION",
    "inApp": true,
    "email": false
  },
  {
    "id": "uuid",
    "userId": "uuid",
    "type": "ARTICLE_COMMENT",
    "inApp": true,
    "email": true
  }
]
```

> Preference records are created on first update (upsert). If no record exists for a type the platform defaults to `inApp: true, email: true`.

---

### PATCH /notifications/preferences

🔒 Bearer Token

Creates or updates a preference for a single notification type. Send one preference at a time.

**Body:**
```json
{
  "type": "NEW_JOB_APPLICATION",
  "inApp": true,
  "email": false
}
```

| Field | Required | Description |
|---|---|---|
| `type` | Yes | Notification type string (see types table above) |
| `inApp` | Yes | Whether to show this notification type in the bell |
| `email` | Yes | Whether to send this notification type by email |

**Response `200`:** Upserted preference record.

---

## Error Responses

| Status | Meaning |
|---|---|
| `401` | Missing or invalid access token |
| `404` | Notification not found or does not belong to the authenticated user |
