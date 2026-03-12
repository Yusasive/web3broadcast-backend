# Authentication Documentation

## Overview
Web3Broadcast uses JWT-based authentication with refresh token rotation and optional Multi-Factor Authentication (MFA) for administrators.

---

## 1. Registration

### Individual Registration
**Endpoint:** `POST /api/v1/auth/register`
**Payload:**
```json
{
  "firstName": "John",
  "lastName": "Doe",
  "email": "john.doe@example.com",
  "password": "StrongP@ssw0rd",
  "country": "Nigeria",
  "role": "INDIVIDUAL"
}
```

### Publisher Registration
**Endpoint:** `POST /api/v1/auth/register`
**Payload:**
```json
{
  "firstName": "Jane",
  "lastName": "Smith",
  "email": "jane.smith@publisher.com",
  "password": "StrongP@ssw0rd",
  "country": "United States",
  "role": "PUBLISHER",
  "previousWorkLinks": ["https://medium.com/@janesmith/article1"]
}
```

### Project Owner Registration
**Endpoint:** `POST /api/v1/auth/register`
**Payload:**
```json
{
  "firstName": "Alice",
  "lastName": "Johnson",
  "email": "alice@web3project.com",
  "password": "StrongP@ssw0rd",
  "country": "United Kingdom",
  "role": "PROJECT_OWNER",
  "position": "CEO",
  "projectName": "Web3Project",
  "projectWebsite": "https://web3project.com",
  "projectEmail": "contact@web3project.com"
}
```

### Researcher Registration (Invite-Only)
**Endpoint:** `POST /api/v1/auth/register/researcher?token={inviteToken}`
**Payload:**
```json
{
  "fullName": "Dr. Robert Chen",
  "email": "robert.chen@university.edu",
  "password": "StrongP@ssw0rd",
  "affiliation": "MIT",
  "country": "United States",
  "bio": "Blockchain researcher specializing in consensus mechanisms.",
  "education": "[{\"degree\": \"PhD in Computer Science\", \"institution\": \"MIT\", \"year\": 2020}]"
}
```

---

## 2. Login & Session Management

### Login
**Endpoint:** `POST /api/v1/auth/login`
**Payload:**
```json
{
  "email": "user@example.com",
  "password": "StrongP@ssw0rd",
  "totpCode": "123456" 
}
```
*Note: `totpCode` is only required for ADMIN accounts with MFA enabled.*

**Response:**
Sets `refreshToken` as an `httpOnly` cookie and returns:
```json
{
  "accessToken": "jwt_token",
  "user": { "id": "uuid", "email": "user@example.com", "role": "INDIVIDUAL" ... }
}
```

### Refresh Token
**Endpoint:** `POST /api/v1/auth/refresh`
**Payload:** None (Uses `refreshToken` cookie)
**Response:** Updates `refreshToken` cookie and returns new `accessToken`.

### Logout
**Endpoint:** `POST /api/v1/auth/logout`
**Auth:** Bearer Token
**Response:** Clears `refreshToken` cookie and blacklists the current session.

---

## 3. Email Verification

### Verify Email
**Endpoint:** `POST /api/v1/auth/verify-email`
**Payload:** `{ "token": "verification_token" }`

### Resend Verification
**Endpoint:** `POST /api/v1/auth/resend-verification`
**Payload:** `{ "email": "user@example.com" }`

---

## 4. Password Recovery

### Forgot Password
**Endpoint:** `POST /api/v1/auth/forgot-password`
**Payload:** `{ "email": "user@example.com" }`

### Reset Password
**Endpoint:** `POST /api/v1/auth/reset-password`
**Payload:**
```json
{
  "token": "reset_token",
  "newPassword": "NewStrongP@ssw0rd"
}
```

---

## 5. Multi-Factor Authentication (MFA)

### Setup MFA
**Endpoint:** `POST /api/v1/auth/mfa/setup`
**Auth:** Bearer Token
**Response:** Returns a QR code URL or secret key to be added to an authenticator app.

### Verify & Enable MFA
**Endpoint:** `POST /api/v1/auth/mfa/verify`
**Auth:** Bearer Token
**Payload:** `{ "totpCode": "123456" }`

---

## Rate Limiting
- **Registration/Login:** 10 requests / 60s
- **Verification Resend:** 3 requests / 60s
- **Password Reset Request:** 5 requests / 60s
