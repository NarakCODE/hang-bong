import assert from "node:assert/strict"
import test from "node:test"
import {
  getDefaultChannelCapabilities,
  type InboxConversationItem,
  type InboxMessage,
  type PaymentRequest,
} from "@hangbong/contracts"

import type { StoreChannelsOverview } from "@/lib/api/channels"
import { createOptimisticOutboundMessage } from "@/lib/inbox-state"
import { makeServerQueryClient } from "@/lib/query/client"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope, createOpaqueTokenKey } from "@/lib/query/scope"
import {
  applyInboxConversationsBackfill,
  applyInboxFrameToQueryCache,
  applyInboxMessagesBackfill,
  applyOptimisticInboxMessage,
  rollbackOptimisticInboxMessage,
  syncConversationMessageInCache,
} from "@/lib/realtime/query-cache-sync"

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const OTHER_STORE_ID = "22222222-2222-4222-8222-222222222222"
const CONV_ID = "33333333-3333-4333-8333-333333333333"
const CUST_ID = "55555555-5555-4555-8555-555555555555"

function makePaymentRequest(overrides: Partial<PaymentRequest> = {}): PaymentRequest {
  return {
    id: "77777777-7777-4777-8777-777777777771",
    storeId: STORE_ID,
    conversationId: CONV_ID,
    customerId: CUST_ID,
    orderId: null,
    createdByUserId: null,
    publicToken: "pay_tok_123456789",
    status: "pending",
    amountMinor: 450,
    currency: "USD",
    title: "Iced Latte",
    note: null,
    khqrTier: "tier2",
    recipientBakongAccountId: "merchant@aba",
    recipientMerchantName: "HangBong Shop",
    recipientMerchantCity: "Phnom Penh",
    khqrString: "000201010212",
    khqrMd5: "md5-1",
    khqrImageUrl: null,
    verificationSource: null,
    providerTxRef: null,
    providerRaw: null,
    slipAttachmentId: null,
    verifiedByUserId: null,
    verifiedAt: null,
    auditNote: null,
    receiptMessageId: null,
    expiresAt: "2026-12-05T06:00:00.000Z",
    createdAt: "2026-12-05T05:00:00.000Z",
    updatedAt: "2026-12-05T05:00:00.000Z",
    ...overrides,
  }
}

function makeMsg(convId: string, overrides: Partial<InboxMessage> = {}): InboxMessage {
  return {
    id: "66666666-6666-4666-8666-666666666661",
    seq: 1,
    storeId: STORE_ID,
    conversationId: convId,
    direction: "inbound",
    type: "text",
    body: "Hi",
    metadata: {},
    senderUserId: null,
    providerMessageId: null,
    deliveryStatus: "delivered",
    deliveryError: null,
    attachments: [],
    createdAt: "2026-12-05T05:00:00.000Z",
    ...overrides,
  }
}

function makeConv(overrides: Partial<InboxConversationItem> = {}): InboxConversationItem {
  return {
    id: CONV_ID,
    storeId: STORE_ID,
    customerId: CUST_ID,
    channel: "telegram",
    connectionId: "44444444-4444-4444-8444-444444444441",
    contactId: "55555555-5555-4555-8555-555555555552",
    externalThreadId: "tg-1001",
    status: "open",
    automationPausedAt: null,
    automationPausedBy: null,
    lastMessageSeq: 1,
    lastMessagePreview: "Hi",
    lastMessageAt: "2026-12-05T05:00:00.000Z",
    customer: {
      id: CUST_ID,
      telegramUserId: 1001,
      telegramUsername: "sokha",
      firstName: "Sokha",
      lastName: "Chan",
      phone: null,
      avatarUrl: null,
      languageCode: "en",
    },
    createdAt: "2026-12-05T05:00:00.000Z",
    updatedAt: "2026-12-05T05:00:00.000Z",
    unreadCount: 0,
    ...overrides,
  }
}

function makeChannels(): StoreChannelsOverview {
  return {
    connections: [
      {
        id: "44444444-4444-4444-8444-444444444441",
        storeId: STORE_ID,
        provider: "telegram",
        externalAccountId: "bot-1",
        displayName: "HangBong Bot",
        handle: "@hangbong_bot",
        status: "active",
        capabilitiesVersion: 1,
        capabilities: getDefaultChannelCapabilities("telegram"),
        metadata: {},
        lastWebhookAt: null,
        lastSyncAt: null,
        lastErrorCode: null,
        createdAt: "2026-12-05T05:00:00.000Z",
        updatedAt: "2026-12-05T05:00:00.000Z",
      },
    ],
    supportedProviders: ["telegram", "messenger"],
    entitlements: {
      plan: "pro",
      maxConnectionsPerProvider: 5,
    },
    flags: {
      telegramAdapterEnabled: true,
      durableInboundEnabled: true,
      messengerEnabled: true,
      instagramEnabled: false,
    },
  }
}

test("optimistic rollback removes only the failed message without erasing concurrent SSE messages", () => {
  const targetConv = makeConv()
  const seedConvs = [targetConv]
  const qc = makeServerQueryClient()
  const scope = createMerchantScope({ principalId: "u1", storeId: STORE_ID })
  const convKey = queryKeys.conversations(scope, { limit: 30 })
  const msgKey = queryKeys.messages(scope, targetConv.id, { limit: 50 })

  qc.setQueryData(convKey, {
    pages: [
      {
        data: seedConvs,
        meta: { hasMore: false, nextCursor: null, unreadTotal: 0 },
      },
    ],
    pageParams: [undefined],
  })
  qc.setQueryData(msgKey, {
    pages: [
      {
        data: [makeMsg(targetConv.id, { seq: 1 })],
        meta: {
          hasMore: false,
          nextBeforeSeq: null,
          latestSeq: 1,
          truncated: false,
        },
      },
    ],
    pageParams: [undefined],
  })

  const clientMessageId = "client-msg-1"
  const optimistic = createOptimisticOutboundMessage({
    storeId: STORE_ID,
    conversationId: targetConv.id,
    clientMessageId,
    type: "text",
    body: "Sending...",
  })

  applyOptimisticInboxMessage({
    queryClient: qc,
    scope,
    conversationId: targetConv.id,
    message: optimistic,
  })

  const liveInbound = makeMsg(targetConv.id, {
    id: "66666666-6666-4666-8666-666666666662",
    seq: 2,
    body: "Are you open?",
  })
  applyInboxFrameToQueryCache({
    queryClient: qc,
    scope,
    activeConversationId: targetConv.id,
    frame: {
      type: "inbox.message.created",
      storeId: STORE_ID,
      conversationId: targetConv.id,
      message: liveInbound,
    },
  })

  rollbackOptimisticInboxMessage({
    queryClient: qc,
    scope,
    conversationId: targetConv.id,
    clientMessageId,
  })

  const thread = qc.getQueryData<{ pages: Array<{ data: InboxMessage[] }> }>(msgKey)
  const ids = thread?.pages[0]?.data.map((m) => m.id) ?? []
  assert.deepEqual(ids, [
    "66666666-6666-4666-8666-666666666661",
    "66666666-6666-4666-8666-666666666662",
  ])

  const canonicalOutbound = makeMsg(targetConv.id, {
    id: "66666666-6666-4666-8666-666666666663",
    seq: 3,
    direction: "outbound",
    body: "Yes, open!",
    metadata: { clientMessageId: "client-msg-2" },
    deliveryStatus: "sent",
  })
  syncConversationMessageInCache({
    queryClient: qc,
    scope,
    message: canonicalOutbound,
    conversation: null,
  })
  applyInboxFrameToQueryCache({
    queryClient: qc,
    scope,
    activeConversationId: targetConv.id,
    frame: {
      type: "inbox.message.status_changed",
      storeId: STORE_ID,
      conversationId: targetConv.id,
      messageId: canonicalOutbound.id,
      deliveryStatus: "delivered",
      providerMessageId: "tg-42",
      deliveryError: null,
    },
  })

  const afterStatus = qc.getQueryData<{ pages: Array<{ data: InboxMessage[] }> }>(msgKey)
  const updated = afterStatus?.pages[0]?.data.find((m) => m.id === canonicalOutbound.id)
  assert.equal(updated?.deliveryStatus, "delivered")
  assert.equal(updated?.providerMessageId, "tg-42")

  qc.clear()
})

test("SSE bridge isolates stores, patches payments/channels, handles backfill, and clears on access revocation", () => {
  const targetConv = makeConv()
  const seedConvs = [targetConv]
  const channels = makeChannels()

  const qc = makeServerQueryClient()
  const scope = createMerchantScope({ principalId: "u1", storeId: STORE_ID })
  const payKey = queryKeys.paymentRequests(scope, { limit: 50 })
  const chanKey = queryKeys.channels(scope)
  const convKey = queryKeys.conversations(scope, { limit: 30 })
  const msgKey = queryKeys.messages(scope, targetConv.id, { limit: 50 })

  qc.setQueryData(convKey, {
    pages: [
      {
        data: seedConvs,
        meta: { hasMore: false, nextCursor: null, unreadTotal: 0 },
      },
    ],
    pageParams: [undefined],
  })
  qc.setQueryData(msgKey, {
    pages: [
      {
        data: [makeMsg(targetConv.id, { seq: 1 })],
        meta: {
          hasMore: true,
          nextBeforeSeq: 1,
          latestSeq: 1,
          truncated: false,
        },
      },
    ],
    pageParams: [undefined],
  })
  qc.setQueryData(payKey, {
    pages: [
      {
        data: [makePaymentRequest({ conversationId: targetConv.id })],
        meta: {
          hasMore: false,
          nextCursor: null,
          totalsByCurrency: {
            USD: { verifiedMinor: 0, pendingMinor: 450, count: 1 },
            KHR: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
          },
        },
      },
    ],
    pageParams: [undefined],
  })
  qc.setQueryData(chanKey, channels)

  const crossStore = applyInboxFrameToQueryCache({
    queryClient: qc,
    scope,
    activeConversationId: targetConv.id,
    frame: {
      type: "payment.verified",
      storeId: OTHER_STORE_ID,
      conversationId: null,
      paymentRequest: makePaymentRequest({
        storeId: OTHER_STORE_ID,
        status: "verified",
      }),
    },
  })
  assert.equal(crossStore.paymentVerified, undefined)

  const verifiedFrame = applyInboxFrameToQueryCache({
    queryClient: qc,
    scope,
    activeConversationId: targetConv.id,
    frame: {
      type: "payment.verified",
      storeId: STORE_ID,
      conversationId: targetConv.id,
      paymentRequest: makePaymentRequest({
        conversationId: targetConv.id,
        status: "verified",
        verificationSource: "provider_verified",
      }),
    },
  })
  assert.equal(verifiedFrame.paymentVerified?.status, "verified")
  const payData = qc.getQueryData<{
    pages: Array<{
      data: PaymentRequest[]
      meta: { totalsByCurrency: { USD: { verifiedMinor: number; pendingMinor: number } } }
    }>
  }>(payKey)
  assert.equal(payData?.pages[0]?.meta.totalsByCurrency.USD.verifiedMinor, 450)
  assert.equal(payData?.pages[0]?.meta.totalsByCurrency.USD.pendingMinor, 0)

  const conn = channels.connections[0]!
  applyInboxFrameToQueryCache({
    queryClient: qc,
    scope,
    activeConversationId: targetConv.id,
    frame: {
      type: "channel.connection.updated",
      storeId: STORE_ID,
      connection: { ...conn, status: "reauth_required" },
    },
  })
  const updatedChannels = qc.getQueryData<typeof channels>(chanKey)
  assert.equal(
    updatedChannels?.connections.find((c) => c.id === conn.id)?.status,
    "reauth_required"
  )

  applyInboxMessagesBackfill({
    queryClient: qc,
    scope,
    conversationId: targetConv.id,
    messages: [
      makeMsg(targetConv.id, {
        id: "66666666-6666-4666-8666-666666666699",
        seq: 10,
      }),
    ],
    meta: { hasMore: true, nextBeforeSeq: 10, latestSeq: 10, truncated: true },
  })
  const backfilledMsgs = qc.getQueryData<{ pages: Array<{ data: InboxMessage[] }> }>(msgKey)
  assert.equal(backfilledMsgs?.pages.length, 1)
  assert.equal(backfilledMsgs?.pages[0]?.data[0]?.seq, 10)

  applyInboxConversationsBackfill({
    queryClient: qc,
    scope,
    items: [{ ...targetConv, unreadCount: 2 }],
    meta: { hasMore: false, nextCursor: null, unreadTotal: 2 },
  })
  const convData = qc.getQueryData<{
    pages: Array<{ data: InboxConversationItem[]; meta: { unreadTotal: number } }>
  }>(convKey)
  assert.equal(convData?.pages[0]?.meta.unreadTotal, 2)

  applyInboxFrameToQueryCache({
    queryClient: qc,
    scope,
    activeConversationId: targetConv.id,
    frame: {
      type: "inbox.access_revoked",
      storeId: STORE_ID,
      reason: "role_removed",
    },
  })
  assert.equal(qc.getQueryData(convKey), undefined)
  assert.equal(qc.getQueryData(msgKey), undefined)
  assert.ok(qc.getQueryData(chanKey))

  const pageKey = queryKeys.messengerPages(
    scope,
    createOpaqueTokenKey("fb_sel_secret_token")
  )
  assert.ok(!JSON.stringify(pageKey).includes("fb_sel_secret_token"))

  qc.clear()
})
