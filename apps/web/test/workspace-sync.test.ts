import assert from "node:assert/strict"
import test from "node:test"

import { createMemoryPersistenceDriver } from "@/lib/persistence/indexeddb-persister"
import {
  computeMutationBackoffMs,
  detectServerDeltaConflicts,
  enqueueMutationInQueue,
  loadPersistentMutationQueue,
  markMutationSyncing,
  resolveMutationFailure,
  savePersistentMutationQueue,
} from "@/lib/persistence/mutation-queue"
import { makeServerQueryClient } from "@/lib/query/client"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"
import {
  mergeOrdersDeltaInCache,
  mergeProductsDeltaInCache,
} from "@/lib/realtime/query-cache-sync"
import type { OrderRecord, ProductRecord } from "@/lib/api/schemas"

const SCOPE_A = createMerchantScope({ principalId: "user-1", storeId: "store-1" })
const SCOPE_B = createMerchantScope({ principalId: "user-1", storeId: "store-2" })

test("persistent mutation queue deduplicates, backs off exponentially, and isolates scopes across reload", async () => {
  const driver = createMemoryPersistenceDriver()
  const now = 1_700_000_000_000

  let q = enqueueMutationInQueue([], {
    kind: "store.settings",
    label: "Save store settings",
    dedupeKey: "store.settings:store-1",
    dedupeMode: "replace",
    critical: false,
    payload: { storeId: "store-1", basicsPatch: { name: "First" } },
  }, now).queue

  const second = enqueueMutationInQueue(q, {
    kind: "store.settings",
    label: "Save store settings",
    dedupeKey: "store.settings:store-1",
    dedupeMode: "replace",
    critical: false,
    payload: { storeId: "store-1", basicsPatch: { name: "Second" } },
  }, now + 500)
  assert.equal(second.deduplicated, true)
  assert.equal(second.queue.length, 1)
  assert.equal(
    (second.item.payload as { basicsPatch: { name: string } }).basicsPatch.name,
    "Second"
  )

  const critical = enqueueMutationInQueue(second.queue, {
    kind: "order.verify_payment",
    label: "Approve order payment",
    dedupeKey: "order.verify:store-1:ord-1",
    dedupeMode: "dedupe_identical",
    critical: true,
    entityRef: {
      entityType: "order",
      entityId: "ord-1",
      expectedUpdatedAt: "2026-01-01T00:00:00.000Z",
    },
    payload: { storeId: "store-1", orderId: "ord-1", decision: "approve" },
  }, now + 1000)

  const dup = enqueueMutationInQueue(critical.queue, {
    kind: "order.verify_payment",
    label: "Approve order payment",
    dedupeKey: "order.verify:store-1:ord-1",
    dedupeMode: "dedupe_identical",
    critical: true,
    payload: { storeId: "store-1", orderId: "ord-1", decision: "approve" },
  }, now + 1200)
  assert.equal(dup.deduplicated, true)
  assert.equal(dup.queue.length, 2)

  assert.throws(() =>
    enqueueMutationInQueue(dup.queue, {
      kind: "store.settings",
      label: "Unsafe secret",
      dedupeKey: "secret",
      dedupeMode: "replace",
      critical: false,
      payload: { botToken: "123456:secret" },
    })
  )

  assert.equal(computeMutationBackoffMs(1, undefined, 0), 1_000)
  assert.equal(computeMutationBackoffMs(3, undefined, 0), 4_000)

  q = markMutationSyncing(dup.queue, second.item.id, now + 1500)
  const retried = resolveMutationFailure(
    q,
    second.item.id,
    { status: 503, code: "UNAVAILABLE", message: "Service unavailable" },
    now + 2000,
    0
  )
  assert.equal(retried.item?.status, "pending")
  assert.equal(retried.item?.attempts, 1)
  assert.equal(retried.item?.nextRetryAt, now + 3000)

  const conflicted = detectServerDeltaConflicts(retried.queue, [
    {
      entityType: "order",
      entityId: "ord-1",
      updatedAt: "2026-01-01T00:05:00.000Z",
    },
  ], now + 4000)
  assert.equal(conflicted.conflicted.length, 1)
  assert.equal(
    conflicted.queue.find((entry) => entry.id === critical.item.id)?.status,
    "conflict"
  )

  await savePersistentMutationQueue(driver, SCOPE_A, conflicted.queue, now + 5000)
  const restoredA = await loadPersistentMutationQueue(driver, SCOPE_A)
  const restoredB = await loadPersistentMutationQueue(driver, SCOPE_B)
  assert.equal(restoredA.length, 2)
  assert.equal(restoredB.length, 0)
})

test("delta cache merge updates orders and products without clearing existing pages", () => {
  const qc = makeServerQueryClient()
  const orderBase: OrderRecord = {
    id: "11111111-1111-4111-8111-111111111111",
    orderNumber: "HB-001",
    status: "awaiting_verification",
    paymentMethod: "khqr_direct",
    khqrTier: "tier2",
    currency: "USD",
    subtotalMinor: 500,
    deliveryFeeMinor: 0,
    totalMinor: 500,
    totalLabel: "$5.00",
    khqrString: null,
    khqrImageUrl: null,
    slipImageUrl: null,
    checkoutPhone: null,
    checkoutAddress: null,
    checkoutNote: null,
    rejectionReason: null,
    expiresAt: null,
    paidAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    items: [],
  }
  qc.setQueryData(queryKeys.orderInfinite(SCOPE_A, { limit: 100 }), {
    pages: [{ data: [orderBase], meta: { hasMore: false, nextCursor: null } }],
    pageParams: [undefined],
  })

  mergeOrdersDeltaInCache({
    queryClient: qc,
    scope: SCOPE_A,
    items: [
      {
        ...orderBase,
        status: "paid",
        updatedAt: "2026-01-01T00:01:00.000Z",
      },
    ],
  })
  const cachedOrders = qc.getQueryData<{
    pages: Array<{ data: OrderRecord[] }>
  }>(queryKeys.orderInfinite(SCOPE_A, { limit: 100 }))
  assert.equal(cachedOrders?.pages[0]?.data[0]?.status, "paid")

  const productBase: ProductRecord = {
    id: "22222222-2222-4222-8222-222222222222",
    categoryId: null,
    name: "Iced Latte",
    nameKm: "ឡាតេ",
    description: "",
    fulfillmentType: "physical",
    active: true,
    imageLabel: "Coffee",
    imageUrl: null,
    galleryUrls: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    variants: [],
  }
  qc.setQueryData(queryKeys.productInfinite(SCOPE_A, { limit: 100 }), {
    pages: [{ data: [productBase], meta: { hasMore: false, nextCursor: null } }],
    pageParams: [undefined],
  })

  mergeProductsDeltaInCache({
    queryClient: qc,
    scope: SCOPE_A,
    items: [{ ...productBase, name: "Iced Matcha", updatedAt: "2026-01-01T00:02:00.000Z" }],
  })
  const cachedProducts = qc.getQueryData<{
    pages: Array<{ data: ProductRecord[] }>
  }>(queryKeys.productInfinite(SCOPE_A, { limit: 100 }))
  assert.equal(cachedProducts?.pages[0]?.data[0]?.name, "Iced Matcha")
  qc.clear()
})
