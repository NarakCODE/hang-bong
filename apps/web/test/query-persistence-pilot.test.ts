import assert from "node:assert/strict"
import test from "node:test"

import {
  PERSISTENCE_MAX_AGE_MS,
  PERSISTENCE_MAX_ORDER_PAGES,
  PERSISTENCE_MAX_PAGES,
  buildPersistenceEnvelope,
  createScopeStorageKey,
  isPersistableCatalogKey,
  parsePersistenceEnvelope,
} from "@/lib/persistence/allowlist"
import {
  createMemoryPersistenceDriver,
  type PersistenceDriver,
} from "@/lib/persistence/indexeddb-persister"
import { createScopeLifecycle } from "@/lib/persistence/scope-lifecycle"
import { makeServerQueryClient } from "@/lib/query/client"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import { prefetchAdminRoute, prefetchDashboardRoute } from "@/lib/query/prefetch"
import {
  createAdminScope,
  createMerchantScope,
  keepPreviousWithinScope,
} from "@/lib/query/scope"

const SCOPE_A = createMerchantScope({ principalId: "user-1", storeId: "store-1" })
const SCOPE_B = createMerchantScope({ principalId: "user-1", storeId: "store-2" })
const SCOPE_IMP = createMerchantScope({
  principalId: "user-1",
  storeId: "store-1",
  impersonationSessionId: "imp-1",
})

test("persistence allowlist permits only catalog/category/delivery settings read keys for active scope and excludes sensitive or wallet keys", () => {
  assert.equal(isPersistableCatalogKey(queryKeys.categories(SCOPE_A), SCOPE_A), true)
  assert.equal(isPersistableCatalogKey(queryKeys.deliverySettings(SCOPE_A), SCOPE_A), true)
  assert.equal(isPersistableCatalogKey(queryKeys.deliverySettings(SCOPE_B), SCOPE_A), false)
  assert.equal(
    isPersistableCatalogKey(queryKeys.productInfinite(SCOPE_A, { limit: 100 }), SCOPE_A),
    true
  )
  assert.equal(
    isPersistableCatalogKey(
      queryKeys.productPage(SCOPE_A, { page: 1, limit: 10, q: "", status: "all" }),
      SCOPE_A
    ),
    true
  )

  assert.equal(
    isPersistableCatalogKey(
      queryKeys.productPage(SCOPE_A, { page: 2, limit: 10, q: "", status: "all" }),
      SCOPE_A
    ),
    false
  )
  assert.equal(
    isPersistableCatalogKey(
      queryKeys.productPage(SCOPE_A, { page: 1, limit: 10, q: "coffee", status: "all" }),
      SCOPE_A
    ),
    false
  )
  assert.equal(isPersistableCatalogKey(queryKeys.stockHistory(SCOPE_A, { page: 1, limit: 10 }), SCOPE_A), false)
  assert.equal(isPersistableCatalogKey(queryKeys.orderInfinite(SCOPE_A), SCOPE_A), true)
  assert.equal(
    isPersistableCatalogKey(queryKeys.orderInfinite(SCOPE_A, { status: "unpaid" }), SCOPE_A),
    false
  )
  assert.equal(isPersistableCatalogKey(queryKeys.orderDetail(SCOPE_A, "ord-1"), SCOPE_A), false)
  assert.equal(isPersistableCatalogKey(queryKeys.conversations(SCOPE_A), SCOPE_A), false)
  assert.equal(isPersistableCatalogKey(queryKeys.paymentRequests(SCOPE_A), SCOPE_A), false)
  assert.equal(isPersistableCatalogKey(queryKeys.storefront({ slug: "demo" }), SCOPE_A), false)
  assert.equal(
    isPersistableCatalogKey(queryKeys.storefrontWallet({ slug: "demo" }, "tok_abc"), SCOPE_A),
    false
  )
  assert.equal(isPersistableCatalogKey(queryKeys.categories(SCOPE_B), SCOPE_A), false)
  assert.equal(isPersistableCatalogKey(queryKeys.categories(SCOPE_IMP), SCOPE_A), false)
  assert.ok(QUERY_POLICIES.catalog.gcTime >= PERSISTENCE_MAX_AGE_MS)
  assert.ok(QUERY_POLICIES.categories.gcTime >= PERSISTENCE_MAX_AGE_MS)
  assert.ok(QUERY_POLICIES.orders.gcTime >= PERSISTENCE_MAX_AGE_MS)
  assert.equal(QUERY_POLICIES.publicPayment.gcTime, 0)
})

test("envelope builder bounds infinite pages and byte budget, and rejects expired, corrupt, or cross-scope envelopes", () => {
  const qc = makeServerQueryClient()
  const now = 1_700_000_000_000
  try {
    qc.setQueryData(
      queryKeys.categories(SCOPE_A),
      [{ id: "cat-1", name: "Drinks" }],
      { updatedAt: now - 10_000 }
    )
    qc.setQueryData(
      queryKeys.productInfinite(SCOPE_A, { limit: 100 }),
      {
        pages: [
          { data: [{ id: "p1" }], meta: { hasMore: true, nextCursor: "c1" } },
          { data: [{ id: "p2" }], meta: { hasMore: true, nextCursor: "c2" } },
          { data: [{ id: "p3" }], meta: { hasMore: true, nextCursor: "c3" } },
          { data: [{ id: "p4" }], meta: { hasMore: false, nextCursor: null } },
        ],
        pageParams: [undefined, "c1", "c2", "c3"],
      },
      { updatedAt: now - 5_000 }
    )
    qc.setQueryData(
      queryKeys.orderInfinite(SCOPE_A),
      {
        pages: [
          { data: [{ id: "o1" }], meta: { hasMore: true, nextCursor: "oc1" } },
          { data: [{ id: "o2" }], meta: { hasMore: false, nextCursor: null } },
        ],
        pageParams: [undefined, "oc1"],
      },
      { updatedAt: now - 1_000 }
    )
    qc.setQueryData(
      queryKeys.orderInfinite(SCOPE_A, { status: "unpaid" }),
      { pages: [{ data: [{ id: "o-unpaid" }], meta: { hasMore: false, nextCursor: null } }], pageParams: [undefined] },
      { updatedAt: now }
    )
    qc.setQueryData(queryKeys.conversations(SCOPE_A), { pages: [], pageParams: [] }, { updatedAt: now })
    qc.setQueryData(queryKeys.categories(SCOPE_B), [{ id: "cat-b" }], { updatedAt: now })

    const built = buildPersistenceEnvelope(qc, SCOPE_A, now)
    assert.ok(built)
    assert.equal(built.envelope.state.queries.length, 3)

    const parsedOk = parsePersistenceEnvelope(built.serialized, SCOPE_A, now)
    assert.equal(parsedOk.status, "ok")
    if (parsedOk.status === "ok") {
      const prodInf = parsedOk.state.queries.find((q) => q.queryKey[4] === "products")
      const prodData = prodInf?.state.data as { pages: unknown[] }
      assert.equal(prodData.pages.length, PERSISTENCE_MAX_PAGES)

      const orderInf = parsedOk.state.queries.find((q) => q.queryKey[4] === "orders")
      const orderData = orderInf?.state.data as { pages: unknown[] }
      assert.equal(orderData.pages.length, PERSISTENCE_MAX_ORDER_PAGES)
    }

    assert.equal(parsePersistenceEnvelope("{bad-json", SCOPE_A, now).status, "invalid")
    assert.equal(parsePersistenceEnvelope(built.serialized, SCOPE_B, now).status, "invalid")
    assert.equal(parsePersistenceEnvelope(built.serialized, SCOPE_IMP, now).status, "invalid")
    assert.equal(
      parsePersistenceEnvelope(built.serialized, SCOPE_A, now + PERSISTENCE_MAX_AGE_MS + 1).status,
      "expired"
    )

    const tight = buildPersistenceEnvelope(qc, SCOPE_A, now, 350)
    if (tight) {
      assert.equal(tight.envelope.state.queries.length, 1)
    }
  } finally {
    qc.clear()
  }
})

test("scope lifecycle discards stale async restores after revocation and cleans up corrupt storage safely", async () => {
  const driver = createMemoryPersistenceDriver()
  const lifecycle = createScopeLifecycle(driver)
  const qc = makeServerQueryClient()
  const now = Date.now()

  qc.setQueryData(queryKeys.categories(SCOPE_A), [{ id: "c1" }], { updatedAt: now })
  assert.equal(await lifecycle.persistNow(qc, SCOPE_A, now), true)
  qc.clear()

  let resolveRead!: (value: string | null) => void
  const slowDriver: PersistenceDriver = {
    getItem: () => new Promise((resolve) => { resolveRead = resolve }),
    setItem: (k, v) => driver.setItem(k, v),
    removeItem: (k) => driver.removeItem(k),
    clear: () => driver.clear(),
  }
  const slowLifecycle = createScopeLifecycle(slowDriver)
  const storedRaw = await driver.getItem(createScopeStorageKey(SCOPE_A))
  const restorePromise = slowLifecycle.restore(qc, SCOPE_A, now)
  slowLifecycle.bumpGeneration()
  resolveRead(storedRaw)

  assert.equal(await restorePromise, "stale")
  assert.equal(qc.getQueryData(queryKeys.categories(SCOPE_A)), undefined)

  await driver.setItem(createScopeStorageKey(SCOPE_A), "corrupt")
  assert.equal(await lifecycle.restore(qc, SCOPE_A, now), "invalid")
  assert.equal(await driver.getItem(createScopeStorageKey(SCOPE_A)), null)

  await lifecycle.purge()
  qc.clear()
})

test("prefetchDashboardRoute deduplicates warm queries and blocks unauthorized routes", async () => {
  const qc = makeServerQueryClient()
  try {
    qc.setQueryData(queryKeys.categories(SCOPE_A), [{ id: "cat-1" }])
    qc.setQueryData(
      queryKeys.productPage(SCOPE_A, { page: 1, limit: 10, q: "", status: "all" }),
      { data: [], meta: { total: 0, page: 1, limit: 10, totalPages: 1 } }
    )

    // Fresh cache entries stay untouched and unauthorized catalog_editor->team calls do nothing.
    prefetchDashboardRoute({
      href: "/dashboard/products",
      queryClient: qc,
      scope: SCOPE_A,
      role: "catalog_editor",
    })
    prefetchDashboardRoute({
      href: "/dashboard/team",
      queryClient: qc,
      scope: SCOPE_A,
      role: "catalog_editor",
    })

    assert.equal(qc.getQueryData(queryKeys.members(SCOPE_A)), undefined)
    assert.equal(qc.getQueryData(queryKeys.categories(SCOPE_A)) !== undefined, true)
  } finally {
    qc.clear()
  }
})

test("keepPreviousWithinScope retains filter transitions and blocks cross-scope leakage, and prefetchAdminRoute enforces permissions", () => {
  const merchantPlaceholder = keepPreviousWithinScope<{ page: number }>(SCOPE_A)
  assert.deepEqual(
    merchantPlaceholder(
      { page: 1 },
      { queryKey: queryKeys.productPage(SCOPE_A, { page: 1, limit: 10, status: "all" }) }
    ),
    { page: 1 }
  )
  assert.equal(
    merchantPlaceholder(
      { page: 1 },
      { queryKey: queryKeys.productPage(SCOPE_B, { page: 1, limit: 10, status: "all" }) }
    ),
    undefined
  )
  assert.equal(
    merchantPlaceholder(
      { page: 1 },
      { queryKey: queryKeys.productPage(SCOPE_IMP, { page: 1, limit: 10, status: "all" }) }
    ),
    undefined
  )

  const adminA = createAdminScope({ principalId: "admin-1" })
  const adminB = createAdminScope({ principalId: "admin-2" })
  const adminPlaceholder = keepPreviousWithinScope<{ ok: boolean }>(adminA)
  assert.deepEqual(
    adminPlaceholder({ ok: true }, { queryKey: queryKeys.adminPlatformRevenue(adminA, { from: "2026-12-01" }) }),
    { ok: true }
  )
  assert.equal(
    adminPlaceholder({ ok: true }, { queryKey: queryKeys.adminPlatformRevenue(adminB, { from: "2026-12-01" }) }),
    undefined
  )

  const qc = makeServerQueryClient()
  try {
    qc.setQueryData(queryKeys.adminKyc(adminA), [{ id: "kyc-1" }])
    prefetchAdminRoute({
      href: "/admin/kyc",
      queryClient: qc,
      scope: adminA,
      role: "platform_support",
    })
    prefetchAdminRoute({
      href: "/admin/billing",
      queryClient: qc,
      scope: adminA,
      role: "platform_support",
    })
    prefetchAdminRoute({
      href: "/admin/approvals",
      queryClient: qc,
      scope: adminA,
      role: "platform_admin",
    })
    assert.ok(qc.getQueryData(queryKeys.adminKyc(adminA)))
    assert.equal(qc.getQueryData(queryKeys.adminPlans(adminA)), undefined)
    assert.equal(
      qc.getQueryData(queryKeys.adminUsers(adminA, { status: "pending", limit: 50 })),
      undefined
    )
    assert.equal(QUERY_POLICIES.adminConfig.staleTime > QUERY_POLICIES.admin.staleTime, true)
  } finally {
    qc.clear()
  }
})
