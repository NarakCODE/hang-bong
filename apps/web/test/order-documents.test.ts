import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  buildBatchParcelLabelsHtml,
  buildOrderDocumentHtml,
  escapeHtml,
  sanitizeSvgMarkup,
  type PrintableOrderData,
} from "../lib/order-documents"

function sampleOrder(
  overrides: Partial<PrintableOrderData> = {}
): PrintableOrderData {
  return {
    orderId: "11111111-1111-4111-8111-111111111111",
    orderNumber: "HB-TEST01",
    createdAt: "Dec 16, 10:00",
    storeName: "Mekong Roasters",
    storeLocation: "Phnom Penh",
    storePhoneOrHandle: "@mekong",
    currency: "USD",
    exchangeRateKhr: 4100,
    source: "telegram",
    unifiedStatus: "paid",
    paymentStatus: "paid",
    fulfillmentStatus: "preparing",
    paymentMethod: "khqr_dynamic",
    paymentMethodLabel: "Automated Bakong KHQR",
    deliveryFeeCollectionMode: "included_in_order",
    customerName: "Sokha Chan",
    customerPhone: "012 345 678",
    customerAddress: "St 271, Toul Kork",
    deliveryZoneName: "Phnom Penh",
    fulfillmentMode: "delivery",
    deliveryProviderName: "J&T Express",
    subtotalMinor: 1000,
    discountMinor: 100,
    deliveryFeeMinor: 150,
    totalMinor: 1050,
    paidMinor: 1050,
    items: [
      {
        id: "item-1",
        name: "Iced Latte",
        variantTitle: "Large",
        sku: "LAT-L",
        quantity: 2,
        unitPriceMinor: 500,
      },
    ],
    ...overrides,
  }
}

describe("order documents builder", () => {
  it("escapes untrusted HTML and blocks unsafe SVG payloads", () => {
    const xssOrder = sampleOrder({
      customerName: `<script>alert("xss")</script>`,
      orderNote: `<img src=x onerror=alert(1)>`,
    })
    const html = buildOrderDocumentHtml(xssOrder, {
      documentType: "parcel_label",
      paperSize: "100x150",
      locale: "en",
      context: {
        orderId: xssOrder.orderId!,
        trackingUrl: "https://example.com/track/abc",
        trackingQrSvg: `<svg onload="alert(1)"><rect/></svg>`,
        paymentUrl: null,
        paymentQrSvg: null,
        paymentQrSource: "none",
        paymentReference: null,
        settledAt: null,
        activeConversationId: null,
        activeConversationChannel: null,
        canSendToChat: false,
        chatUnavailableReason: null,
      },
    })
    assert.ok(!html.includes("<script>"))
    assert.ok(html.includes(escapeHtml(`<script>alert("xss")</script>`)))
    assert.equal(sanitizeSvgMarkup(`<svg onload="alert(1)"></svg>`), null)
    assert.equal(sanitizeSvgMarkup(`<svg><rect /></svg>`), `<svg><rect /></svg>`)
  })

  it("renders truthful receipt stamps, KHR->USD dual FX, COD + pay-to-courier, hidePrices, and A4 4-up batch sheets", () => {
    const unpaidReceipt = buildOrderDocumentHtml(
      sampleOrder({
        currency: "KHR",
        subtotalMinor: 41000,
        discountMinor: 0,
        deliveryFeeMinor: 0,
        totalMinor: 41000,
        paidMinor: 0,
        paymentStatus: "unpaid",
        unifiedStatus: "pending_payment",
      }),
      { documentType: "receipt", paperSize: "80mm", locale: "en" }
    )
    assert.ok(unpaidReceipt.includes("UNPAID"))
    assert.ok(unpaidReceipt.includes("~$10.00"))

    const codLabel = buildOrderDocumentHtml(
      sampleOrder({
        paymentMethod: "cod",
        paymentStatus: "partially_paid",
        codStatus: "unpaid",
        deliveryFeeCollectionMode: "pay_to_courier",
        courierPayableFeeMinor: 200,
        totalMinor: 2000,
        paidMinor: 500,
      }),
      {
        documentType: "parcel_label",
        paperSize: "100x150",
        locale: "both",
        hidePrices: true,
        context: {
          orderId: "11111111-1111-4111-8111-111111111111",
          trackingUrl: "https://example.com/track/tok",
          trackingQrSvg: `<svg viewBox="0 0 10 10"><rect/></svg>`,
          paymentUrl: null,
          paymentQrSvg: null,
          paymentQrSource: "none",
          paymentReference: null,
          settledAt: null,
          activeConversationId: null,
          activeConversationChannel: null,
          canSendToChat: false,
          chatUnavailableReason: null,
        },
      }
    )
    assert.ok(codLabel.includes("$17.00"))
    assert.ok(codLabel.includes("PRICE HIDDEN"))
    assert.ok(!codLabel.includes("viewBox"))

    const orders = [
      sampleOrder({ orderId: "a", orderNumber: "HB-001" }),
      sampleOrder({ orderId: "b", orderNumber: "HB-002" }),
      sampleOrder({ orderId: "c", orderNumber: "HB-003" }),
      sampleOrder({ orderId: "d", orderNumber: "HB-004" }),
      sampleOrder({ orderId: "e", orderNumber: "HB-005" }),
    ]
    const batchHtml = buildBatchParcelLabelsHtml(
      orders,
      new Map([["a", `<svg><rect/></svg>`]]),
      "a4_4up"
    )
    assert.ok(batchHtml.includes("a4-4up-page sheet-break"))
    assert.ok(batchHtml.includes("#HB-005"))
  })
})
