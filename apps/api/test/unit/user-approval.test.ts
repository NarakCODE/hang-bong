import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import {
  ERROR_CODES,
  USER_APPROVAL_STATUSES,
  reviewUserApprovalBodySchema,
} from "@hangbong/contracts"

import {
  SUPER_ADMIN_NOTIFY_EMAIL,
  buildSuperAdminMerchantReviewEmail,
  buildUserApprovalEmail,
  evaluateUserApprovalAccess,
  validateUserApprovalReviewTarget,
} from "../../src/lib/user-approval-pure.js"

const testDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(testDir, "../../../..")

describe("user approval pure helpers, contracts, and migration", () => {
  it("validates review decisions and requires notes for rejection or pending", () => {
    assert.deepEqual(USER_APPROVAL_STATUSES, [
      "pending",
      "approved",
      "rejected",
    ])
    assert.equal(
      reviewUserApprovalBodySchema.safeParse({ decision: "approved" }).success,
      true
    )
    assert.equal(
      reviewUserApprovalBodySchema.safeParse({ decision: "rejected" }).success,
      false
    )
    assert.equal(
      reviewUserApprovalBodySchema.safeParse({
        decision: "rejected",
        note: "   ",
      }).success,
      false
    )
    assert.equal(
      reviewUserApprovalBodySchema.safeParse({
        decision: "pending",
      }).success,
      false
    )
    assert.equal(
      reviewUserApprovalBodySchema.safeParse({
        decision: "rejected",
        note: "Missing business registration",
      }).success,
      true
    )
  })

  it("evaluates access decisions and review target guards", () => {
    assert.deepEqual(
      evaluateUserApprovalAccess({ approvalStatus: "approved" }),
      { allowed: true }
    )
    assert.deepEqual(
      evaluateUserApprovalAccess({ approvalStatus: "pending" }),
      {
        allowed: false,
        code: ERROR_CODES.ACCOUNT_PENDING_APPROVAL,
        message: "Your merchant account is pending super admin approval",
      }
    )
    assert.deepEqual(
      evaluateUserApprovalAccess({
        approvalStatus: "rejected",
        reviewNote: "Duplicate shop",
      }),
      {
        allowed: false,
        code: ERROR_CODES.ACCOUNT_REJECTED,
        message: "Your merchant account was rejected: Duplicate shop",
      }
    )

    assert.equal(
      validateUserApprovalReviewTarget(
        { id: "u1", platformRole: "user" },
        "u1",
        "approved"
      ).ok,
      false
    )
    assert.equal(
      validateUserApprovalReviewTarget(
        { id: "u2", platformRole: "platform_admin" },
        "u1",
        "rejected"
      ).ok,
      false
    )
    assert.deepEqual(
      validateUserApprovalReviewTarget(
        { id: "u2", platformRole: "user" },
        "u1",
        "approved"
      ),
      { ok: true }
    )
  })

  it("escapes HTML in approval and rejection emails", () => {
    const approved = buildUserApprovalEmail({
      displayName: "<Sok>",
      decision: "approved",
      note: "Welcome <aboard>",
    })
    assert.ok(approved.html.includes("&lt;Sok&gt;"))
    assert.ok(approved.html.includes("&lt;aboard&gt;"))
    assert.ok(approved.text.includes("authorized by a super admin"))

    const rejected = buildUserApprovalEmail({
      displayName: "Dara",
      decision: "rejected",
      note: "Invalid <ID>",
    })
    assert.ok(rejected.html.includes("Invalid &lt;ID&gt;"))
    assert.ok(rejected.text.includes("Reason: Invalid <ID>"))

    assert.equal(SUPER_ADMIN_NOTIFY_EMAIL, "channarakluy@gmail.com")
    const summary = buildSuperAdminMerchantReviewEmail({
      merchantId: "11111111-1111-4111-8111-111111111111",
      displayName: "<Sokha>",
      businessNames: ["Sokha <Coffee>"],
      email: "sokha@example.com",
      signupCountryCode: "kh",
      oauthContacts: [
        { provider: "telegram", email: null, username: "sokha_shop" },
      ],
      supportHandles: ["@sokhasupport"],
      submittedAt: "2026-12-12T10:00:00.000Z",
      approvalStatus: "pending",
      reviewNote: "Needs <check>",
      reviewUrl: "https://app.hangbong.com/admin/approvals?q=sokha%40example.com",
      requestedBy: "Super Admin (channarakluy@gmail.com)",
    })
    assert.ok(summary.subject.includes("Pending"))
    assert.ok(summary.subject.includes("Sokha <Coffee>"))
    assert.ok(summary.html.includes("Sokha &lt;Coffee&gt;"))
    assert.ok(summary.html.includes("&lt;Sokha&gt;"))
    assert.ok(summary.html.includes("11111111-1111-4111-8111-111111111111"))
    assert.ok(summary.html.includes("@sokha_shop"))
    assert.ok(summary.html.includes("2026-12-12 10:00:00 UTC"))
    assert.ok(
      summary.html.includes(
        "https://app.hangbong.com/admin/approvals?q=sokha%40example.com"
      )
    )
    assert.ok(summary.text.includes("Merchant ID: 11111111-1111-4111-8111-111111111111"))
    assert.ok(summary.text.includes("Direct review link: https://app.hangbong.com/admin/approvals?q=sokha%40example.com"))
  })

  it("registers idempotent 0007_user_approval_status migration with approved backfill before pending default", () => {
    const journal = JSON.parse(
      readFileSync(
        resolve(repoRoot, "packages/db/drizzle/meta/_journal.json"),
        "utf8"
      )
    ) as { entries: Array<{ idx: number; tag: string }> }
    assert.ok(
      journal.entries.some(
        (entry) => entry.idx === 7 && entry.tag === "0007_user_approval_status"
      )
    )

    const sql = readFileSync(
      resolve(repoRoot, "packages/db/drizzle/0007_user_approval_status.sql"),
      "utf8"
    )
    const addIdx = sql.indexOf("DEFAULT 'approved' NOT NULL")
    const alterDefaultIdx = sql.indexOf("SET DEFAULT 'pending'")
    assert.ok(addIdx !== -1 && alterDefaultIdx > addIdx)
  })
})
