import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  STORE_ROLES,
  WRITE_STORE_PERMISSIONS,
  hasStorePermission,
} from "@hangbong/contracts"

import {
  buildSoftDeletedStorePatch,
  parseStoreCacheInvalidationMessage,
  publicCatalogCacheKey,
  shouldSyncTelegramOnSlugChange,
} from "../../src/modules/stores/service-pure.js"

describe("store management MVP helpers", () => {
  it("detects when store slug changes require Telegram Mini App sync", () => {
    assert.equal(shouldSyncTelegramOnSlugChange("my-shop", undefined), false)
    assert.equal(shouldSyncTelegramOnSlugChange("my-shop", "my-shop"), false)
    assert.equal(shouldSyncTelegramOnSlugChange("my-shop", "new-shop"), true)
  })

  it("builds soft-delete patch clearing bot credentials and setting deletedAt", () => {
    const now = new Date("2026-12-03T13:50:00.000Z")
    assert.deepEqual(buildSoftDeletedStorePatch(now, "user-1"), {
      deletedAt: now,
      deletedByUserId: "user-1",
      botId: null,
      botUsername: null,
      botTokenEncrypted: null,
      webhookSecretHash: null,
      updatedAt: now,
    })
  })

  it("parses store cache invalidation pub/sub payloads safely", () => {
    assert.deepEqual(
      parseStoreCacheInvalidationMessage(
        JSON.stringify({ storeId: "s1", slug: "shop-1" })
      ),
      { storeId: "s1", slug: "shop-1" }
    )
    assert.equal(parseStoreCacheInvalidationMessage("bad-json"), null)
    assert.equal(parseStoreCacheInvalidationMessage("{}"), null)
  })

  it("builds public catalog cache key for store invalidation", () => {
    assert.equal(
      publicCatalogCacheKey("11111111-1111-4111-8111-111111111111"),
      "catalog:public:11111111-1111-4111-8111-111111111111"
    )
  })

  it("enforces owner-only write permission for DELETE /api/v1/stores/:storeId", () => {
    assert.equal(WRITE_STORE_PERMISSIONS.has("settings:payment"), true)
    assert.equal(hasStorePermission("owner", "settings:payment"), true)

    for (const role of STORE_ROLES) {
      if (role !== "owner") {
        assert.equal(hasStorePermission(role, "settings:payment"), false)
      }
    }
  })
})
