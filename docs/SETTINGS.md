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
| `publisherTitle` | string | Max 100 chars | Publisher role label shown on public profile (e.g. "Web3 Research Analyst") |
| `tagline` | string | Max 160 chars | One-line tagline shown beneath the publisher name |
| `expertiseFocus` | string[] | — | List of topic areas the publisher specialises in (e.g. `["DeFi", "Layer 2"]`) |
| `twitter` | string | Max 255 chars | Full Twitter/X profile URL |
| `linkedin` | string | Max 255 chars | Full LinkedIn profile URL |
| `website` | string | Max 255 chars | Personal or company website URL |
| `telegram` | string | Max 255 chars | Telegram handle or invite link |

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

### Connect Wallet

**`POST /settings/wallet`** — 🔒 Bearer Token

**Request Body:**
```json
{
  "walletAddress": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
  "walletType": "METAMASK",
  "chainId": 1
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `walletAddress` | string | Yes | EVM-compatible wallet address |
| `walletType` | string | No | `METAMASK`, `WALLETCONNECT`, `COINBASE`, `OTHER`. Defaults to `METAMASK` |
| `chainId` | integer | No | Chain ID (1=Ethereum, 137=Polygon, 56=BSC, 43114=Avalanche) |

> Wallet addresses are stored in lowercase. The first wallet connected automatically becomes the primary wallet.

**Response `201`:** The created `WalletConnection` object.

**Error Responses:**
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

### Get Notification Preferences

**`GET /settings/notifications`** — 🔒 Bearer Token

Returns preferences for all supported notification types. Defaults to `inApp: true, email: true` for types not yet configured.

**Response `200`:**
```json
[
  { "type": "APPLICATION_UPDATES", "inApp": true, "email": true },
  { "type": "INTERVIEW_UPDATES", "inApp": true, "email": false },
  { "type": "NEW_OPPORTUNITIES", "inApp": true, "email": false },
  { "type": "MESSAGES", "inApp": true, "email": true },
  { "type": "CONTENT_ENGAGEMENT_ALERT", "inApp": true, "email": true },
  { "type": "PLATFORM_ANNOUNCEMENTS", "inApp": true, "email": false },
  { "type": "COLLABORATION_INVITATIONS", "inApp": true, "email": true },
  { "type": "APPROVED_ARTICLES_ALERT", "inApp": true, "email": true }
]
```

| Notification Type | Audience | Description |
|-------------------|----------|-------------|
| `APPLICATION_UPDATES` | All | Status changes on job/ambassador applications |
| `INTERVIEW_UPDATES` | All | Interview scheduling and reschedule updates |
| `NEW_OPPORTUNITIES` | All | New jobs and airdrops matching your interests |
| `MESSAGES` | All | New messages in your conversations |
| `CONTENT_ENGAGEMENT_ALERT` | Researcher | Downloads, views, and citations on your research papers |
| `PLATFORM_ANNOUNCEMENTS` | Researcher | Platform-wide news and feature announcements |
| `COLLABORATION_INVITATIONS` | Researcher | Incoming collaboration requests on papers |
| `APPROVED_ARTICLES_ALERT` | Researcher | When a submitted article is approved for publication |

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
| `type` | string | Yes — one of the 8 types listed above |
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
  }
}
```

Unconnected providers return `null`.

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
| `provider` | string | Yes | One of: `twitter`, `discord`, `github` |
| `username` | string | Yes | Your handle/username on the platform |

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
| `provider` | `twitter`, `discord`, `github` |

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
