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
import {
  PASSWORD_CHANGED_EMAIL_SUBJECT,
  PASSWORD_RESET_OTP_EMAIL_SUBJECT,
  PASSWORD_RESET_OTP_MAX_ATTEMPTS,
  PASSWORD_RESET_OTP_MAX_RESENDS,
  PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS,
  PASSWORD_RESET_OTP_TTL_SECONDS,
  PASSWORD_RESET_TOKEN_TTL_SECONDS,
  buildPasswordResetOtpRedisKey,
  parsePendingPasswordResetRecord,
} from "../src/lib/password-reset-otp-pure.js"
import { redis } from "../src/lib/redis.js"
import { totpCode } from "../src/lib/totp.js"
import { WS_READY_STATE_OPEN, WsHub, type WsSocketLike } from "../src/lib/ws-hub.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  telegramOutboundQueue,
} from "../src/queues.js"

const EXPECTED_FORGOT_MESSAGE =
  "If an account with that email exists, we sent a 6-digit verification code."
const EXPECTED_INVALID_RESET_MESSAGE =
  "Password reset link is invalid or has expired"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds = new Set<string>()
const createdRedisKeys = new Set<string>()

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

const runOctet2 = (Number.parseInt(runId.slice(0, 2), 16) % 240) + 10
const runOctet3 = (Number.parseInt(runId.slice(2, 4), 16) % 240) + 10

function rateLimitAddress(slot: number): string {
  return `10.${runOctet2}.${runOctet3}.${slot}`
}

function extractOtpFromEmail(input: SendEmailInput): string {
  assert.ok(input.text, "Expected plain text body in OTP email")
  const match = /Verification code:\s*(\d{6})/.exec(input.text)
  assert.ok(match?.[1], `Expected 6-digit OTP in text body: ${input.text}`)
  return match[1]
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

function createFakeWsSocket(): WsSocketLike & {
  sent: string[]
  closedWith: Array<{ code?: number; reason?: string }>
} {
  return {
    readyState: WS_READY_STATE_OPEN,
    sent: [],
    closedWith: [],
    send(data: string) {
      this.sent.push(data)
    },
    close(code?: number, reason?: string) {
      this.readyState = 3
      this.closedWith.push({ code, reason })
    },
    terminate() {
      this.readyState = 3
    },
    ping() {},
    on() {
      return this
    },
  }
}

describe("Auth forgot-password OTP & reset-password API + session revocation", () => {
  let configured = true
  let shouldFailSend = false
  let failOnSubject: string | null = null
  let sentEmails: SendEmailInput[] = []

  const fakeEmailTransport: EmailTransport = {
    isEmailConfigured: () => configured,
    sendEmail: async (input) => {
      if (shouldFailSend || (failOnSubject && input.subject === failOnSubject)) {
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
    failOnSubject = null
    sentEmails = []
    if (createdRedisKeys.size > 0) {
      await redis.del(...createdRedisKeys).catch(() => undefined)
      createdRedisKeys.clear()
    }
    if (createdUserIds.size > 0) {
      const ids = [...createdUserIds]
      await db.delete(users).where(inArray(users.id, ids))
      createdUserIds.clear()
    }
  })

  after(async () => {
    await app.close().catch(() => undefined)
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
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

  async function startForgotPassword(email: string) {
    const res = await injectJson<{
      data: {
        ok: boolean
        verificationToken: string
        email: string
        expiresInSeconds: number
        resendCooldownSeconds: number
        message: string
      }
    }>("POST", "/api/v1/auth/forgot-password", { email })
    assert.equal(res.statusCode, 200)
    createdRedisKeys.add(
      buildPasswordResetOtpRedisKey(res.body.data.verificationToken)
    )
    return res
  }

  async function verifyOtpAndGetResetToken(
    verificationToken: string,
    code: string
  ) {
    const res = await injectJson<{
      data: {
        resetToken: string
        email: string
        expiresInSeconds: number
      }
    }>("POST", "/api/v1/auth/forgot-password/verify", {
      verificationToken,
      code,
    })
    assert.equal(res.statusCode, 200)
    return res.body.data
  }

  async function issueResetTokenViaOtp(email: string) {
    const startRes = await startForgotPassword(email)
    const otpEmail = sentEmails.at(-1)
    assert.ok(otpEmail)
    const code = extractOtpFromEmail(otpEmail)
    const verified = await verifyOtpAndGetResetToken(
      startRes.body.data.verificationToken,
      code
    )
    return {
      verificationToken: startRes.body.data.verificationToken,
      code,
      ...verified,
    }
  }

  async function agePendingOtpRecord(
    verificationToken: string,
    ageMs: number
  ): Promise<void> {
    const key = buildPasswordResetOtpRedisKey(verificationToken)
    const record = parsePendingPasswordResetRecord(await redis.get(key))
    assert.ok(record, "Expected pending OTP record in Redis")
    await redis.set(
      key,
      JSON.stringify({ ...record, lastSentAt: Date.now() - ageMs }),
      "EX",
      PASSWORD_RESET_OTP_TTL_SECONDS
    )
  }

  it("asks for the name after the email is verified at sign-up", async () => {
    const email = nextEmail("late-name")
    const start = await injectJson<{ data: { verificationToken: string } }>(
      "POST",
      "/api/v1/auth/register/start",
      { email }
    )
    assert.equal(start.statusCode, 200)
    const mail = sentEmails.at(-1)
    assert.ok(mail)
    assert.match(mail.text ?? "", /^Hi there,/)

    const verify = await injectJson<{ data: { completionToken: string } }>(
      "POST",
      "/api/v1/auth/register/verify",
      {
        verificationToken: start.body.data.verificationToken,
        code: extractOtpFromEmail(mail),
      }
    )
    assert.equal(verify.statusCode, 200)
    const { completionToken } = verify.body.data

    // Without a name the request fails, and the verified session survives.
    const nameless = await injectJson(
      "POST",
      "/api/v1/auth/register/complete",
      { completionToken, password: "InitialPass#1234" }
    )
    assert.equal(nameless.statusCode, 400)

    const complete = await injectJson<{
      data: { user: { id: string; displayName: string } }
    }>("POST", "/api/v1/auth/register/complete", {
      completionToken,
      password: "InitialPass#1234",
      displayName: "Sok Dara",
    })
    assert.equal(complete.statusCode, 201)
    createdUserIds.add(complete.body.data.user.id)
    assert.equal(complete.body.data.user.displayName, "Sok Dara")

    const taken = await injectJson("POST", "/api/v1/auth/register/start", {
      email,
    })
    assert.equal(taken.statusCode, 409)
  })

  it("changes the password of a signed-in user and signs out other sessions", async () => {
    const user = await registerTestUser()
    const change = (body: Record<string, string>, token = user.accessToken) =>
      injectJson<{ data: { accessToken: string } }>(
        "POST",
        "/api/v1/auth/password/change",
        body,
        { headers: { authorization: `Bearer ${token}` } }
      )
    const newPassword = "ChangedPass#5678"

    const signedOut = await injectJson("POST", "/api/v1/auth/password/change", {
      currentPassword: user.password,
      newPassword,
    })
    assert.equal(signedOut.statusCode, 401)
    const wrong = await change({
      currentPassword: "WrongPass#0000",
      newPassword,
    })
    assert.equal(wrong.statusCode, 400)
    const same = await change({
      currentPassword: user.password,
      newPassword: user.password,
    })
    assert.equal(same.statusCode, 400)

    sentEmails.length = 0
    const changed = await change({
      currentPassword: user.password,
      newPassword,
    })
    assert.equal(changed.statusCode, 200)
    assert.equal(sentEmails.at(-1)?.subject, PASSWORD_CHANGED_EMAIL_SUBJECT)

    const me = (token: string) =>
      injectJson("GET", "/api/v1/auth/me", undefined, {
        headers: { authorization: `Bearer ${token}` },
      })
    assert.equal((await me(user.accessToken)).statusCode, 401)
    assert.equal((await me(changed.body.data.accessToken)).statusCode, 200)

    const oldLogin = await injectJson("POST", "/api/v1/auth/login", {
      email: user.email,
      password: user.password,
    })
    assert.equal(oldLogin.statusCode, 401)
    const newLogin = await injectJson("POST", "/api/v1/auth/login", {
      email: user.email,
      password: newPassword,
    })
    assert.equal(newLogin.statusCode, 200)
  })

  it("completes the full 4-step OTP password reset flow and sends password-changed alert", async () => {
    const user = await registerTestUser({
      displayName: 'Bob <Admin> & "Co"',
      password: "OldPassword#1234",
    })

    const startRes = await startForgotPassword(user.email)
    assert.equal(startRes.body.data.ok, true)
    assert.equal(startRes.body.data.email, user.email)
    assert.equal(
      startRes.body.data.expiresInSeconds,
      PASSWORD_RESET_OTP_TTL_SECONDS
    )
    assert.equal(
      startRes.body.data.resendCooldownSeconds,
      PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS
    )
    assert.equal(startRes.body.data.message, EXPECTED_FORGOT_MESSAGE)
    assert.ok(startRes.body.data.verificationToken.length >= 32)

    assert.equal(sentEmails.length, 1)
    const otpEmail = sentEmails[0]!
    assert.equal(otpEmail.to, user.email)
    assert.equal(otpEmail.subject, PASSWORD_RESET_OTP_EMAIL_SUBJECT)
    assert.ok(otpEmail.html.includes("Bob &lt;Admin&gt; &amp; &quot;Co&quot;"))
    assert.equal(otpEmail.html.includes("<Admin>"), false)
    const code = extractOtpFromEmail(otpEmail)

    const tokensBeforeVerify = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, user.userId))
    assert.equal(tokensBeforeVerify.length, 0)

    const beforeVerifyMs = Date.now()
    const verifyData = await verifyOtpAndGetResetToken(
      startRes.body.data.verificationToken,
      code
    )
    assert.equal(verifyData.email, user.email)
    assert.equal(verifyData.expiresInSeconds, PASSWORD_RESET_TOKEN_TTL_SECONDS)
    assert.ok(verifyData.resetToken.length >= 32)

    const redisAfterVerify = await redis.get(
      buildPasswordResetOtpRedisKey(startRes.body.data.verificationToken)
    )
    assert.equal(redisAfterVerify, null)

    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, user.userId))
    assert.equal(rows.length, 1)
    const tokenRow = rows[0]!
    assert.equal(tokenRow.tokenHash, sha256Hex(verifyData.resetToken))
    assert.notEqual(tokenRow.tokenHash, verifyData.resetToken)
    assert.equal(tokenRow.usedAt, null)
    const ttlMs = tokenRow.expiresAt.getTime() - beforeVerifyMs
    assert.ok(
      ttlMs > 14 * 60 * 1000 && ttlMs <= 15 * 60 * 1000 + 5_000,
      `Expected ~15m TTL, got ${ttlMs}ms`
    )

    const resetRes = await injectJson<{ data: { ok: boolean } }>(
      "POST",
      "/api/v1/auth/reset-password",
      { token: verifyData.resetToken, password: "NewPassword#5678" }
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

    assert.equal(sentEmails.length, 2)
    const alertEmail = sentEmails[1]!
    assert.equal(alertEmail.to, user.email)
    assert.equal(alertEmail.subject, PASSWORD_CHANGED_EMAIL_SUBJECT)
    assert.ok(alertEmail.html.includes("Bob &lt;Admin&gt; &amp; &quot;Co&quot;"))
    assert.match(alertEmail.html, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/)
    assert.match(alertEmail.text ?? "", /signed out/i)

    const [updatedUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.equal(updatedUser?.sessionVersion, 2)

    const oldLogin = await injectJson("POST", "/api/v1/auth/login", {
      email: user.email,
      password: "OldPassword#1234",
    })
    assert.equal(oldLogin.statusCode, 401)

    const newLogin = await injectJson<{ data: { accessToken: string } }>(
      "POST",
      "/api/v1/auth/login",
      { email: user.email, password: "NewPassword#5678" }
    )
    assert.equal(newLogin.statusCode, 200)
    assert.ok(newLogin.body.data.accessToken)
  })

  it("maintains strict anti-enumeration across start, resend, and verify for unknown and OAuth-only emails", async () => {
    const existing = await registerTestUser()
    const unknownEmail = nextEmail("unknown")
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
      providerAccountId: `google-sub-${runId}-anti-enum`,
      email: oauthEmail,
    })

    const realStart = await startForgotPassword(existing.email)
    assert.equal(sentEmails.length, 1)

    sentEmails = []
    const unknownStart = await startForgotPassword(unknownEmail)
    assert.equal(sentEmails.length, 0)
    assert.deepEqual(
      {
        ok: unknownStart.body.data.ok,
        expiresInSeconds: unknownStart.body.data.expiresInSeconds,
        resendCooldownSeconds: unknownStart.body.data.resendCooldownSeconds,
        message: unknownStart.body.data.message,
      },
      {
        ok: realStart.body.data.ok,
        expiresInSeconds: realStart.body.data.expiresInSeconds,
        resendCooldownSeconds: realStart.body.data.resendCooldownSeconds,
        message: realStart.body.data.message,
      }
    )

    const oauthStart = await startForgotPassword(oauthEmail)
    assert.equal(sentEmails.length, 0)
    assert.equal(oauthStart.body.data.message, EXPECTED_FORGOT_MESSAGE)

    // Resend behaves identically for decoy (unknown / OAuth-only) tokens without sending email
    for (const decoyToken of [
      unknownStart.body.data.verificationToken,
      oauthStart.body.data.verificationToken,
    ]) {
      const immediateResend = await injectJson<{ error: { code: string } }>(
        "POST",
        "/api/v1/auth/forgot-password/resend",
        { verificationToken: decoyToken }
      )
      assert.equal(immediateResend.statusCode, 429)
      assert.equal(immediateResend.body.error.code, ERROR_CODES.RATE_LIMITED)

      await agePendingOtpRecord(decoyToken, 61_000)
      const allowedResend = await injectJson<{
        data: { expiresInSeconds: number; resendCooldownSeconds: number }
      }>("POST", "/api/v1/auth/forgot-password/resend", {
        verificationToken: decoyToken,
      })
      assert.equal(allowedResend.statusCode, 200)
      assert.deepEqual(allowedResend.body, {
        data: {
          expiresInSeconds: PASSWORD_RESET_OTP_TTL_SECONDS,
          resendCooldownSeconds: PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS,
        },
      })
      assert.equal(sentEmails.length, 0)
    }

    // Verify enforces identical 5-attempt lockout on decoy tokens
    const decoyVerifyToken = unknownStart.body.data.verificationToken
    for (let i = 1; i < PASSWORD_RESET_OTP_MAX_ATTEMPTS; i++) {
      const res = await injectJson<{
        error: { code: string; message: string }
      }>("POST", "/api/v1/auth/forgot-password/verify", {
        verificationToken: decoyVerifyToken,
        code: "123456",
      })
      assert.equal(res.statusCode, 400)
      assert.equal(res.body.error.code, ERROR_CODES.VALIDATION_ERROR)
      assert.equal(res.body.error.message, "Verification code is incorrect")
    }

    const lockoutRes = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/forgot-password/verify", {
      verificationToken: decoyVerifyToken,
      code: "123456",
    })
    assert.equal(lockoutRes.statusCode, 400)
    assert.equal(
      lockoutRes.body.error.message,
      "Too many incorrect attempts. Start password reset again."
    )

    const oauthRows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, oauthUser.id))
    assert.equal(oauthRows.length, 0)
  })

  it("enforces resend cooldown (60s), max resends (3), and invalidates old OTP codes", async () => {
    const user = await registerTestUser()
    const startRes = await startForgotPassword(user.email)
    const token = startRes.body.data.verificationToken
    const code1 = extractOtpFromEmail(sentEmails[0]!)

    const tooSoon = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/forgot-password/resend", {
      verificationToken: token,
    })
    assert.equal(tooSoon.statusCode, 429)
    assert.equal(tooSoon.body.error.code, ERROR_CODES.RATE_LIMITED)
    assert.equal(
      tooSoon.body.error.message,
      "Please wait before requesting another code."
    )

    // Fail 2 attempts before resending; resend should reset attempts to 0
    for (let i = 0; i < 2; i++) {
      const badVerify = await injectJson("POST", "/api/v1/auth/forgot-password/verify", {
        verificationToken: token,
        code: "999999",
      })
      assert.equal(badVerify.statusCode, 400)
    }

    let latestCode = code1
    for (let i = 1; i <= PASSWORD_RESET_OTP_MAX_RESENDS; i++) {
      await agePendingOtpRecord(token, 61_000)
      const resendRes = await injectJson<{
        data: { expiresInSeconds: number; resendCooldownSeconds: number }
      }>("POST", "/api/v1/auth/forgot-password/resend", {
        verificationToken: token,
      })
      assert.equal(resendRes.statusCode, 200)
      assert.equal(sentEmails.length, i + 1)
      latestCode = extractOtpFromEmail(sentEmails[i]!)
    }

    await agePendingOtpRecord(token, 61_000)
    const maxResendErr = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/forgot-password/resend", {
      verificationToken: token,
    })
    assert.equal(maxResendErr.statusCode, 429)
    assert.equal(maxResendErr.body.error.code, ERROR_CODES.RATE_LIMITED)
    assert.equal(
      maxResendErr.body.error.message,
      "Too many code requests. Start password reset again."
    )

    if (code1 !== latestCode) {
      const oldCodeVerify = await injectJson("POST", "/api/v1/auth/forgot-password/verify", {
        verificationToken: token,
        code: code1,
      })
      assert.equal(oldCodeVerify.statusCode, 400)
    }

    const verified = await verifyOtpAndGetResetToken(token, latestCode)
    assert.equal(verified.email, user.email)
  })

  it("locks out OTP verification after 5 incorrect attempts and preserves remaining TTL before lockout", async () => {
    const user = await registerTestUser()
    const startRes = await startForgotPassword(user.email)
    const token = startRes.body.data.verificationToken
    const realCode = extractOtpFromEmail(sentEmails[0]!)
    const wrongCode = realCode === "000000" ? "111111" : "000000"
    const key = buildPasswordResetOtpRedisKey(token)

    await redis.expire(key, 300)

    for (let i = 1; i < PASSWORD_RESET_OTP_MAX_ATTEMPTS; i++) {
      const res = await injectJson<{
        error: { code: string; message: string }
      }>("POST", "/api/v1/auth/forgot-password/verify", {
        verificationToken: token,
        code: wrongCode,
      })
      assert.equal(res.statusCode, 400)
      assert.equal(res.body.error.code, ERROR_CODES.VALIDATION_ERROR)
      assert.equal(res.body.error.message, "Verification code is incorrect")

      const ttl = await redis.ttl(key)
      assert.ok(ttl > 0 && ttl <= 300, `Expected preserved TTL <= 300, got ${ttl}`)
    }

    const fifthAttempt = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/forgot-password/verify", {
      verificationToken: token,
      code: wrongCode,
    })
    assert.equal(fifthAttempt.statusCode, 400)
    assert.equal(fifthAttempt.body.error.code, ERROR_CODES.VALIDATION_ERROR)
    assert.equal(
      fifthAttempt.body.error.message,
      "Too many incorrect attempts. Start password reset again."
    )
    assert.equal(await redis.get(key), null)

    const afterLockout = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/forgot-password/verify", {
      verificationToken: token,
      code: realCode,
    })
    assert.equal(afterLockout.statusCode, 400)
    assert.equal(
      afterLockout.body.error.message,
      "Verification code expired. Start password reset again."
    )
  })

  it("matches email case-insensitively on forgot-password and completes reset", async () => {
    const lowerEmail = nextEmail("case")
    const user = await registerTestUser({ email: lowerEmail })

    const startRes = await startForgotPassword(lowerEmail.toUpperCase())
    assert.equal(startRes.body.data.email, lowerEmail)
    assert.equal(sentEmails.length, 1)
    assert.equal(sentEmails[0]?.to, lowerEmail)

    const code = extractOtpFromEmail(sentEmails[0]!)
    const verified = await verifyOtpAndGetResetToken(
      startRes.body.data.verificationToken,
      code
    )

    const resetRes = await injectJson<{ data: { ok: boolean } }>(
      "POST",
      "/api/v1/auth/reset-password",
      { token: verified.resetToken, password: "UpdatedCasePass#1234" }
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

  it("handles unconfigured email in non-prod and production, plus mail delivery failures on start, resend, and reset", async () => {
    const user = await registerTestUser({ password: "MailResilience#1234" })

    // 1) Unconfigured in non-production: returns 200 and leaves real OTP in Redis
    configured = false
    const nonProdStart = await startForgotPassword(user.email)
    assert.equal(sentEmails.length, 0)
    const nonProdRecord = parsePendingPasswordResetRecord(
      await redis.get(
        buildPasswordResetOtpRedisKey(nonProdStart.body.data.verificationToken)
      )
    )
    assert.equal(nonProdRecord?.userId, user.userId)

    // 2) Unconfigured in production: returns 200 (anti-enumeration) but swaps otpHash to decoy
    const originalNodeEnv = env.NODE_ENV
    env.NODE_ENV = "production"
    try {
      const prodStart = await startForgotPassword(user.email)
      assert.equal(sentEmails.length, 0)
      const prodRecord = parsePendingPasswordResetRecord(
        await redis.get(
          buildPasswordResetOtpRedisKey(prodStart.body.data.verificationToken)
        )
      )
      assert.equal(prodRecord?.userId, user.userId)
    } finally {
      env.NODE_ENV = originalNodeEnv
    }

    // 3) sendEmail throws on forgot-password: returns 200 and stores decoy hash
    configured = true
    shouldFailSend = true
    const failedStart = await startForgotPassword(user.email)
    const failedVerify = await injectJson("POST", "/api/v1/auth/forgot-password/verify", {
      verificationToken: failedStart.body.data.verificationToken,
      code: "000000",
    })
    assert.equal(failedVerify.statusCode, 400)

    // 4) sendEmail throws on resend: returns 200 (non-enumerating) and invalidates previous OTP
    shouldFailSend = false
    const realStart = await startForgotPassword(user.email)
    const firstCode = extractOtpFromEmail(sentEmails[0]!)
    await agePendingOtpRecord(realStart.body.data.verificationToken, 61_000)

    shouldFailSend = true
    const failedResend = await injectJson<{
      data: { expiresInSeconds: number; resendCooldownSeconds: number }
    }>("POST", "/api/v1/auth/forgot-password/resend", {
      verificationToken: realStart.body.data.verificationToken,
    })
    assert.equal(failedResend.statusCode, 200)
    const oldAfterFailedResend = await injectJson(
      "POST",
      "/api/v1/auth/forgot-password/verify",
      {
        verificationToken: realStart.body.data.verificationToken,
        code: firstCode,
      }
    )
    assert.equal(oldAfterFailedResend.statusCode, 400)

    // 5) sendEmail succeeds for OTP, throws on password-changed alert: reset still succeeds
    shouldFailSend = false
    sentEmails = []
    const verified = await issueResetTokenViaOtp(user.email)
    failOnSubject = PASSWORD_CHANGED_EMAIL_SUBJECT
    const resetRes = await injectJson<{ data: { ok: boolean } }>(
      "POST",
      "/api/v1/auth/reset-password",
      { token: verified.resetToken, password: "RecoveredPass#5678" }
    )
    assert.equal(resetRes.statusCode, 200)
    assert.deepEqual(resetRes.body, { data: { ok: true } })

    const loginRes = await injectJson("POST", "/api/v1/auth/login", {
      email: user.email,
      password: "RecoveredPass#5678",
    })
    assert.equal(loginRes.statusCode, 200)
  })

  it("exercises default lib/email.ts transport with mocked fetch for OTP, password-changed alert, and unconfigured env", async () => {
    const user = await registerTestUser()
    const defaultApp = await buildApp()
    const originalKey = env.RESEND_API_KEY
    const originalEmailMode = env.EMAIL_MODE
    const originalEmailDevOverride = env.EMAIL_DEV_OVERRIDE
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
      env.EMAIL_MODE = "resend"
      env.EMAIL_DEV_OVERRIDE = undefined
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

      const startJson = resConfigured.json() as {
        data: { verificationToken: string }
      }
      createdRedisKeys.add(
        buildPasswordResetOtpRedisKey(startJson.data.verificationToken)
      )

      const headers = fetchCalls[0]?.init?.headers as Record<string, string>
      assert.equal(
        headers.authorization,
        "Bearer re_test_key_for_isolated_unit_check"
      )

      const otpPayload = JSON.parse(String(fetchCalls[0]?.init?.body)) as {
        to: string[]
        subject: string
        html: string
        text: string
      }
      assert.deepEqual(otpPayload.to, [user.email])
      assert.equal(otpPayload.subject, PASSWORD_RESET_OTP_EMAIL_SUBJECT)
      const code = extractOtpFromEmail({
        to: otpPayload.to,
        subject: otpPayload.subject,
        html: otpPayload.html,
        text: otpPayload.text,
      })

      const verifyRes = await defaultApp.inject({
        method: "POST",
        url: "/api/v1/auth/forgot-password/verify",
        remoteAddress: nextRemoteAddress(),
        payload: {
          verificationToken: startJson.data.verificationToken,
          code,
        },
      })
      assert.equal(verifyRes.statusCode, 200)
      const verifyJson = verifyRes.json() as { data: { resetToken: string } }

      const resetRes = await defaultApp.inject({
        method: "POST",
        url: "/api/v1/auth/reset-password",
        remoteAddress: nextRemoteAddress(),
        payload: {
          token: verifyJson.data.resetToken,
          password: "DefaultTransport#1234",
        },
      })
      assert.equal(resetRes.statusCode, 200)
      assert.equal(fetchCalls.length, 2)

      const changedPayload = JSON.parse(String(fetchCalls[1]?.init?.body)) as {
        to: string[]
        subject: string
        text: string
      }
      assert.deepEqual(changedPayload.to, [user.email])
      assert.equal(changedPayload.subject, PASSWORD_CHANGED_EMAIL_SUBJECT)
      assert.match(changedPayload.text, /signed out/i)

      env.RESEND_API_KEY = undefined
      const resUnconfigured = await defaultApp.inject({
        method: "POST",
        url: "/api/v1/auth/forgot-password",
        remoteAddress: nextRemoteAddress(),
        payload: { email: user.email },
      })
      assert.equal(resUnconfigured.statusCode, 200)
      const unconfJson = resUnconfigured.json() as {
        data: { verificationToken: string }
      }
      createdRedisKeys.add(
        buildPasswordResetOtpRedisKey(unconfJson.data.verificationToken)
      )
      assert.equal(fetchCalls.length, 2)
    } finally {
      env.RESEND_API_KEY = originalKey
      env.EMAIL_MODE = originalEmailMode
      env.EMAIL_DEV_OVERRIDE = originalEmailDevOverride
      fetchMock.mock.restore()
      await defaultApp.close().catch(() => undefined)
    }
  })

  it("rejects expired reset tokens without modifying passwordHash, sessionVersion, or usedAt", async () => {
    const user = await registerTestUser({ password: "KeepPassword#1234" })
    const [beforeUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1)
    assert.ok(beforeUser)

    const { resetToken } = await issueResetTokenViaOtp(user.email)
    const tokenHash = sha256Hex(resetToken)

    await db
      .update(passwordResetTokens)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(passwordResetTokens.tokenHash, tokenHash))

    const resetRes = await injectJson<{
      error: { code: string; message: string }
    }>("POST", "/api/v1/auth/reset-password", {
      token: resetToken,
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

  it("rejects unknown, malformed, short-password, invalid-OTP, and invalid-email inputs with 400 VALIDATION_ERROR", async () => {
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

    const invalidOtpRes = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/forgot-password/verify",
      {
        verificationToken: "c".repeat(32),
        code: "12ab56",
      }
    )
    assert.equal(invalidOtpRes.statusCode, 400)
    assert.equal(invalidOtpRes.body.error.code, ERROR_CODES.VALIDATION_ERROR)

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

    const { resetToken: token1 } = await issueResetTokenViaOtp(user.email)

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
    const { resetToken: token2 } = await issueResetTokenViaOtp(user.email)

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

  it("invalidates superseded prior reset tokens when OTP verification succeeds again", async () => {
    const user = await registerTestUser({ password: "InitialPass#1234" })

    const { resetToken: token1 } = await issueResetTokenViaOtp(user.email)
    const { resetToken: token2 } = await issueResetTokenViaOtp(user.email)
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
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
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

    const { resetToken } = await issueResetTokenViaOtp(user.email)

    const resetRes = await injectJson("POST", "/api/v1/auth/reset-password", {
      token: resetToken,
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

    const { resetToken } = await issueResetTokenViaOtp(user.email)

    const resetRes = await injectJson<{ data: { ok: boolean } }>(
      "POST",
      "/api/v1/auth/reset-password",
      { token: resetToken, password: "MfaNewPass#5678" }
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

  it("revokes pre-reset Bearer & cookie sessions, legacy JWTs, and live WS sockets while new login succeeds", async () => {
    const user = await registerTestUser({ password: "SessionOldPass#1234" })

    const testWsHub = new WsHub({
      createSubscriber: () => redis.duplicate(),
      canSubscribeStoreOrders: async () => false,
      heartbeatIntervalMs: 0,
    })
    const wsSocket = createFakeWsSocket()
    const wsConn = await testWsHub.registerConnection({
      socket: wsSocket,
      userId: user.userId,
      sessionVersion: 1,
    })

    try {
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

      const { resetToken } = await issueResetTokenViaOtp(user.email)

      const resetRes = await injectJson("POST", "/api/v1/auth/reset-password", {
        token: resetToken,
        password: "SessionNewPass#5678",
      })
      assert.equal(resetRes.statusCode, 200)

      // Allow Redis pub/sub session.revoked delivery to reach testWsHub
      await new Promise((resolve) => setTimeout(resolve, 100))
      assert.equal(wsSocket.closedWith.length, 1)
      assert.equal(wsSocket.closedWith[0]?.code, 4001)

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
    } finally {
      await testWsHub.unregisterConnection(wsConn).catch(() => undefined)
      await testWsHub.close().catch(() => undefined)
    }
  })

  it("enforces route rate limits with 429 RATE_LIMITED on forgot-password, resend, verify, and reset-password", async () => {
    const forgotIp = rateLimitAddress(1)
    for (let i = 0; i < 10; i++) {
      const res = await injectJson<{ data: { verificationToken: string } }>(
        "POST",
        "/api/v1/auth/forgot-password",
        { email: `ratelimit-${runId}-${i}@example.test` },
        { remoteAddress: forgotIp }
      )
      assert.equal(res.statusCode, 200)
      createdRedisKeys.add(
        buildPasswordResetOtpRedisKey(res.body.data.verificationToken)
      )
    }

    const forgotLimited = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/forgot-password",
      { email: `ratelimit-${runId}-11@example.test` },
      { remoteAddress: forgotIp }
    )
    assert.equal(forgotLimited.statusCode, 429)
    assert.equal(forgotLimited.body.error.code, ERROR_CODES.RATE_LIMITED)

    const resendIp = rateLimitAddress(2)
    for (let i = 0; i < 10; i++) {
      const res = await injectJson(
        "POST",
        "/api/v1/auth/forgot-password/resend",
        { verificationToken: `unknown-resend-token-${i}`.padEnd(32, "x") },
        { remoteAddress: resendIp }
      )
      assert.equal(res.statusCode, 400)
    }
    const resendLimited = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/forgot-password/resend",
      { verificationToken: "unknown-resend-token-11".padEnd(32, "x") },
      { remoteAddress: resendIp }
    )
    assert.equal(resendLimited.statusCode, 429)
    assert.equal(resendLimited.body.error.code, ERROR_CODES.RATE_LIMITED)

    const verifyIp = rateLimitAddress(3)
    for (let i = 0; i < 20; i++) {
      const res = await injectJson(
        "POST",
        "/api/v1/auth/forgot-password/verify",
        {
          verificationToken: `unknown-verify-token-${i}`.padEnd(32, "x"),
          code: "123456",
        },
        { remoteAddress: verifyIp }
      )
      assert.equal(res.statusCode, 400)
    }
    const verifyLimited = await injectJson<{ error: { code: string } }>(
      "POST",
      "/api/v1/auth/forgot-password/verify",
      {
        verificationToken: "unknown-verify-token-21".padEnd(32, "x"),
        code: "123456",
      },
      { remoteAddress: verifyIp }
    )
    assert.equal(verifyLimited.statusCode, 429)
    assert.equal(verifyLimited.body.error.code, ERROR_CODES.RATE_LIMITED)

    const resetIp = rateLimitAddress(4)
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
