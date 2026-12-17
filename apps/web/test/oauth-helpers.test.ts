import assert from "node:assert/strict"
import test from "node:test"

import {
  completeFacebookOAuthFlow,
  completeGoogleOAuthFlow,
  completeTelegramOAuthFlow,
} from "@/lib/auth/dal"
import { formatOAuthError } from "@/lib/auth/oauth-error"
import { isHttpsOrigin, resolvePublicOrigin } from "@/lib/auth/oauth-origin"

test("resolvePublicOrigin handles trusted proxy headers, loopback hosts, and ignores spoofed forwarded hosts", () => {
  assert.equal(
    resolvePublicOrigin(
      new Headers({
        "x-forwarded-proto": "https, http",
        "x-forwarded-host": "hangbong-preprod.vercel.app, internal:3000",
      }),
      "http://0.0.0.0:3000",
      { trustForwardedHeaders: true }
    ),
    "https://hangbong-preprod.vercel.app"
  )

  assert.equal(
    resolvePublicOrigin(
      new Headers({
        host: "localhost:3000",
        "x-forwarded-proto": "https",
        "x-forwarded-host": "evil.example.com",
      }),
      "http://localhost:3000",
      { trustForwardedHeaders: false }
    ),
    "http://localhost:3000"
  )

  assert.equal(
    resolvePublicOrigin(
      new Headers({ host: "127.0.0.1:3000" }),
      "http://localhost:3000",
      { trustForwardedHeaders: false }
    ),
    "http://127.0.0.1:3000"
  )

  assert.equal(
    resolvePublicOrigin(
      new Headers({ "x-forwarded-host": "evil.com/path@victim" }),
      "https://hangbong-preprod.vercel.app",
      { trustForwardedHeaders: true }
    ),
    "https://hangbong-preprod.vercel.app"
  )

  assert.equal(isHttpsOrigin("https://hangbong-preprod.vercel.app"), true)
  assert.equal(isHttpsOrigin("http://localhost:3000"), false)
})

test("formatOAuthError formats conflict and standard error reasons", () => {
  assert.equal(
    formatOAuthError("conflict"),
    "This email is already linked to a different Google account."
  )
  assert.equal(
    formatOAuthError("not_configured"),
    "Google sign-in is not configured for this environment."
  )
  assert.equal(
    formatOAuthError("invalid_state"),
    "Google sign-in expired. Try again."
  )
  assert.equal(
    formatOAuthError("cancelled", "telegram"),
    "Telegram sign-in was cancelled."
  )
  assert.equal(
    formatOAuthError("invalid_state", "telegram"),
    "Telegram sign-in expired. Try again."
  )
  assert.equal(
    formatOAuthError("not_configured", "telegram"),
    "Telegram sign-in is not configured for this environment."
  )
  assert.equal(
    formatOAuthError("conflict", "telegram"),
    "This Telegram account is already linked to another user."
  )
  assert.equal(
    formatOAuthError("unavailable", "telegram"),
    "HangBong API is unavailable. Try again."
  )
  assert.equal(
    formatOAuthError("unknown", "telegram"),
    "Telegram sign-in could not be completed. Try again."
  )
  assert.equal(
    formatOAuthError("cancelled", "facebook"),
    "Facebook sign-in was cancelled."
  )
  assert.equal(
    formatOAuthError("invalid_state", "facebook"),
    "Facebook sign-in expired. Try again."
  )
  assert.equal(
    formatOAuthError("not_configured", "facebook"),
    "Facebook sign-in is not configured for this environment."
  )
  assert.equal(
    formatOAuthError("conflict", "facebook"),
    "This email is already linked to a different Facebook account."
  )
  assert.equal(
    formatOAuthError("unavailable", "facebook"),
    "HangBong API is unavailable. Try again."
  )
  assert.equal(
    formatOAuthError("unknown", "facebook"),
    "Facebook sign-in could not be completed. Try again."
  )
})

test("completeGoogleOAuthFlow maps API status codes and network errors cleanly", async () => {
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "CONFLICT",
            message: "This email is already linked to a different Google account",
          },
        }),
        { status: 409, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const conflict = await completeGoogleOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri: "https://hangbong-preprod.vercel.app/api/auth/google/callback",
    })
    assert.deepEqual(conflict, {
      ok: false,
      code: "conflict",
      message: "This email is already linked to a different Google account",
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: { message: "Google OAuth is not configured" } }),
        { status: 503, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const unconfigured = await completeGoogleOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri: "https://hangbong-preprod.vercel.app/api/auth/google/callback",
    })
    assert.deepEqual(unconfigured, {
      ok: false,
      code: "not_configured",
      message: "Google OAuth is not configured",
    })

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const unavailable = await completeGoogleOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri: "https://hangbong-preprod.vercel.app/api/auth/google/callback",
    })
    assert.deepEqual(unavailable, {
      ok: false,
      code: "unavailable",
      message: "HangBong API is unavailable",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("completeFacebookOAuthFlow maps API status codes and network errors cleanly", async () => {
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "CONFLICT",
            message:
              "This email is already linked to a different Facebook account",
          },
        }),
        { status: 409, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const conflict = await completeFacebookOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/facebook/callback",
    })
    assert.deepEqual(conflict, {
      ok: false,
      code: "conflict",
      message: "This email is already linked to a different Facebook account",
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: { message: "Facebook sign-in is not configured" },
        }),
        { status: 503, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const unconfigured = await completeFacebookOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/facebook/callback",
    })
    assert.deepEqual(unconfigured, {
      ok: false,
      code: "not_configured",
      message: "Facebook sign-in is not configured",
    })

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const unavailable = await completeFacebookOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/facebook/callback",
    })
    assert.deepEqual(unavailable, {
      ok: false,
      code: "unavailable",
      message: "HangBong API is unavailable",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("completeTelegramOAuthFlow maps API status codes and network errors cleanly", async () => {
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "CONFLICT",
            message: "This Telegram account is already linked to another user",
          },
        }),
        { status: 409, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const conflict = await completeTelegramOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/telegram/callback",
    })
    assert.deepEqual(conflict, {
      ok: false,
      code: "conflict",
      message: "This Telegram account is already linked to another user",
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: { message: "Telegram sign-in is not configured" },
        }),
        { status: 503, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const unconfigured = await completeTelegramOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/telegram/callback",
    })
    assert.deepEqual(unconfigured, {
      ok: false,
      code: "not_configured",
      message: "Telegram sign-in is not configured",
    })

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const unavailable = await completeTelegramOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/telegram/callback",
    })
    assert.deepEqual(unavailable, {
      ok: false,
      code: "unavailable",
      message: "HangBong API is unavailable",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("completeFacebookOAuthFlow maps API status codes and network errors cleanly", async () => {
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "CONFLICT",
            message:
              "This email is already linked to a different Facebook account",
          },
        }),
        { status: 409, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const conflict = await completeFacebookOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/facebook/callback",
    })
    assert.deepEqual(conflict, {
      ok: false,
      code: "conflict",
      message: "This email is already linked to a different Facebook account",
    })

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: { message: "Facebook sign-in is not configured" },
        }),
        { status: 503, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const unconfigured = await completeFacebookOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/facebook/callback",
    })
    assert.deepEqual(unconfigured, {
      ok: false,
      code: "not_configured",
      message: "Facebook sign-in is not configured",
    })

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const unavailable = await completeFacebookOAuthFlow({
      code: "oauth-code",
      state: "oauth-state",
      redirectUri:
        "https://hangbong-preprod.vercel.app/api/auth/facebook/callback",
    })
    assert.deepEqual(unavailable, {
      ok: false,
      code: "unavailable",
      message: "HangBong API is unavailable",
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})
