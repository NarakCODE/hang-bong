import assert from "node:assert/strict"
import { describe, it } from "node:test"
import Fastify from "fastify"
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod"
import { z } from "zod"

import {
  ERROR_CODES,
  activateStorePlanBodySchema,
  activateUserPlanBodySchema,
  adminPlanAssignmentSchema,
  adminSubscriptionAlertHistoryQuerySchema,
  adminTriggerSubscriptionReminderBodySchema,
  adminTriggerSubscriptionReminderResponseSchema,
  entitlementPatchSchema,
  type NotificationItem,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import type {
  ClaimSubscriptionAlertDeliveryInput,
  StoreSubscriptionAlertContext,
  SubscriptionAlertDelivery,
} from "@hangbong/db"

import { AppError } from "../../src/lib/errors.js"
import { registerErrorHandler } from "../../src/middleware/error-handler.js"
import { executeManualSubscriptionReminder } from "../../src/modules/admin/subscription-alerts-pure.js"

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const ACTOR_ID = "22222222-2222-4222-8222-222222222222"
const OWNER_ID = "33333333-3333-4333-8333-333333333333"
const NOW = new Date("2026-12-16T05:00:00.000Z")

function makeContext(
  overrides: Partial<StoreSubscriptionAlertContext> = {}
): StoreSubscriptionAlertContext {
  return {
    store: {
      id: STORE_ID,
      name: "Angkor Mart",
      slug: "angkor-mart",
      status: "active",
      deletedAt: null,
      organizationId: null,
    },
    subscription: {
      storeId: STORE_ID,
      planCode: "growth",
      billingCycle: "monthly",
      status: "trialing",
      currentPeriodStart: new Date("2026-12-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-12-20T00:00:00.000Z"),
      graceEndsAt: null,
      lastRemindedAt: null,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    },
    planName: "Growth",
    freeMaxProducts: 20,
    activeProductCount: 25,
    emails: ["owner@angkormart.kh"],
    telegramChatIds: [777888],
    userIds: [OWNER_ID],
    hasActiveTelegramBot: true,
    ...overrides,
  }
}

describe("admin subscription alerts manual reminder and trial activation contracts", () => {
  it("dispatches manual reminder across channels, records deliveries, and writes audit log", async () => {
    let seq = 0
    const deliveries = new Map<string, SubscriptionAlertDelivery>()
    const sentEmails: Array<{ to: string | string[]; subject: string }> = []
    const published: NotificationItem[] = []
    const tgJobs: TelegramOutboundJob[] = []
    const auditLogs: Array<{
      action: string
      targetType: string
      targetId: string
      metadata: Record<string, unknown>
    }> = []
    let lastRemindedStoreId: string | null = null

    const response = await executeManualSubscriptionReminder(
      {
        storeId: STORE_ID,
        actorUserId: ACTOR_ID,
        requestId: "req-manual-1",
        milestone: "3d",
        note: "Please renew before Friday",
        now: NOW,
      },
      {
        appBaseUrl: "https://app.hangbong.com",
        emailTransport: {
          isEmailConfigured: () => true,
          sendEmail: async (input) => {
            sentEmails.push({ to: input.to, subject: input.subject })
            return { id: "resend-manual-1" }
          },
        },
        resolveContext: async () => makeContext(),
        claimDelivery: async (input: ClaimSubscriptionAlertDeliveryInput) => {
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
            createdAt: NOW,
            updatedAt: NOW,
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
            sentAt: update.status === "sent" ? NOW : null,
            updatedAt: NOW,
          }
          deliveries.set(id, updated)
          return updated
        },
        createNotificationForUsers: async (input) =>
          input.userIds.map((userId) => ({
            id: "44444444-4444-4444-8444-444444444444",
            seq: 1,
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
          })),
        publishUserNotifications: (items) => {
          published.push(...items)
        },
        enqueueTelegram: async (job) => {
          tgJobs.push(job)
        },
        markLastReminded: async (storeId) => {
          lastRemindedStoreId = storeId
        },
        writeAudit: async (entry) => {
          auditLogs.push({
            action: entry.action,
            targetType: entry.targetType,
            targetId: entry.targetId,
            metadata: entry.metadata,
          })
        },
      }
    )

    const validated = adminTriggerSubscriptionReminderResponseSchema.parse(response)
    assert.equal(validated.storeId, STORE_ID)
    assert.equal(validated.milestone, "3d")
    assert.match(validated.periodKey, /^manual:/)
    assert.equal(validated.emailSentCount, 1)
    assert.equal(validated.telegramSentCount, 1)
    assert.equal(validated.inAppSentCount, 1)
    assert.equal(validated.deliveries.length, 3)
    assert.equal(
      validated.deliveries.every((d) => d.triggeredByUserId === ACTOR_ID),
      true
    )
    assert.equal(lastRemindedStoreId, STORE_ID)
    assert.equal(published.length, 1)
    assert.equal(tgJobs.length, 1)
    assert.equal(sentEmails.length, 1)
    assert.match(sentEmails[0]!.subject, /3 days left in your Growth trial/)
    assert.equal(auditLogs.length, 1)
    assert.equal(auditLogs[0]!.action, "subscription.reminder_sent")
    assert.equal(auditLogs[0]!.targetType, "store")
    assert.equal(auditLogs[0]!.targetId, STORE_ID)
    assert.equal(auditLogs[0]!.metadata.note, "Please renew before Friday")
  })

  it("rejects missing/deleted stores and records skipped status when channels are unavailable", async () => {
    const baseDeps = {
      appBaseUrl: "https://app.hangbong.com",
      emailTransport: {
        isEmailConfigured: () => false,
        sendEmail: async () => ({ id: "never" }),
      },
      claimDelivery: async (input: ClaimSubscriptionAlertDeliveryInput) => ({
        id: "55555555-5555-4555-8555-555555555555",
        storeId: input.storeId,
        periodKey: input.periodKey,
        milestone: input.milestone,
        channel: input.channel,
        recipient: input.recipient,
        status: "pending" as const,
        providerMessageId: null,
        errorMessage: null,
        metadataJson: input.metadata ?? {},
        triggeredByUserId: input.triggeredByUserId ?? null,
        sentAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      }),
      completeDelivery: async (
        id: string,
        update: {
          status: "sent" | "failed" | "skipped"
          providerMessageId?: string | null
          errorMessage?: string | null
        }
      ) => ({
        id,
        storeId: STORE_ID,
        periodKey: "manual:test",
        milestone: "manual" as const,
        channel: "email" as const,
        recipient: "owner@angkormart.kh",
        status: update.status,
        providerMessageId: update.providerMessageId ?? null,
        errorMessage: update.errorMessage ?? null,
        metadataJson: {},
        triggeredByUserId: ACTOR_ID,
        sentAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      }),
      createNotificationForUsers: async () => [],
      publishUserNotifications: () => {},
      enqueueTelegram: async () => {},
      markLastReminded: async () => {
        throw new Error("should not mark reminded when 0 sent")
      },
      writeAudit: async () => {},
    }

    await assert.rejects(
      () =>
        executeManualSubscriptionReminder(
          {
            storeId: STORE_ID,
            actorUserId: ACTOR_ID,
            requestId: "req-404",
            milestone: "manual",
          },
          { ...baseDeps, resolveContext: async () => null }
        ),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.NOT_FOUND &&
        err.statusCode === 404
    )

    await assert.rejects(
      () =>
        executeManualSubscriptionReminder(
          {
            storeId: STORE_ID,
            actorUserId: ACTOR_ID,
            requestId: "req-400",
            milestone: "manual",
          },
          {
            ...baseDeps,
            resolveContext: async () =>
              makeContext({
                store: { ...makeContext().store, deletedAt: NOW },
              }),
          }
        ),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.VALIDATION_ERROR &&
        err.statusCode === 400
    )

    const skippedRes = await executeManualSubscriptionReminder(
      {
        storeId: STORE_ID,
        actorUserId: ACTOR_ID,
        requestId: "req-skip",
        milestone: "manual",
        channels: ["email", "telegram"],
        now: NOW,
      },
      {
        ...baseDeps,
        resolveContext: async () =>
          makeContext({ hasActiveTelegramBot: false }),
      }
    )
    assert.equal(skippedRes.emailSentCount, 0)
    assert.equal(skippedRes.telegramSentCount, 0)
    assert.equal(
      skippedRes.deliveries.every((d) => d.status === "skipped"),
      true
    )
  })

  it("validates subscription alert routes and trialing plan activation constraints", async () => {
    const validStoreTrial = activateStorePlanBodySchema.parse({
      planCode: "growth",
      durationMode: "custom_days",
      durationDays: 14,
      subscriptionStatus: "trialing",
    })
    assert.equal(validStoreTrial.subscriptionStatus, "trialing")

    assert.throws(() =>
      activateStorePlanBodySchema.parse({
        planCode: "free",
        subscriptionStatus: "trialing",
      })
    )
    assert.throws(() =>
      activateUserPlanBodySchema.parse({
        planCode: "pro",
        durationMode: "no_expiry",
        subscriptionStatus: "trialing",
      })
    )
    assert.throws(() =>
      adminPlanAssignmentSchema.parse({
        planCode: "starter",
        durationMode: "no_expiry",
        subscriptionStatus: "trialing",
      })
    )
    assert.throws(() =>
      entitlementPatchSchema.parse({
        plan: "free",
        maxProducts: 20,
        khqrTier: "tier1",
        walletEnabled: true,
        subscriptionStatus: "trialing",
      })
    )

    const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    registerErrorHandler(app)

    const storeParams = z.object({ storeId: z.uuid() })
    app.get(
      "/api/v1/admin/stores/:storeId/subscription-alerts",
      {
        schema: {
          params: storeParams,
          querystring: adminSubscriptionAlertHistoryQuerySchema,
        },
      },
      async (request) => ({
        data: { storeId: request.params.storeId, limit: request.query.limit },
      })
    )
    app.post(
      "/api/v1/admin/stores/:storeId/subscription-alerts/remind",
      {
        schema: {
          params: storeParams,
          body: adminTriggerSubscriptionReminderBodySchema,
        },
      },
      async (request) => ({ data: request.body })
    )

    await app.ready()
    try {
      const historyRes = await app.inject({
        method: "GET",
        url: `/api/v1/admin/stores/${STORE_ID}/subscription-alerts?limit=15`,
      })
      assert.equal(historyRes.statusCode, 200)
      assert.deepEqual(historyRes.json(), {
        data: { storeId: STORE_ID, limit: 15 },
      })

      const remindRes = await app.inject({
        method: "POST",
        url: `/api/v1/admin/stores/${STORE_ID}/subscription-alerts/remind`,
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({
          milestone: "1d",
          channels: ["email", "in_app"],
          note: "Final day reminder",
        }),
      })
      assert.equal(remindRes.statusCode, 200)
      assert.deepEqual(remindRes.json(), {
        data: {
          milestone: "1d",
          channels: ["email", "in_app"],
          note: "Final day reminder",
        },
      })

      const invalidChannels = await app.inject({
        method: "POST",
        url: `/api/v1/admin/stores/${STORE_ID}/subscription-alerts/remind`,
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ channels: [] }),
      })
      assert.equal(invalidChannels.statusCode, 400)
    } finally {
      await app.close()
    }
  })
})
