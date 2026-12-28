import assert from "node:assert/strict"
import test from "node:test"
import type {
  LiveBuyerMergedCartDto,
  LiveCommentCaptureDto,
  LiveSessionDetailDto,
  LiveSessionDto,
  LiveSessionVariantStockDto,
} from "@hangbong/contracts"

import {
  applyLiveCaptureToDetail,
  applyLiveSessionUpdate,
  buildPinnedLiveCodeSheet,
  countLiveCapturesByTab,
  filterLiveCaptures,
  formatHoldRemaining,
} from "@/lib/live-selling"

const makeCapture = (
  patch: Partial<LiveCommentCaptureDto>
): LiveCommentCaptureDto => ({
  id: "cap-1",
  storeId: "store-1",
  liveSessionId: "sess-1",
  provider: "messenger",
  externalPostId: "post-1",
  externalCommentId: "ext-1",
  externalUserId: "user-1",
  buyerName: "Sophea",
  commentText: "A01 2",
  status: "captured",
  matchedItems: [],
  orderDraftId: "draft-1",
  phoneHidden: false,
  repliedAt: null,
  replyText: null,
  createdAt: "2026-12-28T10:00:00.000Z",
  ...patch,
})

const makeSession = (patch: Partial<LiveSessionDto>): LiveSessionDto => ({
  id: "sess-1",
  storeId: "store-1",
  title: "Night Live",
  platform: "facebook",
  externalVideoId: null,
  status: "active",
  reservationTtlMinutes: 15,
  startedAt: "2026-12-28T09:00:00.000Z",
  endedAt: null,
  createdBy: null,
  createdAt: "2026-12-28T09:00:00.000Z",
  updatedAt: "2026-12-28T09:00:00.000Z",
  ...patch,
})

test("filterLiveCaptures and countLiveCapturesByTab bucket captures cleanly", () => {
  const captures = [
    makeCapture({ id: "1", status: "captured" }),
    makeCapture({ id: "2", status: "converted" }),
    makeCapture({ id: "3", status: "waitlisted" }),
    makeCapture({ id: "4", status: "unmatched" }),
    makeCapture({ id: "5", status: "keyword_replied" }),
    makeCapture({ id: "6", status: "dismissed" }),
  ]

  assert.deepEqual(countLiveCapturesByTab(captures), {
    captured: 2,
    waitlisted: 1,
    unmatched: 2,
    all: 6,
  })
  assert.deepEqual(
    filterLiveCaptures(captures, "captured").map((c) => c.id),
    ["1", "2"]
  )
  assert.deepEqual(
    filterLiveCaptures(captures, "waitlisted").map((c) => c.id),
    ["3"]
  )
  assert.deepEqual(
    filterLiveCaptures(captures, "unmatched").map((c) => c.id),
    ["4", "5"]
  )
})

test("formatHoldRemaining renders active countdown and expired state", () => {
  const now = Date.parse("2026-12-28T10:00:00.000Z")
  assert.deepEqual(
    formatHoldRemaining("2026-12-28T10:12:05.000Z", now, false),
    { label: "Hold 12m 05s", expired: false }
  )
  assert.deepEqual(
    formatHoldRemaining("2026-12-28T09:59:50.000Z", now, false),
    { label: "Expired", expired: true }
  )
  assert.deepEqual(
    formatHoldRemaining("2026-12-28T09:59:50.000Z", now, true),
    { label: "ផុតកំណត់", expired: true }
  )
  assert.equal(formatHoldRemaining(null, now, false), null)
})

test("buildPinnedLiveCodeSheet formats active codes and sold-out indicators", () => {
  const variants: LiveSessionVariantStockDto[] = [
    {
      productId: "p1",
      productName: "Silk Scarf",
      productNameKm: "ក្រមាសូត្រ",
      variantId: "v1",
      variantTitle: "Red",
      sku: "SC-R",
      liveCode: "A01",
      priceMinor: 1200,
      currency: "USD",
      stockQty: 5,
      reservedQty: 1,
      availableQty: 4,
      imageUrl: null,
    },
    {
      productId: "p2",
      productName: "Bag",
      productNameKm: "",
      variantId: "v2",
      variantTitle: "Default",
      sku: "BG-1",
      liveCode: "B02",
      priceMinor: 2500,
      currency: "USD",
      stockQty: 2,
      reservedQty: 2,
      availableQty: 0,
      imageUrl: null,
    },
  ]

  const en = buildPinnedLiveCodeSheet(variants, false)
  assert.match(en, /A01 — Silk Scarf \(Red\) · \$12\.00/)
  assert.match(en, /B02 — Bag · \$25\.00 — Sold out/)

  const km = buildPinnedLiveCodeSheet(variants, true)
  assert.match(km, /A01 — ក្រមាសូត្រ \(Red\) · \$12\.00/)
  assert.match(km, /អស់ស្តុក/)
})

test("applyLiveCaptureToDetail and applyLiveSessionUpdate merge SSE updates idempotently", () => {
  const detail: LiveSessionDetailDto = {
    session: makeSession({}),
    variants: [],
    captures: [makeCapture({ id: "cap-1", createdAt: "2026-12-28T10:00:00.000Z" })],
    carts: [],
  }
  const cart: LiveBuyerMergedCartDto = {
    draftId: "draft-1",
    storeId: "store-1",
    liveSessionId: "sess-1",
    customerId: null,
    externalUserId: "user-1",
    buyerName: "Sophea",
    status: "draft",
    currency: "USD",
    items: [],
    subtotalMinor: 1200,
    totalMinor: 1200,
    holdExpiresAt: null,
    checkoutUrl: null,
    confirmedOrderId: null,
    createdAt: "2026-12-28T10:00:00.000Z",
    updatedAt: "2026-12-28T10:01:00.000Z",
  }

  const nextDetail = applyLiveCaptureToDetail(
    detail,
    makeCapture({ id: "cap-2", createdAt: "2026-12-28T10:01:00.000Z" }),
    cart
  )
  assert.deepEqual(
    nextDetail.captures.map((c) => c.id),
    ["cap-2", "cap-1"]
  )
  assert.equal(nextDetail.carts.length, 1)

  const sessions = applyLiveSessionUpdate(
    [makeSession({ id: "sess-1", status: "ended" })],
    makeSession({ id: "sess-2", status: "active" })
  )
  assert.deepEqual(
    sessions.map((s) => s.id),
    ["sess-2", "sess-1"]
  )
})
