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
  adminAuditLogQuerySchema,
  adminDeadLetterOutboxQuerySchema,
  adminKycQuerySchema,
  adminOverviewSchema,
  adminRequeueOutboxBodySchema,
  createImpersonationBodySchema,
} from "@hangbong/contracts"

import { AppError } from "../../src/lib/errors.js"
import { registerErrorHandler } from "../../src/middleware/error-handler.js"
import {
  aggregateAdminActivity24h,
  aggregateAdminRevenue30d,
  canRevokeImpersonationSession,
  canRevokeUserSessions,
  isEmptyHeaderlessBody,
  parseOptionalJsonBody,
  resolveAdminOverviewScope,
} from "../../src/modules/admin/admin-pure.js"

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"

describe("super admin API pure helpers and Fastify route contracts", () => {
  it("scopes overview capabilities and aggregates 24h activity and 30d revenue", () => {
    assert.deepEqual(resolveAdminOverviewScope("platform_support"), {
      canManageUsers: false,
      canReadBilling: false,
      canReadAudit: true,
    })
    assert.deepEqual(resolveAdminOverviewScope("platform_admin"), {
      canManageUsers: false,
      canReadBilling: true,
      canReadAudit: true,
    })
    assert.deepEqual(resolveAdminOverviewScope("super_admin"), {
      canManageUsers: true,
      canReadBilling: true,
      canReadAudit: true,
    })

    const activity = aggregateAdminActivity24h([
      { currency: "USD", orderCount: 3, totalMinorSum: "12500" },
      { currency: "KHR", orderCount: 2, totalMinorSum: "80000" },
    ])
    assert.deepEqual(activity, { orders24h: 5, gmv24hMinorUsd: 14500 })

    const revenue = aggregateAdminRevenue30d([
      { currency: "USD", collectedMinor: "2900", approvedCount: 2 },
      { currency: "KHR", collectedMinor: "120000", approvedCount: 1 },
    ])
    assert.deepEqual(revenue, {
      usdMinor: 2900,
      khrMinor: 120000,
      approvedCount: 3,
    })

    const parsed = adminOverviewSchema.parse({
      queues: {
        pendingUsers: null,
        pendingBillingSlips: 1,
        pendingKyc: 2,
        deadLetterOutbox: 0,
      },
      stores: { total: 4, active: 2, draft: 1, suspended: 1, unhealthyWebhooks: 1 },
      activity24h: activity,
      geoPolicy: { mode: "enforce", source: "env", allowedCountries: ["KH"] },
      revenue30d: revenue,
      generatedAt: new Date().toISOString(),
    })
    assert.equal(parsed.revenue30d?.approvedCount, 3)
  })

  it("enforces authorization guards for impersonation and session revocation", () => {
    assert.equal(
      canRevokeImpersonationSession({
        sessionAdminUserId: USER_ID,
        actorUserId: USER_ID,
        actorPlatformRole: "platform_admin",
      }),
      true
    )
    assert.equal(
      canRevokeImpersonationSession({
        sessionAdminUserId: USER_ID,
        actorUserId: STORE_ID,
        actorPlatformRole: "platform_admin",
      }),
      false
    )
    assert.equal(
      canRevokeImpersonationSession({
        sessionAdminUserId: USER_ID,
        actorUserId: STORE_ID,
        actorPlatformRole: "super_admin",
      }),
      true
    )

    assert.equal(
      canRevokeUserSessions({
        targetPlatformRole: "user",
        actorPlatformRole: "platform_admin",
      }),
      true
    )
    assert.equal(
      canRevokeUserSessions({
        targetPlatformRole: "super_admin",
        actorPlatformRole: "platform_admin",
      }),
      false
    )
    assert.equal(
      canRevokeUserSessions({
        targetPlatformRole: "super_admin",
        actorPlatformRole: "super_admin",
      }),
      true
    )
  })

  it("handles optional impersonation JSON bodies and validates admin query schemas in Fastify", async () => {
    assert.deepEqual(parseOptionalJsonBody(""), {})
    assert.deepEqual(parseOptionalJsonBody("   "), {})
    assert.deepEqual(parseOptionalJsonBody('{"reason":"support"}'), {
      reason: "support",
    })
    assert.throws(
      () => parseOptionalJsonBody("{bad"),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.VALIDATION_ERROR &&
        err.statusCode === 400
    )

    const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    registerErrorHandler(app)

    await app.register(async (scope) => {
      const typedScope = scope.withTypeProvider<ZodTypeProvider>()
      typedScope.addContentTypeParser(
        "application/json",
        { parseAs: "string" },
        (_request, body, done) => {
          try {
            done(
              null,
              parseOptionalJsonBody(typeof body === "string" ? body : "")
            )
          } catch (error) {
            done(error as Error)
          }
        }
      )

      typedScope.post(
        "/api/v1/admin/stores/:storeId/impersonation",
        {
          preValidation: async (request) => {
            if (
              isEmptyHeaderlessBody(
                request.body,
                request.headers["content-type"]
              )
            ) {
              request.body = {}
            }
          },
          schema: {
            params: z.object({ storeId: z.uuid() }),
            body: createImpersonationBodySchema,
          },
        },
        async (request) => ({
          data: {
            storeId: request.params.storeId,
            reason: request.body?.reason ?? null,
          },
        })
      )
    })

    app.get(
      "/api/v1/admin/kyc",
      { schema: { querystring: adminKycQuerySchema } },
      async (request) => ({ data: request.query })
    )
    app.get(
      "/api/v1/admin/audit-logs",
      { schema: { querystring: adminAuditLogQuerySchema } },
      async (request) => ({ data: request.query })
    )
    app.get(
      "/api/v1/admin/outbox/dead-letter",
      { schema: { querystring: adminDeadLetterOutboxQuerySchema } },
      async (request) => ({ data: request.query })
    )
    app.post(
      "/api/v1/admin/outbox/requeue",
      { schema: { body: adminRequeueOutboxBodySchema } },
      async (request) => ({ data: request.body })
    )

    await app.ready()
    try {
      const noBody = await app.inject({
        method: "POST",
        url: `/api/v1/admin/stores/${STORE_ID}/impersonation`,
      })
      assert.equal(noBody.statusCode, 200)
      assert.deepEqual(noBody.json(), {
        data: { storeId: STORE_ID, reason: null },
      })

      const emptyJsonHeader = await app.inject({
        method: "POST",
        url: `/api/v1/admin/stores/${STORE_ID}/impersonation`,
        headers: { "content-type": "application/json" },
        payload: "",
      })
      assert.equal(emptyJsonHeader.statusCode, 200)
      assert.deepEqual(emptyJsonHeader.json(), {
        data: { storeId: STORE_ID, reason: null },
      })

      const emptyObj = await app.inject({
        method: "POST",
        url: `/api/v1/admin/stores/${STORE_ID}/impersonation`,
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({}),
      })
      assert.equal(emptyObj.statusCode, 200)
      assert.deepEqual(emptyObj.json(), {
        data: { storeId: STORE_ID, reason: null },
      })

      const withReason = await app.inject({
        method: "POST",
        url: `/api/v1/admin/stores/${STORE_ID}/impersonation`,
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ reason: "  Investigating webhook  " }),
      })
      assert.equal(withReason.statusCode, 200)
      assert.deepEqual(withReason.json(), {
        data: { storeId: STORE_ID, reason: "Investigating webhook" },
      })

      const blankReason = await app.inject({
        method: "POST",
        url: `/api/v1/admin/stores/${STORE_ID}/impersonation`,
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ reason: "   " }),
      })
      assert.equal(blankReason.statusCode, 400)

      const malformedJson = await app.inject({
        method: "POST",
        url: `/api/v1/admin/stores/${STORE_ID}/impersonation`,
        headers: { "content-type": "application/json" },
        payload: "{bad",
      })
      assert.equal(malformedJson.statusCode, 400)

      // Sibling JSON route keeps Fastify's default strict empty-body parser
      const siblingEmpty = await app.inject({
        method: "POST",
        url: "/api/v1/admin/outbox/requeue",
        headers: { "content-type": "application/json" },
        payload: "",
      })
      assert.equal(siblingEmpty.statusCode, 400)

      const kycRes = await app.inject({
        method: "GET",
        url: `/api/v1/admin/kyc?status=pending&storeId=${STORE_ID}&q=aba&limit=25`,
      })
      assert.equal(kycRes.statusCode, 200)
      assert.deepEqual(kycRes.json().data, {
        status: "pending",
        storeId: STORE_ID,
        q: "aba",
        limit: 25,
      })

      const auditRes = await app.inject({
        method: "GET",
        url: `/api/v1/admin/audit-logs?storeId=${STORE_ID}&actorUserId=${USER_ID}&action=store.suspend&targetType=store&from=${encodeURIComponent("2026-12-01T00:00:00.000Z")}&to=${encodeURIComponent("2026-12-16T12:00:00+07:00")}&q=req-1`,
      })
      assert.equal(auditRes.statusCode, 200)
      assert.equal(auditRes.json().data.action, "store.suspend")
      assert.equal(auditRes.json().data.q, "req-1")

      const outboxRes = await app.inject({
        method: "GET",
        url: `/api/v1/admin/outbox/dead-letter?storeId=${STORE_ID}&minAttempts=3`,
      })
      assert.equal(outboxRes.statusCode, 200)
      assert.equal(outboxRes.json().data.limit, 50)
      assert.equal(outboxRes.json().data.minAttempts, 3)
    } finally {
      await app.close()
    }
  })
})
