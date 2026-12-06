import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { describe, it } from "node:test"

import {
  computeNextSubscriptionPeriod,
  hasPlatformPermission,
  normalizeTransactionRef,
  reviewSubscriptionSubmissionBodySchema,
  submitOrderPaymentProofBodySchema,
} from "@hangbong/contracts"

import { toStoreSubscriptionDto } from "../src/billing.js"
import type { StoreSubscription } from "../src/schema.js"

describe("Manual QR & Platform Subscription Billing contracts and helpers", () => {
  it("normalizes transaction references deterministically", () => {
    assert.equal(normalizeTransactionRef("  ft-2026 0012 "), "FT-20260012")
    assert.equal(normalizeTransactionRef("   "), null)
    assert.equal(normalizeTransactionRef(undefined), null)
  })

  it("enforces strict super_admin RBAC separation for platform QR and billing verification", () => {
    assert.equal(hasPlatformPermission("super_admin", "billing:verify"), true)
    assert.equal(hasPlatformPermission("super_admin", "platform_qr:write"), true)
    assert.equal(hasPlatformPermission("super_admin", "billing:read"), true)

    assert.equal(hasPlatformPermission("platform_admin", "billing:read"), true)
    assert.equal(hasPlatformPermission("platform_admin", "billing:verify"), false)
    assert.equal(hasPlatformPermission("platform_admin", "platform_qr:write"), false)

    assert.equal(hasPlatformPermission("platform_support", "billing:read"), false)
    assert.equal(hasPlatformPermission("platform_support", "billing:verify"), false)
  })

  it("validates proof and rejection schemas cleanly", () => {
    assert.equal(
      submitOrderPaymentProofBodySchema.safeParse({}).success,
      false
    )
    assert.equal(
      submitOrderPaymentProofBodySchema.safeParse({
        transactionRef: "FT2026999",
        senderBankName: "ABA Bank",
      }).success,
      true
    )
    assert.equal(
      reviewSubscriptionSubmissionBodySchema.safeParse({
        decision: "rejected",
      }).success,
      false
    )
    assert.equal(
      reviewSubscriptionSubmissionBodySchema.safeParse({
        decision: "rejected",
        reviewNote: "Amount does not match bank statement",
      }).success,
      true
    )
  })

  it("computes renewal periods from max(now, currentPeriodEnd)", () => {
    const now = new Date("2026-12-06T00:00:00.000Z")
    const activeEnd = new Date("2026-12-20T00:00:00.000Z")
    const renewed = computeNextSubscriptionPeriod(activeEnd, now, "monthly")
    assert.equal(renewed.periodStart.toISOString(), "2026-12-20T00:00:00.000Z")
    assert.equal(renewed.periodEnd.toISOString(), "2027-01-20T00:00:00.000Z")

    const expiredEnd = new Date("2026-11-01T00:00:00.000Z")
    const fresh = computeNextSubscriptionPeriod(expiredEnd, now, "yearly")
    assert.equal(fresh.periodStart.toISOString(), "2026-12-06T00:00:00.000Z")
    assert.equal(fresh.periodEnd.toISOString(), "2027-12-06T00:00:00.000Z")
  })

  it("flags expiring_soon subscriptions within 7 days", () => {
    const now = new Date("2026-12-06T00:00:00.000Z")
    const sub: StoreSubscription = {
      storeId: "11111111-1111-4111-8111-111111111111",
      planCode: "starter",
      billingCycle: "monthly",
      status: "active",
      currentPeriodStart: new Date("2026-11-10T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-12-10T00:00:00.000Z"),
      graceEndsAt: null,
      lastRemindedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    const dto = toStoreSubscriptionDto(sub, now)
    assert.equal(dto.daysRemaining, 4)
    assert.equal(dto.isExpiringSoon, true)
  })

  it("keeps migration 0004 additive, idempotent, and isolated from merchant settlement_logs", async () => {
    const sqlPath = resolve(
      process.cwd(),
      "drizzle/0004_manual_qr_and_billing.sql"
    )
    const sqlText = await readFile(sqlPath, "utf8")
    assert.match(sqlText, /CREATE TABLE IF NOT EXISTS "store_qr_accounts"/)
    assert.match(sqlText, /CREATE TABLE IF NOT EXISTS "order_payment_proofs"/)
    assert.match(sqlText, /CREATE TABLE IF NOT EXISTS "platform_qr_accounts"/)
    assert.match(sqlText, /CREATE TABLE IF NOT EXISTS "subscription_plans"/)
    assert.match(sqlText, /CREATE TABLE IF NOT EXISTS "store_subscriptions"/)
    assert.match(sqlText, /CREATE TABLE IF NOT EXISTS "subscription_invoices"/)
    assert.match(
      sqlText,
      /CREATE TABLE IF NOT EXISTS "subscription_payment_submissions"/
    )
    assert.match(sqlText, /sub_pay_submissions_tx_ref_active_uidx/)
    assert.match(sqlText, /order_payment_proofs_store_tx_ref_active_uidx/)
    assert.equal(sqlText.includes("settlement_logs"), false)
  })
})
