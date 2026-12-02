import assert from "node:assert/strict"
import test from "node:test"

import {
  cancelSignupOtpAction,
  forgotPasswordAction,
  resendSignupOtpAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
} from "@/lib/auth/actions"
import {
  MFA_CHALLENGE_COOKIE,
  PROFILE_COOKIE,
  SESSION_COOKIE,
  SIGNUP_OTP_COOKIE,
  readSignupOtpCookie,
} from "@/lib/auth/dal"
import {
  __getCookie,
  __getDeletedCookies,
  __resetCookies,
  __seedCookie,
} from "./stubs/next-headers"
import { RedirectSignal } from "./stubs/next-navigation"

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

test("signUpAction enforces details -> email OTP verify -> create password -> redirect to /onboarding", async () => {
  const originalFetch = globalThis.fetch
  const verificationToken = "signup_verify_token_1234567890abcdef"
  const completionToken = "signup_complete_token_1234567890abcdef"
  const accessToken = "eyJhbGciOiJIUzI1NiJ9.signup_access_token_payload.sig"

  try {
    __resetCookies()

    const invalidForm = new FormData()
    invalidForm.set("displayName", "")
    invalidForm.set("email", "bad-email")
    const invalidResult = await signUpAction({}, invalidForm)
    assert.deepEqual(invalidResult, {
      step: "details",
      fieldErrors: {
        displayName: "Enter your full name.",
        email: "Enter a valid work email address.",
      },
    })

    let startBody: Record<string, unknown> | null = null
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      assert.ok(String(input).endsWith("/api/v1/auth/register/start"))
      startBody = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >
      return new Response(
        JSON.stringify({
          data: {
            verificationToken,
            email: "owner@hangbong.test",
            expiresInSeconds: 600,
            resendCooldownSeconds: 60,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const startForm = new FormData()
    startForm.set("displayName", "Sok Dara")
    startForm.set("email", "  owner@hangbong.test  ")
    const startResult = await signUpAction({}, startForm)
    assert.deepEqual(startBody, {
      displayName: "Sok Dara",
      email: "owner@hangbong.test",
    })
    assert.deepEqual(startResult, {
      step: "verify",
      pendingEmail: "owner@hangbong.test",
      resendCooldownSeconds: 60,
    })
    assert.equal(__getCookie(SESSION_COOKIE), undefined)
    const otpCookie = __getCookie(SIGNUP_OTP_COOKIE)
    assert.ok(otpCookie)
    assert.equal(otpCookie.options?.httpOnly, true)
    assert.equal(otpCookie.options?.path, "/signup")
    assert.equal(otpCookie.options?.maxAge, 600)
    assert.deepEqual(await readSignupOtpCookie(), {
      token: verificationToken,
      email: "owner@hangbong.test",
      stage: "verify",
    })

    const badCodeForm = new FormData()
    badCodeForm.set("step", "verify")
    badCodeForm.set("code", "12a")
    const badCodeResult = await signUpAction({}, badCodeForm)
    assert.deepEqual(badCodeResult, {
      step: "verify",
      pendingEmail: "owner@hangbong.test",
      fieldErrors: { code: "Enter the 6-digit verification code." },
    })
    assert.ok(__getCookie(SIGNUP_OTP_COOKIE))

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

    const wrongCodeForm = new FormData()
    wrongCodeForm.set("step", "verify")
    wrongCodeForm.set("code", "000000")
    const wrongCodeResult = await signUpAction({}, wrongCodeForm)
    assert.deepEqual(wrongCodeResult, {
      error: "Verification code is incorrect",
      step: "verify",
      pendingEmail: "owner@hangbong.test",
    })
    assert.ok(__getCookie(SIGNUP_OTP_COOKIE))
    assert.equal(__getCookie(SESSION_COOKIE), undefined)

    let verifyBody: Record<string, unknown> | null = null
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      assert.ok(String(input).endsWith("/api/v1/auth/register/verify"))
      verifyBody = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >
      return new Response(
        JSON.stringify({
          data: {
            completionToken,
            email: "owner@hangbong.test",
            expiresInSeconds: 900,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const verifyForm = new FormData()
    verifyForm.set("step", "verify")
    verifyForm.set("code", "654321")
    const verifyResult = await signUpAction({}, verifyForm)
    assert.deepEqual(verifyBody, {
      verificationToken,
      code: "654321",
    })
    assert.deepEqual(verifyResult, {
      step: "password",
      pendingEmail: "owner@hangbong.test",
      notice:
        "Email verified. Create a password to finish setting up your account.",
    })
    assert.equal(__getCookie(SESSION_COOKIE), undefined)
    assert.deepEqual(await readSignupOtpCookie(), {
      token: completionToken,
      email: "owner@hangbong.test",
      stage: "password",
    })
    assert.equal(__getCookie(SIGNUP_OTP_COOKIE)?.options?.maxAge, 900)

    const shortPasswordForm = new FormData()
    shortPasswordForm.set("step", "password")
    shortPasswordForm.set("password", "short")
    shortPasswordForm.set("confirmPassword", "different")
    const shortPasswordResult = await signUpAction({}, shortPasswordForm)
    assert.deepEqual(shortPasswordResult, {
      step: "password",
      pendingEmail: "owner@hangbong.test",
      fieldErrors: {
        password: "Password must be at least 10 characters.",
        confirmPassword: "Passwords do not match.",
      },
    })

    const mismatchForm = new FormData()
    mismatchForm.set("step", "password")
    mismatchForm.set("password", "valid-password-123")
    mismatchForm.set("confirmPassword", "valid-password-456")
    const mismatchResult = await signUpAction({}, mismatchForm)
    assert.deepEqual(mismatchResult, {
      step: "password",
      pendingEmail: "owner@hangbong.test",
      fieldErrors: {
        confirmPassword: "Passwords do not match.",
      },
    })
    assert.equal(__getCookie(SESSION_COOKIE), undefined)

    let completeBody: Record<string, unknown> | null = null
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      assert.ok(String(input).endsWith("/api/v1/auth/register/complete"))
      completeBody = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >
      return new Response(
        JSON.stringify({
          data: {
            accessToken,
            user: {
              id: "11111111-1111-4111-8111-111111111111",
              email: "owner@hangbong.test",
              displayName: "Sok Dara",
              platformRole: "user",
              mfaEnabled: false,
              onboardingComplete: false,
            },
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const completeForm = new FormData()
    completeForm.set("step", "password")
    completeForm.set("password", "valid-password-123")
    completeForm.set("confirmPassword", "valid-password-123")
    completeForm.set("next", "/dashboard")
    await assert.rejects(
      () => signUpAction({}, completeForm),
      (error: unknown) =>
        error instanceof RedirectSignal && error.url === "/onboarding"
    )
    assert.deepEqual(completeBody, {
      completionToken,
      password: "valid-password-123",
    })
    assert.equal(__getCookie(SIGNUP_OTP_COOKIE), undefined)
    assert.ok(
      __getDeletedCookies().some(
        (entry) => entry.name === SIGNUP_OTP_COOKIE && entry.path === "/signup"
      )
    )
    assert.equal(__getCookie(SESSION_COOKIE)?.value, accessToken)
    assert.ok(__getCookie(PROFILE_COOKIE))
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

test("resendSignupOtpAction handles cooldown/success/expiry and cancelSignupOtpAction clears cookie", async () => {
  const originalFetch = globalThis.fetch
  const verificationToken = "signup_verify_token_9876543210abcdef"
  const cookieValue = Buffer.from(
    JSON.stringify({ token: verificationToken, email: "owner@hangbong.test" }),
    "utf8"
  ).toString("base64url")

  try {
    __resetCookies()

    const missingResult = await resendSignupOtpAction()
    assert.equal(missingResult.ok, false)
    if (!missingResult.ok) {
      assert.equal(missingResult.expired, true)
    }

    __seedCookie(SIGNUP_OTP_COOKIE, cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      path: "/signup",
      maxAge: 600,
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "RATE_LIMITED",
            message: "Please wait before requesting another code.",
          },
        }),
        { status: 429, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const cooldownResult = await resendSignupOtpAction()
    assert.deepEqual(cooldownResult, {
      ok: false,
      message: "Please wait before requesting another code.",
    })
    assert.ok(__getCookie(SIGNUP_OTP_COOKIE))

    globalThis.fetch = (async (input: string | URL | Request) => {
      assert.ok(String(input).endsWith("/api/v1/auth/register/resend"))
      return new Response(
        JSON.stringify({
          data: { expiresInSeconds: 600, resendCooldownSeconds: 60 },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const okResult = await resendSignupOtpAction()
    assert.deepEqual(okResult, {
      ok: true,
      resendCooldownSeconds: 60,
      message: "A new 6-digit code was sent to owner@hangbong.test.",
    })

    const cancelResult = await cancelSignupOtpAction()
    assert.deepEqual(cancelResult, { ok: true })
    assert.equal(__getCookie(SIGNUP_OTP_COOKIE), undefined)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})
