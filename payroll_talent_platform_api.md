# HRMS REST API — Payroll, Talent & Platform Governance

---

## Module 4: Compensation & Payroll

### Payroll Run State Machine

```text
  [draft] ──calculate──▶ [calculating] ──▶ [in_review] ──approve──▶ [approved] ──finalize──▶ [finalized]
                                                │                                                │
                                          (re-calculate)                                       (immutable)
                                                ▼
                                          [calculating]
```

### Endpoint Summary

| Method | Path | Scope Required | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/employees/:id/compensations` | `compensation:read:*` | List effective-dated salary & recurring allowances |
| `POST` | `/v1/employees/:id/compensations` | `compensation:write:entity` | Schedule salary revision or allowance change |
| `POST` | `/v1/payroll-runs` | `payroll:write:entity` | Initialize a regular or off-cycle pay run (`Idempotency-Key`) |
| `POST` | `/v1/payroll-runs/:id/calculate` | `payroll:write:entity` | Enqueue async gross-to-net calculation (`202 Accepted`) |
| `GET` | `/v1/payroll-runs/:id/entries` | `payroll:read:entity` | Inspect per-employee pay items & variance anomalies |
| `PATCH` | `/v1/payroll-runs/:id/entries/:entryId` | `payroll:write:entity` | Add one-off bonus, reimbursement, or deduction (`draft`/`in_review` only) |
| `POST` | `/v1/payroll-runs/:id/approve` | `payroll:approve:entity` | Finance/HR sign-off prior to disbursement |
| `POST` | `/v1/payroll-runs/:id/finalize` | `payroll:finalize:entity` | Lock run permanently, generate payslips & emit `payroll.run.finalized` |
| `GET` | `/v1/payroll-runs/:id/bank-file` | `payroll:bank_details:read` | Download bank transfer file (ABA / NACHA / SEPA / CSV) |
| `GET` | `/v1/payslips` | `payslips:read:*` | List employee payslips |
| `GET` | `/v1/payslips/:id/download` | `payslips:read:*` | Issue short-lived (60s) pre-signed PDF URL |

---

### `POST /v1/payroll-runs` — Initialize Pay Run

**Headers:** `Idempotency-Key: <uuid>`

```json
// Request
{
  "legal_entity_id": "ent_01J8B1K2P9",
  "pay_group_id": "pg_monthly_kh_usd",
  "run_type": "regular",
  "period_start": "2026-11-01",
  "period_end": "2026-11-30",
  "pay_date": "2026-11-30"
}
```

```json
// Response (201 Created)
{
  "data": {
    "id": "pyr_01JA25K8M1",
    "status": "draft",
    "run_type": "regular",
    "period_start": "2026-11-01",
    "period_end": "2026-11-30",
    "pay_date": "2026-11-30",
    "currency": "USD",
    "employee_count": 142
  }
}
```

---

### `POST /v1/payroll-runs/:id/calculate` — Run Gross-to-Net Engine

Snapshots approved timesheets, unpaid leave deductions, effective compensation, statutory taxes, and social security contributions.

```json
// Response (202 Accepted)
{
  "job": {
    "id": "job_01JA25M9Q2",
    "type": "payroll.calculate",
    "status": "queued",
    "poll_url": "/api/v1/jobs/job_01JA25M9Q2"
  }
}
```

---

### `GET /v1/payroll-runs/:id/entries` — Inspect Line Items & Variance

**Query Parameters:** `anomaly_only=true`, `department_id`, `cursor`, `limit`

```json
// Response (200 OK)
{
  "data": [
    {
      "id": "pye_01JA25R1Z9",
      "employee_id": "emp_01JA21K9P4",
      "currency": "USD",
      "gross_pay": "3250.0000",
      "total_deductions": "312.5000",
      "net_pay": "2937.5000",
      "employer_contributions": "97.5000",
      "variance_vs_prior_run_pct": "8.33",
      "anomaly_flags": ["VARIANCE_OVER_5_PCT"],
      "line_items": [
        { "code": "BASE_SALARY", "category": "earning", "amount": "3000.0000" },
        { "code": "PERFORMANCE_BONUS", "category": "earning", "amount": "250.0000" },
        { "code": "INCOME_TAX", "category": "tax", "amount": "-287.5000" },
        { "code": "NSSF_EMPLOYEE", "category": "statutory", "amount": "-25.0000" }
      ]
    }
  ],
  "meta": {
    "pagination": { "limit": 50, "has_more": false, "next_cursor": null }
  }
}
```

---

### `GET /v1/payslips/:id/download` — Short-Lived Payslip PDF Link

```json
// Response (200 OK)
{
  "data": {
    "payslip_id": "psl_01JA30W4N2",
    "download_url": "https://storage.example-hr.com/payslips/psl_01JA30W4N2.pdf?X-Amz-Signature=...",
    "expires_in_seconds": 60,
    "password_protected": true
  }
}
```

---

## Module 5: Recruitment (ATS) & Onboarding

### Endpoint Summary

| Method | Path | Scope Required | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/jobs` | `ats:jobs:read` | List job requisitions & career postings |
| `POST` | `/v1/jobs` | `ats:jobs:write` | Create job requisition |
| `POST` | `/v1/jobs/:id/applications` | `ats:applications:write` | Submit candidate application |
| `POST` | `/v1/applications/:id/move-stage` | `ats:applications:write` | Advance or reject candidate in hiring pipeline |
| `POST` | `/v1/applications/:id/hire` | `ats:hire:entity` | Atomically convert accepted candidate into employee |
| `GET` | `/v1/employees/:id/onboarding-tasks` | `onboarding:read:*` | List checklist items assigned to Employee, Manager, IT, HR |
| `PATCH` | `/v1/tasks/:taskId` | `onboarding:write:*` | Mark checklist task complete or attach required document |

---

### `POST /v1/applications/:id/hire` — Convert Candidate to Employee

Atomically transitions the application to `hired`, creates the `/v1/employees` record, transfers signed offer documents to the employee vault, and spawns onboarding tasks.

**Headers:** `Idempotency-Key: <uuid>`

```json
// Request
{
  "hire_date": "2027-01-05",
  "employee_code": "EMP-2027-0001",
  "legal_entity_id": "ent_01J8B1K2P9",
  "manager_id": "emp_01J2M9A1B0",
  "initial_compensation": {
    "amount": "2800.0000",
    "currency": "USD",
    "frequency": "monthly"
  },
  "onboarding_template_id": "obt_engineering_kh"
}
```

```json
// Response (201 Created)
{
  "data": {
    "application_id": "app_01JA12C8V1",
    "application_status": "hired",
    "employee_id": "emp_01JA40D2F7",
    "onboarding_tasks_created": 11
  }
}
```

---

## Module 6: Platform, Approvals, Documents & Audit

### Endpoint Summary

| Method | Path | Scope Required | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/approvals/pending` | `approvals:read:self` | Unified manager inbox across leave, timesheets, expenses, job changes |
| `POST` | `/v1/documents/upload-url` | `documents:write:*` | Request pre-signed S3/R2 PUT URL for direct browser upload |
| `POST` | `/v1/documents` | `documents:write:*` | Finalize uploaded file metadata and attach to employee/request |
| `GET` | `/v1/documents/:id/download` | `documents:read:*` | Get 60-second signed GET URL (logged in audit trail) |
| `GET` | `/v1/audit-logs` | `audit:read:all` | Query immutable security & PII access/mutation trail |
| `GET` | `/v1/jobs/:jobId` | `jobs:read:self` | Poll status of any async `202 Accepted` background job |
| `POST` | `/v1/webhooks` | `webhooks:write:all` | Register outbound webhook endpoint and subscribed events |
| `GET` | `/v1/webhooks/:id/deliveries` | `webhooks:read:all` | Inspect webhook delivery attempts and response codes |

---

### `GET /v1/approvals/pending` — Unified Manager Inbox

Polymorphic queue aggregating all pending approvals assigned to the authenticated user.

```json
// Response (200 OK)
{
  "data": [
    {
      "approval_id": "apr_01JA26A1B2",
      "entity_type": "leave_request",
      "entity_id": "lvr_01J9Z4Q7P1",
      "requester": {
        "employee_id": "emp_01JA21K9P4",
        "full_name": "Dara Vann"
      },
      "summary": "Annual Leave: Dec 21–23 (2.5 days)",
      "submitted_at": "2026-11-25T03:20:00Z",
      "actions": {
        "approve_url": "/api/v1/leave-requests/lvr_01J9Z4Q7P1/approve",
        "reject_url": "/api/v1/leave-requests/lvr_01J9Z4Q7P1/reject"
      }
    },
    {
      "approval_id": "apr_01JA26C9D4",
      "entity_type": "timesheet",
      "entity_id": "tms_01JA24M1K8",
      "requester": {
        "employee_id": "emp_01J9W2K4M1",
        "full_name": "Nita Sok"
      },
      "summary": "Timesheet Nov 16–30 (84.0 hrs, 4.0 hrs OT)",
      "submitted_at": "2026-11-25T04:10:00Z",
      "actions": {
        "approve_url": "/api/v1/timesheets/tms_01JA24M1K8/approve",
        "reject_url": "/api/v1/timesheets/tms_01JA24M1K8/reject"
      }
    }
  ],
  "meta": {
    "pagination": { "limit": 50, "has_more": false, "next_cursor": null }
  }
}
```

---

### `POST /v1/documents/upload-url` — Pre-Signed File Upload

```json
// Request
{
  "filename": "signed-employment-contract.pdf",
  "content_type": "application/pdf",
  "size_bytes": 482910,
  "category": "contract",
  "owner_employee_id": "emp_01JA21K9P4"
}
```

```json
// Response (200 OK)
{
  "data": {
    "upload_id": "upl_01JA27F8R1",
    "upload_url": "https://storage.example-hr.com/uploads/upl_01JA27F8R1?X-Amz-Signature=...",
    "method": "PUT",
    "required_headers": {
      "Content-Type": "application/pdf"
    },
    "expires_in_seconds": 300
  }
}
```

---

### `GET /v1/audit-logs` — Immutable Compliance Trail

**Query Parameters:** `actor_id`, `resource_type`, `resource_id`, `action`, `from`, `to`, `cursor`, `limit`

```json
// Response (200 OK)
{
  "data": [
    {
      "id": "aud_01JA28P3M9",
      "timestamp": "2026-11-25T05:12:44Z",
      "actor": {
        "user_id": "usr_01J2M9A1B0",
        "email": "hr.admin@acme.com",
        "ip_address": "203.189.131.42"
      },
      "action": "compensation.created",
      "resource_type": "employee_compensation",
      "resource_id": "cmp_01JA28P3M5",
      "target_employee_id": "emp_01JA21K9P4",
      "changes": {
        "amount": { "before": "3000.0000", "after": "3300.0000" },
        "effective_date": { "before": null, "after": "2027-01-01" }
      },
      "request_id": "req_01JA28P3M1"
    }
  ],
  "meta": {
    "pagination": { "limit": 50, "has_more": true, "next_cursor": "eyJpZCI6ImF1ZF8wMUpBMjhQM005In0=" }
  }
}
```

---

### `GET /v1/jobs/:jobId` — Poll Async Background Job

```json
// Response (200 OK)
{
  "data": {
    "id": "job_01JA25M9Q2",
    "type": "payroll.calculate",
    "status": "succeeded",
    "progress_pct": 100,
    "started_at": "2026-11-25T03:40:01Z",
    "completed_at": "2026-11-25T03:40:14Z",
    "result": {
      "payroll_run_id": "pyr_01JA25K8M1",
      "processed_employees": 142,
      "anomalies_flagged": 3,
      "review_url": "/api/v1/payroll-runs/pyr_01JA25K8M1/entries"
    },
    "error": null
  }
}
```