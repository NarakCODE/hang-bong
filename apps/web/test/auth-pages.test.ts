import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import ForgotPasswordPage from "@/app/forgot-password/page"
import LoginPage from "@/app/login/page"
import ResetPasswordPage from "@/app/reset-password/page"
import SignupPage from "@/app/signup/page"
import { MFA_CHALLENGE_COOKIE } from "@/lib/auth/dal"
import { __resetCookies, __seedCookie } from "./stubs/next-headers"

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
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})

test("ForgotPasswordPage renders the email reset request form inside AuthShell", () => {
  const html = renderToStaticMarkup(ForgotPasswordPage())
  assert.match(html, /aria-label="Forgot password"/)
  assert.match(html, /Reset your password/)
  assert.match(html, /name="email"/)
  assert.match(html, /Send reset link/)
  assert.match(html, /href="\/login"/)
})

test("ResetPasswordPage handles missing, whitespace, array, and valid token parameters", async () => {
  const missingHtml = renderToStaticMarkup(
    await ResetPasswordPage({
      searchParams: Promise.resolve({}),
    })
  )
  assert.match(missingHtml, /role="alert"/)
  assert.match(missingHtml, /Request a new reset link/)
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
    assert.match(signupHtml, /name="password"/)
    assert.match(signupHtml, /href="\/login\?next=%2Fonboarding"/)

    const loginHtml = renderToStaticMarkup(
      await LoginPage({
        searchParams: Promise.resolve({}),
      })
    )
    assert.match(loginHtml, /href="\/signup"/)
    assert.match(loginHtml, /Create an account/)
    assert.match(loginHtml, /aria-label="Merchant stories"/)
    assert.match(loginHtml, /Sophea Meas/)
    assert.match(loginHtml, /aria-label="Previous merchant story"/)
    assert.match(loginHtml, /aria-label="Next merchant story"/)
    assert.match(loginHtml, /M0 28H20A60 60 0 0 1 80 88/)
    assert.match(loginHtml, /font-brand[^>]*>HangBong</)
  } finally {
    __resetCookies()
    globalThis.fetch = originalFetch
  }
})
