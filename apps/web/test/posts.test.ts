import assert from "node:assert/strict"
import test from "node:test"

import type { StoreCaptionDraftDto } from "@hangbong/contracts"

import {
  formatConversionRate,
  formatPaidRevenue,
  marketingHref,
  postsHref,
  readPostTab,
  resolveMarketingTab,
  searchDrafts,
  storeTrackedPostLink,
  visibleMarketingTabs,
  writePostHref,
} from "@/lib/posts"

test("an unknown tab opens the calendar", () => {
  assert.equal(readPostTab("drafts"), "drafts")
  assert.equal(readPostTab("other"), "calendar")
  assert.equal(readPostTab(null), "calendar")
  assert.deepEqual(
    visibleMarketingTabs({ canEditPosts: true, canViewBroadcasts: true }),
    ["calendar", "drafts", "posted", "broadcasts"]
  )
  assert.deepEqual(
    visibleMarketingTabs({ canEditPosts: true, canViewBroadcasts: false }),
    ["calendar", "drafts", "posted"]
  )
  assert.equal(
    resolveMarketingTab("broadcasts", ["calendar", "drafts", "posted"]),
    "calendar"
  )
})

test("links to posts keep the tab, the day and the post", () => {
  const day = new Date(2026, 11, 30, 18)
  assert.equal(postsHref("posted"), "/dashboard/marketing?tab=posted")
  assert.equal(
    marketingHref("broadcasts"),
    "/dashboard/marketing?tab=broadcasts"
  )
  assert.equal(
    postsHref("calendar", day),
    "/dashboard/marketing?date=2026-12-30"
  )
  assert.equal(writePostHref(), "/dashboard/posts/write")
  assert.equal(
    writePostHref({ productId: "p1", day }),
    "/dashboard/posts/write?product=p1&date=2026-12-30"
  )
  assert.equal(
    writePostHref({ productId: "p1", plannedId: "x" }),
    "/dashboard/posts/write?product=p1&planned=x"
  )
})

test("drafts are found by their words and by both product names", () => {
  const draft = (patch: Partial<StoreCaptionDraftDto>) =>
    ({
      productId: "p1",
      productName: "Cold brew",
      productNameKm: "កាហ្វេត្រជាក់",
      caption: "Buy two",
      ...patch,
    }) as StoreCaptionDraftDto
  const drafts = [
    draft({}),
    draft({ productId: "p2", productName: "Scarf", productNameKm: "" }),
  ]
  const found = (search: string) =>
    searchDrafts(drafts, search).map((item) => item.productId)
  assert.deepEqual(found(" COLD "), ["p1"])
  assert.deepEqual(found("កាហ្វេ"), ["p1"])
  assert.deepEqual(found("two"), ["p1", "p2"])
  assert.deepEqual(found(""), ["p1", "p2"])
  assert.deepEqual(found("tea"), [])
})

test("paid revenue shows each currency, or zero in the shop's", () => {
  assert.equal(formatPaidRevenue([], "USD"), "$0.00")
  assert.match(
    formatPaidRevenue(
      [
        { currency: "USD", amountMinor: 1200 },
        { currency: "KHR", amountMinor: 8000 },
      ],
      "USD"
    ),
    /^\$12\.00 \+ .*8,000/
  )
})

test("tracked post links and conversion percentages format cleanly", () => {
  assert.match(
    storeTrackedPostLink("roast co", "tok_123"),
    /\/s\/roast%20co\?post=tok_123$/
  )
  assert.equal(formatConversionRate(0), "0.0%")
  assert.equal(formatConversionRate(12.345), "12.3%")
  assert.equal(formatConversionRate(140), "100.0%")
  assert.equal(formatConversionRate(Number.NaN), "0.0%")
})
