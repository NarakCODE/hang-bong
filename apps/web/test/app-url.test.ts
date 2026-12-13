import assert from "node:assert/strict"
import test from "node:test"

import {
  DEFAULT_APP_URL,
  resolveAppHost,
  resolveClientAppOrigin,
  resolveServerAppOrigin,
  resolveStorefrontUrlPrefix,
} from "@/lib/app-url"

test("app-url resolves centralized env vars with safe fallbacks", () => {
  const env = process.env as Record<string, string | undefined>
  const keys = [
    "NEXT_PUBLIC_APP_URL",
    "NEXT_PUBLIC_SITE_URL",
    "APP_URL",
    "MINI_APP_BASE_URL",
    "VERCEL_ENV",
    "VERCEL_URL",
    "VERCEL_PROJECT_PRODUCTION_URL",
    "NEXT_PUBLIC_VERCEL_ENV",
    "NEXT_PUBLIC_VERCEL_URL",
    "NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL",
  ] as const
  const saved = new Map<string, string | undefined>(
    keys.map((key) => [key, env[key]])
  )

  try {
    for (const key of keys) delete env[key]
    assert.equal(resolveClientAppOrigin(), DEFAULT_APP_URL)
    assert.equal(resolveServerAppOrigin(), DEFAULT_APP_URL)
    assert.equal(resolveStorefrontUrlPrefix(), "localhost:3000/s/")

    env.VERCEL_ENV = "production"
    env.VERCEL_PROJECT_PRODUCTION_URL = "hangbong.narakcode.dev"
    assert.equal(resolveServerAppOrigin(), "https://hangbong.narakcode.dev")

    env.APP_URL = "https://staging.example.com/some-path"
    assert.equal(resolveServerAppOrigin(), "https://staging.example.com")

    env.NEXT_PUBLIC_SITE_URL = "https://legacy.example.com/"
    assert.equal(resolveClientAppOrigin(), "https://legacy.example.com")

    env.NEXT_PUBLIC_APP_URL = "https://hangbong.narakcode.dev/"
    assert.equal(resolveClientAppOrigin(), "https://hangbong.narakcode.dev")
    assert.equal(resolveServerAppOrigin(), "https://hangbong.narakcode.dev")
    assert.equal(resolveAppHost(), "hangbong.narakcode.dev")
    assert.equal(
      resolveStorefrontUrlPrefix(),
      "hangbong.narakcode.dev/s/"
    )

    env.NEXT_PUBLIC_APP_URL = "javascript:alert(1)"
    assert.equal(resolveClientAppOrigin(), "https://legacy.example.com")
  } finally {
    for (const key of keys) {
      const value = saved.get(key)
      if (value === undefined) delete env[key]
      else env[key] = value
    }
  }
})
