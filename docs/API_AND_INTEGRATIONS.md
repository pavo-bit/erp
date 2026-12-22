# SSVM ERP — API Architecture & Integrations Specification

**Canonical document:** `docs/API_AND_INTEGRATIONS.md`

---

## 1. API Architecture & Conventions

### 1.1 Organization & Versioning
The backend API exposes **428 endpoint declarations across 36 route files** mounted in `ssvm-backend/src/app.ts`:
- Primary prefix: `/api/v1/`
- Legacy alias prefix: `/api/` (maintained for backward compatibility with frontend clients)
- Content-Type: `application/json` (with standard `multipart/form-data` for file uploads)

### 1.2 Unified Response Envelope
All API endpoints adhere to standard response envelopes:
```typescript
// Standard Success Response (HTTP 200 / 201)
{
  "success": true,
  "data": { ... },
  "message"?: "Optional user-facing notification"
}

// Standard Error Response (HTTP 4xx / 5xx)
{
  "success": false,
  "error": "Short human-readable error description",
  "details"?: { ... } // Optional validation field errors
}
```

### 1.3 Pagination & Sorting
Standard query parameters: `?page=1&limit=20&sortBy=createdAt&sortOrder=desc&search=term`.
```typescript
{
  "success": true,
  "data": [ ... ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "totalCount": 150,
    "totalPages": 8
  }
}
```

---

## 2. API Security Tiers & Route Matrix Summary

All 428 endpoints are classified into five security tiers:

| Tier | Name | Endpoints | Security Enforcement & Middleware |
| :---: | :--- | :---: | :--- |
| **Tier 1** | **Session Authenticated** | **400** | `authenticate` + `requireSchoolAccess()` + `requireRole(...)` + `requireModule(...)`. Validates session JWT, injects tenant context. |
| **Tier 2** | **Independent Machine Auth** | **3** | Dedicated API keys: `POST /api/v1/attendance/biometric/event` (`x-device-token`), `POST /api/v1/admin/transport/vehicles/:id/telemetry` (`x-vehicle-token`). |
| **Tier 3** | **Token / Challenge Lifecycle** | **5** | Session initiation and 2FA tokens: `POST /api/v1/auth/login`, `POST /api/v1/auth/verify-2fa`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`. |
| **Tier 4** | **Public Anonymous Ingestion** | **14** | Public lead capture: `POST /api/v1/admissions/apply`, `POST /api/v1/auth/alumni/register`, `POST /api/v1/payments/create-order` (public invoice query), `GET /api/v1/notices/public`. Protected by Cloudflare Turnstile bot verification and rate limiters. |
| **Tier 5** | **Internal Diagnostics** | **6** | Diagnostic probes: `GET /api/health`, `GET /api/v1/health/liveness`, `GET /api/v1/health/readiness`, `GET /api/v1/health/deep`, `GET /api/v1/health/database-identity`, `GET /metrics`. Restricted to cluster loopback or `SUPER_ADMIN`. |

---

## 3. External Integrations

### 3.1 Payment Gateway Integration (Razorpay)
- **Order Creation (`POST /api/v1/payments/create-order`):**
  - Accepts `invoiceId` or `studentId`.
  - Creates a Razorpay Order via `razorpay.orders.create({ amount: amountInPaise, currency: "INR", receipt: ... })`.
  - Returns `orderId`, `amount`, and `currency`.
- **Payment Verification (`POST /api/v1/payments/verify`):**
  - Accepts `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature`.
  - Verifies HMAC-SHA256 signature using `RAZORPAY_KEY_SECRET`.
  - Updates invoice status to `PAID`, posts double-entry ledger entries.
- **Webhook Ingestion (`POST /api/v1/payments/webhook`):**
  - Validates `x-razorpay-signature` against raw request body using HMAC-SHA256.
  - Implements distributed Redis locking (`redlock:pay:<paymentId>`) for replay protection.
  - Gracefully handles `payment.captured` and `payment.failed`.

### 3.2 SMS & Communications Gateway Adapter
- **Architecture:** Interface-driven adapter pattern (`src/services/sms.service.ts`).
- **Active Adapters:**
  - `MockSmsProvider`: Active in development and automated testing; records sent SMS to memory and outbox table.
  - `Msg91Provider` / `Fast2SmsProvider`: Production cellular delivery with DLT template ID support.
- **Fail-Closed Fallback:** If SMS provider credentials are absent, notifications queue cleanly in `OutboxEvent` with status `QUEUED` without breaking student transactions.

### 3.3 File & Object Storage Adapter
- **Architecture:** Unified storage interface (`src/lib/storage.ts`).
- **Active Adapters:**
  - `LocalStorageAdapter`: Active in local environment; writes to secure local disk directories with path traversal protection.
  - `S3StorageAdapter`: AWS S3 / MinIO client using `@aws-sdk/client-s3` with presigned upload and download URLs.

### 3.4 IoT Biometric Hardware Integration
- **Endpoint:** `POST /api/v1/attendance/biometric/event`
- **Supported Verification Modes:** `FINGERPRINT_ON_DEVICE`, `RFID_CARD`, `FACE_ON_DEVICE`.
- **Deduplication:** Events checked against Redis key `bio:evt:<eventId>` with 24-hour TTL to prevent hardware resend duplicates.

### 3.5 IoT GPS Fleet Telemetry Integration
- **Endpoint:** `POST /api/v1/admin/transport/vehicles/:id/telemetry`
- **Payload:** Latitude, longitude, speed, fuel level, ignition status, timestamp.
- **Geofencing:** Evaluates vehicle distance against defined stop coordinates and triggers automated arrival notifications.

## Consolidated API contracts

### Module entitlements

The documented entitlement contract includes:

- `GET /api/v1/schools/me/modules` — discover entitlements for the authenticated school context.
- `GET /api/v1/schools/:id/modules` — Super Admin inspection of target-school entitlements.
- `PATCH /api/v1/schools/:id/modules/:moduleCode` — Super Admin entitlement mutation subject to core-module and dependency rules.

Server-resolved identity and tenant context are authoritative; a client-supplied school identifier must not override the authenticated context.

### Bulk import and admissions

The general bulk-import route family is under `/api/v1/admin/import/*`; the admission bulk workflow is under `/api/v1/admin/admissions/bulk`. The staged workflow is template selection, parsing, column mapping, validation, duplicate review, preview, transactional commit and job/audit history.

### Platform settings (`PLT-01..PLT-07`)

Global platform configuration endpoints under `/api/v1/platform/settings` (distinct from school-level `/api/v1/admin/saas-settings`):

- `GET /api/v1/platform/settings` — returns effective global settings, defaults, override flags, sensitivity metadata, and current optimistic-concurrency `version`.
- `PUT /api/v1/platform/settings` — validates allowlisted editable keys (`BRANDING`, `FEATURES`), enforces `expectedVersion` (`409 VERSION_CONFLICT` on stale updates), persists to `app_configurations` + `config_history` + global `audit_logs` (`schoolId: null`), and invalidates the Redis cache post-commit.
- `POST /api/v1/platform/settings/reset` — resets specified or all editable keys back to registry defaults with `expectedVersion` concurrency protection.
- `GET /api/v1/platform/settings/history` — returns recent global `ConfigHistory` entries.

All four endpoints require `SUPER_ADMIN` + `PLATFORM` audience; `PUT` and `POST /reset` additionally require an MFA-verified session (`mfaVerified === true`) or a valid step-up TOTP `mfaCode`. Read-only `platform.security.*` invariants return `403 READ_ONLY_SETTING`.

### OpenAPI

The repository-level `ssvm_openapi_documentation.json` is the API reference artifact. Validate it against currently mounted routes before treating endpoint totals or route descriptions in historical reports as current.

---

Current implementation state and commit-specific verification are maintained in [PROJECT_STATUS.md](PROJECT_STATUS.md).