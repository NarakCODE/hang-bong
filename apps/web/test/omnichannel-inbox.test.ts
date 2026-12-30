import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import type {
  ChannelConnectionDto,
  InboxConversationItem,
} from "@hangbong/contracts"
import { getDefaultChannelCapabilities } from "@hangbong/contracts"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@workspace/ui/components/base/resizable/resizable"
import { AudioMessagePlayer } from "@/components/inbox/audio-message-player"
import { ChannelBadge } from "@/components/inbox/channel-badge"
import { ConversationList } from "@/components/inbox/conversation-list"
import { formatCustomerName } from "@/components/inbox/inbox-utils"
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

function makeTestConversation(
  overrides: Partial<InboxConversationItem> = {}
): InboxConversationItem {
  const id = overrides.id ?? "33333333-3333-4333-8333-333333333331"
  const channel = overrides.channel ?? "telegram"
  return {
    id,
    storeId: STORE_ID,
    customerId: "55555555-5555-4555-8555-555555555551",
    channel,
    connectionId: "44444444-4444-4444-8444-444444444441",
    contactId: "55555555-5555-4555-8555-555555555552",
    externalThreadId: `${channel}-thread-${id}`,
    connectionStatus: "active",
    capabilities: getDefaultChannelCapabilities(channel),
    messagingWindow: {
      status: "open",
      expiresAt: null,
      canSend: true,
      blockCode: null,
      blockReason: null,
    },
    status: "open",
    automationPausedAt: null,
    automationPausedBy: null,
    lastMessageSeq: 1,
    lastMessagePreview: "Hi",
    lastMessageAt: "2026-12-05T05:00:00.000Z",
    customer: {
      id: "55555555-5555-4555-8555-555555555551",
      telegramUserId: channel === "telegram" ? 12345 : null,
      telegramUsername: channel === "telegram" ? "shopper" : null,
      externalUserId: channel === "messenger" ? "psid_1" : null,
      firstName: "Test",
      lastName: "Customer",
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

function makeTestConnection(
  overrides: Partial<ChannelConnectionDto> = {}
): ChannelConnectionDto {
  const provider = overrides.provider ?? "messenger"
  return {
    id: "44444444-4444-4444-8444-444444444442",
    storeId: STORE_ID,
    provider,
    externalAccountId: "page-1",
    displayName: "HangBong Page",
    handle: "@hangbong",
    status: "active",
    capabilitiesVersion: 1,
    capabilities: getDefaultChannelCapabilities(provider),
    metadata: {},
    lastWebhookAt: null,
    lastSyncAt: null,
    lastErrorCode: null,
    createdAt: "2026-12-05T05:00:00.000Z",
    updatedAt: "2026-12-05T05:00:00.000Z",
    ...overrides,
  }
}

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

  const all: InboxConversationItem[] = [
    makeTestConversation({
      id: "33333333-3333-4333-8333-333333333331",
      channel: "telegram",
    }),
    makeTestConversation({
      id: "33333333-3333-4333-8333-333333333332",
      channel: "messenger",
    }),
    makeTestConversation({
      id: "33333333-3333-4333-8333-333333333333",
      channel: "messenger",
      messagingWindow: {
        status: "closed",
        expiresAt: "2026-12-01T00:00:00.000Z",
        canSend: false,
        blockCode: "CHANNEL_WINDOW_CLOSED",
        blockReason: "24h window expired",
      },
    }),
  ]
  const fbOnly = filterConversationsByChannel(all, { provider: "messenger" })
  assert.equal(fbOnly.length, 2)
  assert.ok(fbOnly.every((item: InboxConversationItem) => item.channel === "messenger"))
})

test("channel connection state helpers support non-Telegram active channels", () => {
  const fbConn = makeTestConnection({ provider: "messenger", status: "active" })
  const connections = [fbConn]
  assert.equal(hasActiveChannelConnection(connections, false), true)
  assert.equal(
    shouldRedirectDashboardToInbox({
      botConnected: false,
      hasConnectedChannel: true,
      hasInboxView: true,
      viewParam: null,
    }),
    true
  )

  const updatedConn: ChannelConnectionDto = { ...fbConn, status: "reauth_required" }
  const merged = applyChannelConnectionUpdated(connections, updatedConn)
  assert.equal(merged.find((c) => c.id === fbConn.id)?.status, "reauth_required")
})

test("resizable panels render SSR markup for inbox split layout", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      ResizablePanelGroup,
      { id: "inbox-workspace-panels", orientation: "horizontal" },
      React.createElement(
        ResizablePanel,
        { id: "inbox-list", defaultSize: "288px", minSize: 240, maxSize: "50%" },
        React.createElement("div", null, "Conversations")
      ),
      React.createElement(ResizableHandle, {
        withHandle: true,
        "aria-label": "Resize conversation list",
      }),
      React.createElement(
        ResizablePanel,
        { id: "inbox-thread", minSize: 260 },
        React.createElement("div", null, "Thread")
      ),
      React.createElement(ResizableHandle, {
        withHandle: true,
        "aria-label": "Resize order and customer panel",
      }),
      React.createElement(
        ResizablePanel,
        { id: "inbox-right-pane", defaultSize: "384px", minSize: 320, maxSize: "45%" },
        React.createElement("div", null, "Right panel")
      )
    )
  )
  assert.match(html, /data-slot="resizable-panel-group"/)
  assert.match(html, /data-slot="resizable-panel"[^>]*id="inbox-list"/)
  assert.match(html, /flex-basis:288px/)
  assert.match(html, /data-slot="resizable-handle"[^>]*aria-label="Resize conversation list"/)
  assert.match(html, /data-slot="resizable-panel"[^>]*id="inbox-thread"/)
  assert.match(html, /data-slot="resizable-handle"[^>]*aria-label="Resize order and customer panel"/)
  assert.match(html, /data-slot="resizable-panel"[^>]*id="inbox-right-pane"/)
  assert.match(html, /flex-basis:384px/)
})

test("ChannelBadge renders standard brand SVGs from /brand without custom color badges", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      "div",
      null,
      React.createElement(ChannelBadge, { channel: "telegram", iconOnly: true }),
      React.createElement(ChannelBadge, { channel: "messenger", iconOnly: true }),
      React.createElement(ChannelBadge, { channel: "instagram", iconOnly: true }),
      React.createElement(ChannelBadge, { channel: "whatsapp", iconOnly: true })
    )
  )
  assert.match(html, /aria-label="Telegram"/)
  assert.match(html, /aria-label="Messenger"/)
  assert.match(html, /aria-label="Instagram"/)
  assert.match(html, /aria-label="WhatsApp"/)
  assert.match(html, /src="\/brand\/telegram\.svg"/)
  assert.match(html, /src="\/brand\/messenger\.svg"/)
  assert.match(html, /src="\/brand\/instagram\.svg"/)
  assert.doesNotMatch(html, /data-slot="badge"/)
  assert.doesNotMatch(html, />(TG|FB|IG)</)
})

test("ConversationList places the channel icon badge on the avatar bottom-right", () => {
  const conversations = [
    makeTestConversation({
      id: "33333333-3333-4333-8333-333333333331",
      channel: "telegram",
      unreadCount: 1,
    }),
    makeTestConversation({
      id: "33333333-3333-4333-8333-333333333332",
      channel: "messenger",
    }),
  ]
  const html = renderToStaticMarkup(
    React.createElement(ConversationList, {
      conversations,
      selectedId: conversations[0]?.id ?? null,
      statusFilter: "all",
      search: "",
      loading: false,
      loadingMore: false,
      hasMore: false,
      error: null,
      locale: "en",
      onStatusFilterChange: () => {},
      onSearchChange: () => {},
      onSelectConversation: () => {},
      onLoadMore: () => {},
      onRetry: () => {},
      onOpenEntryKit: () => {},
    })
  )
  assert.match(
    html,
    /-end-0\.5 -bottom-0\.5[\s\S]*?data-channel="/
  )
})

test("AudioMessagePlayer renders accessible audio element, play button, scrubber, and speed control", () => {
  const enHtml = renderToStaticMarkup(
    React.createElement(AudioMessagePlayer, {
      id: "att-1",
      src: "/api/inbox/store-1/attachments/att-1",
      locale: "en",
      onSolid: false,
    })
  )
  assert.match(enHtml, /<audio[^>]*src="\/api\/inbox\/store-1\/attachments\/att-1"/)
  assert.match(enHtml, /aria-label="Play voice message"/)
  assert.match(enHtml, /aria-label="Seek voice message"/)
  assert.match(enHtml, /aria-label="Playback speed 1x"/)
  assert.match(enHtml, /tabular-nums/)

  const kmHtml = renderToStaticMarkup(
    React.createElement(AudioMessagePlayer, {
      id: "att-2",
      src: "/api/inbox/store-1/attachments/att-2",
      locale: "km",
      onSolid: true,
    })
  )
  assert.match(kmHtml, /aria-label="ចាក់សារសំឡេង"/)
  assert.match(kmHtml, /bg-white\/20/)
})
