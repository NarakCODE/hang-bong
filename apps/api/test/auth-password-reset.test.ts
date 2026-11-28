import assert from "node:assert/strict"
import { createHmac, randomUUID } from "node:crypto"
import { after, afterEach, before, describe, it, mock } from "node:test"

import { ERROR_CODES } from "@hangbong/contracts"
import {
  closeDb,
  getDb,
  oauthAccounts,
  passwordResetTokens,
  sha256Hex,
  users,
} from "@hangbong/db"
import { eq, inArray } from "drizzle-orm"

import { buildApp } from "../src/app.js"
import { env } from "../src/env.js"
import type { EmailTransport, SendEmailInput } from "../src/lib/email.js"
import { redis } from "../src/lib/redis.js"
import { totpCode } from "../src/lib/totp.js"
import { telegramOutboundQueue } from "../src/queues.js"

const EXPECTED_FORGOT_MESSAGE =
  "If an account with that email exists, we sent a password reset link."
const EXPECTED_INVALID_RESET_MESSAGE =
  "Password reset link is invalid or has expired"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds = new Set<string>()

let emailCounter = 0
let ipCounter = 0

function nextEmail(prefix = "user"): string {
  emailCounter += 1
  return `pwreset-${runId}-${prefix}-${emailCounter}@example.test`
}

function nextRemoteAddress(): string {
  ipCounter += 1
  const octet3 = Math.floor(ipCounter / 250) % 250
  const octet4 = (ipCounter % 250) + 1
  return `10.10.${octet3}.${octet4}`
}

function extractRawToken(resetUrl: string): string {
  const parsed = new URL(resetUrl)
  const token = parsed.searchParams.get("token")
  assert.ok(token && token.length >= 20, `Expected reset token in URL: ${resetUrl}`)
  return token
}

function extractResetUrlFromEmail(input: SendEmailInput): string {
  assert.ok(input.text, "Expected plain text body in reset email")
  const match = /https?:\/\/\S+\/reset-password\?token=[^\s<>"']+/.exec(
    input.text
  )
  assert.ok(match?.[0], `Expected reset URL in text body: ${input.text}`)
  return match[0]
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split(".")
  assert.equal(parts.length, 3)
  const body = parts[1]
  assert.ok(body)
  return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >
}

function signLegacyJwtWithoutSv(payload: Record<string, unknown>): string {
  const encode = (val: object) =>
    Buffer.from(JSON.stringify(val)).toString("base64url")
  const header = encode({ alg: "HS256", typ: "JWT" })
  const body = encode(payload)
  const data = `${header}.${body}`
  const sig = createHmac("sha256", env.JWT_SECRET)
    .update(data)
    .digest("base64url")
  return `${data}.${sig}`
}

describe("Auth forgot-password & reset-password API + session revocation", () => {
  let configured = true
  let shouldFailSend = false
  let sentEmails: SendEmailInput[] = []

  const fakeEmailTransport: EmailTransport = {
    isEmailConfigured: () => configured,
    sendEmail: async (input) => {
      if (shouldFailSend) {
        throw new Error("Simulated Resend delivery outage")
      }
      sentEmails.push(input)
      return { id: `mock-email-${sentEmails.length}` }
    },
  }

  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp({ emailTransport: fakeEmailTransport })
  })

  afterEach(async () => {
    configured = true
    shouldFailSend = false
    sentEmails = []
    if (createdUserIds.size > 0) {
      const ids = [...createdUserIds]
      await db.delete(users).where(inArray(users.id, ids))
      createdUserIds.clear()
    }
  })

  after(async () => {
    await app.close().catch(() => undefined)
    await telegramOutboundQueue.close().catch(() => undefined)
    await redis.quit().catch(() => undefined)
    await closeDb().catch(() => undefined)
  })

  async function injectJson<TBody extends Record<string, unknown>>(
    method: "GET" | "POST",
    url: string,
    payload?: unknown,
    opts?: {
      remoteAddress?: string
      headers?: Record<string, string>
    }
  ): Promise<{
    statusCode: number
    body: TBody
    headers: Record<string, string | string[] | undefined>
  }> {
    const res = await app.inject({
      method,
      url,
      remoteAddress: opts?.remoteAddress ?? nextRemoteAddress(),
      headers: opts?.headers,
      ...(payload !== undefined ? { payload: payload as object } : {}),
    })
    return {
      statusCode: res.statusCode,
      body: res.json() as TBody,
      headers: res.headers as Record<string, string | string[] | undefined>,
    }
  }

  async function registerTestUser(opts?: {
    email?: string
    password?: string
    displayName?: string
  }) {
    const email = opts?.email ?? nextEmail()
    const password = opts?.password ?? "InitialPass#1234"
    const displayName = opts?.displayName ?? "Test Merchant"
    const res = await injectJson<{
      data: {
        accessToken: string
        user: {
          id: string
          email: string
          displayName: string
          platformRole: string
          mfaEnabled: boolean
        }
      }
    }>("POST", "/api/v1/auth/register", {
      email,
      password,
      displayName,
    })
    assert.equal(res.statusCode, 201)
    createdUserIds.add(res.body.data.user.id)
    return {
      email,
      password,
      displayName,
      userId: res.body.data.user.id,
      accessToken: res.body.data.accessToken,
    }
  }

  it("returns identical non-enumerating 200 responses for existing and unknown emails", async () => {
    const user = await registerTestUser()
    const unknownEmail = nextEmail("unknown")

    const existingRes = await injectJson<{
      data: { ok: boolean; message: string }
    }>("POST", "/api/v1/auth/forgot-password", { email: user.email })

    assert.equal(existingRes.statusCode, 200)
    assert.deepEqual(existingRes.body, {
      data: { ok: true, message: EXPECTED_FORGOT_MESSAGE },
    })
    assert.equal(sentEmails.length, 1)

    sentEmails = []
    const unknownRes = await injectJson<{
      data: { ok: boolean; message: string }
    }>("POST", "/api/v1/auth/forgot-password", { email: unknownEmail })

    assert.equal(unknownRes.statusCode, 200)
    assert.deepEqual(unknownRes.body, existingRes.body)
    assert.equal(sentEmails.length, 0)

    const allTokens = await db.select().from(passwordResetTokens)
    const userTokens = allTokens.filter((row) => row.userId === user.userId)
    assert.equal(userTokens.length, 1)
  })

  it("creates hashed ~30m token and sends escaped reset email when email is configured", async () => {
    const user = await registerTestUser({
      displayName: 'Bob <Admin> & "Co"',
    })
    const beforeMs = Date.now()

    const res = await injectJson<{
      data: { ok: boolean; message: string }
    }>("POST", "/api/v1/auth/forgot-password", { email: user.email })

    assert.equal(res.statusCode, 200)
    assert.equal(sentEmails.length, 1)
    const email = sentEmails[0]
    assert.ok(email)
    assert.equal(email.to, user.email)

    const resetUrl = extractResetUrlFromEmail(email)
    assert.ok(
      resetUrl.startsWith(`${env.MINI_APP_BASE_URL}/reset-password?token=`)
    )
    const rawToken = extractRawToken(resetUrl)

    assert.ok(email.html.includes("Bob &lt;Admin&gt; &amp; &quot;Co&quot;"))
    assert.ok(!email.html.includes("<Admin>"))

    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, user.userId))
    assert.equal(rows.length, 1)
    const tokenRow = rows[0]
    assert.ok(tokenRow)
    assert.equal(tokenRow.tokenHash, sha256Hex(rawToken))
    assert.notEqual(tokenRow.tokenHash, rawToken)
    assert.equal(tokenRow.usedAt, null)

    const ttlMs = tokenRow.expiresAt.getTime() - beforeMs
    assert.ok(
      ttlMs > 29 * 60 * 1000 && ttlMs <= 31 * 60 * 1000,
      `Expected ~30m TTL, got ${ttlMs}ms`
    )
  })

  it("matches email case-insensitively on forgot-password and completes reset", async () => {
    const lowerEmail = nextEmail("case")
    const user = await registerTestUser({ email: lowerEmail })

    const res = await injectJson<{
      data: { ok: boolean; message: string }
    }>("POST", "/api/v1/auth/forgot-password", {
      email: lowerEmail.toUpperCase(),
    })

    assert.equal(res.statusCode, 200)
    assert.equal(sentEmails.length, 1)
    const email = sentEmails[0]
    assert.ok(email)
    assert.equal(email.to, lowerEmail)

    const rawToken = extractRawToken(extractResetUrlFromEmail(email))
    const resetRes = await injectJson<{ data: { ok: boolean } }>(
      "POST",
      "/api/v1/auth/reset-password",
      { token: rawToken, password: "UpdatedCasePass#1234" }
    )
    assert.equal(resetRes.statusCode, 200)
    assert.deepEqual(resetRes.body, { data: { ok: true } })

    const loginRes = await injectJson<{ data: { accessToken: string } }>(
      "POST",
      "/api/v1/auth/login",
      { email: user.email, password: "UpdatedCasePass#1234" }
    )
    assert.equal(loginRes.statusCode, 200)
    assert.ok(loginRes.body.data.accessToken)
  })

  it("handles unconfigured email (isEmailConfigured() === false) without crashing or sending", async () => {
    const user = await registerTestUser()
    configured = false

    const res = await injectJson<{
      data: { ok: boolean; message: string }
    }>("POST", "/api/v1/auth/forgot-password", { email: user.email })

    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.body, {
      data: { ok: true, message: EXPECTED_FORGOT_MESSAGE },
    })
    assert.equal(sentEmails.length, 0)

    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, user.userId))
    assert.equal(rows.length, 1)
    assert.equal(rows[0]?.usedAt, null)
  })

  it("swallows sendEmail errors to preserve non-enumeration and invalidates the undelivered token", async () => {
    const user = await registerTestUser()
    shouldFailSend = true

    const res = await injectJson<{
      data: { ok: boolean; message: string }
    }>("POST", "/api/v1/auth/forgot-password", { email: user.email })

    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.body, {
      data: { ok: true, message: EXPECTED_FORGOT_MESSAGE },
    })

    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, user.userId))
    assert.equal(rows.length, 1)
    assert.ok(rows[0]?.usedAt instanceof Date)
  })

  it("exercises default lib/email.ts transport with mocked fetch for both configured and unconfigured env", async () => {
    const user = await registerTestUser()
    const defaultApp = await buildApp()
    const originalKey = env.RESEND_API_KEY
    const fetchCalls: Array<{ url: string; init: RequestInit | undefined }> = []
    const fetchMock = mock.method(
      globalThis,
      "fetch",
      async (input: string | URL | Request, init?: RequestInit) => {
        fetchCalls.push({ url: String(input), init })
        return new Response(JSON.stringify({ id: "resend-msg-123" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      }
    )

    try {
      env.RESEND_API_KEY = "re_test_key_for_isolated_unit_check"
      const resConfigured = await defaultApp.inject({
        method: "POST",
        url: "/api/v1/auth/forgot-password",
        remoteAddress: nextRemoteAddress(),
        payload: { email: user.email },
      })
      assert.equal(resConfigured.statusCode, 200)
      assert.equal(fetchCalls.length, 1)
      assert.equal(fetchCalls[0]?.url, "https://api.resend.com/emails")

      const headers = fetchCalls[0]?.init?.headers as Record<string, string>
      assert.equal(
        headers.authorization,
        "Bearer re_test_key_for_isolated_unit_check"
      )

      const body = JSON.parse(String(fetchCalls[0]?.init?.body)) as {
        to: string[]
        subject: string
        html: string
        text: string
      }
      assert.deepEqual(body.to, [user.email])
      assert.ok(body.text.includes(`${env.MINI_APP_BASE_URL}/reset-password?token=`))

      env.RESEND_API_KEY = undefined
      const resUnconfigured = await defaultApp.inject({
        method: "POST",
        url: "/api/v1/auth/forgot-password",
        remoteAddress: nextRemoteAddress(),
        payload: { email: user.email },
      })
      assert.equal(resUnconfigured.statusCode, 200)
      assert.equal(fetchCalls.length, 1)
    } finally {
      env.RESEND_API_KEY = originalKey
      fetchMock.mock.restore()
      await defaultApp.close().catch(() => undefined)
    }
  })

  it("resets password, clears hb_session cookie, increments sessionVersion, and swaps login password", async () => {
    const user = await registerTestUser({ password: "OldPassword#1234" })

    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email = sentEmails[0]
    assert.ok(email)
    const rawToken = extractRawToken(extractResetUrlFromEmail(email))

    const resetRes = await injectJson<{ data: { ok: boolean } }>(
      "POST",
      "/api/v1/auth/reset-password",
      { token: rawToken, password: "NewPassword#5678" }
    )
    assert.equal(resetRes.statusCode, 200)
    assert.deepEqual(resetRes.body, { data: { ok: true } })
    assert.equal("accessToken" in resetRes.body.data, false)

    const setCookieHeader = resetRes.headers["set-cookie"]
    const cookies = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : setCookieHeader
        ? [setCookieHeader]
        : []
    const cleared = cookies.find((cookie) => cookie.startsWith("hb_session=;"))
    assert.ok(
      cleared && cleared.includes("Path=/"),
      `Expected cleared hb_session cookie, got: ${JSON.stringify(cookies)}`
    )

    const [updatedUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.ok(updatedUser)
    assert.equal(updatedUser.sessionVersion, 2)

    const [tokenRow] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, sha256Hex(rawToken)))
      .limit(1)
    assert.ok(tokenRow?.usedAt instanceof Date)

    const oldLogin = await injectJson(
      "POST",
      "/api/v1/auth/login",
      { email: user.email, password: "OldPassword#1234" }
    )
    assert.equal(oldLogin.statusCode, 401)

    const newLogin = await injectJson<{ data: { accessToken: string } }>(
      "POST",
      "/api/v1/auth/login",
      { email: user.email, password: "NewPassword#5678" }
    )
    assert.equal(newLogin.statusCode, 200)
    assert.ok(newLogin.body.data.accessToken)
  })

  it("rejects expired tokens without modifying passwordHash, sessionVersion, or usedAt", async () => {
    const user = await registerTestUser({ password: "KeepPassword#1234" })
    const [beforeUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.ok(beforeUser)

    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email = sentEmails[0]
    assert.ok(email)
    const rawToken = extractRawToken(extractResetUrlFromEmail(email))
    const tokenHash = sha256Hex(rawToken)

    await db
      .update(passwordResetTokens)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(passwordResetTokens.tokenHash, tokenHash))

    const resetRes = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/reset-password", {
      token: rawToken,
      password: "NewPassword#5678",
    })

    assert.equal(resetRes.statusCode, 400)
    assert.equal(resetRes.body.error.code, ERROR_CODES.VALIDATION_ERROR)
    assert.equal(resetRes.body.error.message, EXPECTED_INVALID_RESET_MESSAGE)

    const [afterUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.ok(afterUser)
    assert.equal(afterUser.passwordHash, beforeUser.passwordHash)
    assert.equal(afterUser.sessionVersion, beforeUser.sessionVersion)

    const [tokenRow] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, tokenHash))
      .limit(1)
    assert.equal(tokenRow?.usedAt, null)
  })

  it("rejects unknown, malformed, short-password, and invalid-email inputs with 400 VALIDATION_ERROR", async () => {
    const user = await registerTestUser({ password: "StablePass#1234" })

    const unknownTokenRes = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/reset-password", {
      token: "a".repeat(32),
      password: "NewPassword#5678",
    })
    assert.equal(unknownTokenRes.statusCode, 400)
    assert.equal(unknownTokenRes.body.error.code, ERROR_CODES.VALIDATION_ERROR)
    assert.equal(
      unknownTokenRes.body.error.message,
      EXPECTED_INVALID_RESET_MESSAGE
    )

    const shortTokenRes = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/reset-password",
      {
        token: "too-short",
        password: "NewPassword#5678",
      }
    )
    assert.equal(shortTokenRes.statusCode, 400)
    assert.equal(shortTokenRes.body.error.code, ERROR_CODES.VALIDATION_ERROR)

    const shortPassRes = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/reset-password",
      {
        token: "b".repeat(32),
        password: "short",
      }
    )
    assert.equal(shortPassRes.statusCode, 400)
    assert.equal(shortPassRes.body.error.code, ERROR_CODES.VALIDATION_ERROR)

    const invalidEmailRes = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/forgot-password",
      {
        email: "not-an-email",
      }
    )
    assert.equal(invalidEmailRes.statusCode, 400)
    assert.equal(invalidEmailRes.body.error.code, ERROR_CODES.VALIDATION_ERROR)

    const loginCheck = await injectJson(
      "POST",
      "/api/v1/auth/login",
      { email: user.email, password: "StablePass#1234" }
    )
    assert.equal(loginCheck.statusCode, 200)
  })

  it("rejects single-use token replay sequentially and under concurrent Promise.all race", async () => {
    const user = await registerTestUser({ password: "FirstPass#1234" })

    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email1 = sentEmails[0]
    assert.ok(email1)
    const token1 = extractRawToken(extractResetUrlFromEmail(email1))

    const firstReset = await injectJson("POST", "/api/v1/auth/reset-password", {
      token: token1,
      password: "SecondPass#1234",
    })
    assert.equal(firstReset.statusCode, 200)

    const replayReset = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/reset-password", {
      token: token1,
      password: "ThirdPass#1234",
    })
    assert.equal(replayReset.statusCode, 400)
    assert.equal(replayReset.body.error.code, ERROR_CODES.VALIDATION_ERROR)
    assert.equal(replayReset.body.error.message, EXPECTED_INVALID_RESET_MESSAGE)

    const [afterReplay] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.equal(afterReplay?.sessionVersion, 2)

    // Concurrent single-use race test
    sentEmails = []
    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email2 = sentEmails[0]
    assert.ok(email2)
    const token2 = extractRawToken(extractResetUrlFromEmail(email2))

    const [raceA, raceB] = await Promise.all([
      injectJson("POST", "/api/v1/auth/reset-password", {
        token: token2,
        password: "RaceWinnerA#1234",
      }),
      injectJson("POST", "/api/v1/auth/reset-password", {
        token: token2,
        password: "RaceWinnerB#1234",
      }),
    ])

    const statuses = [raceA.statusCode, raceB.statusCode].sort((a, b) => a - b)
    assert.deepEqual(statuses, [200, 400])

    const [afterRace] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.equal(afterRace?.sessionVersion, 3)
  })

  it("invalidates superseded prior tokens when forgot-password is requested again", async () => {
    const user = await registerTestUser({ password: "InitialPass#1234" })

    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email1 = sentEmails[0]
    assert.ok(email1)
    const token1 = extractRawToken(extractResetUrlFromEmail(email1))

    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email2 = sentEmails[1]
    assert.ok(email2)
    const token2 = extractRawToken(extractResetUrlFromEmail(email2))
    assert.notEqual(token1, token2)

    const [token1Row] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, sha256Hex(token1)))
      .limit(1)
    assert.ok(token1Row?.usedAt instanceof Date)

    const staleReset = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/reset-password",
      { token: token1, password: "ShouldNotWork#1234" }
    )
    assert.equal(staleReset.statusCode, 400)
    assert.equal(staleReset.body.error.code, ERROR_CODES.VALIDATION_ERROR)

    const latestReset = await injectJson("POST", "/api/v1/auth/reset-password", {
      token: token2,
      password: "LatestWins#1234",
    })
    assert.equal(latestReset.statusCode, 200)
  })

  it("does not issue tokens or emails for Google-OAuth-only accounts on forgot-password", async () => {
    const oauthEmail = nextEmail("googleonly")
    const [oauthUser] = await db
      .insert(users)
      .values({
        email: oauthEmail,
        passwordHash: null,
        displayName: "Google Only User",
        platformRole: "user",
        mfaEnabled: false,
      })
      .returning()
    assert.ok(oauthUser)
    createdUserIds.add(oauthUser.id)

    await db.insert(oauthAccounts).values({
      userId: oauthUser.id,
      provider: "google",
      providerAccountId: `google-sub-${runId}-1`,
      email: oauthEmail,
    })

    const res = await injectJson<{
      data: { ok: boolean; message: string }
    }>("POST", "/api/v1/auth/forgot-password", { email: oauthEmail })

    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.body, {
      data: { ok: true, message: EXPECTED_FORGOT_MESSAGE },
    })
    assert.equal(sentEmails.length, 0)

    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, oauthUser.id))
    assert.equal(rows.length, 0)
  })

  it("rejects reset-password for Google-OAuth-only accounts even if a token row exists in DB", async () => {
    const oauthEmail = nextEmail("googledef")
    const [oauthUser] = await db
      .insert(users)
      .values({
        email: oauthEmail,
        passwordHash: null,
        displayName: "Google Defense User",
        platformRole: "user",
        mfaEnabled: false,
      })
      .returning()
    assert.ok(oauthUser)
    createdUserIds.add(oauthUser.id)

    const seededRawToken = `seeded-google-only-token-${runId}-0123456789`
    const seededHash = sha256Hex(seededRawToken)
    await db.insert(passwordResetTokens).values({
      userId: oauthUser.id,
      tokenHash: seededHash,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    })

    const res = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/reset-password", {
      token: seededRawToken,
      password: "CannotSetPassword#1234",
    })

    assert.equal(res.statusCode, 400)
    assert.equal(res.body.error.code, ERROR_CODES.VALIDATION_ERROR)
    assert.equal(res.body.error.message, EXPECTED_INVALID_RESET_MESSAGE)

    const [afterUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, oauthUser.id))
      .limit(1)
    assert.equal(afterUser?.passwordHash, null)
    assert.equal(afterUser?.sessionVersion, 1)

    const [tokenRow] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, seededHash))
      .limit(1)
    assert.equal(tokenRow?.usedAt, null)
  })

  it("resets password for hybrid Google + password account while preserving oauth_accounts link and revoking old JWT", async () => {
    const user = await registerTestUser({ password: "HybridOldPass#1234" })
    await db.insert(oauthAccounts).values({
      userId: user.userId,
      provider: "google",
      providerAccountId: `google-hybrid-${runId}`,
      email: user.email,
    })

    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email = sentEmails[0]
    assert.ok(email)
    const rawToken = extractRawToken(extractResetUrlFromEmail(email))

    const resetRes = await injectJson("POST", "/api/v1/auth/reset-password", {
      token: rawToken,
      password: "HybridNewPass#1234",
    })
    assert.equal(resetRes.statusCode, 200)

    const oldMe = await injectJson("GET", "/api/v1/auth/me", undefined, {
      headers: { authorization: `Bearer ${user.accessToken}` },
    })
    assert.equal(oldMe.statusCode, 401)

    const oldLogin = await injectJson("POST", "/api/v1/auth/login", {
      email: user.email,
      password: "HybridOldPass#1234",
    })
    assert.equal(oldLogin.statusCode, 401)

    const newLogin = await injectJson<{ data: { accessToken: string } }>(
      "POST",
      "/api/v1/auth/login",
      { email: user.email, password: "HybridNewPass#1234" }
    )
    assert.equal(newLogin.statusCode, 200)

    const oauthRows = await db
      .select()
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, user.userId))
    assert.equal(oauthRows.length, 1)
    assert.equal(oauthRows[0]?.provider, "google")
  })

  it("preserves MFA, does not bypass MFA, and invalidates pre-reset MFA challenge tokens", async () => {
    const user = await registerTestUser({ password: "MfaOldPass#1234" })

    const setupRes = await injectJson<{ data: { secret: string } }>(
      "POST",
      "/api/v1/auth/mfa/setup",
      { password: user.password },
      { headers: { authorization: `Bearer ${user.accessToken}` } }
    )
    assert.equal(setupRes.statusCode, 200)
    const totpSecret = setupRes.body.data.secret

    const confirmRes = await injectJson<{ data: { accessToken: string } }>(
      "POST",
      "/api/v1/auth/mfa/confirm",
      { code: totpCode(totpSecret) },
      { headers: { authorization: `Bearer ${user.accessToken}` } }
    )
    assert.equal(confirmRes.statusCode, 200)
    const preResetMfaAccessToken = confirmRes.body.data.accessToken

    const [mfaUserBefore] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.ok(mfaUserBefore)
    assert.equal(mfaUserBefore.mfaEnabled, true)
    assert.ok(mfaUserBefore.mfaSecretEncrypted)

    const preResetLogin = await injectJson<{
      data: { mfaRequired: boolean; challengeToken: string }
    }>("POST", "/api/v1/auth/login", {
      email: user.email,
      password: user.password,
    })
    assert.equal(preResetLogin.statusCode, 200)
    assert.equal(preResetLogin.body.data.mfaRequired, true)
    const preResetChallengeToken = preResetLogin.body.data.challengeToken
    assert.equal(
      decodeJwtPayload(preResetChallengeToken).sv,
      mfaUserBefore.sessionVersion
    )

    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email = sentEmails[0]
    assert.ok(email)
    const rawToken = extractRawToken(extractResetUrlFromEmail(email))

    const resetRes = await injectJson<{ data: { ok: boolean } }>(
      "POST",
      "/api/v1/auth/reset-password",
      { token: rawToken, password: "MfaNewPass#5678" }
    )
    assert.equal(resetRes.statusCode, 200)
    assert.deepEqual(resetRes.body, { data: { ok: true } })
    assert.equal("accessToken" in resetRes.body.data, false)

    const [mfaUserAfter] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.ok(mfaUserAfter)
    assert.equal(mfaUserAfter.mfaEnabled, true)
    assert.equal(
      mfaUserAfter.mfaSecretEncrypted,
      mfaUserBefore.mfaSecretEncrypted
    )
    assert.equal(mfaUserAfter.sessionVersion, mfaUserBefore.sessionVersion + 1)

    const preResetMe = await injectJson("GET", "/api/v1/auth/me", undefined, {
      headers: { authorization: `Bearer ${preResetMfaAccessToken}` },
    })
    assert.equal(preResetMe.statusCode, 401)

    const staleChallengeRes = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/mfa/verify",
      {
        challengeToken: preResetChallengeToken,
        code: totpCode(totpSecret),
      }
    )
    assert.equal(staleChallengeRes.statusCode, 401)
    assert.equal(staleChallengeRes.body.error.code, ERROR_CODES.UNAUTHENTICATED)

    const postResetLogin = await injectJson<{
      data: { mfaRequired: boolean; challengeToken: string }
    }>("POST", "/api/v1/auth/login", {
      email: user.email,
      password: "MfaNewPass#5678",
    })
    assert.equal(postResetLogin.statusCode, 200)
    assert.equal(postResetLogin.body.data.mfaRequired, true)
    assert.equal(
      decodeJwtPayload(postResetLogin.body.data.challengeToken).sv,
      mfaUserAfter.sessionVersion
    )

    const mfaVerifyRes = await injectJson<{ data: { accessToken: string } }>(
      "POST",
      "/api/v1/auth/mfa/verify",
      {
        challengeToken: postResetLogin.body.data.challengeToken,
        code: totpCode(totpSecret),
      }
    )
    assert.equal(mfaVerifyRes.statusCode, 200)
    assert.equal(
      decodeJwtPayload(mfaVerifyRes.body.data.accessToken).sv,
      mfaUserAfter.sessionVersion
    )

    const newMe = await injectJson("GET", "/api/v1/auth/me", undefined, {
      headers: { authorization: `Bearer ${mfaVerifyRes.body.data.accessToken}` },
    })
    assert.equal(newMe.statusCode, 200)
  })

  it("revokes pre-reset Bearer & cookie sessions and legacy JWTs without sv, while new login succeeds", async () => {
    const user = await registerTestUser({ password: "SessionOldPass#1234" })

    const bearerBefore = await injectJson("GET", "/api/v1/auth/me", undefined, {
      headers: { authorization: `Bearer ${user.accessToken}` },
    })
    assert.equal(bearerBefore.statusCode, 200)

    const cookieBefore = await injectJson("GET", "/api/v1/auth/me", undefined, {
      headers: { cookie: `hb_session=${user.accessToken}` },
    })
    assert.equal(cookieBefore.statusCode, 200)

    const legacyToken = signLegacyJwtWithoutSv({
      sub: user.userId,
      email: user.email,
      platformRole: "user",
      mfaEnabled: false,
      amr: ["pwd"],
      typ: "access",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
    const legacyMe = await injectJson("GET", "/api/v1/auth/me", undefined, {
      headers: { authorization: `Bearer ${legacyToken}` },
    })
    assert.equal(legacyMe.statusCode, 401)

    await injectJson("POST", "/api/v1/auth/forgot-password", {
      email: user.email,
    })
    const email = sentEmails[0]
    assert.ok(email)
    const rawToken = extractRawToken(extractResetUrlFromEmail(email))

    const resetRes = await injectJson("POST", "/api/v1/auth/reset-password", {
      token: rawToken,
      password: "SessionNewPass#5678",
    })
    assert.equal(resetRes.statusCode, 200)

    const bearerAfter = await injectJson<{ error: { code: string } }>(
      "GET",
      "/api/v1/auth/me",
      undefined,
      { headers: { authorization: `Bearer ${user.accessToken}` } }
    )
    assert.equal(bearerAfter.statusCode, 401)
    assert.equal(bearerAfter.body.error.code, ERROR_CODES.UNAUTHENTICATED)

    const cookieAfter = await injectJson<{ error: { code: string } }>(
      "GET",
      "/api/v1/auth/me",
      undefined,
      { headers: { cookie: `hb_session=${user.accessToken}` } }
    )
    assert.equal(cookieAfter.statusCode, 401)
    assert.equal(cookieAfter.body.error.code, ERROR_CODES.UNAUTHENTICATED)

    const newLogin = await injectJson<{ data: { accessToken: string } }>(
      "POST",
      "/api/v1/auth/login",
      { email: user.email, password: "SessionNewPass#5678" }
    )
    assert.equal(newLogin.statusCode, 200)
    assert.equal(decodeJwtPayload(newLogin.body.data.accessToken).sv, 2)

    const bearerNew = await injectJson("GET", "/api/v1/auth/me", undefined, {
      headers: { authorization: `Bearer ${newLogin.body.data.accessToken}` },
    })
    assert.equal(bearerNew.statusCode, 200)
  })

  it("enforces 10/min rate limit with 429 RATE_LIMITED on forgot-password and reset-password", async () => {
    const forgotIp = "10.99.0.1"
    for (let i = 0; i < 10; i++) {
      const res = await injectJson(
        "POST",
        "/api/v1/auth/forgot-password",
        { email: `ratelimit-${runId}-${i}@example.test` },
        { remoteAddress: forgotIp }
      )
      assert.equal(res.statusCode, 200)
    }

    const forgotLimited = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/forgot-password",
      { email: `ratelimit-${runId}-11@example.test` },
      { remoteAddress: forgotIp }
    )
    assert.equal(forgotLimited.statusCode, 429)
    assert.equal(forgotLimited.body.error.code, ERROR_CODES.RATE_LIMITED)

    const resetIp = "10.99.0.2"
    for (let i = 0; i < 10; i++) {
      const res = await injectJson(
        "POST",
        "/api/v1/auth/reset-password",
        {
          token: `unknown-rate-limit-token-${i}`.padEnd(32, "x"),
          password: "ValidPassword#1234",
        },
        { remoteAddress: resetIp }
      )
      assert.equal(res.statusCode, 400)
    }

    const resetLimited = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/reset-password",
      {
        token: "unknown-rate-limit-token-11".padEnd(32, "x"),
        password: "ValidPassword#1234",
      },
      { remoteAddress: resetIp }
    )
    assert.equal(resetLimited.statusCode, 429)
    assert.equal(resetLimited.body.error.code, ERROR_CODES.RATE_LIMITED)
  })
})
