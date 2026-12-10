import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, it } from "node:test"

import {
  WRITE_STORE_PERMISSIONS,
  customerListQuerySchema,
  hasStorePermission,
  realtimeSseEventSchema,
  updateCustomerBodySchema,
  wsServerFrameSchema,
} from "@hangbong/contracts"

import { customers } from "../src/schema.js"

describe("customer CRM schema, RBAC, and migration 0008", () => {
  it("exposes notes and profileCustomized columns on customers", () => {
    assert.ok(customers.notes)
    assert.ok(customers.profileCustomized)
  })

  it("maps customers:view and customers:edit across store roles", () => {
    assert.equal(WRITE_STORE_PERMISSIONS.has("customers:view"), false)
    assert.equal(WRITE_STORE_PERMISSIONS.has("customers:edit"), true)

    assert.equal(hasStorePermission("owner", "customers:view"), true)
    assert.equal(hasStorePermission("owner", "customers:edit"), true)
    assert.equal(hasStorePermission("manager", "customers:view"), true)
    assert.equal(hasStorePermission("manager", "customers:edit"), true)
    assert.equal(hasStorePermission("cashier", "customers:view"), true)
    assert.equal(hasStorePermission("cashier", "customers:edit"), false)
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
  })

  it("registers additive idempotent 0008_customer_crm migration", () => {
    const sqlPath = resolve(process.cwd(), "drizzle/0008_customer_crm.sql")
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
    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ tag: string }>
    }
    assert.ok(journal.entries.some((e) => e.tag === "0008_customer_crm"))
  })
})
