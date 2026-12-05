import assert from "node:assert/strict"
import test from "node:test"

import {
  formatCommerceSessionKey,
  parseCommerceCommand,
  parseCommercePostback,
  resolveCommerceInput,
  type InboxConversation,
  type InboxMessage,
} from "@hangbong/contracts"

import { createMemoryCommerceSessionDriver } from "../src/commerce-session-store.js"
import { maybeHandleMessengerCommerceTrigger } from "../src/messenger-commerce.js"

const BASE_CONVERSATION: InboxConversation = {
  id: "11111111-1111-4111-8111-111111111111",
  storeId: "22222222-2222-4222-8222-222222222222",
  channel: "messenger",
  connectionId: "33333333-3333-4333-8333-333333333333",
  customerId: "44444444-4444-4444-8444-444444444444",
  externalThreadId: "psid-123",
  externalChatId: null,
  status: "open",
  unreadCount: 1,
  lastMessageSeq: 1,
  lastMessagePreview: "/products",
  lastMessageAt: "2026-12-05T07:00:00.000Z",
  automationPausedAt: null,
  automationPausedBy: null,
  automationPauseExpiresAt: null,
  customer: {
    id: "44444444-4444-4444-8444-444444444444",
    displayName: "Sokha",
    telegramUsername: null,
    avatarUrl: null,
  },
  createdAt: "2026-12-05T07:00:00.000Z",
  updatedAt: "2026-12-05T07:00:00.000Z",
}

const BASE_MESSAGE: InboxMessage = {
  id: "55555555-5555-4555-8555-555555555555",
  seq: 1,
  storeId: BASE_CONVERSATION.storeId,
  conversationId: BASE_CONVERSATION.id,
  direction: "inbound",
  type: "text",
  body: "/products",
  metadata: {},
  senderUserId: null,
  deliveryStatus: "sent",
  deliveryError: null,
  createdAt: "2026-12-05T07:00:00.000Z",
  attachments: [],
}

const VARIANT_ID = "77777777-7777-4777-8777-777777777777"
const PRODUCT_ID = "66666666-6666-4666-8666-666666666666"

test("parseCommerceCommand, resolveCommerceInput, and parseCommercePostback resolve commands safely", () => {
  assert.deepEqual(parseCommerceCommand("/products"), { type: "catalog.browse" })
  assert.deepEqual(parseCommerceCommand("មើលផលិតផល"), { type: "catalog.browse" })
  assert.deepEqual(parseCommerceCommand("/search   Lenovo ThinkPad "), {
    type: "catalog.search",
    query: "Lenovo ThinkPad",
  })
  assert.equal(parseCommerceCommand("/khqr 5000"), null)
  assert.equal(parseCommerceCommand("I cannot buy this today"), null)

  assert.deepEqual(
    resolveCommerceInput("/add 1 2", {
      step: "browsing",
      lastVariantIds: [VARIANT_ID],
      cartVariantIds: [],
      pendingQuote: null,
      revision: 1,
    }),
    {
      type: "cart.add",
      variantId: VARIANT_ID,
      quantity: 2,
      expectedRevision: "1",
    }
  )

  assert.deepEqual(parseCommercePostback(`hb:add:${VARIANT_ID}:3`), {
    type: "cart.add",
    variantId: VARIANT_ID,
    quantity: 3,
    expectedRevision: undefined,
  })
})

test("Messenger commerce supports browse -> /add 1 -> /checkout -> /confirm with hosted payment link", async () => {
  const sessionDriver = createMemoryCommerceSessionDriver()
  const replies: Array<{ type: string; body: string | null; metadata: Record<string, unknown> }> = []
  let checkoutCalls = 0
  let enqueued = 0

  const deps = {
    isEnabled: () => true,
    storefrontBaseUrl: "https://shop.hangbong.app",
    sessionDriver,
    searchCatalog: async () => [
      {
        id: PRODUCT_ID,
        name: "Ceremonial Matcha",
        nameKm: null,
        description: "Uji first harvest",
        currency: "USD" as const,
        minPriceMinor: 1200,
        maxPriceMinor: 1200,
        inStock: true,
        imageUrl: "https://cdn.hangbong.app/matcha.jpg",
        deepLink: `https://shop.hangbong.app/s/demo?product=${PRODUCT_ID}`,
        variants: [
          {
            id: VARIANT_ID,
            title: "50g",
            priceMinor: 1200,
            currency: "USD" as const,
            inStock: true,
          },
        ],
      },
    ],
    listCategories: async () => [],
    priceCart: async (input: { items: readonly { variantId: string; qty: number }[] }) => {
      const qty = input.items[0]?.qty ?? 0
      return {
        ok: true as const,
        quote: {
          quoteId: "quote-1",
          subtotalMinor: 1200 * qty,
          deliveryFeeMinor: 150,
          totalMinor: 1200 * qty + 150,
          currency: "USD" as const,
          cartRevision: 1,
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
          items: [
            {
              variantId: VARIANT_ID,
              productId: PRODUCT_ID,
              name: "Ceremonial Matcha",
              variantTitle: "50g",
              qty,
              unitPriceMinor: 1200,
              lineTotalMinor: 1200 * qty,
            },
          ],
        },
      }
    },
    createCheckout: async () => {
      checkoutCalls += 1
      return {
        orderId: "99999999-9999-4999-8999-999999999999",
        orderNumber: "HB-261205-1001",
        paymentRequestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        publicToken: "tok_live_checkout_1",
        subtotalMinor: 2400,
        deliveryFeeMinor: 150,
        totalMinor: 2550,
        currency: "USD" as const,
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
        deduplicated: false,
      }
    },
    listCustomerOrders: async () => [],
    createReply: async (input: {
      type?: "product_card" | "payment_request" | "text"
      body?: string | null
      metadata?: Record<string, unknown>
    }) => {
      replies.push({
        type: input.type ?? "text",
        body: input.body ?? null,
        metadata: input.metadata ?? {},
      })
      return {
        conversation: BASE_CONVERSATION,
        message: { ...BASE_MESSAGE, direction: "outbound" as const, type: input.type ?? "text" },
        outbox: {
          id: "88888888-8888-4888-8888-888888888888",
          storeId: BASE_CONVERSATION.storeId,
          connectionId: BASE_CONVERSATION.connectionId!,
          conversationId: BASE_CONVERSATION.id,
          messageId: BASE_MESSAGE.id,
          provider: "messenger" as const,
          state: "pending" as const,
          attempts: 0,
          maxAttempts: 8,
          leaseUntil: null,
          lockedBy: null,
          nextAttemptAt: new Date(),
          lastErrorCode: null,
          lastError: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        deduplicated: false,
      }
    },
    enqueueOutbound: async () => {
      enqueued += 1
    },
    publishFrame: async () => {},
  }

  // 1. Browse populates session lastVariantIds + emits product_card
  assert.equal(
    await maybeHandleMessengerCommerceTrigger({
      storeId: BASE_CONVERSATION.storeId,
      text: "/search Matcha",
      conversation: BASE_CONVERSATION,
      message: { ...BASE_MESSAGE, id: "55555555-5555-4555-8555-555555555501" },
      deps,
    }),
    true
  )
  assert.equal(replies[0]?.type, "product_card")

  // 2. Add item #1 qty 2 using session index
  assert.equal(
    await maybeHandleMessengerCommerceTrigger({
      storeId: BASE_CONVERSATION.storeId,
      text: "/add 1 2",
      conversation: BASE_CONVERSATION,
      message: { ...BASE_MESSAGE, id: "55555555-5555-4555-8555-555555555502" },
      deps,
    }),
    true
  )
  assert.match(replies[1]?.body ?? "", /x2 = \$24\.00/)

  // 3. Checkout review produces authoritative quote
  assert.equal(
    await maybeHandleMessengerCommerceTrigger({
      storeId: BASE_CONVERSATION.storeId,
      text: "/checkout",
      conversation: BASE_CONVERSATION,
      message: { ...BASE_MESSAGE, id: "55555555-5555-4555-8555-555555555503" },
      deps,
    }),
    true
  )
  assert.match(replies[2]?.body ?? "", /Total: \$25\.50/)

  // 4. Confirm creates order & sends payment_request card with /pay/tok_live_checkout_1
  assert.equal(
    await maybeHandleMessengerCommerceTrigger({
      storeId: BASE_CONVERSATION.storeId,
      text: "/confirm",
      conversation: BASE_CONVERSATION,
      message: { ...BASE_MESSAGE, id: "55555555-5555-4555-8555-555555555504" },
      deps,
    }),
    true
  )
  assert.equal(checkoutCalls, 1)
  assert.equal(enqueued, 4)
  assert.equal(replies[3]?.type, "payment_request")
  assert.equal(
    replies[3]?.metadata.payUrl,
    "https://shop.hangbong.app/pay/tok_live_checkout_1"
  )

  const sessionAfter = await sessionDriver.read(
    formatCommerceSessionKey({
      storeId: BASE_CONVERSATION.storeId,
      provider: "messenger",
      externalThreadId: "psid-123",
    })
  )
  assert.equal(sessionAfter?.step, "submitted")
  assert.equal(sessionAfter?.cart.length, 0)
})

test("handover-paused conversation suppresses Messenger commerce checkout replies", async () => {
  const sessionDriver = createMemoryCommerceSessionDriver()
  const handled = await maybeHandleMessengerCommerceTrigger({
    storeId: BASE_CONVERSATION.storeId,
    text: "/products",
    conversation: {
      ...BASE_CONVERSATION,
      automationPausedAt: new Date(Date.now() - 60_000).toISOString(),
      automationPauseExpiresAt: new Date(Date.now() + 600_000).toISOString(),
    },
    message: BASE_MESSAGE,
    deps: {
      isEnabled: () => true,
      sessionDriver,
      searchCatalog: async () => [],
      listCategories: async () => [],
      priceCart: async () => ({ ok: false, code: "EMPTY", reason: "Empty" }),
      createCheckout: async () => {
        throw new Error("should not checkout during pause")
      },
      listCustomerOrders: async () => [],
      createReply: async () => {
        throw new Error("should not reply during pause")
      },
      enqueueOutbound: async () => {},
      publishFrame: async () => {},
    },
  })
  assert.equal(handled, false)
})
