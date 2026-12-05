import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { SettingsProfileSection } from "@/components/dashboard/settings-profile-section"
import { QueryProvider } from "@/components/providers/query-provider"
import type { SessionUser } from "@/lib/models/session"
import { makeServerQueryClient } from "@/lib/query/client"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"

test("catalog prefix invalidation invalidates store products, pages, and stock history without touching other stores", async () => {
  const qc = makeServerQueryClient()
  const s1 = createMerchantScope({ principalId: "u1", storeId: "store-1" })
  const s2 = createMerchantScope({ principalId: "u1", storeId: "store-2" })
  const s1Imp = createMerchantScope({
    principalId: "u1",
    storeId: "store-1",
    impersonationSessionId: "imp-9",
  })

  const s1ListKey = queryKeys.productInfinite(s1, { limit: 100 })
  const s1PageKey = queryKeys.productPage(s1, {
    page: 1,
    limit: 10,
    q: "",
    status: "all",
  })
  const s1StockKey = queryKeys.stockHistory(s1, { page: 1, limit: 10 })
  const s1CatsKey = queryKeys.categories(s1)
  const s2PageKey = queryKeys.productPage(s2, {
    page: 1,
    limit: 10,
    q: "",
    status: "all",
  })
  const s1ImpPageKey = queryKeys.productPage(s1Imp, {
    page: 1,
    limit: 10,
    q: "",
    status: "all",
  })

  qc.setQueryData(s1ListKey, { pages: [], pageParams: [] })
  qc.setQueryData(s1PageKey, { data: [], meta: { total: 0 } })
  qc.setQueryData(s1StockKey, { data: [], meta: { total: 0 } })
  qc.setQueryData(s1CatsKey, [])
  qc.setQueryData(s2PageKey, { data: [], meta: { total: 0 } })
  qc.setQueryData(s1ImpPageKey, { data: [], meta: { total: 0 } })

  await qc.invalidateQueries({ queryKey: queryKeys.products(s1) })

  assert.equal(qc.getQueryState(s1ListKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1PageKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1StockKey)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1CatsKey)?.isInvalidated, false)
  assert.equal(qc.getQueryState(s2PageKey)?.isInvalidated, false)
  assert.equal(qc.getQueryState(s1ImpPageKey)?.isInvalidated, false)

  qc.clear()
})

test("QueryClient deduplicates concurrent fetches for the same store/catalog key", async () => {
  const qc = makeServerQueryClient()
  const scope = createMerchantScope({ principalId: "u1", storeId: "store-1" })
  const key = queryKeys.categories(scope)
  let calls = 0

  const fetchCats = () =>
    qc.fetchQuery({
      queryKey: key,
      queryFn: async () => {
        calls += 1
        await Promise.resolve()
        return [{ id: "c1", name: "Coffee" }]
      },
    })

  const [a, b] = await Promise.all([fetchCats(), fetchCats()])
  assert.equal(calls, 1)
  assert.deepEqual(a, b)

  qc.clear()
})

test("migrated profile mutation hooks render safely inside and outside QueryProvider", () => {
  const user: SessionUser = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "owner@gmail.com",
    displayName: "Sophea Meas",
    avatarUrl: null,
    googleAvatarUrl: null,
    avatarSource: "none",
    linkedProviders: [],
    hasPassword: true,
    platformRole: "user",
    mfaEnabled: false,
    amr: ["pwd"],
    onboardingComplete: true,
  }

  const standalone = renderToStaticMarkup(
    React.createElement(SettingsProfileSection, { user })
  )
  const wrapped = renderToStaticMarkup(
    React.createElement(
      QueryProvider,
      null,
      React.createElement(SettingsProfileSection, { user })
    )
  )
  assert.match(standalone, /Sophea Meas/)
  assert.match(wrapped, /Sophea Meas/)
})
