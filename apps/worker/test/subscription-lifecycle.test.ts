import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type {
  NotificationItem,
  TelegramOutboundJob,
} from "@hangbong/contracts"
import type {
  ClaimSubscriptionAlertDeliveryInput,
  StoreSubscriptionAlertContext,
  SubscriptionAlertDelivery,
  SubscriptionLifecycleSweepResult,
} from "@hangbong/db"

import {
  dispatchSubscriptionAlertWith,
  runSubscriptionLifecycleJobWith,
  type SubscriptionAlertDispatchDeps,
} from "../src/subscription-lifecycle-pure.js"

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const STORE_ID_2 = "22222222-2222-4222-8222-222222222222"
const USER_ID = "33333333-3333-4333-8333-333333333333"
const NOW = new Date("2026-12-16T04:00:00.000Z")

function makeContext(
  overrides: Partial<StoreSubscriptionAlertContext> = {}
): StoreSubscriptionAlertContext {
  return {
    store: {
      id: STORE_ID,
      name: "Phnom Coffee",
      slug: "phnom-coffee",
      status: "active",
      deletedAt: null,
      organizationId: null,
    },
    subscription: {
      storeId: STORE_ID,
      planCode: "growth",
      billingCycle: "monthly",
      status: "active",
      currentPeriodStart: new Date("2026-11-19T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-12-19T00:00:00.000Z"),
      graceEndsAt: null,
      lastRemindedAt: null,
      createdAt: new Date("2026-11-19T00:00:00.000Z"),
      updatedAt: new Date("2026-11-19T00:00:00.000Z"),
    },
    planName: "Growth",
    freeMaxProducts: 20,
    activeProductCount: 35,
    emails: ["owner@example.com"],
    telegramChatIds: [90001],
    userIds: [USER_ID],
    hasActiveTelegramBot: true,
    ...overrides,
  }
}

function makeHarness(options?: {
  contexts?: Record<string, StoreSubscriptionAlertContext | null>
  emailConfigured?: boolean
  sendEmailImpl?: (input: {
    to: string | string[]
    subject: string
    html: string
    text?: string
  }) => Promise<{ id: string }>
}) {
  let seq = 0
  const deliveries = new Map<string, SubscriptionAlertDelivery>()
  const claimedKeys = new Set<string>()
  const sentEmails: Array<{ to: string | string[]; subject: string }> = []
  const insertedNotifications: Array<{
    userIds: string[]
    type: string
    dedupeKey?: string | null
    title: string
  }> = []
  const publishedNotifications: NotificationItem[] = []
  const telegramJobs: TelegramOutboundJob[] = []
  const remindedStoreIds: string[] = []

  const deps: SubscriptionAlertDispatchDeps = {
    appBaseUrl: "https://app.hangbong.com",
    timeZone: "Asia/Phnom_Penh",
    emailTransport: {
      isEmailConfigured: () => options?.emailConfigured ?? true,
      sendEmail: async (input) => {
        sentEmails.push({ to: input.to, subject: input.subject })
        if (options?.sendEmailImpl) {
          return options.sendEmailImpl(input)
        }
        return { id: `resend-${sentEmails.length}` }
      },
    },
    resolveContext: async (storeId) =>
      options?.contexts ? (options.contexts[storeId] ?? null) : makeContext(),
    claimDelivery: async (input: ClaimSubscriptionAlertDeliveryInput) => {
      const key = `${input.storeId}:${input.periodKey}:${input.milestone}:${input.channel}:${input.recipient}`
      if (claimedKeys.has(key)) return null
      claimedKeys.add(key)
      seq += 1
      const id = `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`
      const row: SubscriptionAlertDelivery = {
        id,
        storeId: input.storeId,
        periodKey: input.periodKey,
        milestone: input.milestone,
        channel: input.channel,
        recipient: input.recipient,
        status: "pending",
        providerMessageId: null,
        errorMessage: null,
        metadataJson: input.metadata ?? {},
        triggeredByUserId: input.triggeredByUserId ?? null,
        sentAt: null,
        createdAt: input.now ?? NOW,
        updatedAt: input.now ?? NOW,
      }
      deliveries.set(id, row)
      return row
    },
    completeDelivery: async (id, update) => {
      const existing = deliveries.get(id)
      if (!existing) return null
      const updated: SubscriptionAlertDelivery = {
        ...existing,
        status: update.status,
        providerMessageId: update.providerMessageId ?? null,
        errorMessage: update.errorMessage ?? null,
        sentAt: update.status === "sent" ? (update.now ?? NOW) : null,
        updatedAt: update.now ?? NOW,
      }
      deliveries.set(id, updated)
      return updated
    },
    createNotificationForUsers: async (input) => {
      insertedNotifications.push({
        userIds: input.userIds,
        type: input.type,
        dedupeKey: input.dedupeKey,
        title: input.title,
      })
      return input.userIds.map((userId, index) => ({
        id: `99999999-9999-4999-8999-${String(seq + index).padStart(12, "0")}`,
        seq: seq + index,
        userId,
        storeId: input.storeId ?? null,
        type: input.type,
        severity: input.severity ?? "warning",
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        metadata: input.metadata ?? {},
        readAt: null,
        createdAt: NOW.toISOString(),
      }))
    },
    publishUserNotification: async (item) => {
      publishedNotifications.push(item)
    },
    enqueueTelegram: async (job) => {
      telegramJobs.push(job)
    },
  }

  return {
    deps,
    deliveries,
    sentEmails,
    insertedNotifications,
    publishedNotifications,
    telegramJobs,
    remindedStoreIds,
  }
}

describe("subscription-lifecycle worker dispatch", () => {
  it("dispatches pre-expiry alerts across email, in-app, and telegram and marks lastRemindedAt", async () => {
    const h = makeHarness()
    const sweep: SubscriptionLifecycleSweepResult = {
      now: NOW,
      withinSendWindow: true,
      transitionedPastDueStoreIds: [],
      transitionedExpiredStoreIds: [],
      pastDueTargets: [],
      expiredTargets: [],
      preExpiryTargets: [
        {
          storeId: STORE_ID,
          planCode: "growth",
          status: "active",
          isTrial: false,
          currentPeriodEnd: new Date("2026-12-19T00:00:00.000Z"),
          milestone: "3d",
          periodKey: "period:2026-12-19T00:00:00.000Z",
        },
      ],
    }

    const result = await runSubscriptionLifecycleJobWith(
      { limit: 100, now: NOW },
      {
        ...h.deps,
        windowStartHour: 9,
        windowEndHour: 20,
        runSweep: async () => sweep,
        markLastReminded: async (storeId) => {
          h.remindedStoreIds.push(storeId)
        },
      }
    )

    assert.equal(result.emailSent, 1)
    assert.equal(result.inAppSent, 1)
    assert.equal(result.telegramSent, 1)
    assert.equal(result.errors, 0)
    assert.deepEqual(h.remindedStoreIds, [STORE_ID])
    assert.equal(h.sentEmails.length, 1)
    assert.match(h.sentEmails[0]!.subject, /expires in 3 days/)
    assert.equal(h.insertedNotifications.length, 1)
    assert.equal(
      h.insertedNotifications[0]!.dedupeKey,
      `sub:3d:${STORE_ID}:period:2026-12-19T00:00:00.000Z`
    )
    assert.equal(h.publishedNotifications.length, 1)
    assert.equal(h.telegramJobs.length, 1)
    assert.equal(h.telegramJobs[0]!.replyUrlButtons?.[0]?.url, "https://app.hangbong.com/dashboard/billing")
    assert.equal(
      [...h.deliveries.values()].every((row) => row.status === "sent"),
      true
    )
  })

  it("isolates partial email failures so remaining recipients and channels still succeed", async () => {
    const ctx = makeContext({
      emails: ["fail@example.com", "ok@example.com"],
    })
    const h = makeHarness({
      contexts: { [STORE_ID]: ctx },
      sendEmailImpl: async (input) => {
        if (input.to === "fail@example.com") {
          throw new Error("Resend 422 rejected")
        }
        return { id: "resend-ok" }
      },
    })

    const res = await dispatchSubscriptionAlertWith(
      {
        storeId: STORE_ID,
        planCode: "growth",
        milestone: "1d",
        periodKey: "period:2026-12-17T00:00:00.000Z",
        isTrial: false,
        expiresAt: new Date("2026-12-17T00:00:00.000Z"),
        now: NOW,
      },
      h.deps
    )

    assert.equal(res.emailSent, 1)
    assert.equal(res.inAppSent, 1)
    assert.equal(res.telegramSent, 1)
    const rows = [...h.deliveries.values()]
    const failedRow = rows.find((r) => r.recipient === "fail@example.com")
    const okRow = rows.find((r) => r.recipient === "ok@example.com")
    assert.equal(failedRow?.status, "failed")
    assert.match(failedRow?.errorMessage ?? "", /Resend 422 rejected/)
    assert.equal(okRow?.status, "sent")
    assert.equal(okRow?.providerMessageId, "resend-ok")
  })

  it("dispatches immediate past_due and expired trial alerts with previous plan labels", async () => {
    const expiredStoreCtx = makeContext({
      store: {
        id: STORE_ID_2,
        name: "Trial Shop",
        slug: "trial-shop",
        status: "active",
        deletedAt: null,
        organizationId: null,
      },
      subscription: {
        ...makeContext().subscription,
        storeId: STORE_ID_2,
        planCode: "free",
        status: "expired",
        currentPeriodEnd: null,
      },
      planName: "Free",
      emails: ["trial@example.com"],
      telegramChatIds: [],
      hasActiveTelegramBot: false,
    })
    const h = makeHarness({
      contexts: {
        [STORE_ID]: makeContext(),
        [STORE_ID_2]: expiredStoreCtx,
      },
    })

    const sweep: SubscriptionLifecycleSweepResult = {
      now: NOW,
      withinSendWindow: false,
      transitionedPastDueStoreIds: [STORE_ID],
      transitionedExpiredStoreIds: [STORE_ID_2],
      pastDueTargets: [
        {
          storeId: STORE_ID,
          planCode: "growth",
          wasTrial: false,
          currentPeriodEnd: new Date("2026-12-16T00:00:00.000Z"),
          graceEndsAt: new Date("2026-12-19T00:00:00.000Z"),
        },
      ],
      expiredTargets: [
        {
          storeId: STORE_ID_2,
          previousPlanCode: "pro",
          wasTrial: true,
          endedAt: new Date("2026-12-16T00:00:00.000Z"),
        },
      ],
      preExpiryTargets: [],
    }

    const result = await runSubscriptionLifecycleJobWith(
      { limit: 100, now: NOW },
      {
        ...h.deps,
        windowStartHour: 9,
        windowEndHour: 20,
        runSweep: async () => sweep,
        markLastReminded: async (storeId) => {
          h.remindedStoreIds.push(storeId)
        },
      }
    )

    assert.equal(result.transitionedPastDue, 1)
    assert.equal(result.transitionedExpired, 1)
    assert.equal(result.emailSent, 2)
    assert.equal(result.inAppSent, 2)
    assert.equal(result.telegramSent, 1)
    assert.deepEqual(h.remindedStoreIds, [])
    assert.match(h.sentEmails[0]!.subject, /past due/i)
    assert.match(h.sentEmails[1]!.subject, /Pro trial.*has ended/i)
    assert.equal(h.insertedNotifications[0]!.type, "subscription.past_due")
    assert.equal(h.insertedNotifications[1]!.type, "subscription.expired")
  })

  it("marks email deliveries as skipped when email transport is unconfigured", async () => {
    const h = makeHarness({ emailConfigured: false })

    const res = await dispatchSubscriptionAlertWith(
      {
        storeId: STORE_ID,
        planCode: "starter",
        milestone: "7d",
        periodKey: "period:2026-12-23T00:00:00.000Z",
        isTrial: true,
        expiresAt: new Date("2026-12-23T00:00:00.000Z"),
        now: NOW,
      },
      h.deps
    )

    assert.equal(res.emailSent, 0)
    assert.equal(res.inAppSent, 1)
    assert.equal(res.telegramSent, 1)
    assert.equal(h.sentEmails.length, 0)
    const emailRow = [...h.deliveries.values()].find((r) => r.channel === "email")
    assert.equal(emailRow?.status, "skipped")
    assert.equal(emailRow?.errorMessage, "Email transport not configured")
  })
})
