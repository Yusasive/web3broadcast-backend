# Authentication & Users API Documentation

Base path: `/api/v1`

---

## User Roles

| Role | Description |
|------|-------------|
| `INDIVIDUAL` | Standard user. Participates in airdrops, applies for jobs/programs. |
| `PUBLISHER` | Content creator. Can post articles and news. |
| `PROJECT_OWNER` | Web3 project manager. Can post all 5 core content types. Email domain must match project website domain. |
| `RESEARCHER` | Academic/industry researcher. Invite-only registration. Pre-verified on signup. |
| `ADMIN` | System administrator. Requires MFA (TOTP) to login. |

---

## Account Statuses

| Status | Description |
|--------|-------------|
| `PENDING_VERIFICATION` | Registered but email not yet verified. Cannot log in. |
| `ACTIVE` | Verified and fully active. |
| `FROZEN` | Suspended by admin. Cannot log in. |
| `DEACTIVATED` | Deactivated by self or admin. Cannot log in. |
| `ARCHIVED` | Previously deleted account that was archived when the same email re-registered after the 72-hour cooldown. Read-only — accessible to admins only via `/admin/archived-users`. |

---

## Authentication Endpoints

### Register
**`POST /auth/register`** — Public · Rate-limited (10 req/min)

Registers a new `INDIVIDUAL`, `PUBLISHER`, or `PROJECT_OWNER`. Sends a verification email on success.

> **Note for `PROJECT_OWNER`:** The email domain **must match** the `projectWebsite` domain.
> e.g. email `admin@myproject.com` with `projectWebsite: "https://myproject.com"` ✅
> e.g. email `user@gmail.com` with `projectWebsite: "https://myproject.com"` ❌

**Request Body:**
```json
{
  "firstName": "John",
  "lastName": "Doe",
  "email": "john@example.com",
  "password": "StrongP@ssw0rd",
  "country": "Nigeria",
  "role": "INDIVIDUAL"
}
```

**Additional fields for `PUBLISHER`:**
```json
{
  "previousWorkLinks": [
    "https://medium.com/@john/article1",
    "https://blog.example.com/post"
  ]
}
```

**Additional fields for `PROJECT_OWNER`:**
```json
{
  "position": "CEO",
  "projectName": "Web3Broadcast",
  "projectWebsite": "https://web3broadcast.com",
  "projectEmail": "contact@web3broadcast.com",
  "projectLogo": "logos/project-logo.png"
}
```

**Response `201`:**
```json
{
  "message": "Registration successful. Please check your email to verify your account.",
  "userId": "uuid"
}
```

**Error responses:**
- `400` — Validation error or project owner email domain mismatch
- `409` — Email already registered
- `429` — Too many requests

---

### Register Researcher
**`POST /auth/register/researcher`** — Public · Rate-limited (10 req/min)

> **Invite-only.** Researcher registration requires a valid invite token issued by an admin via `POST /admin/researchers/invite`. Tokens expire after **7 days**. The email used must match the address the invite was sent to.

**Invite flow:**
1. Admin calls `POST /admin/researchers/invite` with the researcher's email
2. Researcher receives an email with a link: `{FRONTEND_URL}/register/researcher?token=<token>`
3. Researcher submits this endpoint including the `inviteToken` from the link
4. Account is created with `PENDING_VERIFICATION` status
5. A verification email is sent — researcher must verify before logging in

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `fullName` | string | Yes | Full name. Max 200 characters |
| `email` | string | Yes | Must match the email the invite was sent to |
| `password` | string | Yes | Password. Min 8, max 128 characters |
| `affiliation` | string | Yes | Academic or research institution (e.g. `"MIT"`). Max 200 characters |
| `country` | string | Yes | Country of residence. Max 100 characters |
| `bio` | string | Yes | Professional biography. Max 1000 characters |
| `education` | string | Yes | Educational background as a JSON-encoded array string |
| `orcid` | string | No | ORCID identifier (e.g. `"0000-0002-1825-0097"`). Max 50 characters |
| `inviteToken` | string | Yes | Invite token from the admin-issued invitation email |

```json
{
  "fullName": "Dr. Jane Smith",
  "email": "jane@university.edu",
  "password": "StrongP@ssw0rd",
  "affiliation": "MIT",
  "country": "United States",
  "bio": "Blockchain researcher specializing in consensus mechanisms.",
  "education": "[{\"degree\": \"PhD in Computer Science\", \"institution\": \"MIT\", \"year\": 2020}]",
  "orcid": "0000-0002-1825-0097",
  "inviteToken": "a1b2c3d4e5f6..."
}
```

**Response `201`:**
```json
{
  "message": "Researcher registration successful. Please check your email to verify your account.",
  "userId": "uuid"
}
```

**Error responses:**
- `400` — Validation error / Invalid invite token / Token already used / Token expired / Email does not match invitation
- `409` — Email already registered

---

### Login
**`POST /auth/login`** — Public · Rate-limited (10 req/min)

Authenticates a user. Returns a JWT `accessToken` in the response body and sets the `refreshToken` as an `httpOnly` cookie (30-day expiry).

> **Admin accounts** with MFA enabled must include a `totpCode`.

**Request Body:**
```json
{
  "email": "john@example.com",
  "password": "StrongP@ssw0rd",
  "totpCode": "123456"
}
```
> `totpCode` is optional unless the account is an `ADMIN` with MFA enabled.

**Response `200`:**
```json
{
  "accessToken": "eyJhbGci...",
  "user": {
    "id": "uuid",
    "email": "john@example.com",
    "role": "INDIVIDUAL",
    "firstName": "John",
    "lastName": "Doe",
    "displayName": "John Doe",
    "avatarKey": null,
    "isVerified": true,
    "badgeType": null
  }
}
```

**Error responses:**
- `400` — TOTP code required for admin login
- `401` — Invalid email or password / Invalid TOTP code
- `403` — Email not verified / Account suspended or deactivated
- `429` — Too many requests

---

### Refresh Access Token
**`POST /auth/refresh`** — Public

Issues a new `accessToken` using the `refreshToken` httpOnly cookie. Implements **token rotation** — the old refresh token is invalidated and a new one is set.

> No request body needed. The refresh token is read from the `refreshToken` cookie.

**Response `200`:**
```json
{
  "accessToken": "eyJhbGci...",
  "user": {
    "id": "uuid",
    "email": "john@example.com",
    "role": "INDIVIDUAL",
    "firstName": "John",
    "lastName": "Doe",
    "displayName": "John Doe"
  }
}
```

**Error responses:**
- `401` — Missing, invalid, or expired refresh token
- `403` — Account is not active

---

### Logout
**`POST /auth/logout`** — 🔒 Requires Bearer Token

Blacklists the current access token (via Redis) and deletes all active sessions for the user. Clears the `refreshToken` cookie.

**Response `200`:**
```json
{
  "message": "Logged out successfully"
}
```

**Error responses:**
- `401` — Unauthorized

---

### Verify Email
**`POST /auth/verify-email`** — Public

Confirms a user's email address using the token sent during registration.

**Request Body:**
```json
{
  "token": "abc123..."
}
```

**Response `200`:**
```json
{
  "message": "Email verified successfully"
}
```

**Error responses:**
- `400` — Invalid, expired, or already-used token

---

### Resend Verification Email
**`POST /auth/resend-verification`** — Public · Rate-limited (3 req/min)

Resends the email verification link. Always returns a success message regardless of whether the email exists (prevents enumeration).

**Request Body:**
```json
{
  "email": "john@example.com"
}
```

**Response `200`:**
```json
{
  "message": "If the account exists, a verification email has been sent."
}
```

---

### Forgot Password
**`POST /auth/forgot-password`** — Public · Rate-limited (5 req/min)

Sends a password reset link to the given email. Always returns success to prevent email enumeration. Reset token expires in **1 hour**.

**Request Body:**
```json
{
  "email": "john@example.com"
}
```

**Response `200`:**
```json
{
  "message": "If the account exists, a password reset email has been sent."
}
```

---

### Reset Password
**`POST /auth/reset-password`** — Public

Resets the user's password using the token from the reset email. Invalidates all active sessions on success.

**Request Body:**
```json
{
  "token": "abc123...",
  "newPassword": "NewStrongP@ssw0rd"
}
```

**Response `200`:**
```json
{
  "message": "Password has been reset successfully"
}
```

**Error responses:**
- `400` — Invalid, expired, or already-used reset token

---

## MFA (TOTP) Endpoints

> MFA is currently enforced only for `ADMIN` accounts at login. Any user can set it up.

### Setup MFA
**`POST /auth/mfa/setup`** — 🔒 Requires Bearer Token

Generates a TOTP secret and OTP auth URI. Scan the URI with an authenticator app (e.g. Google Authenticator). The secret is stored pending verification.

**Response `200`:**
```json
{
  "secret": "BASE32SECRET...",
  "uri": "otpauth://totp/Web3Broadcast:john@example.com?secret=...&issuer=Web3Broadcast"
}
```

**Error responses:**
- `401` — Unauthorized

---

### Verify & Enable MFA
**`POST /auth/mfa/verify`** — 🔒 Requires Bearer Token

Confirms the TOTP setup by verifying the first code from the authenticator app. Enables MFA on the account.

**Request Body:**
```json
{
  "totpCode": "123456"
}
```

**Response `200`:**
```json
{
  "message": "MFA enabled successfully"
}
```

**Error responses:**
- `400` — Invalid TOTP code or MFA setup not initiated
- `401` — Unauthorized

---

## User Profile Endpoints

### Get Current User Profile
**`GET /users/me`** — 🔒 Requires Bearer Token

Returns the authenticated user's full profile. Sensitive fields (`passwordHash`, `totpSecret`) are stripped from the response.

**Response `200`:**
```json
{
  "id": "uuid",
  "email": "john@example.com",
  "role": "INDIVIDUAL",
  "status": "ACTIVE",
  "isVerified": true,
  "badgeType": null,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "profile": {
    "id": "uuid",
    "firstName": "John",
    "lastName": "Doe",
    "displayName": "John Doe",
    "avatarKey": null,
    "bio": "Blockchain enthusiast",
    "country": "Nigeria",
    "phone": "+2348012345678",
    "telegram": "@johndoe",
    "twitter": "@johndoe",
    "linkedin": "https://linkedin.com/in/johndoe",
    "website": "https://johndoe.com"
  }
}
```

**Error responses:**
- `401` — Unauthorized
- `404` — User not found

---

### Update Current User Profile
**`PATCH /users/me`** — 🔒 Requires Bearer Token

Updates the authenticated user's profile. All fields are optional. Uses upsert — creates the profile record if it does not yet exist.

**Request Body** (all fields optional):
```json
{
  "firstName": "John",
  "lastName": "Doe",
  "displayName": "johndoe",
  "bio": "Blockchain enthusiast",
  "country": "Nigeria",
  "phone": "+2348012345678",
  "telegram": "@johndoe",
  "twitter": "@johndoe",
  "linkedin": "https://linkedin.com/in/johndoe",
  "website": "https://johndoe.com"
}
```

**Response `200`:** Returns the updated `UserProfile` object.

**Error responses:**
- `400` — Validation error (e.g. invalid URL for `linkedin` or `website`)
- `401` — Unauthorized
- `404` — User not found

---

## Token Reference

| Token | Transport | Expiry | Notes |
|-------|-----------|--------|-------|
| Access Token (JWT) | `Authorization: Bearer <token>` header | Configurable via `JWT_ACCESS_EXPIRY` (default: `15m`) | Contains `sub`, `email`, `role`, `jti` |
| Refresh Token (opaque) | `refreshToken` httpOnly cookie | Configurable via `JWT_REFRESH_EXPIRY` (default: `30d`) | Rotated on every `/auth/refresh` call |

---

## Account Lifecycle

### Deletion & Re-registration

When a user deletes their account (self-deletion or admin deletion):
- The email is **anonymized** to `deleted_{userId}@deleted.invalid`
- The original email is stored in `originalEmail` for cooldown enforcement
- Account status is set to `DEACTIVATED`

**Re-registration cooldown:** The same email cannot be used to register a new account for **72 hours** after deletion. Attempting to do so returns:
```json
{
  "statusCode": 409,
  "message": "This email address cannot be used to register a new account until <date> (72 hours after the previous account was deleted)."
}
```

**After 72 hours:** Re-registration succeeds with a fresh account. The previous deleted account is automatically marked as `ARCHIVED`. Admins can view archived accounts and their full activity history via `GET /admin/archived-users`.

| Event | What happens |
|-------|-------------|
| Account deleted | Email anonymized, status → `DEACTIVATED`, `deletedAt` set |
| Re-register within 72h | Blocked with `409` |
| Re-register after 72h | New account created; old account status → `ARCHIVED` |
| Archived account | User cannot access it; admins can view full history |

---

## Security Notes

- Passwords are hashed with **bcrypt** (12 rounds).
- Refresh tokens are stored as **SHA-256 hashes** in the database.
- Logged-out access tokens are **blacklisted in Redis** until they expire.
- All sessions are invalidated on **logout** and **password reset**.
- Forgot-password and resend-verification endpoints always return the same message to **prevent email enumeration**.
- `PROJECT_OWNER` registration enforces that the **email domain matches the project website domain**.
- Researcher registration is **invite-only** — open self-registration is disabled for this role.
