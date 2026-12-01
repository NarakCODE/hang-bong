import assert from "node:assert/strict"
import test from "node:test"

import {
  confirmPasswordReset,
  loginWithPassword,
  requestPasswordReset,
  verifyMfaCode,
} from "@/lib/auth/dal"

test("requestPasswordReset sends email and handles success, rate limit, bad payload, and network failure", async () => {
  const originalFetch = globalThis.fetch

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
            message:
              "If an account with that email exists, we sent a password reset link.",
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
      message:
        "If an account with that email exists, we sent a password reset link.",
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
