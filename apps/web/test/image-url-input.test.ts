import assert from "node:assert/strict"
import test from "node:test"

import {
  parseProductImageUrlBatch,
  removeUrlBatchLine,
} from "@/lib/image-url-input"
import { toSafeMediaUrl } from "@/lib/media-url"

const STORE_A = "11111111-1111-4111-8111-111111111111"
const STORE_B = "22222222-2222-4222-8222-222222222222"

test("parseProductImageUrlBatch validates protocol, duplicates, forbidden refs, and slot limits", () => {
  const text = [
    "",
    "https://cdn.example.com/existing.jpg",
    "https://cdn.example.com/new-1.jpg",
    "https://cdn.example.com/new-1.jpg",
    "http://cdn.example.com/insecure.jpg",
    "javascript:alert(1)",
    "not a url",
    `https://api.hangbong.shop/media/stores/${STORE_B}/products/stolen.jpg`,
    "https://api.telegram.org/file/bot123456:ABCDefghijklmNOPqrstu/photos/a.jpg",
    "https://cdn.example.com/new-2.jpg",
    "https://cdn.example.com/over-limit.jpg",
  ].join("\n")

  const items = parseProductImageUrlBatch({
    text,
    existingUrls: ["https://cdn.example.com/existing.jpg"],
    maxAdd: 2,
    storeId: STORE_A,
  })

  assert.deepEqual(
    items.map((item) => item.status),
    [
      "duplicate",
      "valid",
      "duplicate",
      "insecure_protocol",
      "invalid_url",
      "invalid_url",
      "forbidden_url",
      "forbidden_url",
      "valid",
      "over_limit",
    ]
  )

  const removed = removeUrlBatchLine("a\nb\nc", 1)
  assert.equal(removed, "a\nc")
})

test("toSafeMediaUrl allows https and same-origin media paths while blocking unsafe schemes", () => {
  assert.equal(
    toSafeMediaUrl("https://cdn.example.com/item.webp"),
    "https://cdn.example.com/item.webp"
  )
  assert.equal(
    toSafeMediaUrl("http://127.0.0.1:4000/media/stores/a/p.jpg"),
    "/api/media/stores/a/p.jpg"
  )
  assert.equal(toSafeMediaUrl("/logos/app.svg"), "/logos/app.svg")
  assert.equal(toSafeMediaUrl("http://example.com/item.webp"), null)
  assert.equal(toSafeMediaUrl("javascript:alert(1)"), null)
  assert.equal(toSafeMediaUrl("data:image/png;base64,AAAA"), null)
  assert.equal(toSafeMediaUrl("//evil.example.com/x.png"), null)
})
