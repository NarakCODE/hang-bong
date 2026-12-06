import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  confirmPaymentRequestStaffBodySchema,
  paymentRequestSchema,
  type PaymentConfig,
  type WsServerFrame,
} from "@hangbong/contracts"
import {
  calculateOrderDraftTotals,
  summarizePaymentTotalsByCurrency,
  toPublicPaymentRequest,
  type PaymentRequest as DbPaymentRequest,
} from "@hangbong/db"

import {
  WsHub,
  WS_READY_STATE_OPEN,
  pureStoreInboxChannel,
  type WsSocketLike,
} from "../../src/lib/ws-hub-pure.js"
import {
  buildProductCardPriceLabel,
  buildPublicPayUrl,
  canCheckTier2PaymentRequest,
  formatPaymentRequestTelegramHtml,
  resolveOrderDraftConfirmAction,
  resolveOrderDraftItems,
  resolvePaymentRequestAmounts,
  validateDraftCheckoutPolicy,
  type CatalogVariantLookupRow,
} from "../../src/modules/inbox/chat-commerce-pure.js"

const basePaymentConfig: PaymentConfig = {
  mode: "dynamic_qr_api",
  tier: "tier2",
  accountKind: "individual",
  currency: "USD",
  bakongAccountId: "merchant@aba",
  merchantName: "HangBong Demo",
  merchantCity: "Phnom Penh",
  deliveryFeeMinor: 150,
}

function makeFakeSocket(): WsSocketLike & { sent: string[] } {
  return {
    readyState: WS_READY_STATE_OPEN,
    sent: [],
    send(data: string) {
      this.sent.push(data)
    },
    close() {},
    terminate() {},
    ping() {},
    on() {},
  }
}

describe("chat-commerce backend unit tests", () => {
  it("derives catalog item prices server-side and rejects currency mismatches", () => {
    const variantId = "11111111-1111-4111-8111-111111111111"
    const productId = "22222222-2222-4222-8222-222222222222"
    const khrVariantId = "33333333-3333-4333-8333-333333333333"

    const lookup = new Map<string, CatalogVariantLookupRow>([
      [
        variantId,
        {
          productId,
          productName: "Iced Latte",
          productActive: true,
          variantId,
          variantTitle: "Large",
          priceMinor: 350,
          currency: "USD",
        },
      ],
      [
        khrVariantId,
        {
          productId,
          productName: "Iced Latte",
          productActive: true,
          variantId: khrVariantId,
          variantTitle: "KHR Size",
          priceMinor: 14000,
          currency: "KHR",
        },
      ],
    ])

    const resolved = resolveOrderDraftItems({
      storeCurrency: "USD",
      items: [
        { kind: "catalog", variantId, qty: 2 },
        { kind: "custom", title: "Gift Wrap", qty: 1, unitPriceMinor: 100 },
      ],
      catalogLookup: lookup,
    })

    assert.equal(resolved.currency, "USD")
    assert.equal(resolved.items.length, 2)
    assert.equal(resolved.items[0]?.unitPriceMinor, 350)
    assert.equal(resolved.items[0]?.lineTotalMinor, 700)
    assert.equal(resolved.items[0]?.productId, productId)
    assert.equal(resolved.items[1]?.lineTotalMinor, 100)

    const totals = calculateOrderDraftTotals(resolved.items, 150)
    assert.deepEqual(totals, {
      subtotalMinor: 800,
      deliveryFeeMinor: 150,
      totalMinor: 950,
    })

    assert.throws(
      () =>
        resolveOrderDraftItems({
          storeCurrency: "USD",
          items: [{ kind: "catalog", variantId: khrVariantId, qty: 1 }],
          catalogLookup: lookup,
        }),
      /currency/i
    )
  })

  it("keeps USD and KHR totals strictly separated", () => {
    const totals = summarizePaymentTotalsByCurrency([
      { currency: "USD", status: "verified", amountMinor: 1250 },
      { currency: "USD", status: "pending", amountMinor: 500 },
      { currency: "KHR", status: "verified", amountMinor: 40000 },
      { currency: "KHR", status: "expired", amountMinor: 10000 },
    ])

    assert.deepEqual(totals.USD, {
      verifiedMinor: 1250,
      pendingMinor: 500,
      count: 2,
    })
    assert.deepEqual(totals.KHR, {
      verifiedMinor: 40000,
      pendingMinor: 0,
      count: 2,
    })
  })

  it("returns alreadyConfirmed on duplicate draft confirm and rejects cancelled/expired drafts", () => {
    assert.deepEqual(
      resolveOrderDraftConfirmAction({ status: "draft", confirmedOrderId: null }),
      { action: "create_order" }
    )
    assert.deepEqual(
      resolveOrderDraftConfirmAction({
        status: "confirmed",
        confirmedOrderId: "order-123",
      }),
      {
        action: "return_existing",
        orderId: "order-123",
        alreadyConfirmed: true,
      }
    )
    assert.throws(
      () =>
        resolveOrderDraftConfirmAction({
          status: "cancelled",
          confirmedOrderId: null,
        }),
      /cannot be confirmed/i
    )
    assert.throws(
      () =>
        resolveOrderDraftConfirmAction({
          status: "expired",
          confirmedOrderId: null,
        }),
      /cannot be confirmed/i
    )
  })

  it("enforces digital_key KHQR pilot guard on draft confirmation", () => {
    assert.throws(
      () =>
        validateDraftCheckoutPolicy({
          storeStatus: "active",
          paymentMethod: "khqr_direct",
          walletEnabled: true,
          paymentConfig: basePaymentConfig,
          fulfillmentTypes: ["physical", "digital_key"],
          allowTelegramDigitalKhqr: false,
        }),
      /digital goods/i
    )

    assert.doesNotThrow(() =>
      validateDraftCheckoutPolicy({
        storeStatus: "active",
        paymentMethod: "wallet",
        walletEnabled: true,
        paymentConfig: basePaymentConfig,
        fulfillmentTypes: ["digital_key"],
        allowTelegramDigitalKhqr: false,
      })
    )

    assert.doesNotThrow(() =>
      validateDraftCheckoutPolicy({
        storeStatus: "active",
        paymentMethod: "khqr_direct",
        walletEnabled: true,
        paymentConfig: basePaymentConfig,
        fulfillmentTypes: ["digital_key"],
        allowTelegramDigitalKhqr: true,
      })
    )

    assert.doesNotThrow(() =>
      validateDraftCheckoutPolicy({
        storeStatus: "active",
        paymentMethod: "cod",
        walletEnabled: false,
        paymentConfig: basePaymentConfig,
        fulfillmentTypes: ["physical"],
        allowTelegramDigitalKhqr: false,
      })
    )

    assert.throws(
      () =>
        validateDraftCheckoutPolicy({
          storeStatus: "active",
          paymentMethod: "aba_payway",
          walletEnabled: false,
          paywayConfigured: false,
          paymentConfig: basePaymentConfig,
          fulfillmentTypes: ["physical"],
          allowTelegramDigitalKhqr: false,
        }),
      /PayWay credentials/i
    )
  })

  it("enforces staff_confirmed auditNote requirement and verification source distinction", () => {
    assert.equal(
      confirmPaymentRequestStaffBodySchema.safeParse({ auditNote: "" }).success,
      false
    )
    assert.equal(
      confirmPaymentRequestStaffBodySchema.safeParse({ auditNote: "ok" }).success,
      false
    )
    assert.equal(
      confirmPaymentRequestStaffBodySchema.safeParse({
        auditNote: "Verified ABA slip #9941",
      }).success,
      true
    )

    const now = new Date().toISOString()
    const basePr = {
      id: "44444444-4444-4444-8444-444444444444",
      storeId: "55555555-5555-4555-8555-555555555555",
      conversationId: "66666666-6666-4666-8666-666666666666",
      customerId: "77777777-7777-4777-8777-777777777777",
      orderId: null,
      createdByUserId: "88888888-8888-4888-8888-888888888888",
      publicToken: "tok_abc123456789",
      status: "verified" as const,
      amountMinor: 2500,
      currency: "USD" as const,
      title: "Custom Quote #1",
      note: null,
      khqrTier: "tier2" as const,
      recipientBakongAccountId: "merchant@aba",
      recipientMerchantName: "HangBong Demo",
      recipientMerchantCity: "Phnom Penh",
      khqrString: "000201...",
      khqrMd5: "md5hash",
      khqrImageUrl: "/media/qr.png",
      slipAttachmentId: null,
      receiptMessageId: null,
      expiresAt: now,
      createdAt: now,
      updatedAt: now,
    }

    const providerVerified = paymentRequestSchema.parse({
      ...basePr,
      verificationSource: "provider_verified",
      providerTxRef: "bakong-hash-1",
      providerRaw: { responseCode: 0 },
      verifiedByUserId: null,
      verifiedAt: now,
      auditNote: null,
    })
    assert.equal(providerVerified.verificationSource, "provider_verified")
    assert.equal(providerVerified.providerTxRef, "bakong-hash-1")

    const staffConfirmed = paymentRequestSchema.parse({
      ...basePr,
      verificationSource: "staff_confirmed",
      providerTxRef: null,
      providerRaw: null,
      verifiedByUserId: "88888888-8888-4888-8888-888888888888",
      verifiedAt: now,
      auditNote: "Confirmed via ABA slip",
    })
    assert.equal(staffConfirmed.verificationSource, "staff_confirmed")
    assert.equal(staffConfirmed.auditNote, "Confirmed via ABA slip")
  })

  it("sanitizes public /pay/:token payload and omits internal fields", () => {
    const now = new Date("2026-12-02T16:00:00.000Z")
    const row: DbPaymentRequest = {
      id: "44444444-4444-4444-8444-444444444444",
      storeId: "55555555-5555-4555-8555-555555555555",
      conversationId: "66666666-6666-4666-8666-666666666666",
      customerId: "77777777-7777-4777-8777-777777777777",
      orderId: "99999999-9999-4999-8999-999999999999",
      createdByUserId: "88888888-8888-4888-8888-888888888888",
      publicToken: "public_tok_12345",
      status: "pending",
      amountMinor: 1500,
      currency: "USD",
      settlementAmountMinor: 1500,
      settlementCurrency: "USD",
      exchangeRateKhr: 4100,
      title: "Deposit",
      note: "Pay within 15m",
      khqrTier: "tier2",
      recipientBakongAccountId: "secret-merchant@aba",
      recipientMerchantName: "HangBong Demo",
      recipientMerchantCity: "Phnom Penh",
      khqrString: "000201010212...",
      khqrMd5: "secret-md5",
      qrAccountId: null,
      qrBankName: null,
      qrAccountName: null,
      qrAccountNumberMasked: null,
      qrInstructions: null,
      submittedTxRef: null,
      slipObjectKey: null,
      rejectionReason: null,
      khqrImageUrl: "/media/qr.png",
      verificationSource: null,
      providerTxRef: "secret-tx-ref",
      providerRaw: { internal: true },
      slipAttachmentId: null,
      verifiedByUserId: "88888888-8888-4888-8888-888888888888",
      verifiedAt: null,
      auditNote: "internal staff note",
      receiptMessageId: null,
      expiresAt: now,
      createdAt: now,
      updatedAt: now,
    }

    const sanitized = toPublicPaymentRequest(row, {
      name: "HangBong Demo",
      slug: "hangbong-demo",
      logoUrl: null,
      supportHandle: "@hangbong_help",
    }) as Record<string, unknown>

    assert.equal(sanitized.publicToken, "public_tok_12345")
    assert.equal("storeId" in sanitized, false)
    assert.equal("recipientBakongAccountId" in sanitized, false)
    assert.equal("khqrMd5" in sanitized, false)
    assert.equal("providerTxRef" in sanitized, false)
    assert.equal("providerRaw" in sanitized, false)
    assert.equal("auditNote" in sanitized, false)
    assert.equal("verifiedByUserId" in sanitized, false)
    assert.equal("customerId" in sanitized, false)
    assert.equal("orderId" in sanitized, false)
  })

  it("locks payment request amounts to linked order and validates Tier-2 check eligibility", () => {
    const locked = resolvePaymentRequestAmounts({
      storeCurrency: "USD",
      requestedAmountMinor: 99999,
      requestedCurrency: "KHR",
      order: {
        id: "99999999-9999-4999-8999-999999999999",
        customerId: "77777777-7777-4777-8777-777777777777",
        status: "pending_payment",
        totalMinor: 2450,
        currency: "USD",
      },
      conversationCustomerId: "77777777-7777-4777-8777-777777777777",
    })
    assert.deepEqual(locked, {
      amountMinor: 2450,
      currency: "USD",
      customerId: "77777777-7777-4777-8777-777777777777",
    })

    assert.equal(
      canCheckTier2PaymentRequest({
        khqrTier: "tier2",
        khqrMd5: "abc",
        status: "pending",
      }),
      true
    )
    assert.equal(
      canCheckTier2PaymentRequest({
        khqrTier: "tier2",
        khqrMd5: "abc",
        status: "verified",
      }),
      false
    )
    assert.equal(
      canCheckTier2PaymentRequest({
        khqrTier: "tier1",
        khqrMd5: null,
        status: "pending",
      }),
      false
    )
  })

  it("formats product card labels, public pay URLs, and Telegram HTML safely", () => {
    assert.equal(
      buildProductCardPriceLabel(
        [
          { priceMinor: 500, currency: "USD", availableQty: 3 },
          { priceMinor: 900, currency: "USD", availableQty: 2 },
        ],
        "USD"
      ),
      "$5.00 – $9.00"
    )
    assert.equal(
      buildPublicPayUrl("https://shop.hangbong.com/", "tok_123"),
      "https://shop.hangbong.com/pay/tok_123"
    )
    const html = formatPaymentRequestTelegramHtml({
      title: "Custom <Order> & More",
      amountMinor: 40000,
      currency: "KHR",
      note: "A & B < 5",
    })
    assert.match(html, /Custom &lt;Order&gt; &amp; More/)
    assert.match(html, /A &amp; B &lt; 5/)
  })

  it("forwards payment.verified and inbox.payment_request.updated over WsHub inbox channel", async () => {
    const hub = new WsHub({
      createSubscriber: () => ({
        subscribe: async () => 1,
        unsubscribe: async () => 0,
        quit: async () => "OK",
        disconnect: () => {},
        on: () => {},
      }),
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async () => true,
      heartbeatIntervalMs: 0,
    })

    const storeId = "55555555-5555-4555-8555-555555555555"
    const sock = makeFakeSocket()
    const conn = await hub.registerConnection({
      socket: sock,
      userId: "user-1",
      sessionVersion: 1,
    })
    await hub.subscribeInbox(conn, storeId)

    const now = new Date().toISOString()
    const frame: WsServerFrame = {
      type: "payment.verified",
      storeId,
      conversationId: "66666666-6666-4666-8666-666666666666",
      paymentRequest: {
        id: "44444444-4444-4444-8444-444444444444",
        storeId,
        conversationId: "66666666-6666-4666-8666-666666666666",
        customerId: "77777777-7777-4777-8777-777777777777",
        orderId: null,
        createdByUserId: null,
        publicToken: "tok_ws",
        status: "verified",
        amountMinor: 1000,
        currency: "USD",
        title: "Invoice",
        note: null,
        khqrTier: "tier2",
        recipientBakongAccountId: "merchant@aba",
        recipientMerchantName: "HangBong",
        recipientMerchantCity: "Phnom Penh",
        khqrString: null,
        khqrMd5: null,
        khqrImageUrl: null,
        verificationSource: "provider_verified",
        providerTxRef: "tx-1",
        providerRaw: null,
        slipAttachmentId: null,
        verifiedByUserId: null,
        verifiedAt: now,
        auditNote: null,
        receiptMessageId: null,
        expiresAt: now,
        createdAt: now,
        updatedAt: now,
      },
    }

    await hub.onRedisMessage(pureStoreInboxChannel(storeId), JSON.stringify(frame))
    assert.equal(JSON.parse(sock.sent.at(-1)!).type, "payment.verified")

    await hub.onRedisMessage(
      pureStoreInboxChannel(storeId),
      JSON.stringify({
        type: "inbox.payment_request.updated",
        storeId,
        paymentRequest: frame.paymentRequest,
      } satisfies WsServerFrame)
    )
    assert.equal(
      JSON.parse(sock.sent.at(-1)!).type,
      "inbox.payment_request.updated"
    )

    await hub.close()
  })
})
