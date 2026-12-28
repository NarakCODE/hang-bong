import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"

import {
  RESET_PASSWORD_OTP_COOKIE,
  apiBaseUrl,
  clearResetPasswordOtpCookie,
  confirmPasswordReset,
  loginWithPassword,
  readResetPasswordOtpCookie,
  requestPasswordReset,
  resendPasswordResetOtp,
  startEmailSignup,
  verifyMfaCode,
  verifyPasswordResetOtp,
  writeResetPasswordOtpCookie,
} from "@/lib/auth/dal"
import {
  __getCookie,
  __getDeletedCookies,
  __resetCookies,
  __resetHeaders,
  __seedCookie,
  __seedHeader,
} from "./stubs/next-headers"

test("requestPasswordReset sends email and handles success, rate limit, bad payload, and network failure", async () => {
  const originalFetch = globalThis.fetch
  const verificationToken = "reset_verify_token_1234567890abcdef"

  try {
    let capturedUrl = ""
    let capturedMethod = ""
    let capturedBody = ""

    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      capturedUrl = String(input)
      capturedMethod = init?.method ?? "GET"
      capturedBody = String(init?.body ?? "")
      return new Response(
        JSON.stringify({
          data: {
            ok: true,
            verificationToken,
            email: "owner@hangbong.test",
            expiresInSeconds: 600,
            resendCooldownSeconds: 60,
            message:
              "If an account with that email exists, we sent a verification code.",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const okResult = await requestPasswordReset("owner@hangbong.test")
    assert.equal(capturedUrl.endsWith("/api/v1/auth/forgot-password"), true)
    assert.equal(capturedMethod, "POST")
    assert.deepEqual(JSON.parse(capturedBody), {
      email: "owner@hangbong.test",
    })
    assert.deepEqual(okResult, {
      ok: true,
      result: {
        ok: true,
        verificationToken,
        email: "owner@hangbong.test",
        expiresInSeconds: 600,
        resendCooldownSeconds: 60,
        message:
          "If an account with that email exists, we sent a verification code.",
      },
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: { code: "RATE_LIMITED", message: "Too many attempts." },
        }),
        { status: 429, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const rateLimited = await requestPasswordReset("owner@hangbong.test")
    assert.deepEqual(rateLimited, {
      ok: false,
      status: 429,
      message: "Too many attempts.",
    })

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { unexpected: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch

    const malformed = await requestPasswordReset("owner@hangbong.test")
    assert.deepEqual(malformed, {
      ok: false,
      message: "Password reset response was not recognized",
    })

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const unavailable = await requestPasswordReset("owner@hangbong.test")
    assert.deepEqual(unavailable, {
      ok: false,
      message: "HangBong API is unavailable",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("confirmPasswordReset handles success, 400 error, malformed payload, and network failure", async () => {
  const originalFetch = globalThis.fetch

  try {
    let capturedUrl = ""
    let capturedBody = ""

    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      capturedUrl = String(input)
      capturedBody = String(init?.body ?? "")
      return new Response(JSON.stringify({ data: { ok: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch

    const okResult = await confirmPasswordReset({
      token: "valid_reset_token_1234567890",
      password: "new-strong-password-123",
    })
    assert.equal(capturedUrl.endsWith("/api/v1/auth/reset-password"), true)
    assert.deepEqual(JSON.parse(capturedBody), {
      token: "valid_reset_token_1234567890",
      password: "new-strong-password-123",
    })
    assert.deepEqual(okResult, { ok: true })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Password reset link is invalid or has expired",
          },
        }),
        { status: 400, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const rejected = await confirmPasswordReset({
      token: "expired_reset_token_12345678",
      password: "new-strong-password-123",
    })
    assert.deepEqual(rejected, {
      ok: false,
      status: 400,
      message: "Password reset link is invalid or has expired",
    })

    globalThis.fetch = (async () =>
      new Response("<html>429 Too Many Requests</html>", {
        status: 429,
        headers: { "content-type": "text/html" },
      })) as typeof fetch

    const rateLimited = await confirmPasswordReset({
      token: "valid_reset_token_1234567890",
      password: "new-strong-password-123",
    })
    assert.deepEqual(rateLimited, {
      ok: false,
      status: 429,
      message: "Too many reset attempts. Try again shortly.",
    })

    globalThis.fetch = (async () =>
      new Response("<html>Bad Gateway</html>", {
        status: 502,
        headers: { "content-type": "text/html" },
      })) as typeof fetch

    const serverError = await confirmPasswordReset({
      token: "valid_reset_token_1234567890",
      password: "new-strong-password-123",
    })
    assert.deepEqual(serverError, {
      ok: false,
      status: 502,
      message: "Could not reset password",
    })

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { ok: false } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch

    const malformed = await confirmPasswordReset({
      token: "valid_reset_token_1234567890",
      password: "new-strong-password-123",
    })
    assert.deepEqual(malformed, {
      ok: false,
      message: "Password reset response was not recognized",
    })

    globalThis.fetch = (async () => {
      throw new Error("network down")
    }) as typeof fetch

    const unavailable = await confirmPasswordReset({
      token: "valid_reset_token_1234567890",
      password: "new-strong-password-123",
    })
    assert.deepEqual(unavailable, {
      ok: false,
      message: "HangBong API is unavailable",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("loginWithPassword and verifyMfaCode return structured unavailable errors on network failure", async () => {
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const loginUnavailable = await loginWithPassword(
      "owner@hangbong.test",
      "password-123"
    )
    assert.deepEqual(loginUnavailable, {
      ok: false,
      message: "HangBong API is unavailable",
    })

    const mfaUnavailable = await verifyMfaCode("challenge-token", "123456")
    assert.deepEqual(mfaUnavailable, {
      ok: false,
      message: "HangBong API is unavailable",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("verifyPasswordResetOtp and resendPasswordResetOtp handle success, API errors, malformed payloads, and network failures", async () => {
  const originalFetch = globalThis.fetch
  const verificationToken = "reset_verify_token_1234567890abcdef"
  const resetToken = "reset_complete_token_1234567890abcdef"

  try {
    let capturedUrl = ""
    let capturedBody = ""

    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      capturedUrl = String(input)
      capturedBody = String(init?.body ?? "")
      return new Response(
        JSON.stringify({
          data: {
            resetToken,
            email: "owner@hangbong.test",
            expiresInSeconds: 900,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const verifyOk = await verifyPasswordResetOtp({
      verificationToken,
      code: "123456",
    })
    assert.equal(
      capturedUrl.endsWith("/api/v1/auth/forgot-password/verify"),
      true
    )
    assert.deepEqual(JSON.parse(capturedBody), {
      verificationToken,
      code: "123456",
    })
    assert.deepEqual(verifyOk, {
      ok: true,
      result: {
        resetToken,
        email: "owner@hangbong.test",
        expiresInSeconds: 900,
      },
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Verification code is incorrect",
          },
        }),
        { status: 400, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const verifyRejected = await verifyPasswordResetOtp({
      verificationToken,
      code: "000000",
    })
    assert.deepEqual(verifyRejected, {
      ok: false,
      status: 400,
      message: "Verification code is incorrect",
    })

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { resetToken: "short" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch

    const verifyMalformed = await verifyPasswordResetOtp({
      verificationToken,
      code: "123456",
    })
    assert.deepEqual(verifyMalformed, {
      ok: false,
      message: "Password reset verification response was not recognized",
    })

    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      capturedUrl = String(input)
      capturedBody = String(init?.body ?? "")
      return new Response(
        JSON.stringify({
          data: {
            expiresInSeconds: 600,
            resendCooldownSeconds: 60,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const resendOk = await resendPasswordResetOtp({ verificationToken })
    assert.equal(
      capturedUrl.endsWith("/api/v1/auth/forgot-password/resend"),
      true
    )
    assert.deepEqual(JSON.parse(capturedBody), { verificationToken })
    assert.deepEqual(resendOk, {
      ok: true,
      result: {
        expiresInSeconds: 600,
        resendCooldownSeconds: 60,
      },
    })

    globalThis.fetch = (async () =>
      new Response("<html>429 Too Many Requests</html>", {
        status: 429,
        headers: { "content-type": "text/html" },
      })) as typeof fetch

    const resendRateLimited = await resendPasswordResetOtp({
      verificationToken,
    })
    assert.deepEqual(resendRateLimited, {
      ok: false,
      status: 429,
      message: "Too many reset attempts. Try again shortly.",
    })

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const verifyUnavailable = await verifyPasswordResetOtp({
      verificationToken,
      code: "123456",
    })
    assert.deepEqual(verifyUnavailable, {
      ok: false,
      message: "HangBong API is unavailable",
    })

    const resendUnavailable = await resendPasswordResetOtp({
      verificationToken,
    })
    assert.deepEqual(resendUnavailable, {
      ok: false,
      message: "HangBong API is unavailable",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("reset password OTP cookie helpers scope to /forgot-password and validate payload", async () => {
  try {
    __resetCookies()

    await writeResetPasswordOtpCookie(
      "reset_verify_token_1234567890abcdef",
      "owner@hangbong.test",
      { stage: "verify", secure: false, maxAge: 600 }
    )

    const stored = __getCookie(RESET_PASSWORD_OTP_COOKIE)
    assert.ok(stored)
    assert.equal(stored.options?.httpOnly, true)
    assert.equal(stored.options?.sameSite, "lax")
    assert.equal(stored.options?.secure, false)
    assert.equal(stored.options?.path, "/forgot-password")
    assert.equal(stored.options?.maxAge, 600)

    assert.deepEqual(await readResetPasswordOtpCookie(), {
      token: "reset_verify_token_1234567890abcdef",
      email: "owner@hangbong.test",
      stage: "verify",
    })

    await writeResetPasswordOtpCookie(
      "reset_complete_token_1234567890abcdef",
      "owner@hangbong.test",
      { stage: "password", secure: true, maxAge: 900 }
    )
    assert.equal(__getCookie(RESET_PASSWORD_OTP_COOKIE)?.options?.secure, true)
    assert.equal(__getCookie(RESET_PASSWORD_OTP_COOKIE)?.options?.maxAge, 900)
    assert.deepEqual(await readResetPasswordOtpCookie(), {
      token: "reset_complete_token_1234567890abcdef",
      email: "owner@hangbong.test",
      stage: "password",
    })

    await clearResetPasswordOtpCookie()
    assert.equal(__getCookie(RESET_PASSWORD_OTP_COOKIE), undefined)
    assert.ok(
      __getDeletedCookies().some(
        (entry) =>
          entry.name === RESET_PASSWORD_OTP_COOKIE &&
          entry.path === "/forgot-password"
      )
    )

    __seedCookie(RESET_PASSWORD_OTP_COOKIE, "not-valid-base64-json", {
      path: "/forgot-password",
    })
    assert.equal(await readResetPasswordOtpCookie(), null)
  } finally {
    __resetCookies()
  }
})

test("apiBaseUrl defaults when unset or blank, strips trailing slashes, and rejects non-http(s) URLs", () => {
  const mutableEnv = process.env as Record<string, string | undefined>
  const originalUrl = mutableEnv.API_PUBLIC_URL
  const originalApiUrl = mutableEnv.API_URL
  const originalNodeEnv = mutableEnv.NODE_ENV

  try {
    mutableEnv.NODE_ENV = "test"

    delete mutableEnv.API_PUBLIC_URL
    delete mutableEnv.API_URL
    assert.equal(apiBaseUrl(), "http://127.0.0.1:4000")

    mutableEnv.API_PUBLIC_URL = "   "
    assert.equal(apiBaseUrl(), "http://127.0.0.1:4000")

    mutableEnv.API_PUBLIC_URL = "  https://api.hangbong.test///  "
    assert.equal(apiBaseUrl(), "https://api.hangbong.test")

    mutableEnv.API_PUBLIC_URL = "http://127.0.0.1:4000/"
    assert.equal(apiBaseUrl(), "http://127.0.0.1:4000")

    for (const invalid of [
      "api.hangbong.test",
      "localhost:4000",
      "ftp://api.hangbong.test",
      "not a url",
    ]) {
      mutableEnv.API_PUBLIC_URL = invalid
      assert.throws(() => apiBaseUrl(), {
        message: "API_PUBLIC_URL must be a valid http:// or https:// URL",
      })
    }
  } finally {
    if (originalUrl === undefined) {
      delete mutableEnv.API_PUBLIC_URL
    } else {
      mutableEnv.API_PUBLIC_URL = originalUrl
    }
    if (originalApiUrl === undefined) {
      delete mutableEnv.API_URL
    } else {
      mutableEnv.API_URL = originalApiUrl
    }
    if (originalNodeEnv === undefined) {
      delete mutableEnv.NODE_ENV
    } else {
      mutableEnv.NODE_ENV = originalNodeEnv
    }
  }
})

test("auth requests attach HMAC-signed x-hangbong-client-geo header from proxy country", async () => {
  const originalFetch = globalThis.fetch
  const originalSecret = process.env.GEO_FORWARD_SECRET
  process.env.GEO_FORWARD_SECRET = "web-geo-test-secret"
  __resetCookies()
  __resetHeaders()
  __seedHeader("cf-ipcountry", "kh")
  __seedHeader("x-forwarded-for", "203.0.113.10")

  try {
    const captured: { signedHeader: string | null } = { signedHeader: null }
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      captured.signedHeader = new Headers(init?.headers).get(
        "x-hangbong-client-geo"
      )
      return new Response(
        JSON.stringify({
          data: {
            verificationToken: "test-verify-token",
            email: "new@hangbong.test",
            expiresInSeconds: 600,
            resendCooldownSeconds: 60,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const result = await startEmailSignup({
      email: "new@hangbong.test",
    })
    assert.equal(result.ok, true)
    assert.ok(captured.signedHeader, "Expected x-hangbong-client-geo header")
    const [payloadB64, sigB64] = captured.signedHeader.split(".")
    assert.ok(payloadB64 && sigB64)
    const expectedSig = createHmac("sha256", "web-geo-test-secret")
      .update(payloadB64)
      .digest("base64url")
    assert.equal(sigB64, expectedSig)
    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { cc: string; src: string; iph: string; jti: string }
    assert.equal(payload.cc, "KH")
    assert.equal(payload.src, "cf-ipcountry")
    assert.equal(typeof payload.iph, "string")
    assert.ok(payload.jti.length >= 8)
  } finally {
    globalThis.fetch = originalFetch
    __resetHeaders()
    __resetCookies()
    if (originalSecret === undefined) {
      delete process.env.GEO_FORWARD_SECRET
    } else {
      process.env.GEO_FORWARD_SECRET = originalSecret
    }
  }
})
