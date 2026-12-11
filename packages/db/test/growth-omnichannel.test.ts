import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import {
  BOT_FLOW_TEMPLATES,
  WRITE_STORE_PERMISSIONS,
  containsPhoneNumber,
  defaultGrowthConfig,
  hasStorePermission,
  normalizeKhmerDigits,
  parseLiveCommentOrder,
  storeGrowthConfigSchema,
} from "@hangbong/contracts"

import {
  customerBroadcasts,
  orders,
  productVariants,
  storeWebhookDeliveries,
  storeWebhooks,
  stores,
} from "../src/schema.js"

const testDir = dirname(fileURLToPath(import.meta.url))
const drizzleDir = resolve(testDir, "../drizzle")

describe("growth & omnichannel schema, RBAC, and live-comment parser", () => {
  it("exposes migration 0010 tables and columns idempotently", () => {
    assert.ok(stores.growthConfigJson)
    assert.ok(productVariants.barcode)
    assert.ok(productVariants.liveCode)
    assert.ok(customerBroadcasts.scheduledAt)
    assert.ok(customerBroadcasts.attachmentObjectKey)
    assert.ok(orders.trackingToken)
    assert.ok(orders.reminderSentAt)
    assert.ok(storeWebhooks.signingSecretEncrypted)
    assert.ok(storeWebhookDeliveries.payloadJson)

    const journal = JSON.parse(
      readFileSync(resolve(drizzleDir, "meta/_journal.json"), "utf8")
    ) as { entries: Array<{ idx: number; tag: string }> }
    assert.ok(
      journal.entries.some(
        (entry) =>
          entry.idx === 10 && entry.tag === "0010_growth_and_omnichannel"
      )
    )

    const sql = readFileSync(
      resolve(drizzleDir, "0010_growth_and_omnichannel.sql"),
      "utf8"
    )
    assert.match(sql, /ADD COLUMN IF NOT EXISTS "growth_config_json"/)
    assert.match(sql, /ADD COLUMN IF NOT EXISTS "tracking_token"/)
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "store_webhooks"/)
  })

  it("grants webhooks:manage strictly to owner and manager", () => {
    assert.equal(WRITE_STORE_PERMISSIONS.has("webhooks:manage"), true)
    assert.equal(hasStorePermission("owner", "webhooks:manage"), true)
    assert.equal(hasStorePermission("manager", "webhooks:manage"), true)
    assert.equal(hasStorePermission("cashier", "webhooks:manage"), false)
    assert.equal(hasStorePermission("fulfillment", "webhooks:manage"), false)
    assert.equal(hasStorePermission("catalog_editor", "webhooks:manage"), false)
  })

  it("validates defaultGrowthConfig and 5 industry starter templates", () => {
    const defaults = defaultGrowthConfig()
    assert.equal(defaults.autoPrint80mmOnPaid, false)
    assert.equal(defaults.unpaidReminder.enabled, false)
    assert.equal(defaults.unpaidReminder.delayMinutes, 30)
    assert.equal(defaults.liveCommentCapture.autoHidePhoneComments, true)
    assert.equal(BOT_FLOW_TEMPLATES.length, 5)
    for (const tpl of BOT_FLOW_TEMPLATES) {
      const validated = storeGrowthConfigSchema.parse({
        keywordRules: tpl.keywordRules,
      })
      assert.equal(validated.keywordRules.length, tpl.keywordRules.length)
    }
  })

  it("normalizes Khmer digits and parses live-sale comments while protecting phone numbers", () => {
    assert.equal(normalizeKhmerDigits("១១១ ២ឈុត"), "111 2ឈុត")
    assert.equal(containsPhoneNumber("012 345 678"), true)
    assert.equal(containsPhoneNumber("០១២៣៤៥៦៧៨"), true)
    assert.equal(containsPhoneNumber("A01 x2"), false)

    const p1 = parseLiveCommentOrder("111 ២ឈុត")
    assert.deepEqual(p1.items, [{ code: "111", quantity: 2 }])
    assert.equal(p1.hasPhone, false)

    const p2 = parseLiveCommentOrder("#A01 x3, B02 2 ០១២ ៣៤៥ ៦៧៨")
    assert.deepEqual(p2.items, [
      { code: "A01", quantity: 3 },
      { code: "B02", quantity: 2 },
    ])
    assert.equal(p2.hasPhone, true)
    assert.equal(p2.phone, "012345678")

    const p3 = parseLiveCommentOrder("111២ដប")
    assert.deepEqual(p3.items, [{ code: "111", quantity: 2 }])
  })
})
