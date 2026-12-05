import assert from "node:assert/strict"
import test from "node:test"
import type { NotificationItem } from "@hangbong/contracts"

import {
  applyLiveNotification,
  applyReadAllEvent,
  applyReadEvent,
} from "@/lib/notifications-state"
import { makeServerQueryClient } from "@/lib/query/client"
import { resetImpersonationQueries } from "@/lib/query/invalidation"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import { createAdminScope, createMerchantScope } from "@/lib/query/scope"
import {
  deriveNotificationsStateFromPages,
  updateNotificationsCache,
  type NotificationsInfinite,
} from "@/lib/realtime/query-cache-sync"

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const STORE_ID = "11111111-1111-4111-8111-111111111111"

function makeNotification(
  seq: number,
  overrides: Partial<NotificationItem> = {}
): NotificationItem {
  return {
    id: `99999999-9999-4999-8999-${String(seq).padStart(12, "0")}`,
    seq,
    userId: ADMIN_ID,
    storeId: STORE_ID,
    type: "order.paid",
    severity: "success",
    title: `Order #${seq} paid`,
    body: "Verified",
    href: "/dashboard/orders",
    entityType: "order",
    entityId: null,
    metadata: {},
    readAt: null,
    createdAt: "2026-12-05T05:00:00.000Z",
    ...overrides,
  }
}

test("admin, KYC, team, and notifications keys stay isolated and survive impersonation resets appropriately", () => {
  const qc = makeServerQueryClient()
  const adminA = createAdminScope({ principalId: ADMIN_ID })
  const adminB = createAdminScope({ principalId: "other-admin" })
  const merchantScope = createMerchantScope({
    principalId: ADMIN_ID,
    storeId: STORE_ID,
    impersonationSessionId: "imp-1",
  })

  const kycKey = queryKeys.adminKyc(adminA)
  const storesKey = queryKeys.adminStores(adminA, { limit: 100 })
  const membersKey = queryKeys.members(merchantScope)
  const notifKey = queryKeys.notifications(ADMIN_ID, "imp-1", null)

  assert.notDeepEqual(kycKey, queryKeys.adminKyc(adminB))
  assert.ok(QUERY_POLICIES.adminKyc.gcTime <= 5 * 60_000)

  qc.setQueryData(kycKey, [{ id: "kyc-1" }])
  qc.setQueryData(storesKey, { pages: [], pageParams: [] })
  qc.setQueryData(membersKey, [{ id: "m-1" }])
  qc.setQueryData(notifKey, { pages: [], pageParams: [] })

  resetImpersonationQueries(qc)

  assert.equal(qc.getQueryData(membersKey), undefined)
  assert.equal(qc.getQueryData(notifKey), undefined)
  assert.ok(qc.getQueryData(kycKey))
  assert.ok(qc.getQueryData(storesKey))

  qc.clear()
})

test("notifications cache derives paged state and applies live, read, and read_all reducers", () => {
  const qc = makeServerQueryClient()
  const key = queryKeys.notifications(ADMIN_ID, null, null)

  const initial: NotificationsInfinite = {
    pages: [
      {
        data: [makeNotification(3), makeNotification(2)],
        meta: {
          hasMore: true,
          nextCursor: "2",
          unreadCount: 2,
          latestSeq: 3,
        },
      },
      {
        data: [makeNotification(1, { readAt: "2026-12-05T04:00:00.000Z" })],
        meta: {
          hasMore: false,
          nextCursor: null,
          unreadCount: 2,
          latestSeq: 3,
        },
      },
    ],
    pageParams: [undefined, 2],
  }

  qc.setQueryData(key, initial)
  const derived = deriveNotificationsStateFromPages(initial.pages)
  assert.equal(derived.items.length, 3)
  assert.equal(derived.unreadCount, 2)
  assert.equal(derived.lastSeenSeq, 3)
  assert.equal(derived.hasMore, false)

  updateNotificationsCache(qc, key, (prev) =>
    applyLiveNotification(prev, makeNotification(4))
  )
  updateNotificationsCache(qc, key, (prev) =>
    applyReadEvent(prev, {
      id: makeNotification(4).id,
      readAt: "2026-12-05T05:10:00.000Z",
    })
  )
  let afterRead = deriveNotificationsStateFromPages(
    qc.getQueryData<NotificationsInfinite>(key)?.pages ?? []
  )
  assert.equal(afterRead.items.length, 4)
  assert.equal(afterRead.unreadCount, 2)
  assert.equal(afterRead.lastSeenSeq, 4)

  updateNotificationsCache(qc, key, (prev) =>
    applyReadAllEvent(prev, {
      upToSeq: 4,
      storeId: STORE_ID,
      readAt: "2026-12-05T05:15:00.000Z",
    })
  )
  afterRead = deriveNotificationsStateFromPages(
    qc.getQueryData<NotificationsInfinite>(key)?.pages ?? []
  )
  assert.equal(afterRead.unreadCount, 0)

  qc.clear()
})
