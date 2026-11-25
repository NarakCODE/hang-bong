# HRMS REST API — Core HR, Time & Attendance, and Leave

---

## Module 1: Core HR & Organization

### Endpoint Summary

| Method | Path | Scope Required | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/employees` | `employees:read:*` | Search & list employees |
| `POST` | `/v1/employees` | `employees:write:entity` | Create employee (hire) — *requires `Idempotency-Key`* |
| `GET` | `/v1/employees/:id` | `employees:read:*` | Fetch employee profile & optional includes |
| `PATCH` | `/v1/employees/:id` | `employees:write:*` | Update mutable personal/contact profile fields |
| `GET` | `/v1/employees/:id/job-history` | `employees:read:*` | List effective-dated job records |
| `POST` | `/v1/employees/:id/job-changes` | `employees:write:entity` | Schedule promotion, transfer, or manager change |
| `POST` | `/v1/employees/:id/terminate` | `employees:terminate:entity` | Initiate employee offboarding workflow |
| `GET` | `/v1/org-chart` | `org:read:all` | Fetch hierarchical reporting tree |
| `GET` | `/v1/departments` | `org:read:all` | List departments and cost centers |
| `POST` | `/v1/departments` | `org:write:all` | Create department |
| `PATCH` | `/v1/departments/:id` | `org:write:all` | Update department name, parent, or head |
| `DELETE` | `/v1/departments/:id` | `org:write:all` | Soft-delete department (fails `409` if active employees exist) |

---

### `POST /v1/employees` — Create Employee (Hire)

Creates the core employee profile, initial effective-dated job record, optional initial compensation, and automatically seeds onboarding tasks.

**Headers:** `Idempotency-Key: <uuid>`

```json
// Request
{
  "employee_code": "EMP-2026-0412",
  "personal": {
    "first_name": "Dara",
    "last_name": "Vann",
    "work_email": "dara.vann@acme.com",
    "personal_email": "dara.personal@gmail.com",
    "phone": "+85512345678",
    "date_of_birth": "1996-04-14",
    "nationality": "KH"
  },
  "employment": {
    "legal_entity_id": "ent_01J8B1K2P9",
    "employment_type": "full_time",
    "hire_date": "2026-12-01",
    "probation_end_date": "2027-03-01",
    "department_id": "dep_01J8C4M2Q1",
    "location_id": "loc_phnom_penh_hq",
    "job_title": "Senior Backend Engineer",
    "manager_id": "emp_01J2M9A1B0"
  },
  "onboarding_template_id": "obt_engineering_kh"
}
```

```json
// Response (201 Created)
{
  "data": {
    "id": "emp_01JA21K9P4",
    "employee_code": "EMP-2026-0412",
    "status": "onboarding",
    "work_email": "dara.vann@acme.com",
    "hire_date": "2026-12-01",
    "current_job": {
      "id": "jobh_01JA21K9P9",
      "effective_date": "2026-12-01",
      "job_title": "Senior Backend Engineer",
      "department_id": "dep_01J8C4M2Q1",
      "manager_id": "emp_01J2M9A1B0"
    },
    "created_at": "2026-11-25T03:00:00Z"
  }
}
```

---

### `POST /v1/employees/:id/job-changes` — Schedule Promotion or Transfer

Appends a new effective-dated job record without overwriting historical reporting or department attribution.

```json
// Request
{
  "effective_date": "2027-01-01",
  "change_reason": "promotion",
  "job_title": "Staff Backend Engineer",
  "job_grade": "L6",
  "department_id": "dep_01J8C4M2Q1",
  "manager_id": "emp_01J1A0Z8Y2",
  "note": "Q4 performance calibration promotion"
}
```

```json
// Response (201 Created)
{
  "data": {
    "id": "jobh_01JA35T1W4",
    "employee_id": "emp_01JA21K9P4",
    "effective_date": "2027-01-01",
    "status": "scheduled",
    "change_reason": "promotion",
    "job_title": "Staff Backend Engineer",
    "job_grade": "L6"
  }
}
```

---

### `POST /v1/employees/:id/terminate` — Initiate Offboarding

Marks termination metadata, schedules future-dated deactivation, cancels future leave requests past `last_working_day`, and emits `employee.terminated`.

```json
// Request
{
  "termination_date": "2026-12-31",
  "last_working_day": "2026-12-31",
  "termination_type": "voluntary",
  "reason_code": "resignation_career_growth",
  "rehire_eligible": true,
  "offboarding_template_id": "oft_standard_kh",
  "revoke_access_at": "2026-12-31T17:30:00+07:00"
}
```

```json
// Response (200 OK)
{
  "data": {
    "employee_id": "emp_01JA21K9P4",
    "status": "offboarding",
    "last_working_day": "2026-12-31",
    "cancelled_future_leave_ids": ["lvr_01JA10X4C2"],
    "offboarding_tasks_created": 7
  }
}
```

---

### `GET /v1/org-chart` — Hierarchical Org Tree

**Query Parameters:**
* `root_employee_id` (optional): Defaults to top-level executive(s)
* `depth` (optional, default `3`, max `10`): Tree traversal depth
* `as_of_date` (optional, `YYYY-MM-DD`): View historical or future-scheduled org structure

```json
// Response (200 OK)
{
  "data": {
    "as_of_date": "2026-11-25",
    "nodes": [
      {
        "employee_id": "emp_01J1A0Z8Y2",
        "full_name": "Sophea Lim",
        "job_title": "VP of Engineering",
        "department_name": "Engineering",
        "direct_report_count": 2,
        "children": [
          {
            "employee_id": "emp_01J2M9A1B0",
            "full_name": "Rithy Meas",
            "job_title": "Engineering Manager",
            "department_name": "Platform",
            "direct_report_count": 6,
            "children": []
          }
        ]
      }
    ]
  }
}
```

---

## Module 2: Time & Attendance

### Timesheet State Machine

```text
  [open] ──submit──▶ [submitted] ──approve──▶ [approved] ──payroll_lock──▶ [locked]
                          │
                        reject
                          ▼
                      [rejected] ──resubmit──▶ [submitted]
```

### Endpoint Summary

| Method | Path | Scope Required | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/v1/attendance/clock-in` | `attendance:write:self` | Record shift start (web, mobile geofence, kiosk) |
| `POST` | `/v1/attendance/clock-out` | `attendance:write:self` | Record shift end and compute worked/overtime minutes |
| `GET` | `/v1/attendance/logs` | `attendance:read:*` | Query daily logs (`employee_id`, `from`, `to`, `anomaly_only`) |
| `POST` | `/v1/attendance/corrections` | `attendance:write:self` | Submit missed-punch or time adjustment for approval |
| `GET` | `/v1/shifts` | `attendance:read:*` | List shift templates and assigned employee rosters |
| `POST` | `/v1/timesheets/:id/submit` | `timesheets:write:self` | Submit pay-period timesheet for manager approval |
| `POST` | `/v1/timesheets/:id/approve` | `timesheets:approve:direct_reports` | Approve timesheet for payroll ingestion |
| `POST` | `/v1/timesheets/:id/reject` | `timesheets:approve:direct_reports` | Return timesheet to employee with rejection reason |

---

### `POST /v1/attendance/clock-in` & `clock-out`

```json
// POST /v1/attendance/clock-in — Request
{
  "timestamp": "2026-11-25T01:58:12Z",
  "source": "mobile_app",
  "location": {
    "latitude": 11.5564,
    "longitude": 104.9282,
    "accuracy_meters": 15
  },
  "note": "Arrived at Phnom Penh HQ"
}
```

```json
// Response (201 Created)
{
  "data": {
    "id": "att_01JA22B1R4",
    "employee_id": "emp_01JA21K9P4",
    "work_date": "2026-11-25",
    "clock_in_at": "2026-11-25T01:58:12Z",
    "clock_out_at": null,
    "geofence_status": "inside_workplace",
    "late_minutes": 0,
    "status": "clocked_in"
  }
}
```

---

## Module 3: Leave & Time Off

### Leave Request State Machine

```text
  [pending_approval] ──approve (final step)──▶ [approved] ──cancel──▶ [cancelled]
          │                                                               ▲
          ├──reject──▶ [rejected]                                         │
          └──────────────────────────────cancel───────────────────────────┘
```

### Endpoint Summary

| Method | Path | Scope Required | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/leave-policies` | `leave:read:all` | List active leave types, accrual rates, carry-over rules |
| `GET` | `/v1/employees/:id/leave-balances` | `leave:read:*` | Ledger-computed current and projected balances (`as_of_date`) |
| `POST` | `/v1/employees/:id/leave-balances/adjustments` | `leave:adjust:entity` | Append manual credit/debit ledger adjustment |
| `GET` | `/v1/leave-requests` | `leave:read:*` | List requests (`employee_id`, `approver_id`, `status`, `from`, `to`) |
| `POST` | `/v1/leave-requests` | `leave:write:self` | Submit new leave request |
| `POST` | `/v1/leave-requests/:id/approve` | `leave:approve:*` | Approve current step in approval chain |
| `POST` | `/v1/leave-requests/:id/reject` | `leave:approve:*` | Reject request and release pending balance hold |
| `POST` | `/v1/leave-requests/:id/cancel` | `leave:write:*` | Cancel pending/approved request and credit ledger back |
| `GET` | `/v1/calendars/team-out-of-office` | `leave:calendar:read` | Privacy-safe team availability feed (omits medical/personal reasons) |

---

### `GET /v1/employees/:id/leave-balances`

Computes balances dynamically from the append-only leave ledger (`accrual`, `carry_over`, `deduction`, `manual_adjustment`, `expiry`).

```json
// Response (200 OK)
{
  "data": {
    "employee_id": "emp_01JA21K9P4",
    "as_of_date": "2026-11-25",
    "balances": [
      {
        "leave_policy_id": "pol_annual_kh",
        "policy_name": "Annual Leave",
        "unit": "days",
        "accrued": "16.50",
        "carried_over": "2.00",
        "used": "6.00",
        "pending_hold": "2.50",
        "available": "10.00"
      },
      {
        "leave_policy_id": "pol_sick_kh",
        "policy_name": "Sick Leave",
        "unit": "days",
        "accrued": "12.00",
        "carried_over": "0.00",
        "used": "1.00",
        "pending_hold": "0.00",
        "available": "11.00"
      }
    ]
  }
}
```

---

### `POST /v1/leave-requests` — Submit Leave Request

```json
// Request
{
  "employee_id": "emp_01JA21K9P4",
  "leave_policy_id": "pol_annual_kh",
  "start_date": "2026-12-21",
  "end_date": "2026-12-23",
  "day_breakdown": [
    { "date": "2026-12-21", "portion": "full" },
    { "date": "2026-12-22", "portion": "full" },
    { "date": "2026-12-23", "portion": "half_am" }
  ],
  "attachment_document_ids": [],
  "note": "Year-end family trip"
}
```

```json
// Response (201 Created)
{
  "data": {
    "id": "lvr_01J9Z4Q7P1",
    "employee_id": "emp_01JA21K9P4",
    "leave_policy_id": "pol_annual_kh",
    "status": "pending_approval",
    "working_days_deducted": "2.50",
    "balance_snapshot": {
      "available_before": "10.00",
      "pending_hold": "2.50",
      "remaining_if_approved": "7.50"
    },
    "approval_chain": [
      {
        "step": 1,
        "approver_id": "emp_01J2M9A1B0",
        "status": "pending",
        "acted_at": null
      }
    ],
    "created_at": "2026-11-25T03:20:00Z"
  }
}
```

---

### `POST /v1/leave-requests/:id/reject`

```json
// Request
{
  "reason": "Critical production launch scheduled for Dec 21–22; please reschedule."
}
```

```json
// Response (200 OK)
{
  "data": {
    "id": "lvr_01J9Z4Q7P1",
    "status": "rejected",
    "rejected_by": "emp_01J2M9A1B0",
    "rejection_reason": "Critical production launch scheduled for Dec 21–22; please reschedule.",
    "acted_at": "2026-11-25T04:05:00Z"
  }
}
```