import assert from "node:assert/strict"
import test from "node:test"
import { defaultPaymentConfig, defaultUiConfig } from "@hangbong/contracts"
import { renderToStaticMarkup } from "react-dom/server"

import ForgotPasswordPage from "@/app/forgot-password/page"
import LoginPage from "@/app/login/page"
import OnboardingPage from "@/app/onboarding/page"
import ResetPasswordPage from "@/app/reset-password/page"
import SignupPage from "@/app/signup/page"
import {
  MFA_CHALLENGE_COOKIE,
  RESET_PASSWORD_OTP_COOKIE,
  SESSION_COOKIE,
  SIGNUP_OTP_COOKIE,
} from "@/lib/auth/dal"
import { __resetCookies, __seedCookie } from "./stubs/next-headers"
import { RedirectSignal } from "./stubs/next-navigation"

test("LoginPage renders forgot-password link and ?reset=1 banner, and hides both during MFA", async () => {
  const originalFetch = globalThis.fetch

  try {
    __resetCookies()
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { google: false } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch

    const normalHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({ reset: "1" }),
      })
    )
    assert.match(normalHtml, /href="\/forgot-password"/)
    assert.match(normalHtml, /Forgot password\?/)
    assert.match(normalHtml, /role="status"/)
    assert.match(
      normalHtml,
      /Your password was updated\. Sign in with your new password\./
    )

    __seedCookie(MFA_CHALLENGE_COOKIE, "mfa-challenge-token-1234567890")
    const mfaHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({ mfa: "1", reset: "1" }),
      })
    )
    assert.doesNotMatch(mfaHtml, /Forgot password\?/)
    assert.doesNotMatch(
      mfaHtml,
      /Your password was updated\. Sign in with your new password\./
    )
    assert.match(mfaHtml, /aria-label="Two-factor verification"/)
    assert.match(mfaHtml, /id="login-mfa-hint"/)
    assert.match(mfaHtml, /aria-describedby="login-mfa-hint"/)
    assert.match(mfaHtml, /type="hidden" name="code"/)
    assert.match(mfaHtml, /novalidate=""/i)
    assert.match(mfaHtml, /aria-label="Digit 1 of 6"/)
    assert.match(mfaHtml, /aria-label="Digit 6 of 6"/)
    assert.match(mfaHtml, /role="status"/)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

test("ForgotPasswordPage renders request step by default and hydrates verify/password steps from RESET_PASSWORD_OTP_COOKIE without exposing token", async () => {
  try {
    __resetCookies()

    const requestHtml = renderToStaticMarkup(await ForgotPasswordPage())
    assert.match(requestHtml, /aria-label="Forgot password"/)
    assert.match(requestHtml, /Reset your password/)
    assert.match(requestHtml, /name="step" value="request"/)
    assert.match(requestHtml, /name="email"/)
    assert.match(requestHtml, /Send verification code/)
    assert.match(requestHtml, /href="\/login"/)

    const verifyToken = "reset_verify_token_1234567890abcdef"
    __seedCookie(
      RESET_PASSWORD_OTP_COOKIE,
      Buffer.from(
        JSON.stringify({
          token: verifyToken,
          email: "owner@hangbong.test",
          stage: "verify",
        }),
        "utf8"
      ).toString("base64url"),
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/forgot-password",
        maxAge: 600,
      }
    )

    const verifyHtml = renderToStaticMarkup(await ForgotPasswordPage())
    assert.match(verifyHtml, /aria-label="Verify reset code"/)
    assert.match(verifyHtml, /Check your email/)
    assert.match(verifyHtml, /owner@hangbong\.test/)
    assert.match(verifyHtml, /name="step" value="verify"/)
    assert.match(verifyHtml, /name="code"/)
    assert.match(verifyHtml, /Verify code/)
    assert.match(verifyHtml, /Resend code/)
    assert.match(verifyHtml, /Use a different email/)
    assert.equal(verifyHtml.includes(verifyToken), false)

    const resetToken = "reset_complete_token_1234567890abcdef"
    __seedCookie(
      RESET_PASSWORD_OTP_COOKIE,
      Buffer.from(
        JSON.stringify({
          token: resetToken,
          email: "owner@hangbong.test",
          stage: "password",
        }),
        "utf8"
      ).toString("base64url"),
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/forgot-password",
        maxAge: 900,
      }
    )

    const passwordHtml = renderToStaticMarkup(await ForgotPasswordPage())
    assert.match(passwordHtml, /aria-label="Create new password"/)
    assert.match(passwordHtml, /Create a new password/)
    assert.match(passwordHtml, /owner@hangbong\.test/)
    assert.match(passwordHtml, /name="step" value="password"/)
    assert.match(passwordHtml, /name="password"/)
    assert.match(passwordHtml, /name="confirmPassword"/)
    assert.match(passwordHtml, /Update password/)
    assert.match(passwordHtml, /Start over/)
    assert.equal(passwordHtml.includes(resetToken), false)
  } finally {
    __resetCookies()
  }
})

test("ResetPasswordPage handles missing, whitespace, array, and valid token parameters", async () => {
  const missingHtml = renderToStaticMarkup(
    await ResetPasswordPage({
      searchParams: Promise.resolve({}),
    })
  )
  assert.match(missingHtml, /role="alert"/)
  assert.match(missingHtml, /Request a new reset code/)
  assert.match(missingHtml, /href="\/forgot-password"/)
  assert.doesNotMatch(missingHtml, /name="password"/)

  const whitespaceHtml = renderToStaticMarkup(
    await ResetPasswordPage({
      searchParams: Promise.resolve({ token: "   " }),
    })
  )
  assert.match(whitespaceHtml, /role="alert"/)
  assert.doesNotMatch(whitespaceHtml, /name="password"/)

  const arrayHtml = renderToStaticMarkup(
    await ResetPasswordPage({
      searchParams: Promise.resolve({
        token: ["  first_token_1234567890  ", "second_token_1234567890"],
      }),
    })
  )
  assert.match(arrayHtml, /name="token" value="first_token_1234567890"/)
  assert.match(arrayHtml, /name="password"/)
  assert.match(arrayHtml, /name="confirmPassword"/)
  assert.match(arrayHtml, /Update password/)

  const validHtml = renderToStaticMarkup(
    await ResetPasswordPage({
      searchParams: Promise.resolve({ token: "valid_reset_token_1234567890" }),
    })
  )
  assert.match(validHtml, /name="token" value="valid_reset_token_1234567890"/)
  assert.match(validHtml, /Create a new password/)
})

test("SignupPage renders account registration inside AuthShell and LoginPage links to /signup", async () => {
  const originalFetch = globalThis.fetch

  try {
    __resetCookies()
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { google: false } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch

    const signupHtml = renderToStaticMarkup(
      await SignupPage({
        searchParams: Promise.resolve({ next: "/onboarding" }),
      })
    )
    assert.match(signupHtml, /aria-label="Create account"/)
    assert.match(signupHtml, /Create your account/)
    assert.match(signupHtml, /name="displayName"/)
    assert.match(signupHtml, /name="email"/)
    assert.doesNotMatch(signupHtml, /name="password"/)
    assert.match(signupHtml, /Send verification code/)
    assert.match(signupHtml, /aria-label="Authentication mode"/)
    assert.match(signupHtml, /href="\/login\?next=%2Fonboarding"/)
    assert.doesNotMatch(signupHtml, /Already have an account\?/)

    const loginHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({}),
      })
    )
    assert.match(loginHtml, /aria-label="Authentication mode"/)
    assert.match(loginHtml, /href="\/signup"/)
    assert.match(loginHtml, /Create account/)
    assert.doesNotMatch(loginHtml, /New to HangBong\?/)
    assert.match(loginHtml, /aria-label="Workspace overview"/)
    assert.match(loginHtml, /Every order, payment and store in one place\./)
    assert.match(loginHtml, /\/editorial\/auth-aside-[a-z-]+\.jpg/)
    assert.doesNotMatch(loginHtml, /bg-bg-black/)
    assert.doesNotMatch(loginHtml, /<aside[^>]*class="[^"]*\bdark\b/)
    assert.match(loginHtml, /Switch to dark mode/)
    assert.doesNotMatch(loginHtml, /auth-marquee-track/)
    assert.match(loginHtml, /One stock count/)
    assert.doesNotMatch(loginHtml, /cambodia-dot-pulse/)
    assert.doesNotMatch(loginHtml, /class="dark min-h-screen/)
    assert.match(loginHtml, /fill-rule="evenodd"/)
    assert.match(loginHtml, /M112 48H174A32 32/)
    assert.match(loginHtml, /font-brand[^>]*>HangBong</)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

test("LoginPage and SignupPage render Telegram OAuth button, stack Google + Telegram when both enabled, and hide both during MFA", async () => {
  const originalFetch = globalThis.fetch

  try {
    __resetCookies()
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { google: false, telegram: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch

    const telegramLoginHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({}),
      })
    )
    assert.match(telegramLoginHtml, /Continue with Telegram/)
    assert.doesNotMatch(telegramLoginHtml, /Continue with Google/)

    const telegramSignupHtml = renderToStaticMarkup(
      await SignupPage({
        searchParams: Promise.resolve({}),
      })
    )
    assert.match(telegramSignupHtml, /Continue with Telegram/)
    assert.doesNotMatch(telegramSignupHtml, /Continue with Google/)

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { google: true, telegram: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch

    const bothLoginHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({}),
      })
    )
    assert.match(bothLoginHtml, /Continue with Google/)
    assert.match(bothLoginHtml, /Continue with Telegram/)

    const bothSignupHtml = renderToStaticMarkup(
      await SignupPage({
        searchParams: Promise.resolve({}),
      })
    )
    assert.match(bothSignupHtml, /Continue with Google/)
    assert.match(bothSignupHtml, /Continue with Telegram/)

    __seedCookie(MFA_CHALLENGE_COOKIE, "mfa-challenge-token-1234567890")
    const mfaHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({ mfa: "1" }),
      })
    )
    assert.doesNotMatch(mfaHtml, /Continue with Google/)
    assert.doesNotMatch(mfaHtml, /Continue with Telegram/)
    assert.doesNotMatch(mfaHtml, /aria-label="Authentication mode"/)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

test("SignupPage renders OTP verification or create-password step and hides social OAuth buttons when SIGNUP_OTP_COOKIE is seeded", async () => {
  const originalFetch = globalThis.fetch

  try {
    __resetCookies()
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { google: true, telegram: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch

    __seedCookie(
      SIGNUP_OTP_COOKIE,
      Buffer.from(
        JSON.stringify({
          token: "signup_verify_token_1234567890abcdef",
          email: "owner@hangbong.test",
          stage: "verify",
        }),
        "utf8"
      ).toString("base64url"),
      { httpOnly: true, sameSite: "lax", path: "/signup", maxAge: 600 }
    )

    const otpHtml = renderToStaticMarkup(
      await SignupPage({
        searchParams: Promise.resolve({ next: "/onboarding" }),
      })
    )
    assert.match(otpHtml, /aria-label="Verify email"/)
    assert.match(otpHtml, /Verify your email/)
    assert.match(otpHtml, /owner@hangbong\.test/)
    assert.match(otpHtml, /name="step" value="verify"/)
    assert.match(otpHtml, /name="code"/)
    assert.match(otpHtml, /Verify code/)
    assert.match(otpHtml, /Resend code/)
    assert.match(otpHtml, /Use a different email/)
    assert.doesNotMatch(otpHtml, /Continue with Google/)
    assert.doesNotMatch(otpHtml, /Continue with Telegram/)
    assert.doesNotMatch(otpHtml, /aria-label="Authentication mode"/)

    __seedCookie(
      SIGNUP_OTP_COOKIE,
      Buffer.from(
        JSON.stringify({
          token: "signup_complete_token_1234567890abcdef",
          email: "owner@hangbong.test",
          stage: "password",
        }),
        "utf8"
      ).toString("base64url"),
      { httpOnly: true, sameSite: "lax", path: "/signup", maxAge: 900 }
    )

    const passwordHtml = renderToStaticMarkup(
      await SignupPage({
        searchParams: Promise.resolve({ next: "/onboarding" }),
      })
    )
    assert.match(passwordHtml, /aria-label="Create password"/)
    assert.match(passwordHtml, /Create your password/)
    assert.match(passwordHtml, /owner@hangbong\.test/)
    assert.match(passwordHtml, /name="step" value="password"/)
    assert.match(passwordHtml, /name="password"/)
    assert.match(passwordHtml, /name="confirmPassword"/)
    assert.match(passwordHtml, /Create account/)
    assert.match(passwordHtml, /Start over/)
    assert.doesNotMatch(passwordHtml, /Continue with Google/)
    assert.doesNotMatch(passwordHtml, /Continue with Telegram/)
    assert.doesNotMatch(passwordHtml, /aria-label="Authentication mode"/)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

test("LoginPage and SignupPage render Facebook OAuth button, stack all providers when enabled, and hide during MFA/OTP/password steps", async () => {
  const originalFetch = globalThis.fetch

  try {
    __resetCookies()
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: { google: true, telegram: true, facebook: true },
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        }
      )) as typeof fetch

    const loginHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({}),
      })
    )
    assert.match(loginHtml, /Continue with Google/)
    assert.match(loginHtml, /Continue with Telegram/)
    assert.match(loginHtml, /Continue with Facebook/)

    const signupHtml = renderToStaticMarkup(
      await SignupPage({
        searchParams: Promise.resolve({}),
      })
    )
    assert.match(signupHtml, /Continue with Google/)
    assert.match(signupHtml, /Continue with Telegram/)
    assert.match(signupHtml, /Continue with Facebook/)

    __seedCookie(MFA_CHALLENGE_COOKIE, "mfa-challenge-token-1234567890")
    const mfaHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({ mfa: "1" }),
      })
    )
    assert.doesNotMatch(mfaHtml, /Continue with Facebook/)

    __resetCookies()
    __seedCookie(
      SIGNUP_OTP_COOKIE,
      Buffer.from(
        JSON.stringify({
          token: "signup_verify_token_1234567890abcdef",
          email: "owner@hangbong.test",
          stage: "verify",
        }),
        "utf8"
      ).toString("base64url"),
      { httpOnly: true, sameSite: "lax", path: "/signup", maxAge: 600 }
    )
    const otpHtml = renderToStaticMarkup(
      await SignupPage({
        searchParams: Promise.resolve({ next: "/onboarding" }),
      })
    )
    assert.doesNotMatch(otpHtml, /Continue with Facebook/)

    __seedCookie(
      SIGNUP_OTP_COOKIE,
      Buffer.from(
        JSON.stringify({
          token: "signup_complete_token_1234567890abcdef",
          email: "owner@hangbong.test",
          stage: "password",
        }),
        "utf8"
      ).toString("base64url"),
      { httpOnly: true, sameSite: "lax", path: "/signup", maxAge: 900 }
    )
    const passwordHtml = renderToStaticMarkup(
      await SignupPage({
        searchParams: Promise.resolve({ next: "/onboarding" }),
      })
    )
    assert.doesNotMatch(passwordHtml, /Continue with Facebook/)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

function makeAccessToken() {
  const now = Math.floor(Date.now() / 1000)
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url"
  )
  const body = Buffer.from(
    JSON.stringify({
      sub: "11111111-1111-4111-8111-111111111111",
      email: "owner@hangbong.test",
      platformRole: "user",
      mfaEnabled: false,
      amr: ["pwd"],
      typ: "access",
      iat: now,
      exp: now + 3600,
    })
  ).toString("base64url")
  return `${header}.${body}.sig`
}

test("OnboardingPage verifies session, locks incomplete users to onboarding, and navigates completed users to dashboard", async () => {
  const originalFetch = globalThis.fetch
  const userId = "11111111-1111-4111-8111-111111111111"
  const storeId = "22222222-2222-4222-8222-222222222222"

  try {
    __resetCookies()
    __seedCookie(SESSION_COOKIE, makeAccessToken())

    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).endsWith("/api/v1/auth/me")) {
        return new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED" } }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })
      }
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch

    await assert.rejects(
      () => OnboardingPage({ searchParams: Promise.resolve({}) }),
      (error: unknown) =>
        error instanceof RedirectSignal && error.url === "/session/end"
    )

    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            data: {
              userId,
              email: "owner@hangbong.test",
              displayName: "Owner",
              platformRole: "user",
              mfaEnabled: false,
              amr: ["pwd"],
              onboardingComplete: false,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      }
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch

    const lockedHtml = renderToStaticMarkup(
      await OnboardingPage({ searchParams: Promise.resolve({}) })
    )
    assert.match(lockedHtml, /aria-label="Onboarding steps"/)
    assert.match(lockedHtml, /Create your[\s\S]*account password/)
    assert.match(lockedHtml, /min-h-dvh/)
    assert.match(lockedHtml, /sticky bottom-0/)
    assert.match(lockedHtml, /safe-area-inset-bottom/)
    assert.doesNotMatch(lockedHtml, /Back to dashboard/)

    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            data: {
              userId,
              email: null,
              displayName: "Telegram Owner",
              platformRole: "user",
              mfaEnabled: false,
              amr: ["oauth"],
              onboardingComplete: false,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      }
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch

    const bindEmailHtml = renderToStaticMarkup(
      await OnboardingPage({ searchParams: Promise.resolve({}) })
    )
    assert.match(bindEmailHtml, /sticky bottom-0/)
    assert.match(bindEmailHtml, /Send verification code/)

    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            data: {
              userId,
              email: "owner@hangbong.test",
              displayName: "Owner",
              hasPassword: true,
              platformRole: "user",
              mfaEnabled: false,
              amr: ["pwd"],
              onboardingComplete: false,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      }
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch

    const hasPasswordHtml = renderToStaticMarkup(
      await OnboardingPage({ searchParams: Promise.resolve({}) })
    )
    assert.match(hasPasswordHtml, /Setup store/)
    assert.match(hasPasswordHtml, /Name and currency/)
    assert.doesNotMatch(hasPasswordHtml, /Create your[\s\S]*account password/)

    const storeMembership = {
      id: storeId,
      name: "Roast Co",
      slug: "roastco",
      location: "Phnom Penh",
      currency: "USD",
      status: "active",
      logoUrl: null,
      supportHandle: null,
      botUsername: "@roastco_bot",
      botConnected: true,
      webhookConfigured: true,
      uiConfig: defaultUiConfig("Roast Co"),
      paymentConfig: defaultPaymentConfig({
        merchantName: "Roast Co",
        currency: "USD",
      }),
      entitlement: {
        plan: "free",
        maxProducts: 25,
        khqrTier: "tier1",
        walletEnabled: false,
      },
      role: "owner",
    }

    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            data: {
              userId,
              email: "owner@hangbong.test",
              displayName: "Owner",
              platformRole: "user",
              mfaEnabled: false,
              amr: ["pwd"],
              onboardingComplete: true,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      }
      return new Response(JSON.stringify({ data: [storeMembership] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch

    await assert.rejects(
      () => OnboardingPage({ searchParams: Promise.resolve({}) }),
      (error: unknown) =>
        error instanceof RedirectSignal && error.url === "/dashboard"
    )

    const newStoreHtml = renderToStaticMarkup(
      await OnboardingPage({ searchParams: Promise.resolve({ mode: "new-store" }) })
    )
    assert.match(newStoreHtml, /aria-label="Onboarding steps"/)
    assert.match(newStoreHtml, /Back to dashboard/)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})
