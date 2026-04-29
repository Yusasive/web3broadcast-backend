# Internal Messaging API

## Overview

The Internal Messaging API provides a real-time messaging system for conversations between users. All endpoints require Bearer Token authentication.

Base path: `/api/v1`  
Controller prefix: `/messages` (or `/conversations`)

## Table of Contents

- [**POST /messages/conversations**](#post-messagesconversations)
- [**GET /messages/conversations**](#get-messagesconversations)
- [**GET /messages/conversations/:id/messages**](#get-messagesconversationsidmessages)
- [**POST /messages/conversations/:id/messages**](#post-messagesconversationsidmessages)
- [**DELETE /messages/conversations/:id/messages/:messageId**](#delete-messagesconversationsidmessagesmessageid)
- [**WebSocket Events**](#websocket-events)

## Endpoints

### **POST /messages/conversations**

**Description:** Start or retrieve a conversation with another user. If a conversation between the two users already exists, returns the existing one.

**Method:** POST  
**Path:** `/api/v1/messages/conversations`  
**Authentication:** Bearer Token  
**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| recipientId | string | Yes | ID of the user to start conversation with |

**Response:**

| Field | Type | Description |
|-------|------|-------------|
| id | string | Conversation UUID |
| participants | array | Array of participant objects |
| createdAt | string | ISO timestamp of conversation creation |

**Example Request:**

```json
{
  "recipientId": "user-uuid"
}
```

**Example Response:**

```json
{
  "id": "conv-uuid",
  "participants": [
    { "id": "user-uuid-1", "profile": { "firstName": "Alice" } },
    { "id": "user-uuid-2", "profile": { "firstName": "Bob" } }
  ],
  "createdAt": "2026-01-01T12:00:00.000Z"
}
```

**Error Responses:**

- `400` — Invalid recipient ID
- `401` — Unauthorized
- `404` — Recipient not found

### **GET /messages/conversations**

**Description:** List all conversations for the authenticated user. Returns conversations sorted by last message timestamp, newest first.

**Method:** GET  
**Path:** `/api/v1/messages/conversations`  
**Authentication:** Bearer Token  
**Parameters:** None

**Response:** Array of conversation objects

| Field | Type | Description |
|-------|------|-------------|
| id | string | Conversation UUID |
| participants | array | Array of participant objects with profile info |
| lastMessage | object | Preview of the last message (body, sentAt) |
| unreadCount | number | Number of unread messages in this conversation |

**Example Response:**

```json
[
  {
    "id": "conv-uuid",
    "participants": [
      { "id": "user-uuid", "profile": { "firstName": "Alice" } }
    ],
    "lastMessage": {
      "body": "Hey, are you still hiring?",
      "sentAt": "2026-01-01T12:00:00.000Z"
    },
    "unreadCount": 2
  }
]
```

**Error Responses:**

- `401` — Unauthorized

### **GET /messages/conversations/:id/messages**

**Description:** Get all messages in a conversation (paginated). Returns messages in chronological order. Marks unread messages as read automatically on fetch.

**Method:** GET  
**Path:** `/api/v1/messages/conversations/:id/messages`  
**Authentication:** Bearer Token  
**Parameters:**

- `id` (path): Conversation UUID

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| page | number | 1 | Page number for pagination |
| limit | number | 20 | Number of messages per page |

**Response:** Paginated array of message objects

**Example Response:**

```json
{
  "data": [
    {
      "id": "msg-uuid",
      "body": "Hello, I'm interested in the position",
      "senderId": "user-uuid",
      "sentAt": "2026-01-01T12:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

**Error Responses:**

- `401` — Unauthorized
- `403` — Not a participant in the conversation
- `404` — Conversation not found

### **POST /messages/conversations/:id/messages**

**Description:** Send a message in a conversation. Triggers a real-time WebSocket event to other participants.

**Method:** POST  
**Path:** `/api/v1/messages/conversations/:id/messages`  
**Authentication:** Bearer Token  
**Parameters:**

- `id` (path): Conversation UUID

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| body | string | Yes | Message content |

**Response:**

| Field | Type | Description |
|-------|------|-------------|
| id | string | Message UUID |
| body | string | Message content |
| senderId | string | ID of the message sender |
| sentAt | string | ISO timestamp when message was sent |

**Example Request:**

```json
{
  "body": "Hello!"
}
```

**Example Response:**

```json
{
  "id": "msg-uuid",
  "body": "Hello!",
  "senderId": "user-uuid",
  "sentAt": "2026-01-01T12:00:00.000Z"
}
```

**Error Responses:**

- `400` — Invalid request body
- `401` — Unauthorized
- `403` — Not a participant in the conversation
- `404` — Conversation not found

### **DELETE /messages/conversations/:id/messages/:messageId**

**Description:** Delete (soft) a message. Only the message sender can delete their own messages.

**Method:** DELETE  
**Path:** `/api/v1/messages/conversations/:id/messages/:messageId`  
**Authentication:** Bearer Token  
**Parameters:**

- `id` (path): Conversation UUID
- `messageId` (path): Message UUID

**Response:** `204 No Content`

**Error Responses:**

- `401` — Unauthorized
- `403` — Not the message sender or not a participant
- `404` — Conversation or message not found

## WebSocket Events

Real-time messaging events are delivered via WebSocket connection.

**Connection:** `ws://host/socket.io?token=<JWT>`

### `new_message`

Emitted when a new message is received in any of the user's conversations.

**Payload:**

```json
{
  "conversationId": "conv-uuid",
  "message": {
    "id": "msg-uuid",
    "body": "Hello!",
    "senderId": "user-uuid",
    "sentAt": "2026-01-01T12:00:00.000Z"
  }
}
```

### `conversation_read`

Emitted when the other participant reads messages in a conversation.

**Payload:**

```json
{
  "conversationId": "conv-uuid",
  "readAt": "2026-01-01T12:05:00.000Z"
}
```