# Contact Form API Documentation

Base path: `/api/v1`

---

## Contact Endpoints

### Submit Contact Form
**`POST /contact`** — Public · Rate-limited (5 req/hour per IP)

Submits a contact form message. The submission is saved to the database and an email notification is sent to the platform team.

**Request Body:**
```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "subject": "General Inquiry",
  "message": "I have a question about your platform..."
}
```

**Fields:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | Yes | Full name of the contact |
| `email` | string | Yes | Email address for replies |
| `subject` | string | Yes | Brief subject line |
| `message` | string | Yes | Detailed message content |

**Response `200`:**
```json
{
  "message": "Contact form submitted successfully. We will get back to you soon."
}
```

**Error responses:**
- `400` — Validation error (invalid email format, missing required fields)
- `429` — Too many requests (rate limit exceeded)