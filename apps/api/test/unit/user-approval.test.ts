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
