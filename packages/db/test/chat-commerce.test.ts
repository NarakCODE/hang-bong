import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import {
  ORDER_DRAFT_STATUSES,
  PAYMENT_REQUEST_STATUSES,
  PAYMENT_VERIFICATION_SOURCES,
  confirmOrderDraftBodySchema,
  confirmPaymentRequestStaffBodySchema,
  createOrderDraftBodySchema,
  updateOrderDraftBodySchema,
  createPaymentRequestBodySchema,
  inboxProductItemSchema,
  inboxProductSearchQuerySchema,
  orderDraftItemSchema,
  orderDraftSchema,
  paymentRequestCurrencyTotalsSchema,
  paymentRequestListQuerySchema,
  paymentRequestSchema,
  publicPaymentRequestSchema,
  sendProductCardBodySchema,
  telegramOutboundJobSchema,
  wsServerFrameSchema,
} from "@hangbong/contracts"

import {
  calculateOrderDraftTotals,
  summarizePaymentTotalsByCurrency,
  toOrderDraft,
  toPaymentRequest,
  toPublicPaymentRequest,
} from "../src/chat-commerce.js"

const TEST_UUID_1 = "11111111-1111-4111-8111-111111111111"
const TEST_UUID_2 = "22222222-2222-4222-8222-222222222222"
const TEST_UUID_3 = "33333333-3333-4333-8333-333333333333"
const TEST_UUID_4 = "44444444-4444-4444-8444-444444444444"
const TEST_UUID_5 = "55555555-5555-4555-8555-555555555555"

describe("chat-commerce contracts", () => {
  it("exposes expected status and verification source enums", () => {
    assert.deepEqual(ORDER_DRAFT_STATUSES, [
      "draft",
      "confirmed",
      "cancelled",
      "expired",
    ])
    assert.deepEqual(PAYMENT_REQUEST_STATUSES, [
      "pending",
      "verified",
      "expired",
      "review_required",
      "cancelled",
    ])
    assert.deepEqual(PAYMENT_VERIFICATION_SOURCES, [
      "provider_verified",
      "staff_confirmed",
    ])
  })

  it("validates order draft item, create, confirm, and serialized schemas", () => {
    const catalogItem = orderDraftItemSchema.parse({
      kind: "catalog",
      variantId: TEST_UUID_1,
      productId: TEST_UUID_2,
      title: "Iced Latte · Large",
      qty: 2,
      unitPriceMinor: 350,
      lineTotalMinor: 700,
    })
    assert.equal(catalogItem.kind, "catalog")

    const customItem = orderDraftItemSchema.parse({
      kind: "custom",
      title: "Custom gift wrap",
      qty: 1,
      unitPriceMinor: 150,
      lineTotalMinor: 150,
    })
    assert.equal(customItem.kind, "custom")

    assert.equal(
      orderDraftItemSchema.safeParse({
        kind: "catalog",
        title: "Missing variantId",
        qty: 1,
        unitPriceMinor: 100,
        lineTotalMinor: 100,
      }).success,
      false
    )

    const createDraft = createOrderDraftBodySchema.parse({
      items: [
        { kind: "catalog", variantId: TEST_UUID_1, qty: 2 },
        { kind: "custom", title: "Gift bag", qty: 1, unitPriceMinor: 100 },
      ],
      deliveryFeeMinor: 200,
      note: "Deliver before 5pm",
    })
    assert.equal(createDraft.items.length, 2)
    assert.equal(createDraft.deliveryFeeMinor, 200)

    assert.equal(createOrderDraftBodySchema.safeParse({ items: [] }).success, false)

    const confirmDraft = confirmOrderDraftBodySchema.parse({
      phone: "+85512345678",
      address: "Phnom Penh",
    })
    assert.equal(confirmDraft.paymentMethod, "khqr_direct")

    const codConfirm = confirmOrderDraftBodySchema.parse({
      paymentMethod: "cod",
      deliveryZoneId: TEST_UUID_4,
      phone: "012345678",
    })
    assert.equal(codConfirm.paymentMethod, "cod")
    assert.equal(codConfirm.deliveryZoneId, TEST_UUID_4)

    const updatedDraft = updateOrderDraftBodySchema.parse({
      items: [{ kind: "custom", title: "Coffee", qty: 2, unitPriceMinor: 300 }],
      deliveryFeeMinor: 100,
    })
    assert.equal(updatedDraft.items.length, 1)
  })

  it("validates payment request, staff confirmation, product picker, and WS frames", () => {
    const prQuery = paymentRequestListQuerySchema.parse({
      status: "pending",
      currency: "KHR",
      limit: "25",
    })
    assert.equal(prQuery.status, "pending")
    assert.equal(prQuery.currency, "KHR")
    assert.equal(prQuery.limit, 25)

    const createPr = createPaymentRequestBodySchema.parse({
      conversationId: TEST_UUID_1,
      title: "Custom Quote #42",
      amountMinor: 1500,
      currency: "USD",
      expiresInMinutes: 30,
    })
    assert.equal(createPr.amountMinor, 1500)

    assert.equal(
      createPaymentRequestBodySchema.safeParse({ title: "No order or amount" })
        .success,
      false
    )
    assert.equal(
      createPaymentRequestBodySchema.safeParse({
        orderId: TEST_UUID_1,
        title: "Linked order",
      }).success,
      true
    )

    assert.equal(
      confirmPaymentRequestStaffBodySchema.safeParse({ auditNote: "ok" }).success,
      false
    )
    assert.equal(
      confirmPaymentRequestStaffBodySchema.safeParse({
        auditNote: "Verified ABA slip #9821",
        slipAttachmentId: TEST_UUID_2,
      }).success,
      true
    )

    assert.equal(
      sendProductCardBodySchema.safeParse({
        productId: TEST_UUID_1,
        locale: "km",
      }).success,
      true
    )
    const searchQuery = inboxProductSearchQuerySchema.parse({
      search: " coffee ",
    })
    assert.equal(searchQuery.search, "coffee")
    assert.equal(searchQuery.limit, 20)

    const pickerItem = inboxProductItemSchema.parse({
      id: TEST_UUID_1,
      name: "Matcha",
      nameKm: "ម៉ាត់ឆា",
      description: "Uji matcha",
      fulfillmentType: "physical",
      active: true,
      imageUrl: "https://example.com/matcha.jpg",
      currency: "USD",
      minPriceMinor: 400,
      maxPriceMinor: 550,
      totalAvailableQty: 12,
      deepLink: "https://t.me/shop_bot?start=p_11111111-1111-4111-8111-111111111111",
      variants: [
        {
          id: TEST_UUID_2,
          title: "Regular",
          sku: "MATCHA-REG",
          priceMinor: 400,
          currency: "USD",
          stockQty: 15,
          reservedQty: 3,
          availableQty: 12,
        },
      ],
    })
    assert.equal(pickerItem.variants[0]?.availableQty, 12)

    const samplePr = paymentRequestSchema.parse({
      id: TEST_UUID_1,
      storeId: TEST_UUID_2,
      conversationId: TEST_UUID_3,
      customerId: TEST_UUID_4,
      orderId: null,
      createdByUserId: TEST_UUID_5,
      publicToken: "tok_abc123",
      status: "verified",
      amountMinor: 2500,
      currency: "USD",
      title: "Custom Order",
      note: null,
      khqrTier: "tier2",
      recipientBakongAccountId: "merchant@aba",
      recipientMerchantName: "HangBong Coffee",
      recipientMerchantCity: "Phnom Penh",
      khqrString: "000201...",
      khqrMd5: "d41d8cd98f00b204e9800998ecf8427e",
      khqrImageUrl: "https://example.com/qr.png",
      verificationSource: "provider_verified",
      providerTxRef: "bakong-hash-1",
      providerRaw: { hash: "bakong-hash-1" },
      slipAttachmentId: null,
      verifiedByUserId: null,
      verifiedAt: "2026-12-02T12:00:00.000Z",
      auditNote: null,
      receiptMessageId: TEST_UUID_4,
      expiresAt: "2026-12-02T12:15:00.000Z",
      createdAt: "2026-12-02T11:45:00.000Z",
      updatedAt: "2026-12-02T12:00:00.000Z",
    })

    assert.equal(
      wsServerFrameSchema.safeParse({
        type: "payment.verified",
        storeId: TEST_UUID_2,
        paymentRequest: samplePr,
        conversationId: TEST_UUID_3,
      }).success,
      true
    )

    assert.equal(
      wsServerFrameSchema.safeParse({
        type: "inbox.payment_request.updated",
        storeId: TEST_UUID_2,
        paymentRequest: samplePr,
      }).success,
      true
    )

    const jobWithButtons = telegramOutboundJobSchema.parse({
      groupKey: TEST_UUID_2,
      storeId: TEST_UUID_2,
      chatId: 123456,
      kind: "photo",
      text: "Matcha",
      photoUrl: "https://example.com/matcha.jpg",
      photoCacheUrl: "https://example.com/matcha.jpg",
      replyRows: [[{ text: "Order", callbackData: "order:1" }]],
      replyUrlButtons: [
        { text: "View Product", url: "https://t.me/shop_bot?start=p_1" },
      ],
    })
    assert.equal(jobWithButtons.replyUrlButtons?.length, 1)
  })
})

describe("chat-commerce pure helpers, serializers, and migration", () => {
  it("calculates order draft totals and rejects invalid inputs", () => {
    assert.deepEqual(
      calculateOrderDraftTotals(
        [
          { qty: 2, unitPriceMinor: 450 },
          { qty: 1, unitPriceMinor: 300 },
        ],
        150
      ),
      {
        subtotalMinor: 1200,
        deliveryFeeMinor: 150,
        totalMinor: 1350,
      }
    )

    assert.deepEqual(calculateOrderDraftTotals([], 0), {
      subtotalMinor: 0,
      deliveryFeeMinor: 0,
      totalMinor: 0,
    })

    assert.throws(() =>
      calculateOrderDraftTotals([{ qty: 0, unitPriceMinor: 100 }], 0)
    )
    assert.throws(() =>
      calculateOrderDraftTotals([{ qty: 1, unitPriceMinor: -5 }], 0)
    )
    assert.throws(() =>
      calculateOrderDraftTotals([{ qty: 1, unitPriceMinor: 100 }], -1)
    )
  })

  it("summarizes payment totals strictly per currency without mixing USD and KHR", () => {
    const totals = summarizePaymentTotalsByCurrency([
      { currency: "USD", status: "verified", amountMinor: 1250 },
      { currency: "USD", status: "verified", amountMinor: 750 },
      { currency: "USD", status: "pending", amountMinor: 500 },
      { currency: "USD", status: "expired", amountMinor: 900 },
      { currency: "KHR", status: "verified", amountMinor: 40000 },
      { currency: "KHR", status: "pending", amountMinor: 15000 },
      { currency: "KHR", status: "review_required", amountMinor: 8000 },
      { currency: "KHR", status: "cancelled", amountMinor: 12000 },
    ])

    assert.equal(paymentRequestCurrencyTotalsSchema.safeParse(totals).success, true)
    assert.deepEqual(totals, {
      USD: {
        verifiedMinor: 2000,
        pendingMinor: 500,
        count: 4,
      },
      KHR: {
        verifiedMinor: 40000,
        pendingMinor: 15000,
        count: 4,
      },
    })
  })

  it("serializes order drafts and payment requests, and sanitizes public payment requests", () => {
    const now = new Date("2026-12-02T10:00:00.000Z")
    const expires = new Date("2026-12-02T10:15:00.000Z")

    const draft = toOrderDraft({
      id: TEST_UUID_1,
      storeId: TEST_UUID_2,
      conversationId: TEST_UUID_3,
      customerId: TEST_UUID_4,
      createdByUserId: TEST_UUID_5,
      status: "draft",
      currency: "USD",
      itemsJson: [
        {
          kind: "catalog",
          variantId: TEST_UUID_1,
          productId: TEST_UUID_2,
          title: "Latte",
          qty: 1,
          unitPriceMinor: 350,
          lineTotalMinor: 350,
        },
      ],
      subtotalMinor: 350,
      deliveryFeeMinor: 100,
      totalMinor: 450,
      note: "No sugar",
      confirmedOrderId: null,
      confirmedAt: null,
      confirmedByUserId: null,
      createdAt: now,
      updatedAt: now,
    })
    assert.equal(orderDraftSchema.safeParse(draft).success, true)

    const prRow = {
      id: TEST_UUID_1,
      storeId: TEST_UUID_2,
      conversationId: TEST_UUID_3,
      customerId: TEST_UUID_4,
      orderId: TEST_UUID_5,
      createdByUserId: TEST_UUID_5,
      publicToken: "public-tok-123",
      status: "verified" as const,
      amountMinor: 40000,
      currency: "KHR" as const,
      title: "Order #HB-101",
      note: "Pay before pickup",
      khqrTier: "tier2" as const,
      recipientBakongAccountId: "secret_bakong_id@aba",
      recipientMerchantName: "HangBong Shop",
      recipientMerchantCity: "Phnom Penh",
      khqrString: "000201010212...",
      khqrMd5: "abc123md5",
      khqrImageUrl: "https://cdn.example.com/khqr.png",
      verificationSource: "staff_confirmed" as const,
      providerTxRef: "internal-tx-ref",
      providerRaw: { rawSecret: "should-not-leak" },
      slipAttachmentId: TEST_UUID_4,
      verifiedByUserId: TEST_UUID_5,
      verifiedAt: now,
      auditNote: "Internal staff verified via bank app",
      receiptMessageId: TEST_UUID_3,
      expiresAt: expires,
      createdAt: now,
      updatedAt: now,
    }

    const staffPr = toPaymentRequest(prRow)
    assert.equal(paymentRequestSchema.safeParse(staffPr).success, true)
    assert.equal(staffPr.auditNote, "Internal staff verified via bank app")

    const publicPr = toPublicPaymentRequest(prRow, {
      name: "HangBong Shop",
      slug: "hangbong-shop",
      logoUrl: "https://cdn.example.com/logo.png",
      supportHandle: "@hangbong_support",
    })
    assert.equal(publicPaymentRequestSchema.safeParse(publicPr).success, true)

    const rawPublic = publicPr as Record<string, unknown>
    for (const privateField of [
      "auditNote",
      "verifiedByUserId",
      "providerRaw",
      "providerTxRef",
      "recipientBakongAccountId",
      "createdByUserId",
      "slipAttachmentId",
      "receiptMessageId",
      "storeId",
      "conversationId",
      "customerId",
      "orderId",
    ]) {
      assert.equal(privateField in rawPublic, false)
    }
  })

  it("registers 0009_chat_commerce idempotent migration in journal", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0009_chat_commerce.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry = journal.entries.find((e) => e.idx === 9)
    assert.ok(entry)
    assert.equal(entry.tag, "0009_chat_commerce")
    assert.equal(entry.when, 1795940000000)

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(migrationSql, /CREATE TYPE "public"\."order_draft_status"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."payment_request_status"/)
    assert.match(
      migrationSql,
      /CREATE TYPE "public"\."payment_verification_source"/
    )
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "order_drafts"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "payment_requests"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "outbox_events"/)
    assert.match(
      migrationSql,
      /CREATE UNIQUE INDEX IF NOT EXISTS "order_drafts_confirmed_order_uidx"/
    )
    assert.match(
      migrationSql,
      /CREATE UNIQUE INDEX IF NOT EXISTS "payment_requests_public_token_uidx"/
    )
    assert.match(
      migrationSql,
      /CREATE UNIQUE INDEX IF NOT EXISTS "payment_requests_store_provider_tx_uidx"/
    )
    assert.match(
      migrationSql,
      /CREATE INDEX IF NOT EXISTS "payment_requests_pending_tier2_idx"/
    )
    assert.match(
      migrationSql,
      /CREATE UNIQUE INDEX IF NOT EXISTS "outbox_events_dedupe_key_uidx"/
    )
    assert.match(
      migrationSql,
      /CREATE INDEX IF NOT EXISTS "outbox_events_pending_idx"/
    )
    assert.match(
      migrationSql,
      /ALTER TABLE "order_items" ALTER COLUMN "product_id" DROP NOT NULL/
    )
    assert.match(
      migrationSql,
      /ALTER TABLE "order_items" ALTER COLUMN "variant_id" DROP NOT NULL/
    )
  })
})
