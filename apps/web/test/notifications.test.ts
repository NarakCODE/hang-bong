import assert from "node:assert/strict"
import test from "node:test"

import type { NotificationItem } from "@hangbong/contracts"

import {
  formatNotificationTime,
  groupNotificationsByPeriod,
  resolveNotificationHref,
  selectUnreadView,
} from "../lib/notifications"
import {
  applyInitialSnapshot,
  applyReadAllEvent,
  applyReadEvent,
  applyUnreadEvent,
} from "../lib/notifications-state"

const NOW = new Date(2026, 11, 22, 10, 30).getTime()

function item(seq: number, patch: Partial<NotificationItem> = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    seq,
    userId: "11111111-1111-4111-8111-111111111111",
    storeId: null,
    type: "order.created",
    severity: "info",
    title: `Item ${seq}`,
    body: "",
    href: null,
    entityType: null,
    entityId: null,
    metadata: {},
    readAt: null,
    createdAt: new Date(NOW).toISOString(),
    ...patch,
  } satisfies NotificationItem
}

test("resolveNotificationHref opens the order itself and rejects unsafe links", () => {
  const order = { entityType: "order", entityId: "abc" }
  assert.equal(
    resolveNotificationHref({ href: "/dashboard/orders", ...order }),
    "/dashboard/orders/abc"
  )
  assert.equal(
    resolveNotificationHref({ href: "/dashboard/billing", ...order }),
    "/dashboard/billing"
  )
  for (const href of [null, "", "//evil.test", "https://evil.test"]) {
    assert.equal(resolveNotificationHref({ href, ...order }), null)
  }
})

test("groupNotificationsByPeriod uses calendar days, not 24-hour spans", () => {
  const at = (day: number, hour: number) =>
    new Date(2026, 11, day, hour).toISOString()
  const groups = groupNotificationsByPeriod(
    [
      item(5, { createdAt: at(22, 0) }),
      item(4, { createdAt: at(21, 23) }),
      item(3, { createdAt: at(21, 1) }),
      item(2, { createdAt: at(16, 0) }),
      item(1, { createdAt: at(15, 23) }),
    ],
    NOW
  )
  assert.deepEqual(
    groups.map((group) => [group.period, group.items.map((i) => i.seq)]),
    [
      ["today", [5]],
      ["yesterday", [4, 3]],
      ["week", [2]],
      ["earlier", [1]],
    ]
  )
})

test("formatNotificationTime covers each unit", () => {
  const ago = (minutes: number) =>
    formatNotificationTime(new Date(NOW - minutes * 60_000).toISOString(), NOW)
  assert.deepEqual(
    [ago(0), ago(5), ago(180), ago(2 * 1440), ago(10 * 1440)],
    ["Just now", "5m ago", "3h ago", "2d ago", "Dec 12"]
  )
  assert.equal(formatNotificationTime("nope", NOW), "")
})

test("selectUnreadView keeps items read since the tab opened", () => {
  const read = "2026-12-22T03:00:00.000Z"
  const view = selectUnreadView(
    [item(3, { readAt: read }), item(2, { readAt: read }), item(1)],
    [item(5), item(4, { readAt: read }), item(3, { readAt: read })],
    new Set([item(2).id])
  )
  assert.deepEqual(
    view.map((entry) => entry.seq),
    [5, 3, 1]
  )
})

test("marking everything read clears unread items that are not loaded", () => {
  const readAt = "2026-12-22T03:00:00.000Z"
  const state = applyInitialSnapshot([item(50), item(49)], {
    hasMore: true,
    nextCursor: "49",
    unreadCount: 50,
    latestSeq: 50,
  })
  const event = { storeId: null, readAt }
  assert.equal(
    applyReadAllEvent(state, { ...event, upToSeq: 50 }).unreadCount,
    0
  )
  // Something newer arrived in the meantime.
  assert.equal(
    applyReadAllEvent(state, { ...event, upToSeq: 49 }).unreadCount,
    49
  )
})

test("applyUnreadEvent undoes applyReadEvent", () => {
  const state = applyInitialSnapshot([item(1)], {
    hasMore: false,
    nextCursor: null,
    unreadCount: 1,
    latestSeq: 1,
  })
  const { id } = item(1)
  const read = applyReadEvent(state, { id, readAt: "2026-12-22T03:00:00.000Z" })
  assert.equal(read.unreadCount, 0)
  assert.deepEqual(applyUnreadEvent(read, id), state)
  assert.equal(applyUnreadEvent(state, id), state)
})
