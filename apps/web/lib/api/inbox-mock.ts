import {
  channelConnectionDtoSchema,
  draftAiReplyResponseSchema,
  getDefaultChannelCapabilities,
  inboxAttachmentSchema,
  inboxConversationItemSchema,
  inboxConversationSchema,
  inboxMessageSchema,
  inboxProductItemSchema,
  inboxQuickReplySchema,
  mergeMessageReactionsMetadata,
  orderDraftSchema,
  paymentRequestSchema,
  INBOX_HANDOVER_TTL_MS,
  type ChannelConnectionDto,
  type ChannelProvider,
  type ConversationListQuery,
  type CreateOrderDraftBody,
  type CreatePaymentRequestBody,
  type InboxAttachment,
  type InboxConversation,
  type InboxConversationItem,
  type InboxMessage,
  type InboxProductItem,
  type InboxQuickReply,
  type MarkConversationReadBody,
  type MessageListQuery,
  type OrderDraft,
  type PatchConversationBody,
  type PaymentRequest,
  type PaymentRequestCurrencyTotals,
  type PaymentRequestListQuery,
  type QuickReplyBody,
  type QuickReplyPatch,
  type SendInboxMessageBody,
  type SendProductCardBody,
  type SetMessageReactionBody,
} from "@hangbong/contracts"

import { ApiClientError } from "@/lib/api/result"

/**
 * In-memory inbox for the static MVP.
 * On during `next dev` only. Preprod and production (main) always use the API,
 * even when `INBOX_MOCK=true`. Set `INBOX_MOCK=false` locally to use the API.
 * Live Telegram frames are not included.
 */

const GLOBAL_KEY = "__hangbongInboxMock"

const STAFF_USER_ID = "00000000-0000-4000-8000-000000000901"
const CONV_SREY = "00000000-0000-4000-8000-000000000101"
const CONV_DARA = "00000000-0000-4000-8000-000000000102"
const CONV_VIREAK = "00000000-0000-4000-8000-000000000103"
const CUST_SREY = "00000000-0000-4000-8000-000000000201"
const CUST_DARA = "00000000-0000-4000-8000-000000000202"
const CUST_VIREAK = "00000000-0000-4000-8000-000000000203"
const CONV_CHENDA = "00000000-0000-4000-8000-000000000104"
const CUST_CHENDA = "00000000-0000-4000-8000-000000000204"
const CONV_MES_OPEN = "00000000-0000-4000-8000-000000000105"
const CUST_SOPHEA = "00000000-0000-4000-8000-000000000205"
const CONV_MES_CLOSED = "00000000-0000-4000-8000-000000000106"
const CUST_BORA = "00000000-0000-4000-8000-000000000206"
const CONN_TG = "00000000-0000-4000-8000-000000000a01"
const CONN_FB = "00000000-0000-4000-8000-000000000a02"
const PROD_LATTE = "44444444-4444-4444-8444-444444444451"
const VAR_LATTE = "44444444-4444-4444-8444-444444444461"
const VAR_LATTE_LRG = "44444444-4444-4444-8444-444444444462"
const PROD_COLD = "44444444-4444-4444-8444-444444444452"
const VAR_COLD = "44444444-4444-4444-8444-444444444463"
const PROD_MATCHA = "44444444-4444-4444-8444-444444444453"
const VAR_MATCHA = "44444444-4444-4444-8444-444444444464"
const PROD_CROISSANT = "44444444-4444-4444-8444-444444444455"
const VAR_CROISSANT = "44444444-4444-4444-8444-444444444468"
const PAY_PENDING = "00000000-0000-4000-8000-000000000501"
const PAY_VERIFIED = "00000000-0000-4000-8000-000000000502"
const PAY_REVIEW = "00000000-0000-4000-8000-000000000503"
const PAY_EXPIRED = "00000000-0000-4000-8000-000000000504"
const PAY_STAFF = "00000000-0000-4000-8000-000000000505"
const DRAFT_DARA = "00000000-0000-4000-8000-000000000601"
const ATTACH_SLIP = "00000000-0000-4000-8000-000000000701"
const ORDER_LATTE = "00000000-0000-4000-8000-000000000801"
const ORDER_OLDER = "00000000-0000-4000-8000-000000000802"
const BOT_USERNAME = "roastco_kh_bot"

function botLink(start: string): string {
  return `https://t.me/${BOT_USERNAME}?start=${start}`
}

const PLACEHOLDER_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
)

type StoredAttachment = InboxAttachment & {
  bytes: Uint8Array
}

type StoreState = {
  connections: ChannelConnectionDto[]
  conversations: InboxConversationItem[]
  messages: InboxMessage[]
  quickReplies: InboxQuickReply[]
  products: InboxProductItem[]
  drafts: OrderDraft[]
  payments: PaymentRequest[]
  attachments: StoredAttachment[]
}

type Memory = {
  byStore: Map<string, StoreState>
  idempotency: Map<string, unknown>
}

type CustomerOrder = {
  id: string
  orderNumber: string
  status: string
  paymentMethod: string
  totalMinor: number
  currency: string
  createdAt: string
}

type CustomerStats = {
  totalOrders: number
  paidOrders: number
  totalSpentMinor: number
}

function memory(): Memory {
  const g = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Memory }
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = { byStore: new Map(), idempotency: new Map() }
  }
  return g[GLOBAL_KEY]
}

export function isInboxMockEnabled(): boolean {
  if (process.env.NODE_ENV !== "development") return false
  const flag = process.env.INBOX_MOCK?.trim().toLowerCase()
  if (flag === "0" || flag === "false" || flag === "no" || flag === "off") {
    return false
  }
  return true
}

export async function beginInboxMock(): Promise<boolean> {
  if (!isInboxMockEnabled()) return false
  const { readSessionToken } = await import("@/lib/auth/dal")
  const { redirect } = await import("next/navigation")
  const token = await readSessionToken()
  if (!token) redirect("/session/end")
  return true
}

export function resetInboxMock(): void {
  const g = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Memory }
  g[GLOBAL_KEY] = { byStore: new Map(), idempotency: new Map() }
}

function fail(status: number, code: string, message: string): never {
  throw new ApiClientError(status, code, message)
}

function at(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString()
}

function storeFor(storeId: string): StoreState {
  const mem = memory()
  const existing = mem.byStore.get(storeId)
  if (existing) return existing
  const created = seed(storeId)
  mem.byStore.set(storeId, created)
  return created
}

function remember<T>(key: string | undefined, work: () => T): T {
  if (!key) return work()
  const mem = memory()
  const hit = mem.idempotency.get(key)
  if (hit !== undefined) return hit as T
  const value = work()
  mem.idempotency.set(key, value)
  return value
}

function scopedKey(
  scope: string,
  idempotencyKey: string | undefined,
  ...parts: string[]
): string | undefined {
  if (!idempotencyKey) return undefined
  return [scope, ...parts, idempotencyKey].join(":")
}

function seededMessageId(conversationId: string, seq: number): string {
  const tag = conversationId.replaceAll("-", "").slice(-3)
  return `00000000-0000-4000-8000-${tag}${String(seq).padStart(9, "0")}`
}

function customer(
  id: string,
  telegramUserId: number | null,
  firstName: string,
  lastName: string | null,
  username: string | null,
  extra?: {
    phone?: string | null
    languageCode?: "en" | "km"
    externalUserId?: string | null
    handle?: string | null
  }
) {
  return {
    id,
    telegramUserId,
    telegramUsername: username,
    externalUserId:
      extra?.externalUserId ??
      (telegramUserId !== null ? String(telegramUserId) : null),
    handle:
      extra?.handle ??
      (username ? `@${username.replace(/^@+/, "")}` : null),
    firstName,
    lastName,
    phone: extra?.phone ?? null,
    avatarUrl: null,
    languageCode: extra?.languageCode ?? "en",
  }
}

function seed(storeId: string): StoreState {
  const minute = 60_000
  const products = [
    inboxProductItemSchema.parse({
      id: PROD_LATTE,
      name: "Iced Khmer latte",
      nameKm: "កាហ្វេទឹកដោះគោទឹកកក",
      description:
        "Double espresso pulled over Kampong Speu palm sugar condensed milk and cold-filtered milk.",
      fulfillmentType: "physical",
      active: true,
      imageUrl: null,
      currency: "USD",
      minPriceMinor: 250,
      maxPriceMinor: 325,
      totalAvailableQty: 27,
      deepLink: botLink("product_latte"),
      variants: [
        {
          id: VAR_LATTE,
          title: "Regular",
          sku: "RC-LAT-REG",
          priceMinor: 250,
          currency: "USD",
          stockQty: 5,
          reservedQty: 0,
          availableQty: 5,
        },
        {
          id: VAR_LATTE_LRG,
          title: "Large",
          sku: "RC-LAT-LRG",
          priceMinor: 325,
          currency: "USD",
          stockQty: 22,
          reservedQty: 0,
          availableQty: 22,
        },
      ],
    }),
    inboxProductItemSchema.parse({
      id: PROD_CROISSANT,
      name: "Butter croissant",
      nameKm: "នំក្រូសង់ប័រ",
      description: "Flaky French-butter pastry baked every morning at 6 AM.",
      fulfillmentType: "physical",
      active: true,
      imageUrl: null,
      currency: "USD",
      minPriceMinor: 225,
      maxPriceMinor: 225,
      totalAvailableQty: 16,
      deepLink: botLink("product_croissant"),
      variants: [
        {
          id: VAR_CROISSANT,
          title: "Single",
          sku: "RC-CRS-01",
          priceMinor: 225,
          currency: "USD",
          stockQty: 16,
          reservedQty: 0,
          availableQty: 16,
        },
      ],
    }),
    inboxProductItemSchema.parse({
      id: PROD_MATCHA,
      name: "Uji oat matcha",
      nameKm: "ម៉ាត់ឆាទឹកដោះគោស្រូវសាលី",
      description: "Ceremonial Uji matcha whisked to order with creamy oat milk.",
      fulfillmentType: "physical",
      active: true,
      imageUrl: null,
      currency: "USD",
      minPriceMinor: 300,
      maxPriceMinor: 300,
      totalAvailableQty: 18,
      deepLink: botLink("product_matcha"),
      variants: [
        {
          id: VAR_MATCHA,
          title: "Regular",
          sku: "RC-MAT-REG",
          priceMinor: 300,
          currency: "USD",
          stockQty: 18,
          reservedQty: 0,
          availableQty: 18,
        },
      ],
    }),
    inboxProductItemSchema.parse({
      id: PROD_COLD,
      name: "Cold brew bottle 500ml",
      nameKm: "កាហ្វេត្រជាក់ដប ៥០០មល",
      description: "18-hour Mondulkiri arabica. Sold out until tomorrow's bottle.",
      fulfillmentType: "physical",
      active: true,
      imageUrl: null,
      currency: "USD",
      minPriceMinor: 400,
      maxPriceMinor: 400,
      totalAvailableQty: 0,
      deepLink: botLink("product_cold_brew"),
      variants: [
        {
          id: VAR_COLD,
          title: "500ml bottle",
          sku: "RC-CB-500",
          priceMinor: 400,
          currency: "USD",
          stockQty: 0,
          reservedQty: 0,
          availableQty: 0,
        },
      ],
    }),
  ] satisfies InboxProductItem[]

  const slip = inboxAttachmentSchema.parse({
    id: ATTACH_SLIP,
    storeId,
    messageId: seededMessageId(CONV_DARA, 3),
    objectKey: `mock/${storeId}/${ATTACH_SLIP}`,
    mimeType: "image/png",
    byteSize: PLACEHOLDER_PNG.byteLength,
    telegramFileId: null,
    createdAt: at(-12 * minute),
  })

  const messages = [
    message(storeId, CONV_SREY, 1, "inbound", "text", "សួស្តី តម្លៃឡាតេខ្មែរទឹកកកប៉ុន្មាន?", at(-50 * minute)),
    message(storeId, CONV_SREY, 2, "outbound", "text", "Regular iced Khmer latte is $2.50. Large is $3.25.", at(-48 * minute)),
    message(storeId, CONV_SREY, 3, "outbound", "product_card", "Iced Khmer latte", at(-47 * minute), {
      metadata: {
        productId: PROD_LATTE,
        name: "Iced Khmer latte",
        priceLabel: "$2.50",
        deepLink: botLink("product_latte"),
        availableQty: 27,
      },
    }),
    message(storeId, CONV_SREY, 4, "inbound", "text", "យក ២ ធម្មតា។ ដឹកជញ្ជូនក្នុងបឹងកេងកងបានទេ?", at(-8 * minute)),
    message(storeId, CONV_DARA, 1, "inbound", "text", "Can I pay the croissant order by KHQR?", at(-90 * minute)),
    message(storeId, CONV_DARA, 2, "outbound", "payment_request", "Butter croissant", at(-80 * minute), {
      metadata: {
        paymentRequestId: PAY_PENDING,
        publicToken: "mockpaydara01",
        title: "Butter croissant",
        amountMinor: 225,
        currency: "USD",
        status: "pending",
        expiresAt: at(20 * minute),
      },
    }),
    message(storeId, CONV_DARA, 3, "inbound", "image", null, at(-12 * minute), {
      attachments: [slip],
    }),
    message(storeId, CONV_DARA, 4, "outbound", "text", "Thanks, I will confirm the slip.", at(-5 * minute), {
      deliveryStatus: "failed",
      deliveryError: "Telegram did not accept the message.",
    }),
    message(storeId, CONV_CHENDA, 1, "inbound", "text", "KHQR ម៉ាត់ឆាបង្ហាញ 12,000៛ តែ ABA ថា 15,000៛។", at(-25 * minute)),
    message(storeId, CONV_CHENDA, 2, "outbound", "payment_request", "Uji oat matcha", at(-20 * minute), {
      metadata: {
        paymentRequestId: PAY_REVIEW,
        publicToken: "mockpaychenda",
        title: "Uji oat matcha",
        amountMinor: 12000,
        currency: "KHR",
        status: "review_required",
        expiresAt: at(15 * minute),
      },
    }),
    message(storeId, CONV_VIREAK, 1, "inbound", "text", "Received the latte. Thank you.", at(-26 * 60 * minute)),
    message(storeId, CONV_VIREAK, 2, "outbound", "receipt", "Receipt for HB-1042", at(-25 * 60 * minute), {
      metadata: {
        orderId: ORDER_LATTE,
        orderNumber: "HB-1042",
        amountMinor: 500,
        currency: "USD",
      },
    }),
    message(storeId, CONV_MES_OPEN, 1, "inbound", "text", "សួស្តី! មាន iced latte ទំហំធំទេ?", at(-35 * minute)),
    message(storeId, CONV_MES_OPEN, 2, "outbound", "text", "Yes, Large Iced Khmer Latte is $3.25.", at(-32 * minute), {
      deliveryStatus: "read",
      providerMessageId: "mid.read.001",
      providerReadAt: at(-30 * minute),
    }),
    message(storeId, CONV_MES_OPEN, 3, "outbound", "text", "Would you like pickup or Phnom Penh delivery?", at(-18 * minute), {
      deliveryStatus: "delivered",
      providerMessageId: "mid.deliv.002",
      providerDeliveredAt: at(-17 * minute),
    }),
    message(storeId, CONV_MES_OPEN, 4, "outbound", "text", "We can send it within 30 minutes.", at(-4 * minute), {
      deliveryStatus: "unknown",
      deliveryError: "Messenger request timed out after dispatch. Message may already have been delivered.",
      normalizedErrorCode: "AMBIGUOUS_OUTCOME",
    }),
    message(storeId, CONV_MES_CLOSED, 1, "inbound", "text", "I want 2 croissants tomorrow morning.", at(-30 * 60 * minute)),
    message(storeId, CONV_MES_CLOSED, 2, "outbound", "text", "Your order is packed and ready.", at(-10 * minute), {
      deliveryStatus: "blocked",
      deliveryError: "Messenger 24-hour messaging window has expired. Wait for customer reply or share a payment link.",
      normalizedErrorCode: "CHANNEL_WINDOW_CLOSED",
    }),
  ]

  const connections: ChannelConnectionDto[] = [
    channelConnectionDtoSchema.parse({
      id: CONN_TG,
      storeId,
      provider: "telegram",
      externalAccountId: "700100200",
      displayName: "Roast & Co. Bot",
      handle: `@${BOT_USERNAME}`,
      status: "active",
      capabilitiesVersion: 1,
      capabilities: getDefaultChannelCapabilities("telegram"),
      metadata: {},
      lastWebhookAt: at(-8 * minute),
      lastSyncAt: at(-8 * minute),
      lastErrorCode: null,
      createdAt: at(-14 * 24 * 60 * minute),
      updatedAt: at(-8 * minute),
    }),
    channelConnectionDtoSchema.parse({
      id: CONN_FB,
      storeId,
      provider: "messenger",
      externalAccountId: "109876543210",
      displayName: "Roast & Co. Phnom Penh",
      handle: "fb.com/roastco.pp",
      status: "active",
      capabilitiesVersion: 1,
      capabilities: getDefaultChannelCapabilities("messenger"),
      metadata: {},
      lastWebhookAt: at(-15 * minute),
      lastSyncAt: at(-15 * minute),
      lastErrorCode: null,
      createdAt: at(-5 * 24 * 60 * minute),
      updatedAt: at(-15 * minute),
    }),
  ]

  const conversations = [
    conversation(
      storeId,
      CONV_SREY,
      CUST_SREY,
      customer(CUST_SREY, 10001, "ស្រីមុំ", "ឈួន", "sreymom", {
        phone: "+85512333444",
        languageCode: "km",
      }),
      "open",
      messages,
      1,
      {
        lastReadSeq: 3,
        automationPausedAt: at(-6 * minute),
        automationPauseExpiresAt: at(39 * minute),
      }
    ),
    conversation(
      storeId,
      CONV_DARA,
      CUST_DARA,
      customer(CUST_DARA, 10002, "Dara", "Sok", "dara_sok", {
        phone: "+85517222018",
        languageCode: "en",
      }),
      "pending",
      messages,
      1,
      { lastReadSeq: 2 }
    ),
    conversation(
      storeId,
      CONV_CHENDA,
      CUST_CHENDA,
      customer(CUST_CHENDA, 10004, "ចេនដា", "លី", "chenda_ly", {
        languageCode: "km",
      }),
      "open",
      messages,
      1,
      { lastReadSeq: 0 }
    ),
    conversation(
      storeId,
      CONV_VIREAK,
      CUST_VIREAK,
      customer(CUST_VIREAK, 10003, "Vireak", "Meas", null, {
        languageCode: "en",
      }),
      "resolved",
      messages,
      0
    ),
    conversation(
      storeId,
      CONV_MES_OPEN,
      CUST_SOPHEA,
      customer(CUST_SOPHEA, null, "Sophea", "Chan", null, {
        phone: "+85512888999",
        languageCode: "km",
        externalUserId: "psid_8841029",
        handle: "Sophea Chan",
      }),
      "open",
      messages,
      1,
      {
        channel: "messenger",
        connectionId: CONN_FB,
        connectionStatus: "active",
        externalThreadId: "psid_8841029",
        lastInboundAt: at(-35 * minute),
        policyWindowExpiresAt: at(23 * 60 * minute),
        messagingWindow: {
          status: "open",
          expiresAt: at(23 * 60 * minute),
          canSend: true,
          blockCode: null,
          blockReason: null,
        },
      }
    ),
    conversation(
      storeId,
      CONV_MES_CLOSED,
      CUST_BORA,
      customer(CUST_BORA, null, "Bora", "Keo", null, {
        languageCode: "en",
        externalUserId: "psid_5509311",
        handle: "Bora Keo",
      }),
      "pending",
      messages,
      0,
      {
        channel: "messenger",
        connectionId: CONN_FB,
        connectionStatus: "active",
        externalThreadId: "psid_5509311",
        lastInboundAt: at(-30 * 60 * minute),
        policyWindowExpiresAt: at(-6 * 60 * minute),
        messagingWindow: {
          status: "closed",
          expiresAt: at(-6 * 60 * minute),
          canSend: false,
          blockCode: "CHANNEL_WINDOW_CLOSED",
          blockReason: "24-hour Messenger reply window expired. Wait for customer reply or share a payment link.",
        },
      }
    ),
  ]

  const quickReplies = [
    inboxQuickReplySchema.parse({
      id: "00000000-0000-4000-8000-0000000000c1",
      storeId,
      shortcut: "hours",
      title: "Opening hours",
      bodyEn: "We are open daily 08:00–20:00 at BKK1, Phnom Penh.",
      bodyKm: "ហាងបើកជារៀងរាល់ថ្ងៃពីម៉ោង ០៨:០០ ដល់ ២០:០០ នៅបឹងកេងកង១ ភ្នំពេញ។",
      createdAt: at(-7 * 24 * 60 * minute),
      updatedAt: at(-7 * 24 * 60 * minute),
    }),
    inboxQuickReplySchema.parse({
      id: "00000000-0000-4000-8000-0000000000c2",
      storeId,
      shortcut: "delivery",
      title: "Delivery",
      bodyEn: "Phnom Penh delivery is $1.50, and free on orders over $15.",
      bodyKm: "ដឹកជញ្ជូនក្នុងរាជធានីភ្នំពេញ ១.៥០ ដុល្លារ និងឥតគិតថ្លៃលើស ១៥ ដុល្លារ។",
      createdAt: at(-6 * 24 * 60 * minute),
      updatedAt: at(-6 * 24 * 60 * minute),
    }),
    inboxQuickReplySchema.parse({
      id: "00000000-0000-4000-8000-0000000000c3",
      storeId,
      shortcut: "pay",
      title: "Payment methods",
      bodyEn: "We accept ABA PayWay KHQR, cash on delivery, and store wallet.",
      bodyKm: "យើងទទួល ABA PayWay KHQR បង់ពេលទទួលទំនិញ និងកាបូបហាង។",
      createdAt: at(-5 * 24 * 60 * minute),
      updatedAt: at(-5 * 24 * 60 * minute),
    }),
  ]

  const payments = [
    payment(storeId, PAY_PENDING, CONV_DARA, CUST_DARA, {
      status: "pending",
      amountMinor: 225,
      title: "Butter croissant",
      publicToken: "mockpaydara01",
      createdAt: at(-80 * minute),
      expiresAt: at(20 * minute),
      slipAttachmentId: ATTACH_SLIP,
    }),
    payment(storeId, PAY_REVIEW, CONV_CHENDA, CUST_CHENDA, {
      status: "review_required",
      amountMinor: 12000,
      currency: "KHR",
      title: "Uji oat matcha",
      publicToken: "mockpaychenda",
      createdAt: at(-20 * minute),
      expiresAt: at(15 * minute),
    }),
    payment(storeId, PAY_VERIFIED, CONV_VIREAK, CUST_VIREAK, {
      status: "verified",
      amountMinor: 500,
      title: "Two iced lattes",
      publicToken: "mockpayvireak",
      orderId: ORDER_LATTE,
      createdAt: at(-26 * 60 * minute),
      expiresAt: at(-25 * 60 * minute),
      verifiedAt: at(-25 * 60 * minute),
      verificationSource: "provider_verified",
      providerTxRef: "BAKONG-1042",
      auditNote: "Bakong confirmed the transfer.",
    }),
    payment(storeId, PAY_STAFF, CONV_VIREAK, CUST_VIREAK, {
      status: "verified",
      amountMinor: 275,
      title: "Palm sugar pound cake",
      publicToken: "mockpaycake01",
      createdAt: at(-20 * 60 * minute),
      expiresAt: at(-19 * 60 * minute),
      verifiedAt: at(-19 * 60 * minute),
      verificationSource: "staff_confirmed",
      auditNote: "Counter staff matched the ABA slip.",
    }),
    payment(storeId, PAY_EXPIRED, CONV_VIREAK, CUST_VIREAK, {
      status: "expired",
      amountMinor: 400,
      title: "Cold brew bottle 500ml",
      publicToken: "mockpayexpired",
      createdAt: at(-50 * 60 * minute),
      expiresAt: at(-47 * 60 * minute),
    }),
  ]

  const drafts = [
    orderDraftSchema.parse({
      id: DRAFT_DARA,
      storeId,
      conversationId: CONV_DARA,
      customerId: CUST_DARA,
      createdByUserId: STAFF_USER_ID,
      status: "draft",
      currency: "USD",
      items: [
        {
          kind: "catalog",
          variantId: VAR_CROISSANT,
          productId: PROD_CROISSANT,
          title: "Butter croissant",
          qty: 1,
          unitPriceMinor: 225,
          lineTotalMinor: 225,
        },
      ],
      subtotalMinor: 225,
      deliveryFeeMinor: 150,
      totalMinor: 375,
      note: null,
      confirmedOrderId: null,
      confirmedAt: null,
      confirmedByUserId: null,
      createdAt: at(-70 * minute),
      updatedAt: at(-70 * minute),
    }),
  ]

  return {
    connections,
    conversations,
    messages,
    quickReplies,
    products,
    drafts,
    payments,
    attachments: [{ ...slip, bytes: PLACEHOLDER_PNG }],
  }
}

function message(
  storeId: string,
  conversationId: string,
  seq: number,
  direction: InboxMessage["direction"],
  type: InboxMessage["type"],
  body: string | null,
  createdAt: string,
  extra?: Partial<InboxMessage>
): InboxMessage {
  return inboxMessageSchema.parse({
    id: seededMessageId(conversationId, seq),
    seq,
    storeId,
    conversationId,
    direction,
    type,
    body,
    metadata: extra?.metadata ?? {},
    senderUserId: direction === "outbound" ? STAFF_USER_ID : null,
    providerMessageId: extra?.providerMessageId ?? null,
    deliveryStatus: extra?.deliveryStatus ?? (direction === "outbound" ? "sent" : "sent"),
    deliveryError: extra?.deliveryError ?? null,
    normalizedErrorCode: extra?.normalizedErrorCode ?? null,
    providerDeliveredAt: extra?.providerDeliveredAt ?? null,
    providerReadAt: extra?.providerReadAt ?? null,
    attachments: extra?.attachments ?? [],
    createdAt,
  })
}

function conversation(
  storeId: string,
  id: string,
  customerId: string,
  person: InboxConversation["customer"],
  status: InboxConversation["status"],
  messages: InboxMessage[],
  unreadCount: number,
  options?: {
    lastReadSeq?: number
    automationPausedAt?: string | null
    automationPauseExpiresAt?: string | null
    channel?: ChannelProvider
    connectionId?: string
    connectionStatus?: ChannelConnectionDto["status"]
    externalThreadId?: string
    lastInboundAt?: string | null
    policyWindowExpiresAt?: string | null
    messagingWindow?: InboxConversation["messagingWindow"]
  }
): InboxConversationItem {
  const own = messages
    .filter((item) => item.conversationId === id)
    .sort((a, b) => a.seq - b.seq)
  const last = own[own.length - 1]
  const pausedAt = options?.automationPausedAt ?? null
  const channel = options?.channel ?? "telegram"
  return inboxConversationItemSchema.parse({
    id,
    storeId,
    customerId,
    channel,
    contactId: customerId,
    connectionId: options?.connectionId ?? CONN_TG,
    externalThreadId:
      options?.externalThreadId ??
      (person.telegramUserId !== null ? String(person.telegramUserId) : person.externalUserId ?? id),
    connectionStatus: options?.connectionStatus ?? "active",
    capabilities: getDefaultChannelCapabilities(channel),
    lastInboundAt: options?.lastInboundAt ?? null,
    policyWindowExpiresAt: options?.policyWindowExpiresAt ?? null,
    messagingWindow: options?.messagingWindow ?? {
      status: "open",
      expiresAt: null,
      canSend: true,
      blockCode: null,
      blockReason: null,
    },
    status,
    automationPausedAt: pausedAt,
    automationPauseExpiresAt: options?.automationPauseExpiresAt ?? null,
    automationPausedBy: pausedAt ? STAFF_USER_ID : null,
    lastMessageSeq: last?.seq ?? 0,
    lastMessagePreview: last ? preview(last) : null,
    lastMessageAt: last?.createdAt ?? null,
    customer: person,
    createdAt: own[0]?.createdAt ?? at(0),
    updatedAt: last?.createdAt ?? at(0),
    unreadCount,
    lastReadSeq: options?.lastReadSeq ?? Math.max(0, (last?.seq ?? 0) - unreadCount),
  })
}

function preview(item: InboxMessage): string {
  const text = item.body?.trim()
  if (text) return text.slice(0, 120)
  if (item.type === "image") return "Photo"
  if (item.type === "product_card") return "Product card"
  if (item.type === "payment_request") return "Payment request"
  if (item.type === "receipt") return "Receipt"
  return "Message"
}

function payment(
  storeId: string,
  id: string,
  conversationId: string | null,
  customerId: string | null,
  input: {
    status: PaymentRequest["status"]
    amountMinor: number
    title: string
    publicToken: string
    createdAt: string
    expiresAt: string
    currency?: PaymentRequest["currency"]
    orderId?: string
    verifiedAt?: string
    verificationSource?: PaymentRequest["verificationSource"]
    slipAttachmentId?: string | null
    providerTxRef?: string | null
    auditNote?: string | null
  }
): PaymentRequest {
  return paymentRequestSchema.parse({
    id,
    storeId,
    conversationId,
    customerId,
    orderId: input.orderId ?? null,
    createdByUserId: STAFF_USER_ID,
    publicToken: input.publicToken,
    status: input.status,
    amountMinor: input.amountMinor,
    currency: input.currency ?? "USD",
    title: input.title,
    note: null,
    khqrTier: "tier1",
    recipientBakongAccountId: "roastco@aclb",
    recipientMerchantName: "Roast & Co. Coffee",
    recipientMerchantCity: "Phnom Penh",
    khqrString: `MOCK-KHQR-${input.publicToken}`,
    khqrMd5: null,
    khqrImageUrl: null,
    verificationSource: input.verificationSource ?? null,
    providerTxRef: input.providerTxRef ?? null,
    providerRaw: null,
    slipAttachmentId: input.slipAttachmentId ?? null,
    verifiedByUserId: input.verifiedAt ? STAFF_USER_ID : null,
    verifiedAt: input.verifiedAt ?? null,
    auditNote: input.auditNote ?? (input.verifiedAt ? "Slip matched the amount." : null),
    receiptMessageId: null,
    expiresAt: input.expiresAt,
    createdAt: input.createdAt,
    updatedAt: input.verifiedAt ?? input.createdAt,
  })
}

function requireConversation(state: StoreState, conversationId: string): InboxConversationItem {
  const found = state.conversations.find((item) => item.id === conversationId)
  if (!found) fail(404, "NOT_FOUND", "Conversation not found.")
  return found
}

function touchConversation(state: StoreState, conversationId: string, message: InboxMessage) {
  const index = state.conversations.findIndex((item) => item.id === conversationId)
  if (index < 0) return
  const current = state.conversations[index]!
  state.conversations[index] = {
    ...current,
    lastMessageSeq: message.seq,
    lastMessagePreview: preview(message),
    lastMessageAt: message.createdAt,
    updatedAt: message.createdAt,
  }
}

function nextSeq(state: StoreState, conversationId: string): number {
  const seqs = state.messages
    .filter((item) => item.conversationId === conversationId)
    .map((item) => item.seq)
  return seqs.length === 0 ? 1 : Math.max(...seqs) + 1
}

function appendMessage(
  state: StoreState,
  conversationId: string,
  input: {
    direction?: InboxMessage["direction"]
    type: InboxMessage["type"]
    body: string | null
    metadata?: Record<string, unknown>
    attachments?: InboxAttachment[]
    deliveryStatus?: InboxMessage["deliveryStatus"]
    deliveryError?: string | null
  }
): InboxMessage {
  const created = inboxMessageSchema.parse({
    id: crypto.randomUUID(),
    seq: nextSeq(state, conversationId),
    storeId: state.conversations.find((item) => item.id === conversationId)?.storeId,
    conversationId,
    direction: input.direction ?? "outbound",
    type: input.type,
    body: input.body,
    metadata: input.metadata ?? {},
    senderUserId: (input.direction ?? "outbound") === "outbound" ? STAFF_USER_ID : null,
    providerMessageId: null,
    deliveryStatus: input.deliveryStatus ?? "sent",
    deliveryError: input.deliveryError ?? null,
    attachments: input.attachments ?? [],
    createdAt: new Date().toISOString(),
  })
  state.messages.push(created)
  touchConversation(state, conversationId, created)
  return created
}

function conversationRecord(item: InboxConversationItem): InboxConversation {
  return inboxConversationSchema.parse(item)
}

function totals(payments: PaymentRequest[]): PaymentRequestCurrencyTotals {
  const blank = () => ({ verifiedMinor: 0, pendingMinor: 0, count: 0 })
  const result: PaymentRequestCurrencyTotals = { USD: blank(), KHR: blank() }
  for (const item of payments) {
    const bucket = result[item.currency]
    bucket.count += 1
    if (item.status === "verified") bucket.verifiedMinor += item.amountMinor
    if (item.status === "pending" || item.status === "review_required") {
      bucket.pendingMinor += item.amountMinor
    }
  }
  return result
}

function pageById<T extends { id: string }>(items: T[], cursor: string | undefined, limit: number) {
  const start = cursor ? items.findIndex((item) => item.id === cursor) + 1 : 0
  const safeStart = start < 0 ? 0 : start
  const slice = items.slice(safeStart, safeStart + limit)
  const hasMore = safeStart + limit < items.length
  return {
    data: slice,
    hasMore,
    nextCursor: hasMore ? (slice[slice.length - 1]?.id ?? null) : null,
  }
}

function customerSnapshot(_state: StoreState, customerId: string): {
  orders: CustomerOrder[]
  stats: CustomerStats
} {
  if (customerId === CUST_VIREAK) {
    const orders: CustomerOrder[] = [
      {
        id: ORDER_LATTE,
        orderNumber: "HB-1042",
        status: "paid",
        paymentMethod: "khqr_direct",
        totalMinor: 500,
        currency: "USD",
        createdAt: at(-26 * 60 * 60_000),
      },
    ]
    return {
      orders,
      stats: { totalOrders: 1, paidOrders: 1, totalSpentMinor: 500 },
    }
  }
  if (customerId === CUST_SREY) {
    const orders: CustomerOrder[] = [
      {
        id: ORDER_OLDER,
        orderNumber: "HB-0988",
        status: "completed",
        paymentMethod: "khqr_direct",
        totalMinor: 750,
        currency: "USD",
        createdAt: at(-10 * 24 * 60 * 60_000),
      },
    ]
    return {
      orders,
      stats: { totalOrders: 1, paidOrders: 1, totalSpentMinor: 750 },
    }
  }
  return {
    orders: [],
    stats: { totalOrders: 0, paidOrders: 0, totalSpentMinor: 0 },
  }
}

export function resolveMockDraftItems(
  state: ReturnType<typeof storeFor>,
  rawItems: ReadonlyArray<
    | { kind: "catalog"; variantId: string; qty: number }
    | { kind: "custom"; title: string; qty: number; unitPriceMinor: number }
  >
) {
  return rawItems.map((item) => {
    if (item.kind === "custom") {
      return {
        kind: "custom" as const,
        title: item.title,
        qty: item.qty,
        unitPriceMinor: item.unitPriceMinor,
        lineTotalMinor: item.qty * item.unitPriceMinor,
      }
    }
    const product = state.products.find((entry) =>
      entry.variants.some((variant) => variant.id === item.variantId)
    )
    const variant = product?.variants.find((entry) => entry.id === item.variantId)
    if (!product || !variant) fail(404, "NOT_FOUND", "Product variant not found.")
    return {
      kind: "catalog" as const,
      variantId: variant.id,
      productId: product.id,
      title: product.name,
      qty: item.qty,
      unitPriceMinor: variant.priceMinor,
      lineTotalMinor: item.qty * variant.priceMinor,
    }
  })
}

export const inboxMock = {
  listChannels(storeId: string) {
    const state = storeFor(storeId)
    const activeCountsByProvider: Record<ChannelProvider, number> = {
      telegram: 0,
      messenger: 0,
      instagram: 0,
      whatsapp: 0,
    }
    for (const conn of state.connections) {
      if (conn.status !== "disconnected") {
        activeCountsByProvider[conn.provider] += 1
      }
    }
    return {
      connections: state.connections,
      supportedProviders: ["telegram", "messenger"] as ChannelProvider[],
      entitlements: {
        plan: "growth" as const,
        maxConnectionsPerProvider: 5,
        activeCountsByProvider,
      },
      flags: {
        telegramAdapterEnabled: true,
        durableInboundEnabled: true,
        messengerEnabled: true,
      },
    }
  },

  disconnectChannel(storeId: string, connectionId: string) {
    const state = storeFor(storeId)
    const index = state.connections.findIndex((item) => item.id === connectionId)
    if (index < 0) fail(404, "NOT_FOUND", "Channel connection not found.")
    const updated = channelConnectionDtoSchema.parse({
      ...state.connections[index]!,
      status: "disconnected",
      updatedAt: new Date().toISOString(),
    })
    state.connections[index] = updated
    return updated
  },

  listConversations(storeId: string, query: ConversationListQuery) {
    const state = storeFor(storeId)
    const search = query.search?.trim().toLowerCase()
    const filtered = state.conversations.filter((item) => {
      if (query.status && item.status !== query.status) return false
      if (query.provider && item.channel !== query.provider) return false
      if (query.connectionId && item.connectionId !== query.connectionId) return false
      if (!search) return true
      const person = item.customer
      const haystack = [
        person.firstName,
        person.lastName,
        person.telegramUsername,
        person.handle,
        person.externalUserId,
        person.phone,
        item.lastMessagePreview,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return haystack.includes(search)
    })
    const sorted = [...filtered].sort((a, b) => {
      const left = Date.parse(b.lastMessageAt ?? b.createdAt)
      const right = Date.parse(a.lastMessageAt ?? a.createdAt)
      return left - right
    })
    const page = pageById(sorted, query.cursor, query.limit)
    return {
      data: page.data,
      meta: {
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        unreadTotal: state.conversations.reduce((sum, item) => sum + item.unreadCount, 0),
      },
    }
  },

  getConversation(storeId: string, conversationId: string) {
    const state = storeFor(storeId)
    const conversation = requireConversation(state, conversationId)
    const snapshot = customerSnapshot(state, conversation.customerId)
    return {
      conversation,
      customerOrders: snapshot.orders,
      customerStats: snapshot.stats,
    }
  },

  listMessages(storeId: string, conversationId: string, query: MessageListQuery) {
    const state = storeFor(storeId)
    requireConversation(state, conversationId)
    const own = state.messages
      .filter((item) => item.conversationId === conversationId)
      .sort((a, b) => a.seq - b.seq)
    const latestSeq = own[own.length - 1]?.seq ?? 0
    let pool = own
    if (query.beforeSeq !== undefined) {
      pool = own.filter((item) => item.seq < query.beforeSeq!)
    } else if (query.afterSeq !== undefined) {
      pool = own.filter((item) => item.seq > query.afterSeq!)
    }
    const data =
      query.beforeSeq !== undefined || query.afterSeq === undefined
        ? pool.slice(Math.max(0, pool.length - query.limit))
        : pool.slice(0, query.limit)
    const oldest = data[0]?.seq
    const hasOlder =
      query.afterSeq === undefined &&
      oldest !== undefined &&
      own.some((item) => item.seq < oldest)
    return {
      data,
      meta: {
        hasMore: hasOlder,
        nextBeforeSeq: hasOlder && oldest !== undefined ? oldest : null,
        latestSeq,
        truncated: false,
      },
    }
  },

  sendMessage(
    storeId: string,
    conversationId: string,
    body: SendInboxMessageBody,
    idempotencyKey?: string
  ) {
    return remember(scopedKey("send", idempotencyKey, storeId, conversationId), () => {
      const state = storeFor(storeId)
      const conversation = requireConversation(state, conversationId)
      const attachments = (body.attachmentIds ?? []).map((id) => {
        const found = state.attachments.find((item) => item.id === id)
        if (!found) fail(404, "NOT_FOUND", "Attachment not found.")
        return found
      })
      const created = appendMessage(state, conversationId, {
        type: body.type,
        body: body.body?.trim() ? body.body.trim() : null,
        metadata: body.clientMessageId
          ? { clientMessageId: body.clientMessageId }
          : undefined,
        attachments,
      })
      for (const attachment of attachments) {
        attachment.messageId = created.id
      }
      const updated = requireConversation(state, conversation.id)
      return { conversation: conversationRecord(updated), message: created }
    })
  },

  retryMessage(
    storeId: string,
    conversationId: string,
    messageId: string,
    options?: { confirmDuplicate?: boolean }
  ) {
    const state = storeFor(storeId)
    requireConversation(state, conversationId)
    const message = state.messages.find(
      (item) => item.id === messageId && item.conversationId === conversationId
    )
    if (!message) fail(404, "NOT_FOUND", "Message not found.")
    if (message.deliveryStatus === "blocked") {
      fail(409, "CHANNEL_WINDOW_CLOSED", message.deliveryError ?? "Sending is blocked by channel policy.")
    }
    if (message.deliveryStatus === "unknown" && !options?.confirmDuplicate) {
      fail(409, "CONFLICT", "Confirm duplicate risk before retrying an unknown-status message.")
    }
    message.deliveryStatus = "sent"
    message.deliveryError = null
    message.normalizedErrorCode = null
    return message
  },

  reactMessage(
    storeId: string,
    conversationId: string,
    messageId: string,
    body: SetMessageReactionBody
  ) {
    const state = storeFor(storeId)
    requireConversation(state, conversationId)
    const index = state.messages.findIndex(
      (item) => item.id === messageId && item.conversationId === conversationId
    )
    if (index < 0) fail(404, "NOT_FOUND", "Message not found.")
    const message = state.messages[index]!
    const emoji = body.emoji?.trim()
    const next: InboxMessage = {
      ...message,
      metadata: mergeMessageReactionsMetadata(
        message.metadata,
        "staff",
        emoji ? [emoji] : []
      ),
    }
    state.messages[index] = next
    return next
  },

  patchConversation(storeId: string, conversationId: string, body: PatchConversationBody) {
    const state = storeFor(storeId)
    const current = requireConversation(state, conversationId)
    const now = new Date().toISOString()
    const paused = body.automationPaused
    const next = inboxConversationItemSchema.parse({
      ...current,
      status: body.status ?? current.status,
      automationPausedAt:
        paused === undefined ? current.automationPausedAt : paused ? now : null,
      automationPauseExpiresAt:
        paused === undefined
          ? current.automationPauseExpiresAt
          : paused
            ? new Date(Date.now() + INBOX_HANDOVER_TTL_MS).toISOString()
            : null,
      automationPausedBy:
        paused === undefined ? current.automationPausedBy : paused ? STAFF_USER_ID : null,
      updatedAt: now,
    })
    const index = state.conversations.findIndex((item) => item.id === conversationId)
    state.conversations[index] = next
    return conversationRecord(next)
  },

  markRead(storeId: string, conversationId: string, body: MarkConversationReadBody) {
    const state = storeFor(storeId)
    const current = requireConversation(state, conversationId)
    const lastReadSeq = body.lastReadSeq ?? current.lastMessageSeq
    const unreadCount = state.messages.filter(
      (item) =>
        item.conversationId === conversationId &&
        item.direction === "inbound" &&
        item.seq > lastReadSeq
    ).length
    const index = state.conversations.findIndex((item) => item.id === conversationId)
    state.conversations[index] = { ...current, lastReadSeq, unreadCount }
    return {
      conversationId,
      lastReadSeq,
      unreadTotal: state.conversations.reduce((sum, item) => sum + item.unreadCount, 0),
    }
  },

  uploadAttachment(
    storeId: string,
    input: { imageBase64: string; contentType: "image/jpeg" | "image/png" | "image/webp" }
  ) {
    const state = storeFor(storeId)
    const bytes = Buffer.from(input.imageBase64, "base64")
    if (bytes.byteLength === 0) {
      fail(400, "VALIDATION_ERROR", "Image data is empty.")
    }
    const id = crypto.randomUUID()
    const attachment = inboxAttachmentSchema.parse({
      id,
      storeId,
      messageId: null,
      objectKey: `mock/${storeId}/${id}`,
      mimeType: input.contentType,
      byteSize: bytes.byteLength,
      telegramFileId: null,
      createdAt: new Date().toISOString(),
    })
    state.attachments.push({ ...attachment, bytes })
    return attachment
  },

  readAttachment(storeId: string, attachmentId: string) {
    const state = storeFor(storeId)
    const found = state.attachments.find((item) => item.id === attachmentId)
    if (!found) return null
    return { mimeType: found.mimeType, bytes: found.bytes }
  },

  listQuickReplies(storeId: string) {
    return storeFor(storeId).quickReplies
  },

  createQuickReply(storeId: string, body: QuickReplyBody) {
    const state = storeFor(storeId)
    if (state.quickReplies.some((item) => item.shortcut === body.shortcut)) {
      fail(409, "CONFLICT", "That shortcut is already used.")
    }
    const now = new Date().toISOString()
    const created = inboxQuickReplySchema.parse({
      id: crypto.randomUUID(),
      storeId,
      shortcut: body.shortcut,
      title: body.title,
      bodyEn: body.bodyEn,
      bodyKm: body.bodyKm,
      createdAt: now,
      updatedAt: now,
    })
    state.quickReplies.push(created)
    return created
  },

  updateQuickReply(storeId: string, quickReplyId: string, body: QuickReplyPatch) {
    const state = storeFor(storeId)
    const index = state.quickReplies.findIndex((item) => item.id === quickReplyId)
    if (index < 0) fail(404, "NOT_FOUND", "Quick reply not found.")
    const current = state.quickReplies[index]!
    if (
      body.shortcut &&
      state.quickReplies.some((item) => item.shortcut === body.shortcut && item.id !== quickReplyId)
    ) {
      fail(409, "CONFLICT", "That shortcut is already used.")
    }
    const next = inboxQuickReplySchema.parse({
      ...current,
      ...body,
      updatedAt: new Date().toISOString(),
    })
    state.quickReplies[index] = next
    return next
  },

  deleteQuickReply(storeId: string, quickReplyId: string) {
    const state = storeFor(storeId)
    const index = state.quickReplies.findIndex((item) => item.id === quickReplyId)
    if (index < 0) fail(404, "NOT_FOUND", "Quick reply not found.")
    state.quickReplies.splice(index, 1)
    return { deleted: true, id: quickReplyId }
  },

  getEntryKit(storeId: string) {
    const state = storeFor(storeId)
    return {
      storeId,
      botUsername: BOT_USERNAME,
      deepLink: botLink("store"),
      qrPayload: botLink("store"),
      botConnected: true,
      productLinks: state.products.map((product) => ({
        id: product.id,
        name: product.name,
        nameKm: product.nameKm,
        deepLink: product.deepLink,
      })),
    }
  },

  searchProducts(storeId: string, search: string | undefined, limit: number) {
    const state = storeFor(storeId)
    const needle = search?.trim().toLowerCase()
    const matched = state.products.filter((product) => {
      if (!needle) return true
      return [product.name, product.nameKm, product.description, ...product.variants.map((variant) => variant.sku)]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    })
    return matched.slice(0, limit).map((product) => inboxProductItemSchema.parse(product))
  },

  sendProductCard(
    storeId: string,
    conversationId: string,
    body: SendProductCardBody,
    idempotencyKey?: string
  ) {
    return remember(scopedKey("card", idempotencyKey, storeId, conversationId), () => {
      const state = storeFor(storeId)
      requireConversation(state, conversationId)
      const product = state.products.find((item) => item.id === body.productId)
      if (!product) fail(404, "NOT_FOUND", "Product not found.")
      const name = body.locale === "km" && product.nameKm ? product.nameKm : product.name
      const dollars = (product.minPriceMinor / 100).toFixed(2)
      const created = appendMessage(state, conversationId, {
        type: "product_card",
        body: name,
        metadata: {
          productId: product.id,
          name,
          priceLabel: `$${dollars}`,
          deepLink: product.deepLink,
          imageUrl: product.imageUrl,
          availableQty: product.totalAvailableQty,
        },
      })
      return {
        conversation: conversationRecord(requireConversation(state, conversationId)),
        message: created,
      }
    })
  },

  listDrafts(storeId: string, conversationId: string) {
    const state = storeFor(storeId)
    requireConversation(state, conversationId)
    return state.drafts.filter((item) => item.conversationId === conversationId)
  },

  createDraft(
    storeId: string,
    conversationId: string,
    body: CreateOrderDraftBody,
    idempotencyKey?: string
  ) {
    return remember(scopedKey("draft", idempotencyKey, storeId, conversationId), () => {
      const state = storeFor(storeId)
      const conversation = requireConversation(state, conversationId)
      const items = resolveMockDraftItems(state, body.items)
      const subtotalMinor = items.reduce((sum, item) => sum + item.lineTotalMinor, 0)
      const now = new Date().toISOString()
      const draft = orderDraftSchema.parse({
        id: crypto.randomUUID(),
        storeId,
        conversationId,
        customerId: conversation.customerId,
        createdByUserId: STAFF_USER_ID,
        status: "draft",
        currency: body.currency ?? "USD",
        items,
        subtotalMinor,
        deliveryFeeMinor: body.deliveryFeeMinor,
        courierPayableFeeMinor: 0,
        fulfillmentMode: body.fulfillmentMode ?? "delivery",
        deliveryProviderId: body.deliveryProviderId ?? null,
        deliveryRateId: body.deliveryRateId ?? null,
        deliveryZoneId: body.deliveryZoneId ?? null,
        deliveryRateVersion: null,
        deliveryQuoteVersion: null,
        deliveryFeeCollectionMode: "included_in_order",
        deliveryFeeSource: body.freeShipping
          ? "manual_override"
          : body.deliveryRateId
            ? "rate"
            : body.deliveryZoneId
              ? "zone"
              : "store_fallback",
        freeShippingOverride: Boolean(body.freeShipping),
        manualDeliveryFeeMinor: body.manualDeliveryFeeMinor ?? null,
        totalMinor: subtotalMinor + body.deliveryFeeMinor,
        note: body.note ?? null,
        confirmedOrderId: null,
        confirmedAt: null,
        confirmedByUserId: null,
        createdAt: now,
        updatedAt: now,
      })
      state.drafts.push(draft)
      return draft
    })
  },

  updateDraft(
    storeId: string,
    draftId: string,
    body: {
      items: CreateOrderDraftBody["items"]
      currency?: "USD" | "KHR"
      fulfillmentMode?: "delivery" | "pickup"
      deliveryProviderId?: string | null
      deliveryRateId?: string | null
      deliveryZoneId?: string | null
      freeShipping?: boolean
      manualDeliveryFeeMinor?: number | null
      deliveryFeeMinor: number
      note?: string
    }
  ) {
    const state = storeFor(storeId)
    const draft = state.drafts.find((item) => item.id === draftId)
    if (!draft) fail(404, "NOT_FOUND", "Order draft not found.")
    if (draft.status !== "draft") {
      fail(409, "CONFLICT", "This draft can no longer be edited.")
    }
    const items = resolveMockDraftItems(state, body.items)
    const subtotalMinor = items.reduce((sum, item) => sum + item.lineTotalMinor, 0)
    const updated = orderDraftSchema.parse({
      ...draft,
      currency: body.currency ?? draft.currency,
      items,
      subtotalMinor,
      deliveryFeeMinor: body.deliveryFeeMinor,
      fulfillmentMode: body.fulfillmentMode ?? draft.fulfillmentMode,
      deliveryProviderId:
        body.deliveryProviderId !== undefined
          ? body.deliveryProviderId
          : draft.deliveryProviderId,
      deliveryRateId:
        body.deliveryRateId !== undefined
          ? body.deliveryRateId
          : draft.deliveryRateId,
      deliveryZoneId:
        body.deliveryZoneId !== undefined
          ? body.deliveryZoneId
          : draft.deliveryZoneId,
      freeShippingOverride:
        body.freeShipping !== undefined
          ? body.freeShipping
          : draft.freeShippingOverride,
      manualDeliveryFeeMinor:
        body.manualDeliveryFeeMinor !== undefined
          ? body.manualDeliveryFeeMinor
          : draft.manualDeliveryFeeMinor,
      totalMinor: subtotalMinor + body.deliveryFeeMinor,
      note: body.note ?? null,
      updatedAt: new Date().toISOString(),
    })
    const idx = state.drafts.findIndex((item) => item.id === draftId)
    if (idx >= 0) state.drafts[idx] = updated
    return updated
  },

  confirmDraft(storeId: string, draftId: string) {
    const state = storeFor(storeId)
    const draft = state.drafts.find((item) => item.id === draftId)
    if (!draft) fail(404, "NOT_FOUND", "Order draft not found.")
    if (draft.status === "cancelled" || draft.status === "expired") {
      fail(409, "CONFLICT", "This draft can no longer be confirmed.")
    }
    if (draft.status === "confirmed" && draft.confirmedOrderId) {
      return { draft, orderId: draft.confirmedOrderId, alreadyConfirmed: true }
    }
    const now = new Date().toISOString()
    draft.status = "confirmed"
    draft.confirmedOrderId = crypto.randomUUID()
    draft.confirmedAt = now
    draft.confirmedByUserId = STAFF_USER_ID
    draft.updatedAt = now
    return { draft, orderId: draft.confirmedOrderId, alreadyConfirmed: false }
  },

  cancelDraft(storeId: string, draftId: string) {
    const state = storeFor(storeId)
    const draft = state.drafts.find((item) => item.id === draftId)
    if (!draft) fail(404, "NOT_FOUND", "Order draft not found.")
    if (draft.status === "confirmed") {
      fail(409, "CONFLICT", "A confirmed draft cannot be cancelled.")
    }
    draft.status = "cancelled"
    draft.updatedAt = new Date().toISOString()
    return draft
  },

  listPayments(storeId: string, query: PaymentRequestListQuery) {
    const state = storeFor(storeId)
    const filtered = state.payments.filter((item) => {
      if (query.status && item.status !== query.status) return false
      if (query.conversationId && item.conversationId !== query.conversationId) return false
      if (query.currency && item.currency !== query.currency) return false
      return true
    })
    const sorted = [...filtered].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    )
    const page = pageById(sorted, query.cursor, query.limit)
    return {
      data: page.data,
      meta: {
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        totalsByCurrency: totals(state.payments),
      },
    }
  },

  createPayment(
    storeId: string,
    body: CreatePaymentRequestBody,
    idempotencyKey?: string
  ) {
    return remember(scopedKey("pay", idempotencyKey, storeId), () => {
      const state = storeFor(storeId)
      let amountMinor = body.amountMinor
      let conversationId = body.conversationId ?? null
      if (body.orderId) {
        const draft = state.drafts.find((item) => item.confirmedOrderId === body.orderId)
        if (!draft) fail(404, "NOT_FOUND", "Order not found.")
        amountMinor = amountMinor ?? draft.totalMinor
        conversationId = conversationId ?? draft.conversationId
      }
      if (amountMinor === undefined) {
        fail(400, "VALIDATION_ERROR", "amountMinor is required when orderId is not provided.")
      }
      const conversation = conversationId
        ? requireConversation(state, conversationId)
        : null
      const now = new Date()
      const expiresAt = new Date(now.getTime() + body.expiresInMinutes * 60_000).toISOString()
      const created = payment(
        storeId,
        crypto.randomUUID(),
        conversationId,
        conversation?.customerId ?? null,
        {
          status: "pending",
          amountMinor,
          currency: body.currency ?? "USD",
          title: body.title,
          publicToken: crypto.randomUUID().replaceAll("-", "").slice(0, 16),
          createdAt: now.toISOString(),
          expiresAt,
          orderId: body.orderId,
          slipAttachmentId: null,
        }
      )
      if (body.note) created.note = body.note
      state.payments.unshift(created)
      let message: InboxMessage | null = null
      const canSendChat =
        conversation !== null && (conversation.messagingWindow?.canSend ?? true)
      if (conversation && canSendChat) {
        message = appendMessage(state, conversation.id, {
          type: "payment_request",
          body: body.title,
          metadata: {
            paymentRequestId: created.id,
            publicToken: created.publicToken,
            title: created.title,
            amountMinor: created.amountMinor,
            currency: created.currency,
            status: created.status,
            expiresAt: created.expiresAt,
            khqrString: created.khqrString,
          },
        })
      }
      return {
        paymentRequest: created,
        message,
        conversation: conversation ? conversationRecord(requireConversation(state, conversation.id)) : null,
      }
    })
  },

  confirmPayment(
    storeId: string,
    paymentRequestId: string,
    auditNote: string,
    slipAttachmentId?: string
  ) {
    const state = storeFor(storeId)
    const current = state.payments.find((item) => item.id === paymentRequestId)
    if (!current) fail(404, "NOT_FOUND", "Payment request not found.")
    if (current.status === "verified") {
      return { applied: false, alreadyVerified: true, paymentRequest: current }
    }
    const now = new Date().toISOString()
    current.status = "verified"
    current.verificationSource = "staff_confirmed"
    current.verifiedAt = now
    current.verifiedByUserId = STAFF_USER_ID
    current.auditNote = auditNote
    if (slipAttachmentId) current.slipAttachmentId = slipAttachmentId
    current.updatedAt = now
    return { applied: true, alreadyVerified: false, paymentRequest: current }
  },

  checkPayment(storeId: string, paymentRequestId: string) {
    const state = storeFor(storeId)
    const current = state.payments.find((item) => item.id === paymentRequestId)
    if (!current) fail(404, "NOT_FOUND", "Payment request not found.")
    return {
      paymentRequest: current,
      status: current.status,
      applied: current.status === "verified",
    }
  },

  draftAiReply(storeId: string, conversationId: string) {
    const state = storeFor(storeId)
    const conv = requireConversation(state, conversationId)
    const thread = state.messages
      .filter((item) => item.conversationId === conversationId)
      .sort((a, b) => a.seq - b.seq)
    const recentWindow = thread.slice(-8)
    const lastInbound = [...thread]
      .reverse()
      .find((item) => item.direction === "inbound" && item.body?.trim())
    const text = lastInbound?.body?.trim() ?? ""
    const lower = text.toLowerCase()
    const contextText = recentWindow
      .map((item) => item.body?.trim() ?? "")
      .filter(Boolean)
      .join(" ")
    const contextLower = contextText.toLowerCase()
    const isKm =
      /[\u1780-\u17FF]/.test(text) || conv.customer.languageCode === "km"

    const matchedProducts = state.products.filter((product) => {
      if (contextLower.includes("latte") || contextText.includes("ឡាតេ")) {
        return product.id === PROD_LATTE
      }
      if (contextLower.includes("croissant") || contextText.includes("ក្រូសង់")) {
        return product.id === PROD_CROISSANT
      }
      if (contextLower.includes("matcha") || contextText.includes("ម៉ាត់ឆា")) {
        return product.id === PROD_MATCHA
      }
      if (contextLower.includes("cold brew") || contextText.includes("ត្រជាក់")) {
        return product.id === PROD_COLD
      }
      return false
    })

    const matchedIds = matchedProducts.map((item) => item.id).slice(0, 5)
    const needsHuman =
      lower.includes("aba") ||
      lower.includes("khqr") ||
      lower.includes("refund") ||
      lower.includes("បង្ហាញ") ||
      matchedProducts.some((item) => item.totalAvailableQty <= 0)

    let draftText: string
    if (needsHuman && (lower.includes("aba") || lower.includes("khqr"))) {
      draftText = isKm
        ? "សូមអភ័យទោសចំពោះភាពមិនស្រួលនេះ! បុគ្គលិករបស់យើងកំពុងពិនិត្យវិក្កយបត្រ KHQR របស់អ្នកភ្លាមៗ ហើយនឹងបញ្ជាក់ជូនវិញក្នុងពេលឆាប់ៗ។"
        : "Thanks for flagging this. Our team is checking your KHQR payment details right now and will confirm with you shortly."
    } else if (matchedProducts.length > 0) {
      const top = matchedProducts[0]!
      const price = `$${(top.minPriceMinor / 100).toFixed(2)}`
      const inStock = top.totalAvailableQty > 0
      draftText = isKm
        ? inStock
          ? `សួស្តី! ${top.nameKm || top.name} មានស្តុក (${top.totalAvailableQty}) តម្លៃ ${price}។ តើអ្នកចង់កុម្ម៉ង់ប៉ុន្មានដែរ?`
          : `សូមអភ័យទោស! ${top.nameKm || top.name} អស់ស្តុកបណ្តោះអាសន្នហើយ។ តើអ្នកចង់ពិនិត្យមុខទំនិញផ្សេងទៀតទេ?`
        : inStock
          ? `Hi! ${top.name} is available (${top.totalAvailableQty} in stock) starting at ${price}. Would you like me to prepare an order for you?`
          : `Sorry, ${top.name} is currently out of stock. Would you like to check another item from our menu?`
    } else {
      draftText = isKm
        ? "សួស្តី! សូមអរគុណសម្រាប់សាររបស់អ្នក។ តើហាងអាចជួយណែនាំភេសជ្ជៈ ឬការដឹកជញ្ជូនអ្វីជូនអ្នកបានដែរ?"
        : "Hi! Thanks for reaching out. How can we help with your order today?"
    }

    return draftAiReplyResponseSchema.parse({
      draftText,
      needsHuman,
      matchedProductIds: matchedIds,
    })
  },
}
