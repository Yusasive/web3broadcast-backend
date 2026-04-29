# Notifications API Documentation

Base path: `/api/v1`

The Notifications module provides API endpoints for managing user notifications, including listing, marking as read, and managing notification preferences.

---

## Table of Contents

- [Notification Types](#notification-types)
- [Endpoints](#endpoints)
  - [List Notifications](#list-notifications)
  - [Mark Notification as Read](#mark-notification-as-read)
  - [Mark All Notifications as Read](#mark-all-notifications-as-read)
  - [Get Notification Preferences](#get-notification-preferences)
  - [Update Notification Preferences](#update-notification-preferences)

---

## Notification Types

| Type | Description |
|------|-------------|
| `NEW_MESSAGE` | New chat message received |
| `JOB_APPLICATION_UPDATE` | Job application status changed |
| `AMBASSADOR_APPLICATION_UPDATE` | Ambassador application status changed |
| `AIRDROP_STATUS_CHANGE` | An airdrop you're participating in changed status |
| `SYSTEM_ANNOUNCEMENT` | Platform-wide announcement |
| `ARTICLE_COMMENT` | A comment was posted on your article |
| `ARTICLE_LIKE` | Your article was liked |

---

## Endpoints

### List Notifications

**`GET /notifications`** — 🔒 Requires Bearer Token

List notifications for the authenticated user (paginated, ordered by most recent first).

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `20` | Items per page |
| `unreadOnly` | boolean | `false` | Show only unread notifications |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "type": "NEW_MESSAGE",
      "body": "You have a new message from Alice",
      "isRead": false,
      "link": "/messages/conv-uuid",
      "createdAt": "2026-01-01T12:00:00.000Z"
    }
  ],
  "total": 12,
  "unreadCount": 5
}
```

**Error responses:**
- `401` — Unauthorized

---

### Mark Notification as Read

**`POST /notifications/:id/read`** — 🔒 Requires Bearer Token

Mark a single notification as read. Returns the updated notification object.

**Response `200`:**
```json
{
  "id": "uuid",
  "type": "NEW_MESSAGE",
  "body": "You have a new message from Alice",
  "isRead": true,
  "link": "/messages/conv-uuid",
  "createdAt": "2026-01-01T12:00:00.000Z",
  "readAt": "2026-01-01T12:30:00.000Z"
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Notification does not belong to user
- `404` — Notification not found

---

### Mark All Notifications as Read

**`POST /notifications/read-all`** — 🔒 Requires Bearer Token

Mark all notifications as read.

**Response `200`:**
```json
{
  "message": "All notifications marked as read",
  "count": 12
}
```

**Error responses:**
- `401` — Unauthorized

---

### Get Notification Preferences

**`GET /notifications/preferences`** — 🔒 Requires Bearer Token

Get the user's notification preferences. Shows which notification types are enabled/disabled.

**Response `200`:**
```json
{
  "email": {
    "newMessage": true,
    "jobApplicationUpdate": true,
    "ambassadorApplicationUpdate": true,
    "systemAnnouncements": false
  },
  "inApp": {
    "newMessage": true,
    "jobApplicationUpdate": true,
    "ambassadorApplicationUpdate": true,
    "systemAnnouncements": true
  }
}
```

**Error responses:**
- `401` — Unauthorized

---

### Update Notification Preferences

**`PATCH /notifications/preferences`** — 🔒 Requires Bearer Token

Update notification preferences. Body contains partial update of the preferences object.

**Request Body:**
```json
{
  "email": {
    "newMessage": false
  },
  "inApp": {
    "systemAnnouncements": false
  }
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `email` | object | No | Email notification preferences |
| `inApp` | object | No | In-app notification preferences |

**Response `200`:**
```json
{
  "email": {
    "newMessage": false,
    "jobApplicationUpdate": true,
    "ambassadorApplicationUpdate": true,
    "systemAnnouncements": false
  },
  "inApp": {
    "newMessage": true,
    "jobApplicationUpdate": true,
    "ambassadorApplicationUpdate": true,
    "systemAnnouncements": false
  }
}
```

**Error responses:**
- `400` — Invalid request body
- `401` — Unauthorized