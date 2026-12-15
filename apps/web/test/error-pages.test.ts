import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import AdminError from "@/app/admin/error"
import AdminNotFound from "@/app/admin/not-found"
import DashboardError from "@/app/(merchant)/dashboard/error"
import DashboardNotFound from "@/app/(merchant)/dashboard/not-found"
import RootError from "@/app/error"
import NotFound from "@/app/not-found"
import StorefrontError from "@/app/s/[slug]/error"
import StorefrontNotFound from "@/app/s/[slug]/not-found"

test("root and workspace not-found pages render 404 hierarchy and safe routes", () => {
  const rootHtml = renderToStaticMarkup(createElement(NotFound))
  assert.match(rootHtml, />404</)
  assert.match(rootHtml, />Page not found</)
  assert.match(rootHtml, /href="\/"/)
  assert.match(rootHtml, /href="\/dashboard"/)
  assert.match(rootHtml, /aria-label="HangBong home"/)

  const dashboardHtml = renderToStaticMarkup(createElement(DashboardNotFound))
  assert.match(dashboardHtml, />404</)
  assert.match(dashboardHtml, />Dashboard page not found</)
  assert.match(dashboardHtml, /href="\/dashboard"/)
  assert.match(dashboardHtml, /href="\/dashboard\/orders"/)
  assert.doesNotMatch(dashboardHtml, /Copyright 2026 HangBong/)

  const adminHtml = renderToStaticMarkup(createElement(AdminNotFound))
  assert.match(adminHtml, />404</)
  assert.match(adminHtml, />Admin page not found</)
  assert.match(adminHtml, /href="\/admin"/)
  assert.match(adminHtml, /href="\/admin\/stores"/)
})

test("storefront not-found stays branded to the shopper context", () => {
  const html = renderToStaticMarkup(createElement(StorefrontNotFound))
  assert.match(html, />404</)
  assert.match(html, />Storefront not found</)
  assert.match(html, />This storefront is unavailable</)
  assert.doesNotMatch(html, /href="\/"/)
  assert.doesNotMatch(html, /href="\/dashboard"/)
  assert.doesNotMatch(html, /aria-label="HangBong home"/)
})

test("root error boundary handles generic errors, digest reference, and API outages", () => {
  const genericError = Object.assign(new Error("Boom"), {
    digest: "next-digest-123",
  })
  const genericHtml = renderToStaticMarkup(
    createElement(RootError, { error: genericError })
  )
  assert.match(genericHtml, /role="alert"/)
  assert.match(genericHtml, />500</)
  assert.match(genericHtml, />Unable to load this page</)
  assert.match(genericHtml, /Try again/)
  assert.match(genericHtml, /href="\/"/)
  assert.match(genericHtml, /next-digest-123/)
  assert.match(genericHtml, /Copy ID/)

  const outageHtml = renderToStaticMarkup(
    createElement(RootError, {
      error: new Error("HangBong API is unavailable"),
    })
  )
  assert.match(outageHtml, />503</)
  assert.match(outageHtml, />Service unavailable</)
  assert.match(outageHtml, />HangBong API is unavailable</)
})

test("dashboard, admin, and storefront error boundaries preserve segment copy", () => {
  const dashboardHtml = renderToStaticMarkup(
    createElement(DashboardError, {
      error: new Error("HangBong API is unavailable"),
    })
  )
  assert.match(dashboardHtml, /role="alert"/)
  assert.match(dashboardHtml, />503</)
  assert.match(dashboardHtml, />HangBong API is unavailable</)
  assert.match(dashboardHtml, /href="\/dashboard"/)

  const adminHtml = renderToStaticMarkup(
    createElement(AdminError, {
      error: new Error("Unexpected admin crash"),
    })
  )
  assert.match(adminHtml, /role="alert"/)
  assert.match(adminHtml, />500</)
  assert.match(adminHtml, />Unable to load this page</)
  assert.match(adminHtml, /href="\/admin"/)

  const storefrontHtml = renderToStaticMarkup(
    createElement(StorefrontError, {
      error: new Error("Storefront render failed"),
    })
  )
  assert.match(storefrontHtml, /role="alert"/)
  assert.match(storefrontHtml, />500</)
  assert.match(storefrontHtml, />Storefront could not load</)
  assert.doesNotMatch(storefrontHtml, /href="\/"/)

  const storefrontOutageHtml = renderToStaticMarkup(
    createElement(StorefrontError, {
      error: new Error("HangBong API is unavailable"),
    })
  )
  assert.match(storefrontOutageHtml, />503</)
  assert.match(storefrontOutageHtml, />Storefront is unavailable</)
})
