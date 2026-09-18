# Individual Settings API

Base path: `/api/v1`  
Controller prefix: `/settings`  
Authentication: Bearer Token required on all endpoints

---

## Overview

The Settings module covers every user-configurable preference available from the individual dashboard's Settings sidebar. It is organized into the same tabs the frontend presents:

1. [Profile Information](#1-profile-information)
2. [Account & Security](#2-account--security)
3. [Wallet & Identity](#3-wallet--identity)
4. [Notification Preferences](#4-notification-preferences)
5. [Preferences (Language & Timezone)](#5-preferences)
6. [Privacy & Visibility](#6-privacy--visibility)
7. [Integrations](#7-integrations)
8. [Appearance](#8-appearance)
9. [Danger Zone](#9-danger-zone)
10. [Publishing References](#10-publishing-references)

---

## 1. Profile Information

### Get Profile

**`GET /settings/profile`** — 🔒 Bearer Token

**Response `200`:**
```json
{
  "email": "yusuf@example.com",
  "firstName": "Yusuf",
  "lastName": "Abdulahi",
  "username": "yusuf_web3",
  "displayName": "Yusuf Abdulahi",
  "bio": "Web3 developer passionate about DeFi and decentralized governance.",
  "location": "Lagos, Nigeria",
  "avatarKey": "avatars/yusuf-profile.jpg",
  "publisherTitle": "Web3 Research Analyst",
  "tagline": "Bridging traditional finance and decentralized ecosystems.",
  "expertiseFocus": ["DeFi", "Layer 2", "Governance"],
  "twitter": "https://twitter.com/yusuf_web3",
  "linkedin": "https://linkedin.com/in/yusuf",
  "website": "https://yusuf.dev",
  "telegram": "@yusuf_web3"
}
```

---

### Update Profile

**`PATCH /settings/profile`** — 🔒 Bearer Token

All fields are optional. Only the fields provided will be updated.

All fields are optional. Only the fields provided will be updated.

**Request Body:**
```json
{
  "firstName": "Yusuf",
  "lastName": "Abdulahi",
  "username": "yusuf_web3",
  "bio": "Web3 developer passionate about DeFi and decentralized governance.",
  "location": "Lagos, Nigeria",
  "publisherTitle": "Web3 Research Analyst",
  "tagline": "Bridging traditional finance and decentralized ecosystems.",
  "expertiseFocus": ["DeFi", "Layer 2", "Governance"],
  "twitter": "https://twitter.com/yusuf_web3",
  "linkedin": "https://linkedin.com/in/yusuf",
  "website": "https://yusuf.dev",
  "telegram": "@yusuf_web3"
}
```

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `firstName` | string | Max 50 chars | First name |
| `lastName` | string | Max 50 chars | Last name |
| `username` | string | 3–30 chars, `^[a-zA-Z0-9_]+$` | Unique username |
| `bio` | string | Max 300 chars | Short biography |
| `location` | string | Max 100 chars | City, country, or region |
| `displayName` | string | Max 100 chars | Public display name. Optional — if omitted, it's still derived from `firstName + lastName` as before |
| `publisherTitle` | string | Max 100 chars | Publisher role label shown on public profile (e.g. "Web3 Research Analyst") |
| `tagline` | string | Max 160 chars | One-line tagline shown beneath the publisher name |
| `expertiseFocus` | string[] | — | List of topic areas the publisher specialises in (e.g. `["DeFi", "Layer 2"]`) |
| `twitter` | string | Max 255 chars | Full Twitter/X profile URL |
| `linkedin` | string | Max 255 chars | Full LinkedIn profile URL |
| `website` | string | Max 255 chars | Personal or company website URL |
| `telegram` | string | Max 255 chars | Telegram handle or invite link |

> **`displayName` behavior:** previously `displayName` was always derived from `firstName + lastName` and could not be set directly. It can now be sent as its own field (e.g. for pen names or handles that differ from the user's legal name). If `displayName` is omitted, the server still falls back to deriving it from `firstName + lastName` when either is provided.

**Response `200`:** Updated `UserProfile` object.

**Error Responses:**
- `409` — Username already taken by another user

---

## 2. Account & Security

### Get Security Settings

**`GET /settings/security`** — 🔒 Bearer Token

**Response `200`:**
```json
{
  "twoFactorEnabled": false,
  "loginAlerts": true
}
```

---

### Setup 2FA (Step 1 of 2)

**`POST /settings/security/2fa/setup`** — 🔒 Bearer Token

Generates a TOTP secret and QR code URI. The user scans the QR code in their authenticator app (Google Authenticator, Authy, etc.), then calls `/security/2fa/enable` to confirm.

> The pending secret is stored in Redis with a 10-minute TTL. If not confirmed within 10 minutes, the user must call setup again.

**Response `200`:**
```json
{
  "secret": "JBSWY3DPEHPK3PXP",
  "uri": "otpauth://totp/Web3Broadcast:yusuf%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Web3Broadcast&algorithm=SHA1&digits=6&period=30"
}
```

| Field | Description |
|-------|-------------|
| `secret` | Base32-encoded TOTP secret (show to user as fallback for manual entry) |
| `uri` | `otpauth://` URI — encode this as a QR code on the frontend |

**Error Responses:**
- `400` — 2FA is already enabled

---

### Enable 2FA (Step 2 of 2)

**`POST /settings/security/2fa/enable`** — 🔒 Bearer Token

Verifies the first code from the authenticator app and permanently activates 2FA.

**Request Body:**
```json
{
  "totpCode": "482031"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `totpCode` | string | Yes | 6-digit code from authenticator app |

**Response `200`:**
```json
{ "message": "Two-factor authentication enabled" }
```

**Error Responses:**
- `400` — Invalid TOTP code
- `400` — Setup not initiated or expired (call `/setup` first)

---

### Disable 2FA

**`POST /settings/security/2fa/disable`** — 🔒 Bearer Token

Requires the current TOTP code to confirm identity before disabling.

**Request Body:**
```json
{
  "totpCode": "193847"
}
```

**Response `200`:**
```json
{ "message": "Two-factor authentication disabled" }
```

**Error Responses:**
- `400` — Invalid TOTP code
- `400` — 2FA is not currently enabled

---

### Toggle Login Alerts

**`PATCH /settings/security/login-alerts`** — 🔒 Bearer Token

When enabled, the user receives an email alert on every successful login.

**Request Body:**
```json
{ "enabled": true }
```

**Response `200`:**
```json
{ "loginAlerts": true }
```

---

## 3. Wallet & Identity

### Get Connected Wallets

**`GET /settings/wallet`** — 🔒 Bearer Token

**Response `200`:**
```json
[
  {
    "id": "wallet-uuid",
    "walletAddress": "0x71c7656ec7ab88b098defb751b7401b5f6d8976f",
    "walletType": "METAMASK",
    "chainId": 1,
    "isPrimary": true,
    "connectedAt": "2026-04-20T10:00:00.000Z"
  },
  {
    "id": "wallet-uuid-2",
    "walletAddress": "0xabcdef1234567890abcdef1234567890abcdef12",
    "walletType": "WALLETCONNECT",
    "chainId": 137,
    "isPrimary": false,
    "connectedAt": "2026-05-01T08:00:00.000Z"
  }
]
```

---

### Connect Wallet — Sign-Then-Connect Flow

> **Breaking change:** `POST /settings/wallet` previously accepted any wallet address string with no proof of ownership. It now requires a `signature` and verifies it server-side, so a caller can no longer add a wallet they don't control. Connecting a wallet is now a two-step flow:
>
> 1. **`GET /settings/wallet/nonce`** — request a one-time message to sign for the target address.
> 2. Sign that exact message with the wallet (e.g. `personal_sign` / MetaMask's `eth_sign`), producing a `signature`.
> 3. **`POST /settings/wallet`** — send `walletAddress` + `signature` (+ optional `walletType`/`chainId`). The server recovers the signing address from the signature via `ethers.verifyMessage` and rejects the request if it doesn't match `walletAddress`, or if the nonce is missing/expired.

#### Step 1: Get Wallet Nonce

**`GET /settings/wallet/nonce?walletAddress=0x71C7656EC7ab88b098defB751B7401B5f6d8976F`** — 🔒 Bearer Token

Generates a one-time nonce and the exact message the client must sign. The nonce is stored in Redis, keyed by user + wallet address, with a **5-minute TTL**.

**Query Parameters:**

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `walletAddress` | string | Yes | EVM-compatible wallet address to verify |

**Response `200`:**
```json
{
  "nonce": "3f9a2b7e8c1d4f5061a2b3c4d5e6f708",
  "message": "Sign this message to verify you own this wallet on Web3Broadcast.\n\nWallet: 0x71C7656EC7ab88b098defB751B7401B5f6d8976F\nNonce: 3f9a2b7e8c1d4f5061a2b3c4d5e6f708"
}
```

| Field | Description |
|-------|-------------|
| `nonce` | Random one-time value embedded in the message (also usable for display/debugging) |
| `message` | The exact plaintext to sign with the wallet. Sign it as-is — the server reconstructs the same string to verify the signature |

#### Step 2: Connect Wallet

**`POST /settings/wallet`** — 🔒 Bearer Token

**Request Body:**
```json
{
  "walletAddress": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
  "signature": "0x9f2c...a1b3",
  "walletType": "METAMASK",
  "chainId": 1
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `walletAddress` | string | Yes | EVM-compatible wallet address |
| `signature` | string | **Yes** | Signature of the `message` returned by `GET /settings/wallet/nonce`, proving ownership of `walletAddress` |
| `walletType` | string | No | `METAMASK`, `WALLETCONNECT`, `COINBASE`, `OTHER`. Defaults to `METAMASK` |
| `chainId` | integer | No | Chain ID (1=Ethereum, 137=Polygon, 56=BSC, 43114=Avalanche) |

**Server-side verification:**
1. Looks up the pending nonce for this user + `walletAddress`; if missing/expired → `400`.
2. Rebuilds the exact signed message from the stored nonce and recovers the signer address via `ethers.verifyMessage(message, signature)`.
3. Rejects with `400` if the recovered address doesn't match `walletAddress` (case-insensitive) or if the signature is malformed.
4. On success, deletes the nonce (single use) and creates the wallet connection.

> Wallet addresses are stored in lowercase. The first wallet connected automatically becomes the primary wallet.

**Response `201`:** The created `WalletConnection` object.

**Error Responses:**
- `400` — Missing/expired nonce (call `GET /settings/wallet/nonce` first) or invalid signature
- `400` — Signature does not match the wallet address
- `409` — Wallet address already connected to this account

---

### Disconnect Wallet

**`DELETE /settings/wallet/:walletId`** — 🔒 Bearer Token

If the disconnected wallet was the primary, the next oldest wallet is automatically promoted to primary.

**Response `200`:**
```json
{ "message": "Wallet disconnected" }
```

**Error Responses:**
- `404` — Wallet not found

---

### Set Primary Wallet

**`PATCH /settings/wallet/:walletId/primary`** — 🔒 Bearer Token

Promotes the specified wallet to primary and demotes all others.

**Response `200`:**
```json
{ "message": "Primary wallet updated" }
```

---

## 4. Notification Preferences

> **Expanded this session:** the catalog grew from 8 flat types to **~30 types grouped into 6 categories**, each entry now tagged with a `category` for the UI to render as sections. Two new global-toggle endpoints were also added (master switch, quiet hours, digest emails) that sit above the per-type preferences.

### Get Global Notification Settings

**`GET /settings/notifications/global`** — 🔒 Bearer Token

Master toggles that apply across all notification types, independent of the per-type preferences below.

**Response `200`:**
```json
{
  "notificationsEnabled": true,
  "quietHoursEnabled": false,
  "digestEmailsEnabled": false
}
```

| Field | Description |
|-------|-------------|
| `notificationsEnabled` | Master switch — when `false`, no notifications (in-app or email) are sent regardless of per-type settings |
| `quietHoursEnabled` | Silences notifications during quiet hours (10PM–8AM) |
| `digestEmailsEnabled` | Batches notification emails into a daily digest instead of sending them individually |

---

### Update Global Notification Settings

**`PATCH /settings/notifications/global`** — 🔒 Bearer Token

All fields are optional. Only provided fields are updated.

**Request Body:**
```json
{
  "notificationsEnabled": true,
  "quietHoursEnabled": true,
  "digestEmailsEnabled": false
}
```

| Field | Type | Description |
|-------|------|-------------|
| `notificationsEnabled` | boolean | Master switch for all notifications |
| `quietHoursEnabled` | boolean | Silence notifications 10PM–8AM |
| `digestEmailsEnabled` | boolean | Send a daily digest email instead of individual emails |

**Response `200`:** Updated global settings object (same shape as the `GET` response).

---

### Get Notification Preferences

**`GET /settings/notifications`** — 🔒 Bearer Token

Returns preferences for all supported notification types, each tagged with a `category` (`ARTICLE`, `COMMENT`, `PROGRAM_ACTIVITY`, `INTERNAL_MESSAGES`, `PROFILE_ACCOUNT`, `SYSTEM`) for grouping into UI sections. Defaults to `inApp: true, email: true` for types not yet configured.

**Response `200`:**
```json
[
  { "type": "APPLICATION_UPDATES", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": true },
  { "type": "INTERVIEW_UPDATES", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": false },
  { "type": "NEW_OPPORTUNITIES", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": false },
  { "type": "MESSAGES", "category": "INTERNAL_MESSAGES", "inApp": true, "email": true },
  { "type": "CONTENT_ENGAGEMENT_ALERT", "category": "ARTICLE", "inApp": true, "email": true },
  { "type": "PLATFORM_ANNOUNCEMENTS", "category": "SYSTEM", "inApp": true, "email": false },
  { "type": "COLLABORATION_INVITATIONS", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": true },
  { "type": "APPROVED_ARTICLES_ALERT", "category": "ARTICLE", "inApp": true, "email": true },
  { "type": "ARTICLE_PUBLISHED", "category": "ARTICLE", "inApp": true, "email": true },
  { "type": "ARTICLE_REPORTED", "category": "ARTICLE", "inApp": true, "email": true },
  { "type": "ARTICLE_REMOVED", "category": "ARTICLE", "inApp": true, "email": true },
  { "type": "SCHEDULED_ARTICLE_PUBLISHED", "category": "ARTICLE", "inApp": true, "email": true },
  { "type": "NEW_COMMENT_RECEIVED", "category": "COMMENT", "inApp": true, "email": true },
  { "type": "COMMENT_REPORTED", "category": "COMMENT", "inApp": true, "email": true },
  { "type": "APPLICATION_SUBMITTED", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": true },
  { "type": "APPLICATION_APPROVED", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": true },
  { "type": "APPLICATION_REJECTED", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": true },
  { "type": "PROGRAM_UPDATES", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": true },
  { "type": "ACTIVITY_DEADLINE_REMINDERS", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": true },
  { "type": "PROGRAM_COMPLETION_UPDATES", "category": "PROGRAM_ACTIVITY", "inApp": true, "email": true },
  { "type": "NEW_INTERNAL_MESSAGES", "category": "INTERNAL_MESSAGES", "inApp": true, "email": true },
  { "type": "MESSAGE_REPLIES", "category": "INTERNAL_MESSAGES", "inApp": true, "email": true },
  { "type": "IMPORTANT_ANNOUNCEMENTS", "category": "INTERNAL_MESSAGES", "inApp": true, "email": true },
  { "type": "PROFILE_VERIFICATION_UPDATES", "category": "PROFILE_ACCOUNT", "inApp": true, "email": true },
  { "type": "PROFILE_CHANGES", "category": "PROFILE_ACCOUNT", "inApp": true, "email": true },
  { "type": "PASSWORD_CHANGES", "category": "PROFILE_ACCOUNT", "inApp": true, "email": true },
  { "type": "NEW_LOGIN_ALERTS", "category": "PROFILE_ACCOUNT", "inApp": true, "email": true },
  { "type": "PLATFORM_MAINTENANCE", "category": "SYSTEM", "inApp": true, "email": true },
  { "type": "PLATFORM_UPDATES", "category": "SYSTEM", "inApp": true, "email": true },
  { "type": "NEW_FEATURES", "category": "SYSTEM", "inApp": true, "email": true },
  { "type": "SERVICE_INTERRUPTIONS", "category": "SYSTEM", "inApp": true, "email": true }
]
```

Notification types by category:

| Category | Types |
|----------|-------|
| `ARTICLE` | `CONTENT_ENGAGEMENT_ALERT`, `APPROVED_ARTICLES_ALERT`, `ARTICLE_PUBLISHED`, `ARTICLE_REPORTED`, `ARTICLE_REMOVED`, `SCHEDULED_ARTICLE_PUBLISHED` |
| `COMMENT` | `NEW_COMMENT_RECEIVED`, `COMMENT_REPORTED` |
| `PROGRAM_ACTIVITY` | `APPLICATION_UPDATES`, `INTERVIEW_UPDATES`, `NEW_OPPORTUNITIES`, `COLLABORATION_INVITATIONS`, `APPLICATION_SUBMITTED`, `APPLICATION_APPROVED`, `APPLICATION_REJECTED`, `PROGRAM_UPDATES`, `ACTIVITY_DEADLINE_REMINDERS`, `PROGRAM_COMPLETION_UPDATES` |
| `INTERNAL_MESSAGES` | `MESSAGES`, `NEW_INTERNAL_MESSAGES`, `MESSAGE_REPLIES`, `IMPORTANT_ANNOUNCEMENTS` |
| `PROFILE_ACCOUNT` | `PROFILE_VERIFICATION_UPDATES`, `PROFILE_CHANGES`, `PASSWORD_CHANGES`, `NEW_LOGIN_ALERTS` |
| `SYSTEM` | `PLATFORM_ANNOUNCEMENTS`, `PLATFORM_MAINTENANCE`, `PLATFORM_UPDATES`, `NEW_FEATURES`, `SERVICE_INTERRUPTIONS` |

> The original 8 types (`APPLICATION_UPDATES` through `APPROVED_ARTICLES_ALERT`) are kept for backward compatibility with existing rows and other modules that already reference them; they've simply been mapped into the new category scheme rather than removed.

---

### Update Notification Preference

**`PATCH /settings/notifications`** — 🔒 Bearer Token

Upserts the preference for a single notification type. Call once per type you want to change.

**Request Body:**
```json
{
  "type": "COLLABORATION_INVITATIONS",
  "inApp": true,
  "email": false
}
```

| Field | Type | Required |
|-------|------|----------|
| `type` | string | Yes — one of the ~30 types listed above |
| `inApp` | boolean | Yes |
| `email` | boolean | Yes |

**Response `200`:** Updated preference object.

---

## 5. Preferences

### Get Preferences

**`GET /settings/preferences`** — 🔒 Bearer Token

**Response `200`:**
```json
{
  "timezone": "Africa/Lagos",
  "language": "en"
}
```

---

### Update Preferences

**`PATCH /settings/preferences`** — 🔒 Bearer Token

**Request Body:**
```json
{
  "timezone": "America/New_York",
  "language": "fr"
}
```

| Field | Type | Description |
|-------|------|-------------|
| `timezone` | string | IANA timezone string (e.g. `Africa/Lagos`, `America/New_York`, `Europe/London`, `Asia/Tokyo`) |
| `language` | string | ISO 639-1 language code (e.g. `en`, `fr`, `es`, `zh`, `ar`) |

**Response `200`:** Updated preferences object.

---

## 6. Privacy & Visibility

### Get Privacy Settings

**`GET /settings/privacy`** — 🔒 Bearer Token

**Response `200`:**
```json
{
  "publicProfile": true,
  "showActivityHistory": true,
  "displayWallet": false,
  "showMetrics": true
}
```

---

### Update Privacy Settings

**`PATCH /settings/privacy`** — 🔒 Bearer Token

**Request Body:**
```json
{
  "publicProfile": false,
  "showActivityHistory": true,
  "displayWallet": false,
  "showMetrics": true
}
```

| Field | Type | Description |
|-------|------|-------------|
| `publicProfile` | boolean | When `false`, profile is hidden from other users and search results |
| `showActivityHistory` | boolean | When `false`, activity feed is not visible on your public profile |
| `displayWallet` | boolean | Display connected wallet address on your public profile |
| `showMetrics` | boolean | Show engagement metrics (views, downloads) on your public profile |

**Response `200`:** Updated privacy settings object.

---

## 7. Integrations

Used to connect social accounts for airdrop task verification (e.g. "Follow us on Twitter" tasks are verified using the connected Twitter handle).

### Get Integrations

**`GET /settings/integrations`** — 🔒 Bearer Token

Returns connection status for Twitter/X, Discord, GitHub, and LinkedIn.

**Response `200`:**
```json
{
  "twitter": {
    "id": "oauth-uuid",
    "username": "@yusuf_web3",
    "connectedAt": "2026-04-15T10:00:00.000Z"
  },
  "discord": null,
  "github": {
    "id": "oauth-uuid-2",
    "username": "yusuf-dev",
    "connectedAt": "2026-03-10T08:00:00.000Z"
  },
  "linkedin": null
}
```

Unconnected providers return `null`. `linkedin` was added this session alongside `twitter`/`discord`/`github` and always appears in the response (as `null` when not connected).

---

### Connect Integration

**`POST /settings/integrations`** — 🔒 Bearer Token

**Request Body:**
```json
{
  "provider": "twitter",
  "username": "@yusuf_web3"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `provider` | string | Yes | One of: `twitter`, `discord`, `github`, `linkedin` |
| `username` | string | Yes | Your handle/username on the platform |

> This remains a self-reported handle, not real OAuth — the same mechanism used for `twitter`/`discord`/`github` now also covers `linkedin`.

> If the provider is already connected, this endpoint updates the username rather than creating a duplicate.

**Response `201`:**
```json
{
  "id": "oauth-uuid",
  "provider": "twitter",
  "username": "@yusuf_web3"
}
```

---

### Disconnect Integration

**`DELETE /settings/integrations/:provider`** — 🔒 Bearer Token

**Path Parameters:**

| Param | Values |
|-------|--------|
| `provider` | `twitter`, `discord`, `github`, `linkedin` |

**Response `200`:**
```json
{ "message": "twitter disconnected" }
```

**Error Responses:**
- `404` — Provider not connected

---

## 8. Appearance

### Get Appearance

**`GET /settings/appearance`** — 🔒 Bearer Token

**Response `200`:**
```json
{ "theme": "DARK" }
```

---

### Update Appearance

**`PATCH /settings/appearance`** — 🔒 Bearer Token

**Request Body:**
```json
{ "theme": "LIGHT" }
```

| Field | Type | Values |
|-------|------|--------|
| `theme` | string | `DARK`, `LIGHT` |

**Response `200`:**
```json
{ "theme": "LIGHT" }
```

---

## 9. Danger Zone

### Logout All Devices

**`POST /settings/danger/logout-all`** — 🔒 Bearer Token

Terminates all active sessions **except** the current one. The user remains logged in on the device making this request.

**Response `200`:**
```json
{ "message": "Logged out from all other devices" }
```

---

### Delete Account

**`DELETE /settings/danger/account`** — 🔒 Bearer Token

Initiates a soft account deletion:

1. Account status is set to `DEACTIVATED` and `deletedAt` is stamped
2. All active sessions are immediately revoked
3. A confirmation email is sent to the registered address
4. All data is retained for **10 years** (admin-recoverable via the admin panel)
5. The user cannot log in or recover the account themselves after this point

**Request Body:**
```json
{
  "reason": "I no longer need this account."
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `reason` | string | No | Optional reason for deletion (max 500 chars) |

**Response `200`:**
```json
{
  "message": "Account deletion scheduled. Your data will be retained for 10 years and can be recovered by contacting support."
}
```

**Confirmation Email includes:**
- Date of deletion
- Data retention deadline (10 years from deletion date)
- Support contact email

> **Admin Recovery:** Super admins can recover deleted accounts via `PATCH /admin/users/:id/recover` within the 10-year retention window.

---

## 10. Publishing References

> Available to users with the `RESEARCHER` role. Controls how the researcher's work and identity are presented on the platform.

### Get Publishing References

**`GET /settings/publishing-references`** — 🔒 Bearer Token (RESEARCHER)

**Response `200`:**
```json
{
  "displayAsVerified": true,
  "allowCollaborators": true,
  "autoPublishArticles": false
}
```

| Field | Default | Description |
|-------|---------|-------------|
| `displayAsVerified` | `false` | Display verified publisher badge on your public profile |
| `allowCollaborators` | `false` | Allow other researchers to request collaboration on your papers |
| `autoPublishArticles` | `false` | Automatically publish submitted articles without manual review step |

---

### Update Publishing References

**`PATCH /settings/publishing-references`** — 🔒 Bearer Token (RESEARCHER)

All fields are optional. Only provided fields are updated.

**Request Body:**
```json
{
  "displayAsVerified": true,
  "allowCollaborators": true,
  "autoPublishArticles": false
}
```

**Response `200`:** Updated publishing references object.

---

## Error Responses (Common)

| Status | Meaning |
|--------|---------|
| `400` | Validation error or bad request (e.g. invalid TOTP code, 2FA already enabled) |
| `401` | Missing or invalid Bearer token |
| `404` | Resource not found (wallet, integration, etc.) |
| `409` | Conflict (username taken, wallet already connected) |
