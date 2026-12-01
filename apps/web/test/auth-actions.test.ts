import assert from "node:assert/strict"
import test from "node:test"

import {
  forgotPasswordAction,
  resetPasswordAction,
  signInAction,
} from "@/lib/auth/actions"
import {
  MFA_CHALLENGE_COOKIE,
  PROFILE_COOKIE,
  SESSION_COOKIE,
} from "@/lib/auth/dal"
import {
  __getCookie,
  __getDeletedCookies,
  __resetCookies,
  __seedCookie,
} from "./stubs/next-headers"

test("forgotPasswordAction trims email, validates input, and surfaces API success or errors", async () => {
  const originalFetch = globalThis.fetch

  try {
    let sentEmail = ""
    globalThis.fetch = (async (
      _input: string | URL | Request,
      init?: RequestInit
    ) => {
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
        email?: string
      }
      sentEmail = parsedBody.email ?? ""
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

    const invalidForm = new FormData()
    invalidForm.set("email", "not-an-email")
    const invalidResult = await forgotPasswordAction({}, invalidForm)
    assert.equal(
      invalidResult.fieldErrors?.email,
      "Enter a valid work email address."
    )
    assert.equal(invalidResult.error, "Enter a valid work email address.")

    const trimmedForm = new FormData()
    trimmedForm.set("email", "  merchant@hangbong.test  ")
    const validResult = await forgotPasswordAction({}, trimmedForm)
    assert.equal(sentEmail, "merchant@hangbong.test")
    assert.deepEqual(validResult, {
      submitted: true,
      email: "merchant@hangbong.test",
      message:
        "If an account with that email exists, we sent a password reset link.",
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "RATE_LIMITED",
            message: "Rate limit reached. Try again in a few minutes.",
          },
        }),
        { status: 429, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const rateLimitResult = await forgotPasswordAction({}, trimmedForm)
    assert.deepEqual(rateLimitResult, {
      error: "Rate limit reached. Try again in a few minutes.",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("resetPasswordAction validates token/passwords and clears session cookies only on success", async () => {
  const originalFetch = globalThis.fetch

  try {
    __resetCookies()
    __seedCookie(SESSION_COOKIE, "old-session-jwt")
    __seedCookie(PROFILE_COOKIE, "old-profile")
    __seedCookie(MFA_CHALLENGE_COOKIE, "old-mfa-challenge", { path: "/login" })

    const shortTokenForm = new FormData()
    shortTokenForm.set("token", "short")
    shortTokenForm.set("password", "valid-password-123")
    shortTokenForm.set("confirmPassword", "valid-password-123")
    const shortTokenResult = await resetPasswordAction({}, shortTokenForm)
    assert.equal(shortTokenResult.tokenInvalid, true)
    assert.ok(__getCookie(SESSION_COOKIE))

    const shortPasswordForm = new FormData()
    shortPasswordForm.set("token", "valid_reset_token_1234567890")
    shortPasswordForm.set("password", "short")
    shortPasswordForm.set("confirmPassword", "different")
    const shortPasswordResult = await resetPasswordAction({}, shortPasswordForm)
    assert.equal(
      shortPasswordResult.fieldErrors?.password,
      "Password must be at least 10 characters."
    )
    assert.equal(
      shortPasswordResult.fieldErrors?.confirmPassword,
      "Passwords do not match."
    )

    const mismatchForm = new FormData()
    mismatchForm.set("token", "valid_reset_token_1234567890")
    mismatchForm.set("password", "valid-password-123")
    mismatchForm.set("confirmPassword", "valid-password-456")
    const mismatchResult = await resetPasswordAction({}, mismatchForm)
    assert.equal(
      mismatchResult.fieldErrors?.confirmPassword,
      "Passwords do not match."
    )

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

    const validForm = new FormData()
    validForm.set("token", "  valid_reset_token_1234567890  ")
    validForm.set("password", "valid-password-123")
    validForm.set("confirmPassword", "valid-password-123")
    const apiRejectedResult = await resetPasswordAction({}, validForm)
    assert.deepEqual(apiRejectedResult, {
      error: "Password reset link is invalid or has expired",
      tokenInvalid: true,
    })
    assert.ok(__getCookie(SESSION_COOKIE))

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const unavailableResult = await resetPasswordAction({}, validForm)
    assert.deepEqual(unavailableResult, {
      error: "HangBong API is unavailable",
      tokenInvalid: false,
    })
    assert.ok(__getCookie(SESSION_COOKIE))

    let sentToken = ""
    globalThis.fetch = (async (
      _input: string | URL | Request,
      init?: RequestInit
    ) => {
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
        token?: string
      }
      sentToken = parsedBody.token ?? ""
      return new Response(JSON.stringify({ data: { ok: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch

    const successResult = await resetPasswordAction({}, validForm)
    assert.equal(sentToken, "valid_reset_token_1234567890")
    assert.deepEqual(successResult, { succeeded: true })
    assert.equal(__getCookie(SESSION_COOKIE), undefined)
    assert.equal(__getCookie(PROFILE_COOKIE), undefined)
    assert.equal(__getCookie(MFA_CHALLENGE_COOKIE), undefined)
    assert.ok(
      __getDeletedCookies().some(
        (entry) =>
          entry.name === MFA_CHALLENGE_COOKIE && entry.path === "/login"
      )
    )
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

test("signInAction surfaces API unavailability as form error instead of throwing", async () => {
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const form = new FormData()
    form.set("email", "owner@hangbong.test")
    form.set("password", "valid-password-123")
    const result = await signInAction({}, form)
    assert.deepEqual(result, { error: "HangBong API is unavailable" })

    const mfaForm = new FormData()
    mfaForm.set("challengeToken", "mfa-challenge-token-1234567890")
    mfaForm.set("code", "123456")
    const mfaResult = await signInAction({}, mfaForm)
    assert.deepEqual(mfaResult, {
      error: "HangBong API is unavailable",
      mfaRequired: true,
      challengeToken: "mfa-challenge-token-1234567890",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})
