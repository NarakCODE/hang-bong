import assert from "node:assert/strict"
import test from "node:test"

import {
  getOrCreateStorefrontVisitorKey,
  hasRecordedPostVisit,
  markPostVisitRecorded,
  postTokenStorageKey,
  readQueryParam,
  resolveInitialPostToken,
  type StorageLike,
} from "@/lib/storefront-post-tracking"

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

test("readQueryParam extracts trimmed string or array values", () => {
  assert.equal(readQueryParam({ post: "  tok_1  " }, "post"), "tok_1")
  assert.equal(readQueryParam({ post: ["tok_a", "tok_b"] }, "post"), "tok_a")
  assert.equal(readQueryParam({ post: "   " }, "post"), null)
  assert.equal(readQueryParam({}, "post"), null)
})

test("resolveInitialPostToken persists per store slug and survives reload without query param", () => {
  const storage = makeMemoryStorage()

  assert.equal(resolveInitialPostToken("Roast-Co", "tok_abc", storage), "tok_abc")
  assert.equal(storage.getItem(postTokenStorageKey("roast-co")), "tok_abc")
  assert.equal(resolveInitialPostToken("roast-co", null, storage), "tok_abc")
  assert.equal(resolveInitialPostToken("other-shop", null, storage), null)

  // A newer token overwrites the previous one for the same store.
  assert.equal(resolveInitialPostToken("roast-co", "tok_new", storage), "tok_new")
  assert.equal(resolveInitialPostToken("roast-co", null, storage), "tok_new")
})

test("post visit deduplication and visitor key generation stay stable within storage", () => {
  const storage = makeMemoryStorage()

  assert.equal(hasRecordedPostVisit("roast-co", "tok_1", storage), false)
  markPostVisitRecorded("roast-co", "tok_1", storage)
  assert.equal(hasRecordedPostVisit("roast-co", "tok_1", storage), true)
  assert.equal(hasRecordedPostVisit("roast-co", "tok_2", storage), false)

  const k1 = getOrCreateStorefrontVisitorKey(storage)
  const k2 = getOrCreateStorefrontVisitorKey(storage)
  assert.ok(k1.length > 0)
  assert.equal(k1, k2)
})
