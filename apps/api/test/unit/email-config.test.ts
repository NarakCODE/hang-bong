import assert from "node:assert/strict"
import { describe, it, mock } from "node:test"

import {
  assertHttpUrl,
  resolveEmailMode,
  resolveEmailRecipients,
} from "../../src/lib/email-pure.js"

// Ensure env.ts can load cleanly even in environments without a .env file.
process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-for-email-config"

const { env } = await import("../../src/env.js")
const { isEmailConfigured, sendEmail } = await import("../../src/lib/email.js")

describe("resolveEmailMode", () => {
  it("resolves unset and auto modes according to NODE_ENV", () => {
    assert.equal(resolveEmailMode("development"), "console")
    assert.equal(resolveEmailMode("development", undefined), "console")
    assert.equal(resolveEmailMode("development", ""), "console")
    assert.equal(resolveEmailMode("development", "  AUTO "), "console")

    assert.equal(resolveEmailMode("test"), "resend")
    assert.equal(resolveEmailMode("test", "auto"), "resend")
    assert.equal(resolveEmailMode("staging", "auto"), "resend")

    assert.equal(resolveEmailMode("production"), "resend")
    assert.equal(resolveEmailMode("production", "auto"), "resend")
    assert.equal(resolveEmailMode("production", " RESEND "), "resend")
  })

  it("supports explicit console and resend in non-production", () => {
    assert.equal(resolveEmailMode("development", "console"), "console")
    assert.equal(resolveEmailMode("development", "resend"), "resend")
    assert.equal(resolveEmailMode("test", " Console "), "console")
    assert.equal(resolveEmailMode("test", "RESEND"), "resend")
  })

  it("rejects console mode in production and invalid modes everywhere", () => {
    assert.throws(
      () => resolveEmailMode("production", "console"),
      /EMAIL_MODE=console is not allowed in production/
    )
    assert.throws(
      () => resolveEmailMode("production", " CONSOLE "),
      /EMAIL_MODE=console is not allowed in production/
    )
    assert.throws(
      () => resolveEmailMode("production", "smtp"),
      /Invalid EMAIL_MODE: smtp/
    )
    assert.throws(
      () => resolveEmailMode("development", "smtp"),
      /Invalid EMAIL_MODE: smtp/
    )
  })
})

describe("resolveEmailRecipients", () => {
  it("ignores devOverride in production", () => {
    assert.deepEqual(
      resolveEmailRecipients("user@example.com", "Verify code", {
        nodeEnv: "production",
        devOverride: "dev@example.com",
      }),
      {
        to: ["user@example.com"],
        subject: "Verify code",
      }
    )

    assert.deepEqual(
      resolveEmailRecipients(
        ["a@example.com", "b@example.com"],
        "Verify code",
        {
          nodeEnv: "production",
          devOverride: "dev@example.com",
        }
      ),
      {
        to: ["a@example.com", "b@example.com"],
        subject: "Verify code",
      }
    )
  })

  it("preserves recipients when devOverride is unset or blank", () => {
    assert.deepEqual(
      resolveEmailRecipients("user@example.com", "Verify code", {
        nodeEnv: "development",
        devOverride: "   ",
      }),
      {
        to: ["user@example.com"],
        subject: "Verify code",
      }
    )
  })

  it("rewrites recipients and subject in non-production when devOverride is set", () => {
    assert.deepEqual(
      resolveEmailRecipients("user@example.com", "Verify code", {
        nodeEnv: "development",
        devOverride: " dev@example.com ",
      }),
      {
        to: ["dev@example.com"],
        subject: "[DEV -> user@example.com] Verify code",
      }
    )

    assert.deepEqual(
      resolveEmailRecipients(
        ["a@example.com", "b@example.com"],
        "Verify code",
        {
          nodeEnv: "test",
          devOverride: "dev@example.com",
        }
      ),
      {
        to: ["dev@example.com"],
        subject: "[DEV -> a@example.com, b@example.com] Verify code",
      }
    )
  })

  it("rewrites recipients in production when explicit redirectTo is set", () => {
    assert.deepEqual(
      resolveEmailRecipients("buyer@example.com", "Verify code", {
        nodeEnv: "production",
        redirectTo: " owner@gmail.com ",
      }),
      {
        to: ["owner@gmail.com"],
        subject: "[REDIRECT -> buyer@example.com] Verify code",
      }
    )

    assert.deepEqual(
      resolveEmailRecipients("owner@gmail.com", "Verify code", {
        nodeEnv: "production",
        redirectTo: "owner@gmail.com",
      }),
      {
        to: ["owner@gmail.com"],
        subject: "Verify code",
      }
    )
  })
})

describe("assertHttpUrl", () => {
  it("accepts http:// and https:// URLs and strips trailing slashes", () => {
    assert.equal(
      assertHttpUrl("API_PUBLIC_URL", "http://localhost:4000"),
      "http://localhost:4000"
    )
    assert.equal(
      assertHttpUrl("API_PUBLIC_URL", "  https://api.hangbong.dev///  "),
      "https://api.hangbong.dev"
    )
    assert.equal(
      assertHttpUrl("MINI_APP_BASE_URL", "https://app.hangbong.dev/sub/"),
      "https://app.hangbong.dev/sub"
    )
  })

  it("rejects scheme-less, non-http, and malformed URLs", () => {
    assert.throws(
      () => assertHttpUrl("API_PUBLIC_URL", "localhost:4000"),
      /API_PUBLIC_URL must be a valid http:\/\/ or https:\/\/ URL/
    )
    assert.throws(
      () => assertHttpUrl("API_PUBLIC_URL", "ftp://files.hangbong.dev"),
      /API_PUBLIC_URL must be a valid http:\/\/ or https:\/\/ URL/
    )
    assert.throws(
      () => assertHttpUrl("MINI_APP_BASE_URL", "not a url"),
      /MINI_APP_BASE_URL must be a valid http:\/\/ or https:\/\/ URL/
    )
    assert.throws(
      () => assertHttpUrl("MINI_APP_BASE_URL", ""),
      /MINI_APP_BASE_URL must be a valid http:\/\/ or https:\/\/ URL/
    )
  })
})

describe("email transport console & dev override behavior", () => {
  it("logs JSON line and skips fetch in console mode without requiring RESEND_API_KEY", async () => {
    const originalNodeEnv = env.NODE_ENV
    const originalEmailMode = env.EMAIL_MODE
    const originalResendKey = env.RESEND_API_KEY

    const infoMessages: unknown[][] = []
    const infoMock = mock.method(console, "info", (...args: unknown[]) => {
      infoMessages.push(args)
    })
    const fetchMock = mock.method(globalThis, "fetch", async () => {
      throw new Error("fetch should not be called in console mode")
    })

    try {
      env.NODE_ENV = "development"
      env.EMAIL_MODE = "console"
      env.RESEND_API_KEY = undefined

      assert.equal(isEmailConfigured(), true)

      const result = await sendEmail({
        to: "customer@example.com",
        subject: "Reset code",
        html: "<p>123456</p>",
        text: "Verification code: 123456",
      })

      assert.match(result.id, /^console-[0-9a-f-]{36}$/)
      assert.equal(infoMessages.length, 1)
      assert.equal(infoMessages[0]?.length, 1)

      const parsed = JSON.parse(String(infoMessages[0]?.[0])) as {
        scope: string
        to: string[]
        subject: string
        text: string
      }
      assert.deepEqual(parsed, {
        scope: "dev-email",
        to: ["customer@example.com"],
        subject: "Reset code",
        text: "Verification code: 123456",
      })
    } finally {
      env.NODE_ENV = originalNodeEnv
      env.EMAIL_MODE = originalEmailMode
      env.RESEND_API_KEY = originalResendKey
      infoMock.mock.restore()
      fetchMock.mock.restore()
    }
  })

  it("defensively refuses console mode in isEmailConfigured when NODE_ENV is production", () => {
    const originalNodeEnv = env.NODE_ENV
    const originalEmailMode = env.EMAIL_MODE
    const originalResendKey = env.RESEND_API_KEY

    try {
      env.NODE_ENV = "production"
      env.EMAIL_MODE = "console"
      env.RESEND_API_KEY = undefined
      assert.equal(isEmailConfigured(), false)
    } finally {
      env.NODE_ENV = originalNodeEnv
      env.EMAIL_MODE = originalEmailMode
      env.RESEND_API_KEY = originalResendKey
    }
  })

  it("applies devOverride when sending via Resend in non-production", async () => {
    const originalNodeEnv = env.NODE_ENV
    const originalEmailMode = env.EMAIL_MODE
    const originalResendKey = env.RESEND_API_KEY
    const originalDevOverride = env.EMAIL_DEV_OVERRIDE

    const fetchPayloads: Array<{ to: string[]; subject: string }> = []
    const fetchMock = mock.method(
      globalThis,
      "fetch",
      async (_input: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as {
          to: string[]
          subject: string
        }
        fetchPayloads.push({ to: body.to, subject: body.subject })
        return new Response(JSON.stringify({ id: "resend-dev-override-1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      }
    )

    try {
      env.NODE_ENV = "development"
      env.EMAIL_MODE = "resend"
      env.RESEND_API_KEY = "re_test_key"
      env.EMAIL_DEV_OVERRIDE = "qa-inbox@example.com"

      const res = await sendEmail({
        to: "real-user@example.com",
        subject: "Welcome",
        html: "<p>Hello</p>",
      })

      assert.equal(res.id, "resend-dev-override-1")
      assert.deepEqual(fetchPayloads, [
        {
          to: ["qa-inbox@example.com"],
          subject: "[DEV -> real-user@example.com] Welcome",
        },
      ])
    } finally {
      env.NODE_ENV = originalNodeEnv
      env.EMAIL_MODE = originalEmailMode
      env.RESEND_API_KEY = originalResendKey
      env.EMAIL_DEV_OVERRIDE = originalDevOverride
      fetchMock.mock.restore()
    }
  })
})
