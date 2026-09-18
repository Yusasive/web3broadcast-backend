# Notifications API

Base path: `/api/v1`
Controllers: `/notifications` and `/settings/notifications*`
Authentication: Bearer Token required on all endpoints

---

## Overview

The Notifications module handles in-app and email notification delivery for all user roles. Notifications are never created directly by other modules — every event source calls the single dispatcher `NotificationsService.notify()`, which is the one place that decides whether a notification actually reaches a user. It checks (in order):

1. **Master switch** — `UserSettings.notificationsEnabled`. If off, nothing is created and no email is sent.
2. **Per-type preference** — the `NotificationPreference` row for that `userId` + `type` (`inApp`, `email`). If no row exists yet, both default to `true`.
3. **Digest deferral** — if `UserSettings.digestEmailsEnabled` is on (and `inApp` is allowed for this type), the email is **not** sent immediately. Instead the created `Notification` row is flagged `emailPending: true` and picked up by the nightly digest job. If `inApp` is off for the type, digest deferral is skipped and the email is sent immediately instead, so it isn't silently dropped.
4. **Quiet hours** — if `UserSettings.quietHoursEnabled` is on and the current time in the user's stored `timezone` is between 22:00 and 08:00, the immediate email is suppressed. The in-app notification is still created either way — quiet hours only affects email.

If `inApp` is disabled for the type, no `Notification` row is created at all (so it won't appear in the list or count toward unread, and it can't be deferred to the digest).

A couple of flows intentionally bypass parts of this pipeline:
- **Login alerts** (`auth.service.ts`) send their email via a dedicated, specially-templated login-alert email and call `NotificationsService.create()` directly (not `notify()`) purely to leave an in-app record, avoiding a duplicate email.

---

## Where notifications come from

Every call site that triggers a notification, found via `notificationsService.notify(...)` / `.create(...)`:

| Type | Source module | Trigger | `data` payload |
|---|---|---|---|
| `ARTICLE_PUBLISHED` | `articles.service.ts` (`_notifyIfPublished`) | An article you authored is created/saved directly in `PUBLISHED` status (e.g. auto-publish) | `{ articleId }` |
| `ARTICLE_PUBLISHED` | `admin.service.ts` (editorial review) | An admin approves your article via the editorial review flow | `{ articleId }` |
| `NEW_COMMENT_RECEIVED` | `articles.service.ts` (add comment) | Someone comments on your article (not sent if you comment on your own article, or if the comment is auto-flagged as spam) | `{ articleId, commentId }` |
| `PROFILE_VERIFICATION_UPDATES` | `admin.service.ts` (verification request review) | An admin approves or rejects your account verification request | `{ verificationRequestId }` |
| `APPLICATION_SUBMITTED` | `ambassador.service.ts` (apply to program) | Sent to the program owner when someone applies to their ambassador program | `{ programId, applicationId }` |
| `APPLICATION_APPROVED` | `ambassador.service.ts` (update application status) | Sent to the applicant when the program owner sets their application status to `selected` | `{ programId, applicationId }` |
| `APPLICATION_REJECTED` | `ambassador.service.ts` (update application status) | Sent to the applicant when the program owner sets their application status to `rejected` | `{ programId, applicationId }` |
| `NEW_INTERNAL_MESSAGES` | `messaging.service.ts` (send message) | Sent to the other conversation participant(s) on the **first** message of a conversation | `{ conversationId }` |
| `MESSAGE_REPLIES` | `messaging.service.ts` (send message) | Sent to the other conversation participant(s) on any subsequent message in an existing conversation | `{ conversationId }` |
| `NEW_LOGIN_ALERTS` | `auth.service.ts` (login) | A new sign-in is detected, only if the user has `loginAlerts` enabled under `/settings/security`. Uses `create()` directly — the email is sent separately via a dedicated login-alert template, not through `notify()`'s email path | — |

The full set of recognized `type` strings — including many not yet wired to a trigger — is the catalog in [`GET /settings/notifications`](#get-settingsnotifications) below.

---

## Two preference route surfaces (same underlying data)

There are two separate route groups for reading/writing notification preferences. Both read and write the **same** `NotificationPreference` table, keyed by `userId` + `type` string — a preference set through one surface is immediately visible through the other. Pick whichever fits the client:

- **`/notifications/preferences`** (`NotificationsController`) — generic get/set, one type at a time, no catalog of valid types returned.
- **`/settings/notifications`** (`IndividualSettingsController`) — returns the full ~30-type catalog grouped by category (for rendering a settings-page UI), and updates a single type the same way.

Global, cross-type toggles (`notificationsEnabled`, `quietHoursEnabled`, `digestEmailsEnabled`) are **only** available under `/settings/notifications/global` — there is no equivalent under `/notifications`.

---

## Notification type catalog

`NOTIFICATION_TYPE_CATALOG` in `individual-settings.service.ts` — the full list of recognized types, grouped by category. Types not listed in the trigger table above are defined for preference purposes but have no current trigger wired up yet (reserved for future use / frontend compatibility).

### ARTICLE

| `type` |
|---|
| `ARTICLE_PUBLISHED` |
| `ARTICLE_REPORTED` |
| `ARTICLE_REMOVED` |
| `SCHEDULED_ARTICLE_PUBLISHED` |
| `CONTENT_ENGAGEMENT_ALERT` (legacy) |
| `APPROVED_ARTICLES_ALERT` (legacy) |

### COMMENT

| `type` |
|---|
| `NEW_COMMENT_RECEIVED` |
| `COMMENT_REPORTED` |

### PROGRAM_ACTIVITY

| `type` |
|---|
| `APPLICATION_SUBMITTED` |
| `APPLICATION_APPROVED` |
| `APPLICATION_REJECTED` |
| `PROGRAM_UPDATES` |
| `ACTIVITY_DEADLINE_REMINDERS` |
| `PROGRAM_COMPLETION_UPDATES` |
| `APPLICATION_UPDATES` (legacy) |
| `INTERVIEW_UPDATES` (legacy) |
| `NEW_OPPORTUNITIES` (legacy) |
| `COLLABORATION_INVITATIONS` (legacy) |

### INTERNAL_MESSAGES

| `type` |
|---|
| `NEW_INTERNAL_MESSAGES` |
| `MESSAGE_REPLIES` |
| `IMPORTANT_ANNOUNCEMENTS` |
| `MESSAGES` (legacy) |

### PROFILE_ACCOUNT

| `type` |
|---|
| `PROFILE_VERIFICATION_UPDATES` |
| `PROFILE_CHANGES` |
| `PASSWORD_CHANGES` |
| `NEW_LOGIN_ALERTS` |

### SYSTEM

| `type` |
|---|
| `PLATFORM_MAINTENANCE` |
| `PLATFORM_UPDATES` |
| `NEW_FEATURES` |
| `SERVICE_INTERRUPTIONS` |
| `PLATFORM_ANNOUNCEMENTS` (legacy) |

---

## Endpoints — `/notifications`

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
      "userId": "uuid",
      "type": "APPLICATION_SUBMITTED",
      "title": "New ambassador application received",
      "body": "Someone applied to \"Community Growth Ambassadors\"",
      "data": {
        "programId": "uuid",
        "applicationId": "uuid"
      },
      "isRead": false,
      "readAt": null,
      "emailPending": false,
      "createdAt": "2026-05-17T10:30:00.000Z"
    },
    {
      "id": "uuid",
      "userId": "uuid",
      "type": "NEW_INTERNAL_MESSAGES",
      "title": "New message",
      "body": "Jane: Hey, quick question about...",
      "data": { "conversationId": "uuid" },
      "isRead": true,
      "readAt": "2026-05-16T14:00:00.000Z",
      "emailPending": false,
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

Returns the authenticated user's per-notification-type preferences (only types with an existing preference row — this endpoint does **not** return the full catalog; use `GET /settings/notifications` for that). Each record controls whether notifications of that type are delivered in-app and/or by email.

**Response `200`:**
```json
[
  {
    "id": "uuid",
    "userId": "uuid",
    "type": "APPLICATION_SUBMITTED",
    "inApp": true,
    "email": false
  },
  {
    "id": "uuid",
    "userId": "uuid",
    "type": "NEW_COMMENT_RECEIVED",
    "inApp": true,
    "email": true
  }
]
```

> Preference records are created on first update (upsert). If no record exists for a type, `notify()` defaults to `inApp: true, email: true` for that type.

---

### PATCH /notifications/preferences

🔒 Bearer Token

Creates or updates a preference for a single notification type. Send one preference at a time. Writes to the same table as `PATCH /settings/notifications`.

**Body:**
```json
{
  "type": "APPLICATION_SUBMITTED",
  "inApp": true,
  "email": false
}
```

| Field | Required | Description |
|---|---|---|
| `type` | Yes | Notification type string (see [catalog](#notification-type-catalog) above) |
| `inApp` | Yes | Whether to show this notification type in the bell |
| `email` | Yes | Whether to send this notification type by email |

**Response `200`:** Upserted preference record.

---

## Endpoints — `/settings/notifications`

### GET /settings/notifications

🔒 Bearer Token

Returns per-type notification settings for **every** type in the catalog (not just ones the user has explicitly configured), each tagged with a `category` for grouping into UI sections. Reads from the same `NotificationPreference` table as `/notifications/preferences`; types without a stored row default to `inApp: true, email: true`.

**Response `200`:**
```json
[
  {
    "type": "ARTICLE_PUBLISHED",
    "category": "ARTICLE",
    "inApp": true,
    "email": true
  },
  {
    "type": "NEW_COMMENT_RECEIVED",
    "category": "COMMENT",
    "inApp": true,
    "email": false
  },
  {
    "type": "NEW_LOGIN_ALERTS",
    "category": "PROFILE_ACCOUNT",
    "inApp": true,
    "email": true
  }
]
```

---

### PATCH /settings/notifications

🔒 Bearer Token

Toggles `inApp` and/or `email` delivery for a specific notification type. Writes to the same table as `PATCH /notifications/preferences`.

**Body:**
```json
{
  "type": "ARTICLE_PUBLISHED",
  "inApp": true,
  "email": false
}
```

| Field | Required | Description |
|---|---|---|
| `type` | Yes | Notification type string (see [catalog](#notification-type-catalog) above) |
| `inApp` | Yes | Receive in-app notifications for this type |
| `email` | Yes | Receive email notifications for this type |

**Response `200`:** Upserted preference record.

---

### GET /settings/notifications/global

🔒 Bearer Token

Returns the master toggles that apply across **all** notification types.

**Response `200`:**
```json
{
  "notificationsEnabled": true,
  "quietHoursEnabled": false,
  "digestEmailsEnabled": false
}
```

| Field | Description |
|---|---|
| `notificationsEnabled` | Master switch. If `false`, `notify()` short-circuits — no in-app record is created and no email is sent for any type, regardless of per-type preferences. |
| `quietHoursEnabled` | If `true`, suppresses the *immediate* email between 22:00–08:00 in the user's stored `timezone` (`UserSettings.timezone`). In-app notifications are unaffected. |
| `digestEmailsEnabled` | If `true`, emails that would otherwise be sent immediately are instead deferred (flagged `emailPending` on the `Notification` row) and rolled up into one daily digest email — see [Daily digest](#daily-digest) below. |

---

### PATCH /settings/notifications/global

🔒 Bearer Token

Updates one or more of the global toggles. All fields optional — send only what you want to change.

**Body:**
```json
{
  "notificationsEnabled": true,
  "quietHoursEnabled": true,
  "digestEmailsEnabled": false
}
```

**Response `200`:** Updated global settings, same shape as the `GET` response above.

---

## Daily digest

A scheduled job (`@Cron(CronExpression.EVERY_DAY_AT_8AM)`, `notification-digest`) runs `runDailyDigest()` once a day:

1. Fetches every `Notification` row with `emailPending: true` (across all users) — these are the ones `notify()` deferred because the user has `digestEmailsEnabled` on.
2. Groups them by `userId`.
3. For each user with a stored email, sends a single summary email listing each pending item's title (and body, if present), formatted as a bullet list.
4. Clears `emailPending` on all included rows afterward, so nothing is double-sent on the next run.

Users without a stored email still have their `emailPending` flag cleared (so the queue doesn't grow unbounded) but receive no email.

---

## Error Responses

| Status | Meaning |
|---|---|
| `401` | Missing or invalid access token |
| `404` | Notification not found or does not belong to the authenticated user |
