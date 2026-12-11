import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, it } from "node:test"

import {
  WRITE_STORE_PERMISSIONS,
  createBroadcastBodySchema,
  createCustomerLabelBodySchema,
  customerListQuerySchema,
  hasStorePermission,
  realtimeSseEventSchema,
  telegramOutboundJobSchema,
  updateCustomerBodySchema,
  wsServerFrameSchema,
} from "@hangbong/contracts"

import {
  customerBroadcastRecipients,
  customerBroadcasts,
  customerLabelAssignments,
  customerLabels,
  customers,
} from "../src/schema.js"

describe("customer CRM schema, RBAC, and migration 0008", () => {
  it("exposes notes, profileCustomized, label, and broadcast tables", () => {
    assert.ok(customers.notes)
    assert.ok(customers.profileCustomized)
    assert.ok(customerLabels.name)
    assert.ok(customerLabelAssignments.labelId)
    assert.ok(customerBroadcasts.audienceMode)
    assert.ok(customerBroadcastRecipients.status)
  })

  it("maps customers and broadcasts permissions across store roles", () => {
    assert.equal(WRITE_STORE_PERMISSIONS.has("customers:view"), false)
    assert.equal(WRITE_STORE_PERMISSIONS.has("customers:edit"), true)
    assert.equal(WRITE_STORE_PERMISSIONS.has("broadcasts:view"), false)
    assert.equal(WRITE_STORE_PERMISSIONS.has("broadcasts:send"), true)

    assert.equal(hasStorePermission("owner", "customers:view"), true)
    assert.equal(hasStorePermission("owner", "customers:edit"), true)
    assert.equal(hasStorePermission("owner", "broadcasts:view"), true)
    assert.equal(hasStorePermission("owner", "broadcasts:send"), true)
    assert.equal(hasStorePermission("manager", "customers:view"), true)
    assert.equal(hasStorePermission("manager", "customers:edit"), true)
    assert.equal(hasStorePermission("manager", "broadcasts:view"), true)
    assert.equal(hasStorePermission("manager", "broadcasts:send"), true)
    assert.equal(hasStorePermission("cashier", "customers:view"), true)
    assert.equal(hasStorePermission("cashier", "customers:edit"), false)
    assert.equal(hasStorePermission("cashier", "broadcasts:view"), false)
    assert.equal(hasStorePermission("cashier", "broadcasts:send"), false)
    assert.equal(hasStorePermission("fulfillment", "customers:view"), false)
    assert.equal(hasStorePermission("catalog_editor", "customers:view"), false)
  })

  it("validates customer query, patch, and realtime schemas", () => {
    const query = customerListQuerySchema.parse({ q: "sokha", status: "active" })
    assert.equal(query.limit, 20)
    assert.equal(query.status, "active")

    assert.equal(updateCustomerBodySchema.safeParse({}).success, false)
    assert.equal(
      updateCustomerBodySchema.safeParse({ firstName: "Sokha", archived: true })
        .success,
      true
    )

    const storeId = "11111111-1111-4111-8111-111111111111"
    const customerId = "22222222-2222-4222-8222-222222222222"
    assert.equal(
      wsServerFrameSchema.safeParse({
        type: "store.customers_updated",
        storeId,
        customerId,
      }).success,
      true
    )
    assert.equal(
      realtimeSseEventSchema.safeParse({
        type: "store.customers_updated",
        storeId,
      }).success,
      true
    )
    assert.equal(
      realtimeSseEventSchema.safeParse({
        type: "store.broadcasts_updated",
        storeId,
        broadcastId: customerId,
      }).success,
      true
    )
    assert.equal(
      createCustomerLabelBodySchema.safeParse({ name: "VIP", color: "purple" })
        .success,
      true
    )
    assert.equal(
      createBroadcastBodySchema.safeParse({
        title: "Restock",
        messageText: "Hello",
        audienceMode: "labels",
        includeLabelIds: [],
      }).success,
      false
    )
    assert.equal(
      telegramOutboundJobSchema.safeParse({
        groupKey: storeId,
        storeId,
        chatId: 12345,
        kind: "text",
        text: "Hello",
        broadcastId: storeId,
        broadcastRecipientId: customerId,
      }).success,
      true
    )
  })

  it("registers additive idempotent 0008 and 0009 migrations", () => {
    const sqlPath = resolve(process.cwd(), "drizzle/0008_customer_crm.sql")
    const sql0009Path = resolve(
      process.cwd(),
      "drizzle/0009_customer_labels_and_broadcasts.sql"
    )
    const journalPath = resolve(
      process.cwd(),
      "drizzle/meta/_journal.json"
    )
    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(migrationSql, /ADD COLUMN IF NOT EXISTS "notes"/)
    assert.match(migrationSql, /ADD COLUMN IF NOT EXISTS "profile_customized"/)
    assert.match(
      migrationSql,
      /CREATE INDEX IF NOT EXISTS "customers_store_archived_updated_idx"/
    )
    const migration0009Sql = readFileSync(sql0009Path, "utf8")
    assert.match(
      migration0009Sql,
      /CREATE TABLE IF NOT EXISTS "customer_labels"/
    )
    assert.match(
      migration0009Sql,
      /CREATE TABLE IF NOT EXISTS "customer_broadcasts"/
    )
    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ tag: string }>
    }
    assert.ok(journal.entries.some((e) => e.tag === "0008_customer_crm"))
    assert.ok(
      journal.entries.some(
        (e) => e.tag === "0009_customer_labels_and_broadcasts"
      )
    )
  })
})
