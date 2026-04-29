# IP Geolocation API

## Overview

The IP Geolocation API detects the caller's country based on their IP address. This is useful for auto-populating country fields on registration forms.

Base path: `/api/v1`  
Controller prefix: `/geo`  
All endpoints are public.

## Table of Contents

- [**GET /geo/detect**](#get-geodetect)

## Endpoints

### **GET /geo/detect**

**Description:** Detects the caller's country based on their IP address.

**Method:** GET  
**Path:** `/api/v1/geo/detect`  
**Authentication:** Public  
**Parameters:** None

**Response:**

| Field | Type | Description |
|-------|------|-------------|
| country | string | Full country name |
| countryCode | string | ISO country code (e.g., "US", "GB") |
| ip | string | The detected IP address |

**Example Response:**

```json
{
  "country": "United States",
  "countryCode": "US",
  "ip": "192.168.1.1"
}
```

**Error Response:**

If detection fails (e.g., local IP):

```json
{
  "country": "Unknown",
  "countryCode": null,
  "ip": "127.0.0.1"
}
```

**Notes:**

- No authentication required
- Automatically detects IP from request headers, supporting proxies