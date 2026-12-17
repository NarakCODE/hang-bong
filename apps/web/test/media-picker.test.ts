import assert from "node:assert/strict"
import test from "node:test"

import {
  formatStorageBytes,
  getMediaQuotaTone,
  mergeSelectedMediaUrls,
} from "@/lib/media-library"

test("formatStorageBytes formats MB and GB cleanly", () => {
  assert.equal(formatStorageBytes(0), "0 MB")
  assert.equal(formatStorageBytes(18.4 * 1024 * 1024), "18.4 MB")
  assert.equal(formatStorageBytes(2 * 1024 * 1024 * 1024), "2 GB")
})

test("getMediaQuotaTone switches at 80% amber and 100% red across bytes and asset count", () => {
  assert.equal(getMediaQuotaTone(10, 100, 10, 100), "neutral")
  assert.equal(getMediaQuotaTone(80, 100, 10, 100), "amber")
  assert.equal(getMediaQuotaTone(10, 100, 100, 100), "red")
  assert.equal(getMediaQuotaTone(105, 100, 10, 100), "red")
})

test("mergeSelectedMediaUrls deduplicates and enforces max gallery count", () => {
  assert.deepEqual(
    mergeSelectedMediaUrls(
      ["https://cdn.test/a.jpg"],
      ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg", "https://cdn.test/c.jpg"],
      2
    ),
    ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"]
  )
})
