import assert from "node:assert/strict"
import test from "node:test"

import type {
  ChannelConnectionDto,
  InboxConversationItem,
} from "@hangbong/contracts"
import { formatCustomerName } from "@/components/inbox/inbox-utils"
import { inboxMock, resetInboxMock } from "@/lib/api/inbox-mock"
import { ApiClientError } from "@/lib/api/result"
import {
  applyChannelConnectionUpdated,
  canRetryDeliveryStatus,
  filterConversationsByChannel,
  formatChannelProviderLabel,
  formatCustomerChannelIdentity,
  hasActiveChannelConnection,
  isConversationComposerBlocked,
  shouldRedirectDashboardToInbox,
} from "@/lib/inbox-state"

const STORE_ID = "11111111-1111-4111-8111-111111111111"

test("delivery status retry rules guard unknown and blocked states", () => {
  assert.equal(canRetryDeliveryStatus("pending"), "none")
  assert.equal(canRetryDeliveryStatus("sending"), "none")
  assert.equal(canRetryDeliveryStatus("sent"), "none")
  assert.equal(canRetryDeliveryStatus("delivered"), "none")
  assert.equal(canRetryDeliveryStatus("read"), "none")
  assert.equal(canRetryDeliveryStatus("blocked"), "none")
  assert.equal(canRetryDeliveryStatus("failed"), "direct")
  assert.equal(canRetryDeliveryStatus("unknown"), "confirm_duplicate")
})

test("composer block state distinguishes 24h window closure from reauth/disconnect", () => {
  assert.equal(isConversationComposerBlocked(null).blocked, false)

  const windowClosed = isConversationComposerBlocked({
    channel: "messenger",
    connectionStatus: "active",
    messagingWindow: {
      status: "closed",
      expiresAt: "2026-12-01T00:00:00.000Z",
      canSend: false,
      blockCode: "CHANNEL_WINDOW_CLOSED",
      blockReason: "24h window expired",
    },
  })
  assert.equal(windowClosed.blocked, true)
  assert.equal(windowClosed.tone, "amber")
  assert.equal(windowClosed.canReconnect, false)

  const reauthRequired = isConversationComposerBlocked({
    channel: "messenger",
    connectionStatus: "reauth_required",
    messagingWindow: {
      status: "open",
      expiresAt: null,
      canSend: true,
      blockCode: null,
      blockReason: null,
    },
  })
  assert.equal(reauthRequired.blocked, true)
  assert.equal(reauthRequired.tone, "red")
  assert.equal(reauthRequired.canReconnect, true)
})

test("channel-neutral formatting and filters handle non-Telegram contacts", () => {
  const fbCustomer = {
    telegramUserId: null,
    telegramUsername: null,
    externalUserId: "psid_998877",
    handle: null,
    firstName: null,
    lastName: null,
  }
  assert.equal(formatCustomerName(fbCustomer), "Customer")
  assert.equal(formatCustomerChannelIdentity(fbCustomer, "messenger"), "psid_998877")
  assert.equal(formatChannelProviderLabel("messenger"), "Messenger")

  resetInboxMock()
  const all = inboxMock.listConversations(STORE_ID, { limit: 30 }).data
  const fbOnly = filterConversationsByChannel(all, { provider: "messenger" })
  assert.equal(fbOnly.length, 2)
  assert.ok(fbOnly.every((item: InboxConversationItem) => item.channel === "messenger"))

  const openMessenger = fbOnly.find((c) => c.messagingWindow?.canSend === true)
  const closedMessenger = fbOnly.find((c) => c.messagingWindow?.canSend === false)
  assert.ok(openMessenger && closedMessenger)

  const closedMsgs = inboxMock.listMessages(STORE_ID, closedMessenger.id, { limit: 50 }).data
  const blockedMsg = closedMsgs.find((m) => m.deliveryStatus === "blocked")
  assert.ok(blockedMsg)
  assert.throws(
    () => inboxMock.retryMessage(STORE_ID, closedMessenger.id, blockedMsg.id),
    (err: unknown) => err instanceof ApiClientError && err.status === 409
  )

  const openMsgs = inboxMock.listMessages(STORE_ID, openMessenger.id, { limit: 50 }).data
  const unknownMsg = openMsgs.find((m) => m.deliveryStatus === "unknown")
  assert.ok(unknownMsg)
  assert.throws(
    () => inboxMock.retryMessage(STORE_ID, openMessenger.id, unknownMsg.id),
    (err: unknown) => err instanceof ApiClientError && err.status === 409
  )
  const retried = inboxMock.retryMessage(STORE_ID, openMessenger.id, unknownMsg.id, {
    confirmDuplicate: true,
  })
  assert.equal(retried.deliveryStatus, "sent")

  // Payment link creation succeeds even when Messenger 24h window is closed
  const paymentRes = inboxMock.createPayment(
    STORE_ID,
    {
      conversationId: closedMessenger.id,
      title: "Closed window KHQR",
      amountMinor: 350,
      expiresInMinutes: 15,
    },
    "idem-closed-window-pay"
  )
  assert.equal(paymentRes.paymentRequest.status, "pending")
  assert.equal(paymentRes.message, null)
  resetInboxMock()
})

test("channel connection state helpers support non-Telegram active channels", () => {
  const channels = inboxMock.listChannels(STORE_ID)
  assert.equal(hasActiveChannelConnection(channels.connections, false), true)
  assert.equal(
    shouldRedirectDashboardToInbox({
      botConnected: false,
      hasConnectedChannel: true,
      hasInboxView: true,
      viewParam: null,
    }),
    true
  )

  const fbConn = channels.connections.find((c) => c.provider === "messenger")!
  const updatedConn: ChannelConnectionDto = { ...fbConn, status: "reauth_required" }
  const merged = applyChannelConnectionUpdated(channels.connections, updatedConn)
  assert.equal(merged.find((c) => c.id === fbConn.id)?.status, "reauth_required")
})
