import assert from "node:assert/strict"
import test from "node:test"

import {
  cancelPasswordResetOtpAction,
  cancelSignupOtpAction,
  forgotPasswordAction,
  resendPasswordResetOtpAction,
  resendSignupOtpAction,
  resetPasswordAction,
  setupInitialPasswordAction,
  signInAction,
  signUpAction,
} from "@/lib/auth/actions"
import {
  MFA_CHALLENGE_COOKIE,
  PROFILE_COOKIE,
  RESET_PASSWORD_OTP_COOKIE,
  SESSION_COOKIE,
  SIGNUP_OTP_COOKIE,
  readResetPasswordOtpCookie,
  readSignupOtpCookie,
} from "@/lib/auth/dal"
import {
  __getCookie,
  __getDeletedCookies,
  __resetCookies,
  __seedCookie,
} from "./stubs/next-headers"
import { RedirectSignal } from "./stubs/next-navigation"

test("forgotPasswordAction drives request -> verify OTP -> create password -> success and clears session cookies", async () => {
  const originalFetch = globalThis.fetch
  const verificationToken = "reset_verify_token_1234567890abcdef"
  const resetToken = "reset_complete_token_1234567890abcdef"

  try {
    __resetCookies()
    __seedCookie(SESSION_COOKIE, "old-session-jwt")
    __seedCookie(PROFILE_COOKIE, "old-profile")
    __seedCookie(MFA_CHALLENGE_COOKIE, "old-mfa-challenge", { path: "/login" })

    const invalidForm = new FormData()
    invalidForm.set("email", "not-an-email")
    const invalidResult = await forgotPasswordAction({}, invalidForm)
    assert.deepEqual(invalidResult, {
      step: "request",
      error: "Enter a valid work email address.",
      fieldErrors: { email: "Enter a valid work email address." },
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

    const rateLimitForm = new FormData()
    rateLimitForm.set("email", "merchant@hangbong.test")
    const rateLimitResult = await forgotPasswordAction({}, rateLimitForm)
    assert.deepEqual(rateLimitResult, {
      step: "request",
      error: "Rate limit reached. Try again in a few minutes.",
    })

    let sentEmail = ""
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      assert.ok(String(input).endsWith("/api/v1/auth/forgot-password"))
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
        email?: string
      }
      sentEmail = parsedBody.email ?? ""
      return new Response(
        JSON.stringify({
          data: {
            ok: true,
            verificationToken,
            email: "merchant@hangbong.test",
            expiresInSeconds: 600,
            resendCooldownSeconds: 60,
            message:
              "If an account with that email exists, we sent a verification code.",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const trimmedForm = new FormData()
    trimmedForm.set("email", "  merchant@hangbong.test  ")
    const startResult = await forgotPasswordAction({}, trimmedForm)
    assert.equal(sentEmail, "merchant@hangbong.test")
    assert.deepEqual(startResult, {
      step: "verify",
      pendingEmail: "merchant@hangbong.test",
      resendCooldownSeconds: 60,
      notice:
        "If an account with that email exists, we sent a verification code.",
    })
    const otpCookie = __getCookie(RESET_PASSWORD_OTP_COOKIE)
    assert.ok(otpCookie)
    assert.equal(otpCookie.options?.httpOnly, true)
    assert.equal(otpCookie.options?.path, "/forgot-password")
    assert.equal(otpCookie.options?.maxAge, 600)
    assert.deepEqual(await readResetPasswordOtpCookie(), {
      token: verificationToken,
      email: "merchant@hangbong.test",
      stage: "verify",
    })

    const badCodeForm = new FormData()
    badCodeForm.set("step", "verify")
    badCodeForm.set("code", "12a")
    const badCodeResult = await forgotPasswordAction({}, badCodeForm)
    assert.deepEqual(badCodeResult, {
      step: "verify",
      pendingEmail: "merchant@hangbong.test",
      fieldErrors: { code: "Enter the 6-digit verification code." },
    })
    assert.ok(__getCookie(RESET_PASSWORD_OTP_COOKIE))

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
    const wrongCodeResult = await forgotPasswordAction({}, wrongCodeForm)
    assert.deepEqual(wrongCodeResult, {
      step: "verify",
      pendingEmail: "merchant@hangbong.test",
      error: "Verification code is incorrect",
    })
    assert.ok(__getCookie(RESET_PASSWORD_OTP_COOKIE))

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "RATE_LIMITED",
            message: "Too many failed attempts. Start password reset again.",
          },
        }),
        { status: 429, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const lockedResult = await forgotPasswordAction({}, wrongCodeForm)
    assert.deepEqual(lockedResult, {
      step: "request",
      error: "Too many failed attempts. Start password reset again.",
    })
    assert.equal(__getCookie(RESET_PASSWORD_OTP_COOKIE), undefined)

    // Re-seed verify cookie and verify successfully -> stage: "password"
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: {
            ok: true,
            verificationToken,
            email: "merchant@hangbong.test",
            expiresInSeconds: 600,
            resendCooldownSeconds: 60,
            message:
              "If an account with that email exists, we sent a verification code.",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )) as typeof fetch
    await forgotPasswordAction({}, trimmedForm)

    let verifyBody: Record<string, unknown> | null = null
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      assert.ok(String(input).endsWith("/api/v1/auth/forgot-password/verify"))
      verifyBody = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >
      return new Response(
        JSON.stringify({
          data: {
            resetToken,
            email: "merchant@hangbong.test",
            expiresInSeconds: 900,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const verifyForm = new FormData()
    verifyForm.set("step", "verify")
    verifyForm.set("code", "654321")
    const verifyResult = await forgotPasswordAction({}, verifyForm)
    assert.deepEqual(verifyBody, {
      verificationToken,
      code: "654321",
    })
    assert.deepEqual(verifyResult, {
      step: "password",
      pendingEmail: "merchant@hangbong.test",
      notice: "Code verified. Create a new password for your account.",
    })
    assert.deepEqual(await readResetPasswordOtpCookie(), {
      token: resetToken,
      email: "merchant@hangbong.test",
      stage: "password",
    })
    assert.equal(__getCookie(RESET_PASSWORD_OTP_COOKIE)?.options?.maxAge, 900)

    const shortPasswordForm = new FormData()
    shortPasswordForm.set("step", "password")
    shortPasswordForm.set("password", "short")
    shortPasswordForm.set("confirmPassword", "different")
    const shortPasswordResult = await forgotPasswordAction(
      {},
      shortPasswordForm
    )
    assert.deepEqual(shortPasswordResult, {
      step: "password",
      pendingEmail: "merchant@hangbong.test",
      fieldErrors: {
        password: "Password must be at least 10 characters.",
        confirmPassword: "Passwords do not match.",
      },
    })

    const mismatchForm = new FormData()
    mismatchForm.set("step", "password")
    mismatchForm.set("password", "valid-password-123")
    mismatchForm.set("confirmPassword", "valid-password-456")
    const mismatchResult = await forgotPasswordAction({}, mismatchForm)
    assert.deepEqual(mismatchResult, {
      step: "password",
      pendingEmail: "merchant@hangbong.test",
      fieldErrors: {
        confirmPassword: "Passwords do not match.",
      },
    })
    assert.ok(__getCookie(SESSION_COOKIE))

    let resetBody: Record<string, unknown> | null = null
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      assert.ok(String(input).endsWith("/api/v1/auth/reset-password"))
      resetBody = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >
      return new Response(JSON.stringify({ data: { ok: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch

    const passwordForm = new FormData()
    passwordForm.set("step", "password")
    passwordForm.set("password", "new-strong-password-123")
    passwordForm.set("confirmPassword", "new-strong-password-123")
    const successResult = await forgotPasswordAction({}, passwordForm)
    assert.deepEqual(resetBody, {
      token: resetToken,
      password: "new-strong-password-123",
    })
    assert.deepEqual(successResult, {
      step: "success",
      pendingEmail: "merchant@hangbong.test",
    })
    assert.equal(__getCookie(RESET_PASSWORD_OTP_COOKIE), undefined)
    assert.equal(__getCookie(SESSION_COOKIE), undefined)
    assert.equal(__getCookie(PROFILE_COOKIE), undefined)
    assert.equal(__getCookie(MFA_CHALLENGE_COOKIE), undefined)
    assert.ok(
      __getDeletedCookies().some(
        (entry) =>
          entry.name === RESET_PASSWORD_OTP_COOKIE &&
          entry.path === "/forgot-password"
      )
    )
    assert.ok(
      __getDeletedCookies().some(
        (entry) =>
          entry.name === MFA_CHALLENGE_COOKIE && entry.path === "/login"
      )
    )

    // Expired/missing cookie on password step resets to request step
    const missingCookieResult = await forgotPasswordAction({}, passwordForm)
    assert.equal(missingCookieResult.step, "request")
    assert.ok(missingCookieResult.error)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

test("resendPasswordResetOtpAction handles cooldown/success/expiry and cancelPasswordResetOtpAction clears cookie", async () => {
  const originalFetch = globalThis.fetch
  const verificationToken = "reset_verify_token_9876543210abcdef"
  const cookieValue = Buffer.from(
    JSON.stringify({
      token: verificationToken,
      email: "merchant@hangbong.test",
      stage: "verify",
    }),
    "utf8"
  ).toString("base64url")

  try {
    __resetCookies()

    const missingResult = await resendPasswordResetOtpAction()
    assert.equal(missingResult.ok, false)
    if (!missingResult.ok) {
      assert.equal(missingResult.expired, true)
    }

    __seedCookie(RESET_PASSWORD_OTP_COOKIE, cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      path: "/forgot-password",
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

    const cooldownResult = await resendPasswordResetOtpAction()
    assert.deepEqual(cooldownResult, {
      ok: false,
      message: "Please wait before requesting another code.",
    })
    assert.ok(__getCookie(RESET_PASSWORD_OTP_COOKIE))

    globalThis.fetch = (async (input: string | URL | Request) => {
      assert.ok(String(input).endsWith("/api/v1/auth/forgot-password/resend"))
      return new Response(
        JSON.stringify({
          data: { expiresInSeconds: 600, resendCooldownSeconds: 60 },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    const okResult = await resendPasswordResetOtpAction()
    assert.deepEqual(okResult, {
      ok: true,
      resendCooldownSeconds: 60,
      message: "A new 6-digit code was sent to merchant@hangbong.test.",
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Verification code expired. Start password reset again.",
          },
        }),
        { status: 400, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const expiredResult = await resendPasswordResetOtpAction()
    assert.deepEqual(expiredResult, {
      ok: false,
      message: "Verification code expired. Start password reset again.",
      expired: true,
    })
    assert.equal(__getCookie(RESET_PASSWORD_OTP_COOKIE), undefined)

    __seedCookie(RESET_PASSWORD_OTP_COOKIE, cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      path: "/forgot-password",
      maxAge: 600,
    })

    const cancelResult = await cancelPasswordResetOtpAction()
    assert.deepEqual(cancelResult, { ok: true })
    assert.equal(__getCookie(RESET_PASSWORD_OTP_COOKIE), undefined)
  } finally {
    __resetCookies()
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
    invalidForm.set("email", "bad-email")
    const invalidResult = await signUpAction({}, invalidForm)
    assert.deepEqual(invalidResult, {
      step: "details",
      fieldErrors: {
        email: "Enter a valid work email address.",
      },
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: { code: "CONFLICT", message: "Email is already registered" },
        }),
        { status: 409, headers: { "content-type": "application/json" } }
      )) as typeof fetch
    const takenForm = new FormData()
    takenForm.set("email", "taken@hangbong.test")
    assert.deepEqual(await signUpAction({}, takenForm), {
      step: "details",
      emailTaken: true,
      fieldErrors: { email: "This email already has an account." },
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
    startForm.set("email", "  owner@hangbong.test  ")
    const startResult = await signUpAction({}, startForm)
    assert.deepEqual(startBody, {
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
      notice: "Email verified. Add your name and a password to finish.",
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
        displayName: "Enter your full name.",
        password: "Password must be at least 10 characters.",
        confirmPassword: "Passwords do not match.",
      },
    })

    const mismatchForm = new FormData()
    mismatchForm.set("step", "password")
    mismatchForm.set("displayName", "Sok Dara")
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
    completeForm.set("displayName", "  Sok Dara  ")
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
      displayName: "Sok Dara",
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

test("setupInitialPasswordAction validates length and updates session cookie on success", async () => {
  const originalFetch = globalThis.fetch
  const oldToken = "old-oauth-session-token-1234567890"
  const newToken = "new-oauth-pwd-session-token-1234567890"

  try {
    __resetCookies()
    assert.deepEqual(
      await setupInitialPasswordAction({ password: "HybridLogin#2026" }),
      { ok: false, message: "Session expired. Sign in again." }
    )

    __seedCookie(SESSION_COOKIE, oldToken)
    assert.deepEqual(await setupInitialPasswordAction({ password: "short" }), {
      ok: false,
      message: "Password must be at least 10 characters.",
    })
    assert.deepEqual(
      await setupInitialPasswordAction({ password: "x".repeat(201) }),
      { ok: false, message: "Password must be 200 characters or fewer." }
    )

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: {
            accessToken: newToken,
            user: {
              id: "11111111-1111-4111-8111-111111111111",
              email: "owner@hangbong.test",
              displayName: "OAuth Owner",
              platformRole: "user",
              mfaEnabled: false,
              onboardingComplete: false,
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    assert.deepEqual(
      await setupInitialPasswordAction({ password: "HybridLogin#2026" }),
      { ok: true, hasPassword: true }
    )
    assert.equal(__getCookie(SESSION_COOKIE)?.value, newToken)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})
