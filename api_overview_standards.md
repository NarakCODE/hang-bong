# HRMS REST API — Overview & Engineering Standards

**Version:** `v1`  
**Base URL:** `https://api.example-hr.com/api/v1`  
**Media Type:** `application/json; charset=utf-8`

---

## 1. Architecture & Multi-Tenancy

Every API request operates within a strictly isolated tenant boundary enforced by both JWT claims and PostgreSQL Row-Level Security (RLS).

### Authentication
Authenticate requests using an OAuth 2.0 / OIDC Bearer token issued via standard login, Enterprise SAML SSO, or Machine-to-Machine (M2M) client credentials.

```http
Authorization: Bearer <access_token>
X-Tenant-Id: ten_01J8A2K9M1
```

* If `X-Tenant-Id` is provided, it **must** match the `org_id` claim inside the verified JWT (or be authorized via an agency/multi-entity token). Mismatches return `403 Forbidden`.

### Standard Request Headers

| Header | Required | Description |
| :--- | :--- | :--- |
| `Authorization` | Yes | `Bearer <jwt>` |
| `X-Tenant-Id` | Conditional | Required for multi-entity tokens to select active legal entity/tenant |
| `Idempotency-Key` | Conditional | UUIDv4/ULID required on `POST` mutations with financial or lifecycle side effects (hiring, payroll runs, disbursements, bulk imports). Retained for 24 hours. |
| `X-Request-Id` | Optional | Client-supplied correlation ID echoed in responses and audit logs |

---

## 2. Authorization (RBAC / ABAC) & PII Masking

Permissions follow the format `<module>:<resource>:<action>:<scope>`.

| Scope Level | Meaning |
| :--- | :--- |
| `self` | Authenticated employee's own records only |
| `direct_reports` | Employees where `manager_id == actor.employee_id` |
| `department` | All employees within the actor's assigned department tree |
| `entity` | All employees within a specific legal entity/subsidiary |
| `all` | Full tenant access (HR Admin / Global Admin) |

### Field-Level PII Masking
Sensitive fields (`national_id`, `tax_id`, `bank_account_number`, `base_salary`) are **masked by default** unless the caller holds the explicit sensitive-read scope (e.g., `payroll:bank_details:read`).

```json
{
  "bank_account": {
    "bank_name": "ABA Bank",
    "account_number": "****-****-4821",
    "masked": true
  }
}
```

---

## 3. Core Design Patterns

### Effective Dating
HR state changes (promotions, transfers, salary adjustments) carry an `effective_date` (`YYYY-MM-DD`) rather than overwriting current records.
* **Point-in-time queries:** Endpoints supporting historical or future views accept `?as_of_date=YYYY-MM-DD` (defaults to today in the tenant's primary timezone).
* **Immutability:** Past effective-dated records are never mutated in place; corrections append a superseding entry with an audit reason.

### State-Transition Actions
Workflow resources (`leave-requests`, `timesheets`, `payroll-runs`, `applications`) do **not** allow arbitrary status overrides via `PATCH`. State changes occur exclusively through explicit action endpoints:

* `POST /v1/leave-requests/:id/approve`
* `POST /v1/leave-requests/:id/reject`
* `POST /v1/payroll-runs/:id/finalize`

### Money & Decimal Representation
To prevent IEEE-754 floating-point drift, all monetary amounts, tax rates, and leave day units are serialized as **decimal strings** accompanied by ISO-4217 currency codes.

```json
{
  "amount": "2450.5000",
  "currency": "USD"
}
```

### Resource Identifiers
All primary keys use prefixed ULIDs for chronological sortability and unambiguous debugging:

| Prefix | Resource | Prefix | Resource |
| :--- | :--- | :--- | :--- |
| `ten_` | Tenant / Organization | `lvr_` | Leave Request |
| `emp_` | Employee | `pyr_` | Payroll Run |
| `dep_` | Department | `psl_` | Payslip |
| `att_` | Attendance Log | `app_` | Job Application |
| `tms_` | Timesheet | `job_` | Async Background Job |

---

## 4. Pagination, Filtering & Sorting

All list endpoints use **opaque cursor-based pagination** to guarantee consistency under high write throughput.

```http
GET /api/v1/employees?department_id=dep_01J8...&status=active&limit=50&cursor=eyJpZCI6ImVtcF8wMUp...
```

### Standard Collection Envelope

```json
{
  "data": [
    { "id": "emp_01J9X8K2M4", "first_name": "Sokha", "last_name": "Chan" }
  ],
  "meta": {
    "pagination": {
      "limit": 50,
      "has_more": true,
      "next_cursor": "eyJpZCI6ImVtcF8wMUo5WDhLMk00In0="
    },
    "request_id": "req_01JA19F4X2"
  }
}
```

---

## 5. Asynchronous Operations (`202 Accepted`)

Long-running tasks (payroll gross-to-net calculations, bulk CSV imports, ZIP payslip exports) return `202 Accepted` immediately with a pollable job resource.

```json
{
  "job": {
    "id": "job_01JA02R9W8",
    "type": "payroll.calculate",
    "status": "queued",
    "poll_url": "/api/v1/jobs/job_01JA02R9W8",
    "created_at": "2026-11-25T02:15:00Z"
  }
}
```

---

## 6. Error Format (RFC 9457 Problem Details)

All `4xx` and `5xx` responses return `application/problem+json`.

```json
{
  "type": "https://api.example-hr.com/errors/leave-insufficient-balance",
  "title": "Insufficient leave balance",
  "status": 422,
  "code": "LEAVE_INSUFFICIENT_BALANCE",
  "detail": "Requested 5.0 days exceeds available balance of 3.5 days as of 2026-12-21.",
  "instance": "/api/v1/leave-requests",
  "request_id": "req_01JA19G7K1",
  "errors": [
    {
      "field": "end_date",
      "code": "EXCEEDS_BALANCE",
      "message": "Reduce request by at least 1.5 working days."
    }
  ]
}
```

### Standard Domain Error Codes

| HTTP Status | `code` | Meaning |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Schema validation failed; inspect `errors[]` |
| `401` | `UNAUTHORIZED` | Missing, expired, or invalid Bearer token |
| `403` | `FORBIDDEN_SCOPE` | Actor lacks RBAC scope for this tenant/employee/field |
| `404` | `RESOURCE_NOT_FOUND` | Resource does not exist or is outside actor's visibility |
| `409` | `IDEMPOTENCY_CONFLICT` | Same `Idempotency-Key` reused with a different request payload |
| `409` | `STATE_TRANSITION_INVALID` | Action not allowed from the resource's current state |
| `409` | `DATE_RANGE_OVERLAP` | Effective dates or leave dates overlap an existing active record |
| `422` | `LEAVE_INSUFFICIENT_BALANCE` | Leave policy prohibits negative balance |
| `422` | `PAYROLL_RUN_LOCKED` | Cannot modify entries once payroll run is `finalized` |
| `429` | `RATE_LIMIT_EXCEEDED` | Retry after the duration in `Retry-After` header |

---

## 7. Rate Limiting

All responses include rate-limit metadata headers:

```http
X-RateLimit-Limit: 600
X-RateLimit-Remaining: 584
X-RateLimit-Reset: 1795488000
```

---

## 8. Webhooks & Domain Events

Outbound webhooks are dispatched asynchronously via a transactional outbox with exponential backoff (up to 72 hours).

### Signature Verification
Every delivery includes an HMAC-SHA256 signature header computed over `<timestamp>.<raw_json_body>` using your webhook signing secret:

```http
X-HRMS-Event: employee.hired
X-HRMS-Delivery-Id: dlv_01JA20M4Q8
X-HRMS-Timestamp: 1795487500
X-HRMS-Signature: v1=8f9a1c3d...
```

### Core Event Catalog

| Event Name | Trigger |
| :--- | :--- |
| `employee.hired` | New employee created or ATS candidate converted |
| `employee.job_changed` | Effective-dated promotion or department transfer activates |
| `employee.terminated` | Employee offboarding initiated (triggers SSO/IT revocation) |
| `leave.request.approved` | Leave approved and balance deducted |
| `timesheet.approved` | Manager approved timesheet for payroll inclusion |
| `payroll.run.finalized` | Payroll locked, payslips generated, accounting export ready |