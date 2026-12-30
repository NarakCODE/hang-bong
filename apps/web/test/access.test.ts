import assert from "node:assert/strict"
import test from "node:test"

import {
  adminRouteAllowed,
  merchantRouteAllowed,
  resolvePostAuthDestination,
  safeNextPath,
} from "@/lib/models/access"

test("safeNextPath rejects auth, reset, root, and unsafe redirect paths", () => {
  const rejected = [
    null,
    undefined,
    123,
    "",
    "dashboard",
    "//evil.com",
    "https://evil.com/dashboard",
    "/foo\\bar",
    "/",
    "/login",
    "/login/",
    "/login/extra",
    "/login?next=/dashboard",
    "/login#section",
    "/session/end",
    "/session/end/",
    "/session/end?expired=1",
    "/forgot-password",
    "/forgot-password/",
    "/forgot-password?sent=1",
    "/forgot-password#top",
    "/reset-password",
    "/reset-password/",
    "/reset-password?token=abc123",
    "/reset-password#form",
    "/\t/evil.com",
    "/\n/evil.com",
    "/\r/evil.com",
    "/%09/evil.com",
    "/forgot-password\t",
    "/dashboard\x00",
    "/dashboard\x1f",
    "/dashboard\x7f",
    "/./forgot-password",
    "/dashboard/../forgot-password",
    "/dashboard/../reset-password?token=abc",
    "/dashboard/%2e%2e/forgot-password",
    "/dashboard/%252e%252e/forgot-password",
    "/.",
    "/..",
    "/dashboard/..",
    "/%66orgot-password",
    "/Forgot-Password",
    "/RESET-PASSWORD",
    "/Login",
    "/SESSION/END",
    "/reset-password%3Ftoken=x",
    "/login%23section",
    "/%2f/evil.com",
    "/%2fevil.com",
    "/%5cevil.com",
    "/dashboard/..%2f/evil.com",
    "/%ZZ",
    "/dashboard/%E0%A4%A",
  ]

  for (const input of rejected) {
    assert.equal(
      safeNextPath(input),
      null,
      `Expected safeNextPath(${JSON.stringify(input)}) to return null`
    )
  }
})

test("safeNextPath preserves valid internal workspace routes", () => {
  const accepted = [
    "/dashboard",
    "/dashboard/orders",
    "/orders?tab=1",
    "/dashboard/orders/123?tab=items#top",
    "/dashboard/settings?tab=billing",
    "/admin/stores?tab=1",
    "/forgot-password-help",
    "/reset-password-docs",
    "/orders?next=%2Fforgot-password",
    "/dashboard/items/100%25",
  ]

  for (const input of accepted) {
    assert.equal(safeNextPath(input), input)
  }
})

test("resolvePostAuthDestination locks incomplete users to onboarding and routes completed users to dashboard or admin", () => {
  assert.equal(
    resolvePostAuthDestination({
      platformRole: "user",
      mfaEnabled: false,
      amr: ["pwd"],
      onboardingComplete: false,
      nextPath: "/dashboard",
    }),
    "/onboarding"
  )
  assert.equal(
    resolvePostAuthDestination({
      platformRole: "user",
      mfaEnabled: false,
      amr: ["oauth"],
      onboardingComplete: false,
      nextPath: null,
    }),
    "/onboarding"
  )
  assert.equal(
    resolvePostAuthDestination({
      platformRole: "user",
      mfaEnabled: false,
      amr: ["pwd"],
      onboardingComplete: true,
      nextPath: "/onboarding",
    }),
    "/dashboard"
  )
  assert.equal(
    resolvePostAuthDestination({
      platformRole: "user",
      mfaEnabled: false,
      amr: ["pwd"],
      onboardingComplete: true,
      nextPath: "/onboarding?mode=new-store",
    }),
    "/onboarding?mode=new-store"
  )
  assert.equal(
    resolvePostAuthDestination({
      platformRole: "user",
      mfaEnabled: false,
      amr: ["pwd"],
      onboardingComplete: true,
      nextPath: "/dashboard/orders",
    }),
    "/dashboard/orders"
  )
  assert.equal(
    resolvePostAuthDestination({
      platformRole: "super_admin",
      mfaEnabled: true,
      amr: ["pwd", "otp"],
      onboardingComplete: false,
      nextPath: null,
    }),
    "/admin"
  )
  assert.equal(adminRouteAllowed("platform_admin", "/admin/approvals"), false)
  assert.equal(adminRouteAllowed("super_admin", "/admin/approvals"), true)
  assert.equal(adminRouteAllowed("platform_support", "/admin/system"), true)
  assert.equal(
    adminRouteAllowed("platform_support", "/admin/country-access"),
    true
  )
  assert.equal(adminRouteAllowed("user", "/admin/system"), false)
  assert.equal(adminRouteAllowed("user", "/admin/country-access"), false)
  assert.equal(merchantRouteAllowed("owner", "/dashboard/customers"), true)
  assert.equal(merchantRouteAllowed("cashier", "/dashboard/customers"), true)
  assert.equal(
    merchantRouteAllowed("fulfillment", "/dashboard/customers"),
    false
  )
  assert.equal(
    merchantRouteAllowed("catalog_editor", "/dashboard/marketing"),
    true
  )
  assert.equal(merchantRouteAllowed("owner", "/dashboard/marketing"), true)
  assert.equal(merchantRouteAllowed("cashier", "/dashboard/marketing"), false)
  assert.equal(merchantRouteAllowed("catalog_editor", "/dashboard/posts"), true)
  assert.equal(merchantRouteAllowed("cashier", "/dashboard/posts"), false)
  assert.equal(merchantRouteAllowed("owner", "/dashboard/broadcasts"), true)
  assert.equal(merchantRouteAllowed("cashier", "/dashboard/broadcasts"), false)
  assert.equal(merchantRouteAllowed("owner", "/dashboard"), true)
  assert.equal(merchantRouteAllowed("cashier", "/dashboard"), true)
  assert.equal(merchantRouteAllowed("catalog_editor", "/dashboard"), false)
  assert.equal(merchantRouteAllowed("fulfillment", "/dashboard"), false)
})
