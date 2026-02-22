# Registration Documentation

## Overview

Web3Broadcast supports **4 distinct user registration types**, each with specific fields and requirements tailored to the user's role in the platform.

---

## Registration Types

### 1. Individual Registration
**Endpoint:** `POST /api/v1/auth/register`

**Description:** For general users who want to browse content, apply for jobs, participate in airdrops, and post articles.

**Request Body:**
```json
{
  "fullName": "John Doe",
  "email": "john.doe@example.com",
  "password": "StrongP@ssw0rd",
  "country": "Nigeria",
  "role": "INDIVIDUAL"
}
```

**Required Fields:**
| Field | Type | Description | Validation |
|-------|------|-------------|------------|
| `fullName` | string | Full name of the user | Max 200 characters |
| `email` | string | Valid email address | Must be unique |
| `password` | string | Account password | Min 8 characters, max 128 |
| `country` | string | Country of residence | Max 100 characters |
| `role` | enum | Must be `"INDIVIDUAL"` | Required |

**Response:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "john.doe@example.com",
      "role": "INDIVIDUAL",
      "status": "PENDING_VERIFICATION"
    },
    "message": "Registration successful. Please check your email to verify your account."
  }
}
```

---

### 2. Publisher Registration
**Endpoint:** `POST /api/v1/auth/register`

**Description:** For content creators and publishers who want to contribute news and articles with enhanced credibility.

**Request Body:**
```json
{
  "fullName": "Jane Smith",
  "email": "jane.smith@publisher.com",
  "password": "StrongP@ssw0rd",
  "country": "United States",
  "role": "PUBLISHER",
  "previousWorkLinks": [
    "https://medium.com/@janesmith/article1",
    "https://blog.example.com/author/jane-smith",
    "https://techcrunch.com/author/jane-smith"
  ]
}
```

**Required Fields:**
| Field | Type | Description | Validation |
|-------|------|-------------|------------|
| `fullName` | string | Full name of the publisher | Max 200 characters |
| `email` | string | Valid email address | Must be unique |
| `password` | string | Account password | Min 8 characters, max 128 |
| `country` | string | Country of residence | Max 100 characters |
| `role` | enum | Must be `"PUBLISHER"` | Required |
| `previousWorkLinks` | string[] | Array of URLs to previous published work | Each URL must be valid |

**Response:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "jane.smith@publisher.com",
      "role": "PUBLISHER",
      "status": "PENDING_VERIFICATION"
    },
    "message": "Publisher registration successful. Your account will be reviewed by our team."
  }
}
```

---

### 3. Project Owner Registration
**Endpoint:** `POST /api/v1/auth/register`

**Description:** For Web3 project owners who want to post jobs, airdrops, ambassador programs, and manage project listings.

**Request Body:**
```json
{
  "fullName": "Alice Johnson",
  "email": "alice@web3project.com",
  "password": "StrongP@ssw0rd",
  "country": "United Kingdom",
  "role": "PROJECT_OWNER",
  "position": "CEO & Founder",
  "projectName": "Web3Broadcast",
  "projectWebsite": "https://web3broadcast.com",
  "projectEmail": "contact@web3broadcast.com",
  "projectLogo": "logos/web3broadcast-logo.png"
}
```

**Required Fields:**
| Field | Type | Description | Validation |
|-------|------|-------------|------------|
| `fullName` | string | Full name of the project owner | Max 200 characters |
| `email` | string | Personal email address | Must be unique |
| `password` | string | Account password | Min 8 characters, max 128 |
| `country` | string | Country of residence | Max 100 characters |
| `role` | enum | Must be `"PROJECT_OWNER"` | Required |
| `position` | string | Position/title in the project | Max 100 characters |
| `projectName` | string | Name of the Web3 project | Max 200 characters |
| `projectWebsite` | string | Official project website URL | Must be valid URL |
| `projectEmail` | string | Project contact email | Must be valid email |

**Optional Fields:**
| Field | Type | Description |
|-------|------|-------------|
| `projectLogo` | string | S3 key or URL to project logo |

**Response:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "alice@web3project.com",
      "role": "PROJECT_OWNER",
      "status": "PENDING_VERIFICATION"
    },
    "message": "Project owner registration successful. Please verify your email to activate your account."
  }
}
```

---

### 4. Researcher Registration
**Endpoint:** `POST /api/v1/auth/register/researcher?token={inviteToken}`

**Description:** For academic researchers and scholars (invite-only) who want to publish research papers on the platform. The invite token is passed as a URL query parameter.

**Request Body:**
```json
{
  "fullName": "Dr. Robert Chen",
  "email": "robert.chen@university.edu",
  "password": "StrongP@ssw0rd",
  "affiliation": "MIT",
  "country": "United States",
  "bio": "Blockchain researcher specializing in consensus mechanisms, scalability solutions, and cryptographic protocols. Published 15+ peer-reviewed papers.",
  "education": "[{\"degree\": \"PhD in Computer Science\", \"institution\": \"MIT\", \"year\": 2020}, {\"degree\": \"MSc in Cryptography\", \"institution\": \"Stanford\", \"year\": 2016}]",
  "orcid": "0000-0002-1825-0097"
}
```

**URL Parameters:**
| Parameter | Type | Description | Required |
|-----------|------|-------------|----------|
| `token` | string | Admin-issued invite token | Yes |

**Required Fields:**
| Field | Type | Description | Validation |
|-------|------|-------------|------------|
| `fullName` | string | Full name with academic title | Max 200 characters |
| `email` | string | Academic/institutional email | Must be unique |
| `password` | string | Account password | Min 8 characters, max 128 |
| `affiliation` | string | Academic or research institution | Max 200 characters |
| `country` | string | Country of residence | Max 100 characters |
| `bio` | string | Professional biography | Max 1000 characters |
| `education` | string | Educational background (JSON string) | Valid JSON array |

**Optional Fields:**
| Field | Type | Description |
|-------|------|-------------|
| `orcid` | string | ORCID identifier (e.g., 0000-0002-1825-0097) |

**Education JSON Format:**
```json
[
  {
    "degree": "PhD in Computer Science",
    "institution": "MIT",
    "year": 2020
  },
  {
    "degree": "MSc in Cryptography",
    "institution": "Stanford University",
    "year": 2016
  }
]
```

**Response:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "robert.chen@university.edu",
      "role": "RESEARCHER",
      "status": "PENDING_VERIFICATION"
    },
    "researcherProfile": {
      "id": "uuid",
      "fullName": "Dr. Robert Chen",
      "affiliation": "MIT"
    },
    "message": "Researcher registration successful. Please verify your email to activate your account."
  }
}
```

---

## Common Response Codes

| Status Code | Description |
|-------------|-------------|
| `201` | Registration successful |
| `400` | Bad request (validation errors) |
| `409` | Conflict (email already exists) |
| `422` | Unprocessable entity (invalid data) |
| `429` | Too many requests (rate limit exceeded) |
| `500` | Internal server error |

---

## Error Response Format

```json
{
  "success": false,
  "error": {
    "statusCode": 400,
    "message": "Validation failed",
    "details": [
      {
        "field": "email",
        "message": "Email already exists"
      },
      {
        "field": "password",
        "message": "Password must be at least 8 characters"
      }
    ]
  }
}
```

---

## Rate Limiting

All registration endpoints are rate-limited to prevent abuse:
- **Limit:** 10 requests per minute per IP address
- **Window:** 60 seconds

---

## Post-Registration Flow

1. **Email Verification**
   - User receives verification email with token
   - Verify via `POST /api/v1/auth/verify-email` with token
   - Account status changes from `PENDING_VERIFICATION` to `ACTIVE`

2. **Profile Completion**
   - Users can update additional profile information via `PATCH /api/v1/users/me`

3. **Role-Specific Access**
   - **Individual:** Can browse, apply for jobs, post articles
   - **Publisher:** Can post news (if approved by admin)
   - **Project Owner:** Can post jobs, airdrops, ambassador programs, project listings
   - **Researcher:** Can upload research papers, manage researcher profile

---

## Validation Rules

### Password Requirements
- Minimum 8 characters
- Maximum 128 characters
- Recommended: Mix of uppercase, lowercase, numbers, and special characters

### Email Requirements
- Must be valid email format
- Must be unique across all users
- Case-insensitive

### URL Requirements (for Publisher & Project Owner)
- Must be valid HTTP/HTTPS URL
- Must include protocol (http:// or https://)

---

## Testing with cURL

### Individual Registration
```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "John Doe",
    "email": "john.doe@example.com",
    "password": "StrongP@ssw0rd",
    "country": "Nigeria",
    "role": "INDIVIDUAL"
  }'
```

### Publisher Registration
```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "Jane Smith",
    "email": "jane.smith@publisher.com",
    "password": "StrongP@ssw0rd",
    "country": "United States",
    "role": "PUBLISHER",
    "previousWorkLinks": [
      "https://medium.com/@janesmith/article1",
      "https://blog.example.com/author/jane-smith"
    ]
  }'
```

### Project Owner Registration
```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "Alice Johnson",
    "email": "alice@web3project.com",
    "password": "StrongP@ssw0rd",
    "country": "United Kingdom",
    "role": "PROJECT_OWNER",
    "position": "CEO",
    "projectName": "Web3Broadcast",
    "projectWebsite": "https://web3broadcast.com",
    "projectEmail": "contact@web3project.com"
  }'
```

### Researcher Registration
```bash
curl -X POST "http://localhost:3000/api/v1/auth/register/researcher?token=researcher-invite-token-xyz" \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "Dr. Robert Chen",
    "email": "robert.chen@university.edu",
    "password": "StrongP@ssw0rd",
    "affiliation": "MIT",
    "country": "United States",
    "bio": "Blockchain researcher specializing in consensus mechanisms.",
    "education": "[{\"degree\": \"PhD in Computer Science\", \"institution\": \"MIT\", \"year\": 2020}]",
    "orcid": "0000-0002-1825-0097"
  }'
```

---

## Security Considerations

1. **Password Hashing:** All passwords are hashed using bcrypt before storage
2. **Email Verification:** Required before account activation
3. **Rate Limiting:** Prevents brute force and spam registrations
4. **Input Validation:** All fields are validated and sanitized
5. **Invite-Only Researcher Registration:** Requires admin-issued token

---

## FAQ

**Q: Can I change my role after registration?**  
A: No, roles are permanent. You need to create a new account with a different email for a different role.

**Q: What happens if I don't verify my email?**  
A: Your account remains in `PENDING_VERIFICATION` status and you cannot access protected features.

**Q: How do I get a researcher invite token?**  
A: Contact the platform administrator at admin@web3broadcast.com to request an invitation. The token will be sent via email with a registration link (e.g., `https://web3broadcast.com/register/researcher?token=xyz`).

**Q: Can a Project Owner have multiple projects?**  
A: Yes, after registration, you can create multiple project listings under your account.

**Q: Are previous work links verified for Publishers?**  
A: Yes, admin team reviews publisher applications and may verify the authenticity of submitted work.

---

## Support

For registration issues or questions:
- **Email:** support@web3broadcast.com
- **Documentation:** https://docs.web3broadcast.com
- **API Status:** https://status.web3broadcast.com
