import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"
import { LoginForm } from "@/components/auth/login-form"
import { ResetPasswordForm } from "@/components/auth/reset-password-form"
import { SignupForm } from "@/components/auth/signup-form"
import { TurnstileWidget } from "@/components/auth/turnstile-widget"
import { ThemeProvider } from "@/components/theme-provider"
import {
  forgotPasswordAction,
  resendPasswordResetOtpAction,
  resendSignupOtpAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
} from "@/lib/auth/actions"
import {
  RESET_PASSWORD_OTP_COOKIE,
  SIGNUP_OTP_COOKIE,
  writeResetPasswordOtpCookie,
  writeSignupOtpCookie,
} from "@/lib/auth/dal"
import {
  TURNSTILE_MISSING_MESSAGE,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"
import {
  __getCookie,
  __resetCookies,
  __resetHeaders,
} from "./stubs/next-headers"

test("TurnstileWidget and merchant auth forms stay hidden when NEXT_PUBLIC_TURNSTILE_SITE_KEY is unset and render when configured", () => {
  const previousSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

  try {
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    assert.equal(resolveTurnstileSiteKey(), null)

    const disabledWidget = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(TurnstileWidget, { onTokenChange: () => {} })
      )
    )
    assert.equal(disabledWidget, "")

    const disabledLogin = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(LoginForm, { nextPath: null, expired: false })
      )
    )
    assert.doesNotMatch(disabledLogin, /data-turnstile-widget/)
    assert.doesNotMatch(disabledLogin, /name="turnstileToken"/)

    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "1x00000000000000000000AA"
    assert.equal(resolveTurnstileSiteKey(), "1x00000000000000000000AA")

    const enabledWidget = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(TurnstileWidget, {
          onTokenChange: () => {},
          action: "login",
          errorMessage: TURNSTILE_MISSING_MESSAGE,
        })
      )
    )
    assert.match(enabledWidget, /data-turnstile-widget="true"/)
    assert.match(enabledWidget, /data-turnstile-theme="light"/)
    assert.match(enabledWidget, /data-turnstile-action="login"/)
    assert.match(enabledWidget, /name="turnstileToken"/)
    assert.match(enabledWidget, /\[&amp;&gt;div\]:w-full/)
    assert.doesNotMatch(enabledWidget, /border-border-gray/)
    assert.match(enabledWidget, new RegExp(TURNSTILE_MISSING_MESSAGE))

    const loginHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(LoginForm, { nextPath: null, expired: false })
      )
    )
    assert.match(loginHtml, /data-turnstile-action="login"/)

    const signupDetailsHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(SignupForm, { nextPath: null })
      )
    )
    assert.match(signupDetailsHtml, /data-turnstile-action="signup"/)

    const signupVerifyHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(SignupForm, {
          nextPath: null,
          initialStep: "verify",
          initialPendingEmail: "owner@hangbong.test",
        })
      )
    )
    assert.match(signupVerifyHtml, /data-turnstile-action="signup_resend"/)

    const forgotRequestHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ForgotPasswordForm, {})
      )
    )
    assert.match(forgotRequestHtml, /data-turnstile-action="forgot_password"/)

    const forgotVerifyHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ForgotPasswordForm, {
          initialStep: "verify",
          initialPendingEmail: "owner@hangbong.test",
        })
      )
    )
    assert.match(
      forgotVerifyHtml,
      /data-turnstile-action="forgot_password_resend"/
    )

    const forgotPasswordHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ForgotPasswordForm, {
          initialStep: "password",
          initialPendingEmail: "owner@hangbong.test",
        })
      )
    )
    assert.match(forgotPasswordHtml, /data-turnstile-action="reset_password"/)

    const resetHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ResetPasswordForm, {
          token: "valid_reset_token_1234567890",
        })
      )
    )
    assert.match(resetHtml, /data-turnstile-action="reset_password"/)
  } finally {
    if (previousSiteKey === undefined) {
      delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    } else {
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = previousSiteKey
    }
  }
})

test("Auth actions require Turnstile tokens when configured, forward them, and preserve OTP cookies on 403", async () => {
  const previousSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const originalFetch = globalThis.fetch

  try {
    __resetCookies()
    __resetHeaders()
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "1x00000000000000000000AA"

    let fetchCount = 0
    globalThis.fetch = (async () => {
      fetchCount += 1
      throw new Error("fetch should not be called without a Turnstile token")
    }) as typeof fetch

    const loginForm = new FormData()
    loginForm.set("email", "owner@hangbong.test")
    loginForm.set("password", "password-123")
    const missingLogin = await signInAction({}, loginForm)
    assert.equal(missingLogin.error, TURNSTILE_MISSING_MESSAGE)

    const signupForm = new FormData()
    signupForm.set("displayName", "Sok Dara")
    signupForm.set("email", "owner@hangbong.test")
    const missingSignup = await signUpAction({}, signupForm)
    assert.equal(missingSignup.error, TURNSTILE_MISSING_MESSAGE)

    const forgotForm = new FormData()
    forgotForm.set("email", "owner@hangbong.test")
    const missingForgot = await forgotPasswordAction({}, forgotForm)
    assert.equal(missingForgot.error, TURNSTILE_MISSING_MESSAGE)

    const resetForm = new FormData()
    resetForm.set("token", "valid_reset_token_1234567890")
    resetForm.set("password", "valid-password-123")
    resetForm.set("confirmPassword", "valid-password-123")
    const missingReset = await resetPasswordAction({}, resetForm)
    assert.equal(missingReset.error, TURNSTILE_MISSING_MESSAGE)

    await writeSignupOtpCookie(
      "signup_verify_token_1234567890abcdef",
      "owner@hangbong.test",
      { stage: "verify", maxAge: 600 }
    )
    await writeResetPasswordOtpCookie(
      "reset_verify_token_1234567890abcdef",
      "owner@hangbong.test",
      { stage: "verify", maxAge: 600 }
    )

    const missingSignupResend = await resendSignupOtpAction()
    assert.deepEqual(missingSignupResend, {
      ok: false,
      message: TURNSTILE_MISSING_MESSAGE,
    })

    const missingResetResend = await resendPasswordResetOtpAction()
    assert.deepEqual(missingResetResend, {
      ok: false,
      message: TURNSTILE_MISSING_MESSAGE,
    })
    assert.equal(fetchCount, 0)

    let loginBody: Record<string, unknown> | null = null
    globalThis.fetch = (async (_input, init) => {
      loginBody = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >
      return new Response(
        JSON.stringify({
          error: {
            code: "FORBIDDEN",
            message:
              "Bot verification failed. Please complete the challenge and try again.",
          },
        }),
        { status: 403, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch

    loginForm.set("turnstileToken", "cf-token-login")
    const rejectedLogin = await signInAction({}, loginForm)
    assert.equal(loginBody?.["turnstileToken"], "cf-token-login")
    assert.equal(
      rejectedLogin.error,
      "Bot verification failed. Please complete the challenge and try again."
    )

    const rejectedSignupResend = await resendSignupOtpAction({
      turnstileToken: "cf-token-signup-resend",
    })
    assert.deepEqual(rejectedSignupResend, {
      ok: false,
      message:
        "Bot verification failed. Please complete the challenge and try again.",
    })
    assert.ok(__getCookie(SIGNUP_OTP_COOKIE))

    const rejectedResetResend = await resendPasswordResetOtpAction({
      turnstileToken: "cf-token-reset-resend",
    })
    assert.deepEqual(rejectedResetResend, {
      ok: false,
      message:
        "Bot verification failed. Please complete the challenge and try again.",
    })
    assert.ok(__getCookie(RESET_PASSWORD_OTP_COOKIE))
  } finally {
    globalThis.fetch = originalFetch
    __resetCookies()
    __resetHeaders()
    if (previousSiteKey === undefined) {
      delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    } else {
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = previousSiteKey
    }
  }
})
