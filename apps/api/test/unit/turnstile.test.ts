import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import Fastify from "fastify"
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod"

import {
  ERROR_CODES,
  forgotPasswordBodySchema,
  forgotPasswordResendBodySchema,
  loginBodySchema,
  registerBodySchema,
  registerResendBodySchema,
  registerStartBodySchema,
  resetPasswordBodySchema,
} from "@hangbong/contracts"

// Ensure env.ts can initialize without external .env dependencies during unit tests.
process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-for-turnstile"

const { registerErrorHandler } = await import(
  "../../src/middleware/error-handler.js"
)
const { verifyTelegramInitData } = await import("../../src/lib/tma-verify.js")
const {
  TURNSTILE_FAILURE_MESSAGE,
  TURNSTILE_VERIFY_URL,
  assertTurnstileVerified,
  isTurnstileEnabled,
  verifyTurnstileToken,
} = await import("../../src/lib/turnstile.js")

const testDir = dirname(fileURLToPath(import.meta.url))
const apiRoot = resolve(testDir, "../..")

describe("Turnstile verification helpers", () => {
  it("disables verification when secretKey is unset or whitespace", async () => {
    let called = false
    const fetchFn: typeof fetch = async () => {
      called = true
      throw new Error("should not call fetch")
    }

    assert.equal(isTurnstileEnabled(undefined), false)
    assert.equal(isTurnstileEnabled("   "), false)
    assert.equal(isTurnstileEnabled("secret-key"), true)

    assert.deepEqual(
      await verifyTurnstileToken({ secretKey: "", token: undefined, fetchFn }),
      { ok: true, skipped: true }
    )
    assert.deepEqual(
      await verifyTurnstileToken({ secretKey: "   ", token: "", fetchFn }),
      { ok: true, skipped: true }
    )
    assert.equal(called, false)
  })

  it("rejects missing or oversized tokens and forwards form-encoded verification requests", async () => {
    let called = 0
    let capturedUrl = ""
    let capturedBody = ""

    const fetchFn: typeof fetch = async (input, init) => {
      called += 1
      capturedUrl = String(input)
      capturedBody = String(init?.body ?? "")
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }

    assert.deepEqual(
      await verifyTurnstileToken({
        secretKey: "1x0000000000000000000000000000000AA",
        token: "   ",
        fetchFn,
      }),
      { ok: false, errorCodes: ["missing-input-response"] }
    )
    assert.deepEqual(
      await verifyTurnstileToken({
        secretKey: "1x0000000000000000000000000000000AA",
        token: "x".repeat(4097),
        fetchFn,
      }),
      { ok: false, errorCodes: ["missing-input-response"] }
    )
    assert.equal(called, 0)

    const validResult = await verifyTurnstileToken({
      secretKey: "1x0000000000000000000000000000000AA",
      token: "valid-token",
      remoteIp: "203.0.113.9",
      fetchFn,
    })
    assert.deepEqual(validResult, { ok: true })
    assert.equal(capturedUrl, TURNSTILE_VERIFY_URL)
    const params = new URLSearchParams(capturedBody)
    assert.equal(params.get("secret"), "1x0000000000000000000000000000000AA")
    assert.equal(params.get("response"), "valid-token")
    assert.equal(params.get("remoteip"), "203.0.113.9")
  })

  it("fails closed on Cloudflare errors, HTTP errors, and network failures", async () => {
    const failedResponse = await verifyTurnstileToken({
      secretKey: "secret",
      token: "bad-token",
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            success: false,
            "error-codes": ["invalid-input-response"],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        ),
    })
    assert.deepEqual(failedResponse, {
      ok: false,
      errorCodes: ["invalid-input-response"],
    })

    const httpFailure = await verifyTurnstileToken({
      secretKey: "secret",
      token: "token",
      fetchFn: async () => new Response("bad gateway", { status: 502 }),
    })
    assert.deepEqual(httpFailure, { ok: false, errorCodes: ["http-502"] })

    const networkFailure = await verifyTurnstileToken({
      secretKey: "secret",
      token: "token",
      fetchFn: async () => {
        throw new Error("network down")
      },
    })
    assert.deepEqual(networkFailure, {
      ok: false,
      errorCodes: ["siteverify-unavailable"],
    })
  })
})

describe("Auth Turnstile contracts, HTTP 403 mapping, and TMA exclusion", () => {
  it("accepts optional turnstileToken across all merchant auth schemas", () => {
    const samples = [
      registerBodySchema.safeParse({
        email: "owner@hangbong.test",
        password: "strong-password-123",
        displayName: "Sok Dara",
        turnstileToken: "cf-token",
      }),
      registerStartBodySchema.safeParse({
        email: "owner@hangbong.test",
        displayName: "Sok Dara",
        turnstileToken: "cf-token",
      }),
      registerResendBodySchema.safeParse({
        verificationToken: "verify_token_1234567890abcdef",
        turnstileToken: "cf-token",
      }),
      loginBodySchema.safeParse({
        email: "owner@hangbong.test",
        password: "strong-password-123",
        turnstileToken: "cf-token",
      }),
      forgotPasswordBodySchema.safeParse({
        email: "owner@hangbong.test",
        turnstileToken: "cf-token",
      }),
      forgotPasswordResendBodySchema.safeParse({
        verificationToken: "reset_token_1234567890abcdef",
        turnstileToken: "cf-token",
      }),
      resetPasswordBodySchema.safeParse({
        token: "reset_complete_token_1234567890",
        password: "new-strong-password-123",
        turnstileToken: "cf-token",
      }),
    ]
    for (const sample of samples) {
      assert.equal(sample.success, true)
    }

    assert.equal(
      loginBodySchema.safeParse({
        email: "owner@hangbong.test",
        password: "strong-password-123",
        turnstileToken: "",
      }).success,
      false
    )
  })

  it("maps Turnstile rejection to HTTP 403 without invalid/expired wording while TMA routes skip Turnstile", async () => {
    assert.doesNotMatch(TURNSTILE_FAILURE_MESSAGE, /expired|invalid/i)

    let verifierCalls = 0
    const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    registerErrorHandler(app)

    app.post(
      "/api/v1/auth/login",
      { schema: { body: loginBodySchema } },
      async (request) => {
        await assertTurnstileVerified(
          { token: request.body.turnstileToken },
          {
            verifier: {
              verify: async () => {
                verifierCalls += 1
                return { ok: false, errorCodes: ["invalid-input-response"] }
              },
            },
          }
        )
        return { data: { ok: true } }
      }
    )

    app.get("/api/v1/tma/test-ping", async (request) => {
      const header = request.headers.authorization ?? ""
      const initData = header.startsWith("tma ") ? header.slice(4) : ""
      verifyTelegramInitData(initData, "bot-token")
      return { ok: true }
    })

    await app.ready()

    try {
      const authRes = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "owner@hangbong.test",
          password: "strong-password-123",
          turnstileToken: "cf-test-token",
        },
      })
      assert.equal(authRes.statusCode, 403)
      const body = authRes.json() as { error: { code: string; message: string } }
      assert.equal(body.error.code, ERROR_CODES.FORBIDDEN)
      assert.equal(body.error.message, TURNSTILE_FAILURE_MESSAGE)
      assert.equal(verifierCalls, 1)

      const tmaRes = await app.inject({
        method: "GET",
        url: "/api/v1/tma/test-ping",
      })
      assert.equal(tmaRes.statusCode, 401)
      assert.equal(verifierCalls, 1)
    } finally {
      await app.close()
    }

    const authRoutesSource = readFileSync(
      resolve(apiRoot, "src/modules/auth/routes.ts"),
      "utf8"
    )
    for (const routePath of [
      '"/api/v1/auth/register"',
      '"/api/v1/auth/register/start"',
      '"/api/v1/auth/register/resend"',
      '"/api/v1/auth/login"',
      '"/api/v1/auth/forgot-password"',
      '"/api/v1/auth/forgot-password/resend"',
      '"/api/v1/auth/reset-password"',
    ]) {
      const idx = authRoutesSource.indexOf(routePath)
      assert.ok(idx !== -1, `Missing route ${routePath}`)
      const windowSlice = authRoutesSource.slice(idx, idx + 450)
      assert.match(
        windowSlice,
        /assertTurnstileVerified/,
        `${routePath} must invoke assertTurnstileVerified`
      )
    }

    const tmaMiddlewareSource = readFileSync(
      resolve(apiRoot, "src/middleware/auth-tma.ts"),
      "utf8"
    )
    const tmaRoutesSource = readFileSync(
      resolve(apiRoot, "src/modules/tma-admin/routes.ts"),
      "utf8"
    )
    assert.doesNotMatch(tmaMiddlewareSource, /turnstile/i)
    assert.doesNotMatch(tmaRoutesSource, /turnstile/i)
  })
})
