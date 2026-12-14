# File Storage API Documentation

Base path: `/api/v1`

The Storage module provides secure file upload and download functionality using S3-compatible object storage. All operations require authentication.

---

## Table of Contents

- [Allowed Folders](#allowed-folders)
- [Endpoints](#endpoints)
  - [Request Upload URL](#request-upload-url)
  - [Request Download URL](#request-download-url)
  - [Delete File](#delete-file)
- [Upload Workflow](#upload-workflow)

---

## Allowed Folders

The following folders are used for file uploads:

- `avatars` — User profile pictures
- `articles` — Article cover images and attachments
- `projects` — Project logos and images
- `jobs` — Job-related files and images
- `ambassadors` — Ambassador profile images
- `research` — Research paper files and images
- `banners` — Site banners and promotional images
- `resumes` — User resume/CV files
- `message-attachments` — Files attached to messages

`folder` must be one or two lowercase segments (letters, digits, hyphens). `exports` and `form-submissions` are
reserved for the server.

### Ownership and access rules

- Keys are created as `<folder>/<uploaderId>/<uuid>.<ext>`. The extension comes from `contentType`, not the filename.
- **Delete:** only the uploader (or an admin) may delete a key. Keys from before this format are admin-only.
- **Download links:** personal files (`resumes`, `exports`, `form-submissions`) are signed only for their owner
  (for `form-submissions`, the form's owner) or an admin; links last 10 minutes.
- **Size:** `maxSizeMb` can only lower the server limit: images 10 MB, audio 25 MB, PDF 50 MB, video 100 MB.
- **Messages:** attachments must be keys the sender uploaded.

---

## Endpoints

### Request Upload URL

**`POST /storage/presigned-upload`** — 🔒 Requires Bearer Token

Requests a pre-signed upload URL for direct file upload to S3. The client receives a temporary URL to upload the file directly to storage.

**Request Body:**
```json
{
  "folder": "articles",
  "filename": "cover-image.jpg",
  "contentType": "image/jpeg",
  "maxSizeMb": 5
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `folder` | string | Yes | Target folder (see allowed folders above) |
| `filename` | string | Yes | Original filename |
| `contentType` | string | Yes | MIME type (e.g. `image/jpeg`, `application/pdf`) |
| `maxSizeMb` | number | No | Maximum file size in MB (default: 10) |

**Response `200`:**
```json
{
  "uploadUrl": "https://storage.example.com/presigned-url...",
  "key": "articles/cover-image-uuid.jpg"
}
```

| Field | Type | Description |
|-------|------|-------------|
| `uploadUrl` | string | Pre-signed URL for direct upload |
| `key` | string | Storage key to save in database |

**Error responses:**
- `400` — Invalid folder, content type, or size limit exceeded
- `401` — Unauthorized
- `403` — Invalid or disallowed folder

---

### Request Download URL

**`GET /storage/presigned-download`** — 🔒 Requires Bearer Token

Requests a pre-signed download URL for accessing private files. The URL expires after a few minutes.

**Query Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `key` | string | **Required.** S3 storage key |

**Example Request:**
```
GET /api/v1/storage/presigned-download?key=articles/cover-image-uuid.jpg
```

**Response `200`:**
```json
{
  "url": "https://storage.example.com/download-url..."
}
```

**Error responses:**
- `400` — Missing key parameter
- `401` — Unauthorized
- `404` — File not found

---

### Delete File

**`DELETE /storage`** — 🔒 Requires Bearer Token

Permanently deletes a file from storage. This operation is irreversible.

**Request Body:**
```json
{
  "key": "articles/old-cover-image.jpg"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `key` | string | Yes | Storage key of file to delete |

**Response `200`:**
```json
{ "message": "File deleted" }
```

**Error responses:**
- `400` — Missing key parameter
- `401` — Unauthorized
- `404` — File not found

---

## Upload Workflow

The complete file upload process follows these steps:

### 1. Request Upload URL
Client calls `POST /storage/presigned-upload` with file metadata:
```json
{
  "folder": "articles",
  "filename": "my-article-cover.jpg",
  "contentType": "image/jpeg",
  "maxSizeMb": 5
}
```

### 2. Receive Pre-signed URL
Server validates the request and returns:
```json
{
  "uploadUrl": "https://storage.example.com/upload/...",
  "key": "articles/my-article-cover-uuid.jpg"
}
```

### 3. Upload File Directly
Client performs a `PUT` request to the `uploadUrl` with the file binary data:
```bash
curl -X PUT "https://storage.example.com/upload/..." \
  -H "Content-Type: image/jpeg" \
  --data-binary @my-article-cover.jpg
```

**Important:** No authentication headers are needed for the S3 upload — the URL contains all necessary credentials.

### 4. Save Storage Key
Client saves the returned `key` in the API (e.g., as `coverImageKey` in article creation):
```json
{
  "title": "My Article",
  "content": "...",
  "coverImageKey": "articles/my-article-cover-uuid.jpg"
}
```

### 5. Access File
To display the file, request a download URL via `GET /storage/presigned-download?key=...` and use the returned URL in `<img>` tags or downloads.