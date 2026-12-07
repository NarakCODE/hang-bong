import assert from "node:assert/strict"
import test from "node:test"

import { orderTransactionSchema } from "@/lib/api/schemas"
import { makeServerQueryClient } from "@/lib/query/client"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"

test("orders, analytics, and finance invalidation scopes to target store without cross-store leakage", async () => {
  const qc = makeServerQueryClient()
  const s1 = createMerchantScope({ principalId: "u1", storeId: "store-1" })
  const s2 = createMerchantScope({ principalId: "u1", storeId: "store-2" })

  const s1Orders = queryKeys.orderInfinite(s1, { limit: 100 })
  const s1Tx = queryKeys.orderTransactions(s1, "ord-1")
  const s1Today = queryKeys.analytics(s1, "today")
  const s1Month = queryKeys.analytics(s1, "30d")
  const s1Recon = queryKeys.reconciliation(s1, {
    from: "2026-11-01",
    to: "2026-12-01",
  })
  const s1Payway = queryKeys.paywayConfig(s1)
  const s1Zones = queryKeys.deliveryZones(s1)
  const s1Cats = queryKeys.categories(s1)
  const s2Orders = queryKeys.orderInfinite(s2, { limit: 100 })

  qc.setQueryData(s1Orders, { pages: [], pageParams: [] })
  qc.setQueryData(s1Tx, [])
  qc.setQueryData(s1Today, { paidRevenueMinor: 100 })
  qc.setQueryData(s1Month, { paidRevenueMinor: 500 })
  qc.setQueryData(s1Recon, { rows: [] })
  qc.setQueryData(s1Payway, { environment: "sandbox" })
  qc.setQueryData(s1Zones, [])
  qc.setQueryData(s1Cats, [])
  qc.setQueryData(s2Orders, { pages: [], pageParams: [] })

  await Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.orders(s1) }),
    qc.invalidateQueries({ queryKey: queryKeys.analyticsRoot(s1) }),
    qc.invalidateQueries({ queryKey: queryKeys.finance(s1) }),
  ])

  assert.equal(qc.getQueryState(s1Orders)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1Tx)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1Today)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1Month)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1Recon)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1Payway)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1Zones)?.isInvalidated, true)
  assert.equal(qc.getQueryState(s1Cats)?.isInvalidated, false)
  assert.equal(qc.getQueryState(s2Orders)?.isInvalidated, false)

  qc.clear()
})

test("reconciliation and payway keys isolate date ranges and impersonation sessions", () => {
  const base = createMerchantScope({ principalId: "u1", storeId: "store-1" })
  const imp = createMerchantScope({
    principalId: "u1",
    storeId: "store-1",
    impersonationSessionId: "imp-2",
  })

  assert.notDeepEqual(
    queryKeys.reconciliation(base, { from: "2026-11-01", to: "2026-11-30" }),
    queryKeys.reconciliation(base, { from: "2026-11-24", to: "2026-12-01" })
  )
  assert.notDeepEqual(queryKeys.paywayConfig(base), queryKeys.paywayConfig(imp))
  assert.notDeepEqual(
    queryKeys.deliveryZones(base),
    queryKeys.deliveryZones(imp)
  )
})

test("orderTransactionSchema accepts all DB payment providers including khqr_direct", () => {
  for (const provider of ["khqr_direct", "aba_payway", "cod", "wallet"] as const) {
    const parsed = orderTransactionSchema.safeParse({
      id: "691e0b46-328a-48a9-a23c-44229744c53e",
      provider,
      tranId: null,
      txType: "full",
      paymentOption: "abapay_khqr",
      amountMinor: 5350,
      currency: "USD",
      exchangeRateKhr: 4100,
      status: "succeeded",
      settledAt: null,
      createdAt: "2026-12-07T00:00:00.000Z",
    })
    assert.equal(parsed.success, true, `expected provider ${provider} to parse`)
  }
})
