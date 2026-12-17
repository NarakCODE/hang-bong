import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { describe, it } from "node:test"

import {
  NOTIFICATION_TYPES,
  QUEUE_NAMES,
  activateStorePlanBodySchema,
  activateUserPlanBodySchema,
  adminPlanAssignmentSchema,
  adminTriggerSubscriptionReminderBodySchema,
  entitlementPatchSchema,
  subscriptionLifecycleJobSchema,
} from "@hangbong/contracts"

import {
  buildBillingDashboardUrl,
  buildSubscriptionAlertEmail,
  buildSubscriptionAlertInAppPayload,
  buildSubscriptionAlertPeriodKey,
  buildSubscriptionAlertTelegramMessage,
  createResendEmailTransport,
  formatAlertDateInTimeZone,
  isResendEmailConfigured,
  isWithinAlertSendWindow,
  resolveCompletedPreExpiryMilestones,
  resolveEmailRecipients,
  selectPreExpiryMilestone,
  toStoreSubscriptionDto,
  type StoreSubscription,
} from "../src/index.js"

const MS_DAY = 86_400_000

describe("Subscription expiry & trial alerts pure helpers and contracts", () => {
  it("selects tightest unsent pre-expiry milestone without spamming short trials", () => {
    const empty = new Set<string>()
    assert.equal(selectPreExpiryMilestone(8 * MS_DAY, empty), null)
    assert.equal(selectPreExpiryMilestone(7 * MS_DAY, empty), "7d")
    assert.equal(selectPreExpiryMilestone(5 * MS_DAY, empty), "7d")
    assert.equal(selectPreExpiryMilestone(5 * MS_DAY, new Set(["7d"])), null)

    // 3-day short trial starts directly at 3d and skips 7d
    assert.equal(selectPreExpiryMilestone(3 * MS_DAY, empty), "3d")
    assert.equal(selectPreExpiryMilestone(2 * MS_DAY, new Set(["7d"])), "3d")
    assert.equal(selectPreExpiryMilestone(2 * MS_DAY, new Set(["3d"])), null)

    assert.equal(selectPreExpiryMilestone(MS_DAY, new Set(["7d", "3d"])), "1d")
    assert.equal(selectPreExpiryMilestone(6 * 3_600_000, empty), "1d")
    assert.equal(selectPreExpiryMilestone(6 * 3_600_000, new Set(["1d"])), null)

    assert.equal(selectPreExpiryMilestone(0, empty), null)
    assert.equal(selectPreExpiryMilestone(-MS_DAY, empty), null)
  })

  it("keeps pre-expiry milestones retryable when another channel failed under max attempts", () => {
    const storeId = "11111111-1111-4111-8111-111111111111"
    const periodKey = "period:2026-12-24T00:00:00.000Z"
    const key = `${storeId}::${periodKey}`

    // in_app sent + email transiently failed (attempt 1 < 3) => 3d NOT completed
    const withRetryableFailure = resolveCompletedPreExpiryMilestones([
      { storeId, periodKey, milestone: "7d", status: "sent", attempt: 1 },
      { storeId, periodKey, milestone: "3d", status: "sent", attempt: 1 },
      { storeId, periodKey, milestone: "3d", status: "failed", attempt: 1 },
    ])
    const sentSet1 = withRetryableFailure.get(key) ?? new Set<string>()
    assert.equal(sentSet1.has("7d"), true)
    assert.equal(sentSet1.has("3d"), false)
    assert.equal(selectPreExpiryMilestone(2.5 * MS_DAY, sentSet1), "3d")

    // Once failed row reaches max attempts (3) or succeeds, milestone IS completed
    const afterExhausted = resolveCompletedPreExpiryMilestones([
      { storeId, periodKey, milestone: "3d", status: "sent", attempt: 1 },
      { storeId, periodKey, milestone: "3d", status: "failed", attempt: 3 },
    ])
    const sentSet2 = afterExhausted.get(key) ?? new Set<string>()
    assert.equal(sentSet2.has("3d"), true)
    assert.equal(selectPreExpiryMilestone(2.5 * MS_DAY, sentSet2), null)
  })

  it("enforces Asia/Phnom_Penh 09:00-20:00 send window boundaries", () => {
    // Asia/Phnom_Penh is UTC+7
    assert.equal(
      isWithinAlertSendWindow(new Date("2026-12-16T01:59:59.000Z")),
      false
    ) // 08:59 ICT
    assert.equal(
      isWithinAlertSendWindow(new Date("2026-12-16T02:00:00.000Z")),
      true
    ) // 09:00 ICT
    assert.equal(
      isWithinAlertSendWindow(new Date("2026-12-16T12:59:59.000Z")),
      true
    ) // 19:59 ICT
    assert.equal(
      isWithinAlertSendWindow(new Date("2026-12-16T13:00:00.000Z")),
      false
    ) // 20:00 ICT
    assert.equal(
      isWithinAlertSendWindow(new Date("2026-12-16T17:00:00.000Z")),
      false
    ) // 00:00 ICT
  })

  it("formats ICT dates, builds period keys, and builds escaped trial/paid email, Telegram, and in-app payloads", () => {
    const expiresAt = new Date("2026-12-24T07:30:00.000Z")
    assert.equal(
      formatAlertDateInTimeZone(expiresAt),
      "Dec 24, 2026, 2:30 PM ICT"
    )
    assert.equal(
      buildSubscriptionAlertPeriodKey({
        milestone: "3d",
        currentPeriodEnd: expiresAt,
      }),
      "period:2026-12-24T07:30:00.000Z"
    )
    assert.equal(
      buildSubscriptionAlertPeriodKey({
        milestone: "manual",
        manualToken: "req-123",
      }),
      "manual:req-123"
    )

    const billingUrl = buildBillingDashboardUrl("https://app.hangbong.com/")
    assert.equal(billingUrl, "https://app.hangbong.com/dashboard/billing")

    const trialEmail = buildSubscriptionAlertEmail({
      storeName: `Sokha <Shop> & "Co"`,
      planCode: "growth",
      planName: "Growth",
      milestone: "1d",
      isTrial: true,
      expiresAt,
      activeProductCount: 45,
      freeMaxProducts: 20,
      billingUrl,
      note: "Contact <support> if you need an extension",
    })
    assert.match(trialEmail.subject, /trial/i)
    assert.match(trialEmail.html, /Sokha &lt;Shop&gt; &amp; &quot;Co&quot;/)
    assert.equal(trialEmail.html.includes("<Shop>"), false)
    assert.equal(trialEmail.html.includes("<support>"), false)
    assert.match(trialEmail.html, /45 active products/)
    assert.match(trialEmail.html, /Free plan limit of 20 products/)
    assert.match(trialEmail.html, /Dec 24, 2026, 2:30 PM ICT/)
    assert.match(trialEmail.html, /no grace period/i)
    assert.match(trialEmail.html, /https:\/\/app\.hangbong\.com\/dashboard\/billing/)

    const paidEmail = buildSubscriptionAlertEmail({
      storeName: "Phnom Coffee",
      planCode: "pro",
      planName: "Pro",
      milestone: "past_due",
      isTrial: false,
      expiresAt,
      graceEndsAt: new Date("2026-12-27T07:30:00.000Z"),
      activeProductCount: 12,
      freeMaxProducts: 20,
      billingUrl,
    })
    assert.match(paidEmail.subject, /past due/i)
    assert.match(paidEmail.text, /Pro plan/)
    assert.match(paidEmail.text, /Dec 27, 2026, 2:30 PM ICT/)

    const tg = buildSubscriptionAlertTelegramMessage({
      storeName: "Khm & <Goods>",
      planCode: "starter",
      planName: "Starter",
      milestone: "3d",
      isTrial: true,
      expiresAt,
      activeProductCount: 30,
      freeMaxProducts: 20,
      billingUrl,
    })
    assert.match(tg.textHtml, /Khm &amp; &lt;Goods&gt;/)
    assert.equal(tg.textHtml.includes("<Goods>"), false)
    assert.match(tg.textHtml, /30 active products/)
    assert.equal(tg.buttonUrl, billingUrl)

    const inAppPastDue = buildSubscriptionAlertInAppPayload({
      storeName: "Phnom Coffee",
      planCode: "pro",
      milestone: "past_due",
      isTrial: false,
      expiresAt,
      billingUrl,
    })
    assert.equal(inAppPastDue.type, "subscription.past_due")
    assert.equal(inAppPastDue.severity, "critical")
    assert.equal(inAppPastDue.href, "/dashboard/billing")

    const inAppExpired = buildSubscriptionAlertInAppPayload({
      storeName: "Phnom Coffee",
      planCode: "growth",
      milestone: "expired",
      isTrial: true,
      expiresAt,
      billingUrl,
    })
    assert.equal(inAppExpired.type, "subscription.expired")
    assert.equal(inAppExpired.severity, "critical")
  })

  it("marks trialing subscriptions as isExpiringSoon within 7 days", () => {
    const now = new Date("2026-12-16T00:00:00.000Z")
    const trialSub: StoreSubscription = {
      storeId: "11111111-1111-4111-8111-111111111111",
      planCode: "growth",
      billingCycle: "monthly",
      status: "trialing",
      currentPeriodStart: new Date("2026-12-10T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-12-19T00:00:00.000Z"),
      graceEndsAt: null,
      lastRemindedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    const dto = toStoreSubscriptionDto(trialSub, now)
    assert.equal(dto.daysRemaining, 3)
    assert.equal(dto.isExpiringSoon, true)
  })

  it("validates trialing plan constraints and alert/job contract schemas", () => {
    assert.equal(NOTIFICATION_TYPES.includes("subscription.past_due"), true)
    assert.equal(QUEUE_NAMES.subscriptionLifecycle, "subscription-lifecycle")
    assert.equal(subscriptionLifecycleJobSchema.parse({}).limit, 100)
    assert.equal(
      adminTriggerSubscriptionReminderBodySchema.parse({}).milestone,
      "manual"
    )

    // Reject trialing on free plan or no_expiry across all 4 schemas
    assert.equal(
      adminPlanAssignmentSchema.safeParse({
        planCode: "free",
        subscriptionStatus: "trialing",
      }).success,
      false
    )
    assert.equal(
      adminPlanAssignmentSchema.safeParse({
        planCode: "growth",
        durationMode: "no_expiry",
        subscriptionStatus: "trialing",
      }).success,
      false
    )
    assert.equal(
      adminPlanAssignmentSchema.safeParse({
        planCode: "growth",
        durationMode: "custom_days",
        durationDays: 14,
        subscriptionStatus: "trialing",
      }).success,
      true
    )

    assert.equal(
      activateStorePlanBodySchema.safeParse({
        planCode: "free",
        subscriptionStatus: "trialing",
      }).success,
      false
    )
    assert.equal(
      activateStorePlanBodySchema.safeParse({
        planCode: "starter",
        durationMode: "no_expiry",
        subscriptionStatus: "trialing",
      }).success,
      false
    )
    assert.equal(
      activateUserPlanBodySchema.safeParse({
        planCode: "pro",
        durationMode: "no_expiry",
        subscriptionStatus: "trialing",
      }).success,
      false
    )
    assert.equal(
      entitlementPatchSchema.safeParse({
        plan: "free",
        maxProducts: 20,
        khqrTier: "tier1",
        walletEnabled: true,
        subscriptionStatus: "trialing",
      }).success,
      false
    )
    assert.equal(
      entitlementPatchSchema.safeParse({
        plan: "growth",
        maxProducts: 500,
        khqrTier: "tier2",
        walletEnabled: true,
        durationMode: "no_expiry",
        subscriptionStatus: "trialing",
      }).success,
      false
    )
    assert.equal(
      entitlementPatchSchema.safeParse({
        plan: "growth",
        maxProducts: 500,
        khqrTier: "tier2",
        walletEnabled: true,
        durationMode: "custom_days",
        durationDays: 14,
        subscriptionStatus: "trialing",
      }).success,
      true
    )
  })

  it("supports shared Resend email transport console mode and recipient overrides", async () => {
    assert.equal(
      isResendEmailConfigured({
        nodeEnv: "development",
        emailMode: "console",
      }),
      true
    )
    assert.equal(
      isResendEmailConfigured({
        nodeEnv: "production",
        emailMode: "console",
      }),
      false
    )
    assert.deepEqual(
      resolveEmailRecipients("owner@shop.com", "Alert", {
        nodeEnv: "development",
        devOverride: "dev@hangbong.test",
      }),
      {
        to: ["dev@hangbong.test"],
        subject: "[DEV -> owner@shop.com] Alert",
      }
    )

    const transport = createResendEmailTransport({
      nodeEnv: "test",
      emailMode: "console",
    })
    assert.equal(transport.isEmailConfigured(), true)
    const sent = await transport.sendEmail({
      to: "owner@shop.com",
      subject: "Test",
      html: "<p>Hello</p>",
      text: "Hello",
    })
    assert.match(sent.id, /^console-/)
  })

  it("keeps migration 0013 additive and idempotent", async () => {
    const sqlText = await readFile(
      resolve(
        process.cwd(),
        "drizzle/0013_subscription_expiry_alerts_and_trialing.sql"
      ),
      "utf8"
    )
    assert.match(
      sqlText,
      /ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "assigned_plan_status"/
    )
    assert.match(
      sqlText,
      /CREATE TABLE IF NOT EXISTS "subscription_alert_deliveries"/
    )
    assert.match(sqlText, /subscription_alert_deliveries_dedupe_uidx/)
    assert.match(sqlText, /subscription_alert_deliveries_store_created_idx/)
    assert.match(sqlText, /EXCEPTION WHEN duplicate_object THEN NULL/)
  })
})
