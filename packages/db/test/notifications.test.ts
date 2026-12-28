import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import { PgDialect } from "drizzle-orm/pg-core"

import {
  NOTIFICATION_SEVERITIES,
  NOTIFICATION_TYPES,
  markAllReadBodySchema,
  notificationItemSchema,
  notificationListMetaSchema,
  notificationListQuerySchema,
  wsClientFrameSchema,
  wsServerFrameSchema,
  wsTicketResponseSchema,
} from "@hangbong/contracts"

import {
  PLATFORM_NOTIFICATION_TYPES,
  buildVisibleNotificationCondition,
  toNotificationItem,
} from "../src/notifications.js"

const TEST_UUID_1 = "11111111-1111-4111-8111-111111111111"
const TEST_UUID_2 = "22222222-2222-4222-8222-222222222222"
const TEST_UUID_3 = "33333333-3333-4333-8333-333333333333"

describe("notification contracts", () => {
  it("exposes expected notification types and severities", () => {
    assert.deepEqual(NOTIFICATION_TYPES, [
      "order.created",
      "order.awaiting_verification",
      "order.paid",
      "order.expired",
      "payment_proof.submitted",
      "inventory.low_stock",
      "team.invite_accepted",
      "inbox.needs_human",
      "kyc.submitted",
      "kyc.approved",
      "kyc.rejected",
      "subscription.payment_submitted",
      "subscription.upgrade_requested",
      "subscription.approved",
      "subscription.rejected",
      "subscription.expiring_soon",
      "subscription.past_due",
      "subscription.expired",
      "store.suspended",
      "store.reactivated",
      "user.registration_pending",
      "auth.new_login",
      "live_comment.captured",
      "planned_post.reminder",
      "planned_post.stopped",
      "system.announcement",
    ])
    assert.deepEqual(NOTIFICATION_SEVERITIES, [
      "info",
      "success",
      "warning",
      "critical",
    ])
  })

  it("validates notificationListQuerySchema booleans, cursors, and mutual exclusion", () => {
    const defaults = notificationListQuerySchema.parse({})
    assert.equal(defaults.limit, 20)
    assert.equal(defaults.unreadOnly, undefined)

    const strTrue = notificationListQuerySchema.parse({
      unreadOnly: "true",
      afterSeq: "0",
      limit: "50",
      storeId: TEST_UUID_1,
    })
    assert.equal(strTrue.unreadOnly, true)
    assert.equal(strTrue.afterSeq, 0)
    assert.equal(strTrue.limit, 50)
    assert.equal(strTrue.storeId, TEST_UUID_1)

    const strFalse = notificationListQuerySchema.parse({
      unreadOnly: "false",
      beforeSeq: "15",
    })
    assert.equal(strFalse.unreadOnly, false)
    assert.equal(strFalse.beforeSeq, 15)

    const boolFalse = notificationListQuerySchema.parse({ unreadOnly: false })
    assert.equal(boolFalse.unreadOnly, false)

    assert.equal(
      notificationListQuerySchema.safeParse({ unreadOnly: "yes" }).success,
      false
    )
    assert.equal(
      notificationListQuerySchema.safeParse({ beforeSeq: 0 }).success,
      false
    )
    assert.equal(
      notificationListQuerySchema.safeParse({ beforeSeq: 10, afterSeq: 0 })
        .success,
      false
    )
  })

  it("validates notification item, meta, markAllRead, and ws ticket schemas", () => {
    const item = notificationItemSchema.parse({
      id: TEST_UUID_1,
      seq: 1,
      userId: TEST_UUID_2,
      storeId: TEST_UUID_3,
      type: "order.created",
      severity: "info",
      title: "New order",
      body: "Order #HB-1 created",
      href: "/dashboard/orders/1",
      entityType: "order",
      entityId: "1",
      metadata: { orderNumber: "HB-1" },
      readAt: null,
      createdAt: "2026-12-02T00:00:00.000Z",
    })
    assert.equal(item.seq, 1)

    const meta = notificationListMetaSchema.parse({
      hasMore: true,
      nextCursor: null,
      unreadCount: 3,
      latestSeq: 10,
      truncated: true,
    })
    assert.equal(meta.truncated, true)

    assert.deepEqual(markAllReadBodySchema.parse({ upToSeq: 0 }), {
      upToSeq: 0,
    })
    assert.deepEqual(
      wsTicketResponseSchema.parse({ ticket: "abc", expiresInSeconds: 60 }),
      { ticket: "abc", expiresInSeconds: 60 }
    )
  })

  it("validates all wsClientFrameSchema and wsServerFrameSchema variants", () => {
    const clientFrames = [
      { type: "auth", ticket: "t1" },
      {
        type: "subscribe_store",
        storeId: TEST_UUID_1,
        impersonationSessionId: TEST_UUID_2,
      },
      { type: "unsubscribe_store", storeId: TEST_UUID_1 },
      { type: "ping" },
    ]
    for (const frame of clientFrames) {
      assert.equal(wsClientFrameSchema.safeParse(frame).success, true)
    }

    const serverFrames = [
      {
        type: "auth.ok",
        latestSeq: 0,
        unreadCount: 0,
        serverTime: "2026-12-02T00:00:00.000Z",
      },
      {
        type: "notification.created",
        notification: {
          id: TEST_UUID_1,
          seq: 2,
          userId: TEST_UUID_2,
          storeId: null,
          type: "system.announcement",
          severity: "warning",
          title: "Maintenance",
          body: "Scheduled window",
          href: null,
          entityType: null,
          entityId: null,
          metadata: {},
          readAt: null,
          createdAt: "2026-12-02T00:00:00.000Z",
        },
      },
      {
        type: "notification.read",
        id: TEST_UUID_1,
        seq: 2,
        readAt: "2026-12-02T00:01:00.000Z",
      },
      {
        type: "notification.read_all",
        upToSeq: 5,
        storeId: null,
        readAt: "2026-12-02T00:02:00.000Z",
      },
      {
        type: "order.changed",
        storeId: TEST_UUID_1,
        event: {
          type: "created",
          orderId: "ord-1",
          orderNumber: "HB-100",
          status: "pending_payment",
        },
      },
      { type: "store.subscribed", storeId: TEST_UUID_1 },
      {
        type: "store.unsubscribed",
        storeId: TEST_UUID_1,
        reason: "revoked",
      },
      { type: "pong", serverTime: "2026-12-02T00:00:00.000Z" },
      { type: "error", code: "UNAUTHORIZED", message: "Invalid ticket" },
    ]
    for (const frame of serverFrames) {
      assert.equal(wsServerFrameSchema.safeParse(frame).success, true)
    }
  })
})

describe("notification db helpers & migration", () => {
  it("serializes notification rows to NotificationItem", () => {
    const createdAt = new Date("2026-12-02T01:00:00.000Z")
    const readAt = new Date("2026-12-02T01:05:00.000Z")

    const item = toNotificationItem({
      id: TEST_UUID_1,
      seq: 42,
      userId: TEST_UUID_2,
      storeId: TEST_UUID_3,
      type: "order.paid",
      severity: "success",
      title: "Order paid",
      body: "Payment confirmed",
      href: "/dashboard/orders/42",
      entityType: "order",
      entityId: "42",
      metadata: { totalMinor: 1500 },
      dedupeKey: "order.paid:42",
      readAt,
      createdAt,
    })

    assert.deepEqual(item, {
      id: TEST_UUID_1,
      seq: 42,
      userId: TEST_UUID_2,
      storeId: TEST_UUID_3,
      type: "order.paid",
      severity: "success",
      title: "Order paid",
      body: "Payment confirmed",
      href: "/dashboard/orders/42",
      entityType: "order",
      entityId: "42",
      metadata: { totalMinor: 1500 },
      readAt: "2026-12-02T01:05:00.000Z",
      createdAt: "2026-12-02T01:00:00.000Z",
    })
  })

  it("filters platform-only notifications when includePlatform is false", () => {
    assert.deepEqual(PLATFORM_NOTIFICATION_TYPES, [
      "kyc.submitted",
      "subscription.payment_submitted",
      "subscription.upgrade_requested",
      "user.registration_pending",
      "system.announcement",
    ])

    const dialect = new PgDialect()
    const filtered = dialect.sqlToQuery(
      buildVisibleNotificationCondition(TEST_UUID_1, {
        includePlatform: false,
      })
    )
    assert.match(filtered.sql, /store_id.*is not null/i)
    assert.match(filtered.sql, /not in/i)
    assert.ok(filtered.params.includes("kyc.submitted"))
    assert.ok(filtered.params.includes("system.announcement"))

    const unfiltered = dialect.sqlToQuery(
      buildVisibleNotificationCondition(TEST_UUID_1, { includePlatform: true })
    )
    assert.doesNotMatch(unfiltered.sql, /not in/i)
  })

  it("registers notifications schema and indexes in v2.0 0000_init", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0000_init.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry = journal.entries.find((e) => e.idx === 0)
    assert.ok(entry)
    assert.equal(entry.tag, "0000_init")

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(migrationSql, /CREATE TYPE "public"\."notification_severity"/)
    assert.match(migrationSql, /CREATE TABLE "notifications"/)
    assert.match(migrationSql, /CREATE UNIQUE INDEX "notifications_seq_uidx"/)
    assert.match(migrationSql, /CREATE UNIQUE INDEX "notifications_user_dedupe_uidx"/)
  })
})
