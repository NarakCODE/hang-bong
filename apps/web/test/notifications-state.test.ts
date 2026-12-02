import assert from "node:assert/strict"
import test from "node:test"

import type {
  NotificationItem,
  NotificationListMeta,
} from "@hangbong/contracts"
import {
  applyInitialSnapshot,
  applyLiveNotification,
  applyReadAllEvent,
  applyReadEvent,
  computeBackoffMs,
  mergeBackfillNotifications,
} from "@/lib/notifications-state"

const USER_ID = "00000000-0000-4000-8000-000000000001"
const STORE_A = "00000000-0000-4000-8000-0000000000a1"
const STORE_B = "00000000-0000-4000-8000-0000000000b1"

function makeItem(
  seq: number,
  overrides: Partial<NotificationItem> = {}
): NotificationItem {
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    seq,
    userId: USER_ID,
    storeId: STORE_A,
    type: "order.created",
    severity: "info",
    title: `Notification ${seq}`,
    body: `Body ${seq}`,
    href: "/dashboard/orders",
    entityType: "order",
    entityId: `ord-${seq}`,
    metadata: {},
    readAt: null,
    createdAt: `2026-12-02T10:00:${String(seq % 60).padStart(2, "0")}.000Z`,
    ...overrides,
  }
}

function makeMeta(
  overrides: Partial<NotificationListMeta> = {}
): NotificationListMeta {
  return {
    hasMore: false,
    nextCursor: null,
    unreadCount: 0,
    latestSeq: 0,
    ...overrides,
  }
}

test("applyInitialSnapshot sorts descending by seq and sets cursor metadata", () => {
  const state = applyInitialSnapshot(
    [makeItem(2), makeItem(5), makeItem(3)],
    makeMeta({
      hasMore: true,
      nextCursor: "2",
      unreadCount: 3,
      latestSeq: 5,
    })
  )

  assert.deepEqual(
    state.items.map((item) => item.seq),
    [5, 3, 2]
  )
  assert.equal(state.unreadCount, 3)
  assert.equal(state.lastSeenSeq, 5)
  assert.equal(state.hasMore, true)
  assert.equal(state.nextCursor, "2")
})

test("mergeBackfillNotifications dedupes by id and handles truncated snapshots", () => {
  const initial = applyInitialSnapshot(
    [makeItem(2), makeItem(1)],
    makeMeta({ hasMore: true, nextCursor: "1", unreadCount: 2, latestSeq: 2 })
  )

  const merged = mergeBackfillNotifications(
    initial,
    [makeItem(2), makeItem(4), makeItem(3)],
    makeMeta({ unreadCount: 4, latestSeq: 4, truncated: false })
  )

  assert.deepEqual(
    merged.items.map((item) => item.seq),
    [4, 3, 2, 1]
  )
  assert.equal(merged.unreadCount, 4)
  assert.equal(merged.lastSeenSeq, 4)
  assert.equal(merged.hasMore, true)
  assert.equal(merged.nextCursor, "1")

  const truncated = mergeBackfillNotifications(
    merged,
    [makeItem(120), makeItem(121)],
    makeMeta({
      hasMore: true,
      nextCursor: "120",
      unreadCount: 15,
      latestSeq: 121,
      truncated: true,
    })
  )

  assert.deepEqual(
    truncated.items.map((item) => item.seq),
    [121, 120]
  )
  assert.equal(truncated.unreadCount, 15)
  assert.equal(truncated.lastSeenSeq, 121)
  assert.equal(truncated.hasMore, true)
  assert.equal(truncated.nextCursor, "120")
})

test("applyLiveNotification dedupes existing items and increments unread only when readAt is null", () => {
  const initial = applyInitialSnapshot(
    [makeItem(2)],
    makeMeta({ unreadCount: 1, latestSeq: 2 })
  )

  const afterDup = applyLiveNotification(initial, makeItem(2))
  assert.equal(afterDup.items.length, 1)
  assert.equal(afterDup.unreadCount, 1)

  const afterUnread = applyLiveNotification(afterDup, makeItem(4))
  assert.deepEqual(
    afterUnread.items.map((item) => item.seq),
    [4, 2]
  )
  assert.equal(afterUnread.unreadCount, 2)
  assert.equal(afterUnread.lastSeenSeq, 4)

  const afterPreRead = applyLiveNotification(
    afterUnread,
    makeItem(5, { readAt: "2026-12-02T10:05:00.000Z" })
  )
  assert.deepEqual(
    afterPreRead.items.map((item) => item.seq),
    [5, 4, 2]
  )
  assert.equal(afterPreRead.unreadCount, 2)
  assert.equal(afterPreRead.lastSeenSeq, 5)
})

test("applyReadEvent marks item read once and clamps unreadCount at 0", () => {
  const item1 = makeItem(1)
  const item2 = makeItem(2)
  const initial = applyInitialSnapshot(
    [item2, item1],
    makeMeta({ unreadCount: 1, latestSeq: 2 })
  )

  const readAt = "2026-12-02T10:10:00.000Z"
  const afterFirstRead = applyReadEvent(initial, { id: item2.id, readAt })
  assert.equal(afterFirstRead.items[0]?.readAt, readAt)
  assert.equal(afterFirstRead.unreadCount, 0)

  const afterRepeatRead = applyReadEvent(afterFirstRead, {
    id: item2.id,
    readAt,
  })
  assert.equal(afterRepeatRead.unreadCount, 0)

  const afterOtherRead = applyReadEvent(afterRepeatRead, {
    id: item1.id,
    readAt,
  })
  assert.equal(afterOtherRead.items[1]?.readAt, readAt)
  assert.equal(afterOtherRead.unreadCount, 0)
})

test("applyReadAllEvent filters by upToSeq and optional storeId", () => {
  const items = [
    makeItem(5, { storeId: STORE_A }),
    makeItem(4, { storeId: STORE_B }),
    makeItem(3, { storeId: STORE_A }),
    makeItem(2, { storeId: STORE_B }),
    makeItem(1, { storeId: STORE_A, readAt: "2026-12-02T09:00:00.000Z" }),
  ]
  const initial = applyInitialSnapshot(
    items,
    makeMeta({ unreadCount: 4, latestSeq: 5 })
  )

  const readAt = "2026-12-02T10:20:00.000Z"
  const storeScoped = applyReadAllEvent(initial, {
    upToSeq: 4,
    storeId: STORE_A,
    readAt,
  })

  // Only seq 3 (STORE_A, <= 4, unread) is newly marked.
  assert.equal(storeScoped.unreadCount, 3)
  assert.equal(
    storeScoped.items.find((item) => item.seq === 5)?.readAt,
    null
  )
  assert.equal(
    storeScoped.items.find((item) => item.seq === 4)?.readAt,
    null
  )
  assert.equal(
    storeScoped.items.find((item) => item.seq === 3)?.readAt,
    readAt
  )

  const allScoped = applyReadAllEvent(storeScoped, {
    upToSeq: 5,
    storeId: null,
    readAt,
  })
  assert.equal(allScoped.unreadCount, 0)
  assert.equal(
    allScoped.items.every((item) => item.readAt !== null),
    true
  )
})

test("computeBackoffMs applies exponential cap of 30s with jitter", () => {
  assert.equal(computeBackoffMs(0, () => 0), 250)
  assert.equal(computeBackoffMs(0, () => 0.5), 500)
  assert.equal(computeBackoffMs(2, () => 0.5), 2_000)
  assert.equal(computeBackoffMs(10, () => 0.9999), 29_997)
  assert.equal(computeBackoffMs(20, () => 0.5), 15_000)
})
