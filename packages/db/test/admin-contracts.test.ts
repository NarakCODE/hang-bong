import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  MARKET_CAPABILITIES,
  adminAuditLogQuerySchema,
  adminCountryAccessPolicyDtoSchema,
  adminDeadLetterOutboxItemSchema,
  adminDeadLetterOutboxQuerySchema,
  adminGeoVerificationTokenResultSchema,
  adminKycQuerySchema,
  adminOverviewSchema,
  adminRequeueOutboxBodySchema,
  adminRequeueOutboxResultSchema,
  createImpersonationBodySchema,
  revokeImpersonationResultSchema,
  revokeUserSessionsResultSchema,
  type AdminDeadLetterOutboxItemDto,
} from "@hangbong/contracts"

import type { OutboxEventDto } from "../src/index.js"

const UUID_1 = "11111111-1111-4111-8111-111111111111"
const UUID_2 = "22222222-2222-4222-8222-222222222222"
const UUID_3 = "33333333-3333-4333-8333-333333333333"
const ISO = "2026-12-16T12:00:00.000Z"

describe("super admin contract schemas", () => {
  it("validates overview, impersonation, kyc, audit, session, outbox, and geo schemas", () => {
    const overview = adminOverviewSchema.parse({
      queues: {
        pendingUsers: null,
        pendingBillingSlips: null,
        pendingKyc: 2,
        deadLetterOutbox: 1,
      },
      stores: { total: 5, active: 3, draft: 1, suspended: 1, unhealthyWebhooks: 0 },
      activity24h: { orders24h: 12, gmv24hMinorUsd: 45000 },
      geoPolicy: null,
      revenue30d: null,
      generatedAt: ISO,
    })
    assert.equal(overview.queues.pendingUsers, null)
    assert.equal(overview.geoPolicy, null)

    const fullOverview = adminOverviewSchema.parse({
      ...overview,
      queues: { ...overview.queues, pendingUsers: 4, pendingBillingSlips: 3 },
      geoPolicy: { mode: "enforce", source: "override", allowedCountries: ["KH"] },
      revenue30d: { usdMinor: 12000, khrMinor: 400000, approvedCount: 5 },
    })
    assert.equal(fullOverview.geoPolicy?.source, "override")

    assert.deepEqual(createImpersonationBodySchema.parse(undefined), {})
    assert.deepEqual(createImpersonationBodySchema.parse({}), {})
    assert.deepEqual(createImpersonationBodySchema.parse({ reason: "  support  " }), {
      reason: "support",
    })
    assert.equal(createImpersonationBodySchema.safeParse({ reason: "   " }).success, false)

    assert.equal(
      revokeImpersonationResultSchema.parse({ id: UUID_1, storeId: UUID_2, revokedAt: ISO }).id,
      UUID_1
    )

    assert.equal(adminKycQuerySchema.parse({}).limit, 100)
    assert.equal(
      adminKycQuerySchema.parse({ status: "pending", storeId: UUID_1, q: "  abc ", limit: "25" })
        .limit,
      25
    )

    const auditQuery = adminAuditLogQuerySchema.parse({
      storeId: UUID_1,
      actorUserId: UUID_2,
      action: "store.suspend",
      targetType: "store",
      from: ISO,
      to: "2026-12-16T19:00:00+07:00",
    })
    assert.equal(auditQuery.limit, 20)
    assert.equal(
      adminAuditLogQuerySchema.safeParse({ from: "2026-12-16T12:00:00" }).success,
      false
    )

    assert.equal(
      revokeUserSessionsResultSchema.parse({
        userId: UUID_1,
        sessionVersion: 2,
        revokedAt: ISO,
      }).sessionVersion,
      2
    )

    assert.equal(adminDeadLetterOutboxQuerySchema.parse({}).limit, 50)
    assert.equal(adminRequeueOutboxBodySchema.safeParse({}).success, false)
    assert.equal(
      adminRequeueOutboxBodySchema.parse({ includeAll: true }).limit,
      50
    )

    const outboxItem: OutboxEventDto = {
      id: UUID_1,
      storeId: UUID_2,
      eventType: "order.created",
      aggregateType: "order",
      aggregateId: UUID_3,
      dedupeKey: "order:1",
      payload: { ok: true },
      status: "dead_letter",
      attempts: 8,
      maxAttempts: 8,
      claimGeneration: 3,
      lastError: "timeout",
      processedAt: null,
      createdAt: ISO,
    }
    const parsedOutbox: AdminDeadLetterOutboxItemDto =
      adminDeadLetterOutboxItemSchema.parse(outboxItem)
    assert.equal(parsedOutbox.status, "dead_letter")
    assert.equal(
      adminRequeueOutboxResultSchema.parse({ count: 1, events: [parsedOutbox] }).count,
      1
    )

    const geoPolicy = adminCountryAccessPolicyDtoSchema.parse({
      config: {
        mode: "monitor",
        allowedCountries: ["KH"],
        source: "env",
        envDefaults: { mode: "monitor", allowedCountries: ["KH"] },
        updatedAt: null,
      },
      markets: Object.values(MARKET_CAPABILITIES),
    })
    assert.equal(geoPolicy.markets[0]?.countryCode, "KH")

    const tokenRes = adminGeoVerificationTokenResultSchema.parse({
      token: "abc.def",
      expiresAt: ISO,
      countryCode: null,
    })
    assert.equal(tokenRes.countryCode, null)
  })
})
