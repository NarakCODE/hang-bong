import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import {
  defaultAiAutoReplyConfig,
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  type InboxConversationItem,
  type InboxMessage,
} from "@hangbong/contracts"
import { Badge } from "@workspace/ui/components/ui/badge"
import { SettingsAiAutoReplySection } from "@/components/dashboard/settings-ai-auto-reply-section"
import { MessageThread } from "@/components/inbox/message-thread"
import {
  formatBotAutomationStatusLabel,
  getAiAutoReplyScheduleState,
  resolveNextAiModeOnEnable,
} from "@/lib/ai-auto-reply-schedule"
import { mapStoreRecordToWorkspace } from "@/lib/api/mappers"
import { storeRecordSchema } from "@/lib/api/schemas"
import {
  buildThreadRenderItems,
  getMessageSenderType,
  isAiAuthoredMessage,
  isAiNeedsHumanMessage,
} from "@/lib/inbox-thread-items"

const STORE_ID = "00000000-0000-4000-8000-0000000000a1"
const CONV_ID = "00000000-0000-4000-8000-000000000101"
const CUST_ID = "00000000-0000-4000-8000-000000000201"
const CONN_ID = "00000000-0000-4000-8000-000000000a01"
const STAFF_ID = "00000000-0000-4000-8000-000000000901"

function makeMsg(
  seq: number,
  overrides: Partial<InboxMessage> = {}
): InboxMessage {
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    seq,
    storeId: STORE_ID,
    conversationId: CONV_ID,
    direction: "outbound",
    type: "text",
    body: `Message ${seq}`,
    metadata: {},
    senderUserId: STAFF_ID,
    providerMessageId: null,
    deliveryStatus: "sent",
    deliveryError: null,
    attachments: [],
    createdAt: `2026-12-06T03:0${seq}:00.000Z`,
    ...overrides,
  }
}

function makeConversation(
  overrides: Partial<InboxConversationItem> = {}
): InboxConversationItem {
  return {
    id: CONV_ID,
    storeId: STORE_ID,
    customerId: CUST_ID,
    channel: "telegram",
    connectionId: CONN_ID,
    contactId: CUST_ID,
    externalThreadId: "10001",
    connectionStatus: "active",
    status: "open",
    automationPausedAt: null,
    automationPauseExpiresAt: null,
    automationPausedBy: null,
    lastMessageSeq: 3,
    lastMessagePreview: "Reply",
    lastMessageAt: "2026-12-06T03:03:00.000Z",
    unreadCount: 0,
    customer: {
      id: CUST_ID,
      telegramUserId: 10001,
      telegramUsername: "sreymom",
      firstName: "Sreymom",
      lastName: "Chhuon",
      phone: null,
      avatarUrl: null,
      languageCode: "en",
    },
    createdAt: "2026-12-06T03:00:00.000Z",
    updatedAt: "2026-12-06T03:03:00.000Z",
    ...overrides,
  }
}

test("storeRecordSchema and mapStoreRecordToWorkspace support aiAutoReplyConfig", () => {
  const now = "2026-12-06T03:00:00.000Z"
  const storePayload = {
    id: STORE_ID,
    name: "Roast & Co.",
    slug: "roast-co",
    location: "Phnom Penh",
    currency: "USD",
    status: "active",
    businessType: "general_retail",
    logoUrl: null,
    supportHandle: "@roastco",
    telegramChannelId: null,
    botId: "700100200",
    botUsername: "roastco_bot",
    botConnected: true,
    webhookConfigured: true,
    botUiConfig: defaultBotUiConfig("Roast & Co."),
    aiAutoReplyConfig: {
      enabled: true,
      mode: "always_when_unpaused",
      timezone: "Asia/Phnom_Penh",
      activeStartTime: "19:00",
      activeEndTime: "07:30",
      customPolicyNote: "ដឹកជញ្ជូនភ្នំពេញ $1.50",
      dailyReplyCap: 120,
    },
    uiConfig: defaultUiConfig("Roast & Co."),
    paymentConfig: defaultPaymentConfig({
      merchantName: "Roast & Co.",
      currency: "USD",
    }),
    entitlement: {
      plan: "pro",
      maxProducts: 500,
      khqrTier: "tier2",
      walletEnabled: true,
    },
    createdAt: now,
    updatedAt: now,
  }

  const parsed = storeRecordSchema.parse(storePayload)
  const workspace = mapStoreRecordToWorkspace(parsed)
  assert.equal(workspace.aiAutoReplyConfig.enabled, true)
  assert.equal(workspace.aiAutoReplyConfig.mode, "always_when_unpaused")
  assert.equal(workspace.aiAutoReplyConfig.dailyReplyCap, 120)
  assert.equal(
    workspace.aiAutoReplyConfig.customPolicyNote,
    "ដឹកជញ្ជូនភ្នំពេញ $1.50"
  )

  const legacyParsed = storeRecordSchema.parse({
    ...storePayload,
    aiAutoReplyConfig: undefined,
  })
  const legacyWorkspace = mapStoreRecordToWorkspace(legacyParsed)
  assert.deepEqual(legacyWorkspace.aiAutoReplyConfig, defaultAiAutoReplyConfig())
})

test("buildThreadRenderItems keeps AI messages separate from human outbound messages", () => {
  const humanOptimistic = makeMsg(1, {
    senderUserId: null,
    body: "Checking right now",
    metadata: { optimistic: true },
  })
  const aiOne = makeMsg(2, {
    senderUserId: null,
    body: "Latte is $2.50.",
    metadata: { senderType: "ai", needsHuman: false },
  })
  const aiTwo = makeMsg(3, {
    senderUserId: null,
    body: "Let me escalate your refund to staff.",
    metadata: { senderType: "ai", needsHuman: true },
  })
  const humanStaff = makeMsg(4, {
    senderUserId: STAFF_ID,
    body: "Hi, I will handle your refund.",
    metadata: {},
  })

  assert.equal(getMessageSenderType(humanOptimistic), "human")
  assert.equal(getMessageSenderType(aiOne), "ai")
  assert.equal(isAiAuthoredMessage(aiOne), true)
  assert.equal(isAiNeedsHumanMessage(aiOne), false)
  assert.equal(isAiNeedsHumanMessage(aiTwo), true)

  const items = buildThreadRenderItems({
    messages: [humanOptimistic, aiOne, aiTwo, humanStaff],
    locale: "en",
    nowMs: Date.parse("2026-12-06T03:05:00.000Z"),
  })

  const groups = items.filter((item) => item.kind === "message_group")
  assert.equal(groups.length, 3)
  assert.equal(groups[0]?.senderType, "human")
  assert.equal(groups[0]?.messages.length, 1)
  assert.equal(groups[1]?.senderType, "ai")
  assert.equal(groups[1]?.messages.length, 2)
  assert.equal(groups[2]?.senderType, "human")
  assert.equal(groups[2]?.messages.length, 1)
})

test("SettingsAiAutoReplySection renders controls, ICT schedule, cap, Khmer textarea without a Save button", () => {
  const afterHoursHtml = renderToStaticMarkup(
    React.createElement(SettingsAiAutoReplySection, {
      config: {
        enabled: true,
        mode: "after_hours_only",
        timezone: "Asia/Phnom_Penh",
        activeStartTime: "18:00",
        activeEndTime: "08:00",
        customPolicyNote: "ហាងបើក 08:00–20:00",
        dailyReplyCap: 50,
      },
      locale: "en",
      onSave: async () => true,
    })
  )

  assert.match(afterHoursHtml, /AI auto-reply/)
  assert.match(afterHoursHtml, /bg-bot-orb/)
  assert.match(afterHoursHtml, /After hours only/)
  assert.match(afterHoursHtml, /Asia\/Phnom_Penh/)
  assert.match(afterHoursHtml, /ICT/)
  assert.match(afterHoursHtml, /value="18:00"/)
  assert.match(afterHoursHtml, /value="08:00"/)
  assert.match(afterHoursHtml, /value="50"/)
  assert.match(afterHoursHtml, /tabular-nums/)
  assert.match(afterHoursHtml, /leading-relaxed/)
  assert.doesNotMatch(afterHoursHtml, /Save AI settings/)

  const alwaysHtml = renderToStaticMarkup(
    React.createElement(SettingsAiAutoReplySection, {
      config: {
        enabled: true,
        mode: "always_when_unpaused",
        timezone: "Asia/Phnom_Penh",
        activeStartTime: "18:00",
        activeEndTime: "08:00",
        customPolicyNote: "",
        dailyReplyCap: 75,
      },
      locale: "en",
      onSave: async () => true,
    })
  )
  assert.match(alwaysHtml, /Always when unpaused/)
  assert.doesNotMatch(alwaysHtml, /Active 24\/7/)
  assert.doesNotMatch(alwaysHtml, /settings-ai-start-time/)

  const disabledHtml = renderToStaticMarkup(
    React.createElement(SettingsAiAutoReplySection, {
      config: defaultAiAutoReplyConfig(),
      locale: "en",
      onSave: async () => true,
    })
  )
  assert.doesNotMatch(disabledHtml, />Off</)
  assert.match(disabledHtml, /On-demand via \/support/)
  assert.doesNotMatch(disabledHtml, /settings-ai-start-time/)

  const onDemandHtml = renderToStaticMarkup(
    React.createElement(SettingsAiAutoReplySection, {
      config: {
        ...defaultAiAutoReplyConfig(),
        enabled: true,
      },
      locale: "en",
      onSave: async () => true,
    })
  )
  assert.match(onDemandHtml, /On-demand via \/support/)
  assert.doesNotMatch(onDemandHtml, /On-demand \(\/support\)/)
  assert.doesNotMatch(onDemandHtml, /settings-ai-start-time/)
})

test("AI auto-reply schedule helpers handle daytime outside-hours warning and enable mode", () => {
  assert.equal(
    resolveNextAiModeOnEnable({
      currentEnabled: false,
      draftMode: "after_hours_only",
      userSelectedAfterHours: false,
    }),
    "always_when_unpaused"
  )
  assert.equal(
    resolveNextAiModeOnEnable({
      currentEnabled: false,
      draftMode: "after_hours_only",
      userSelectedAfterHours: true,
    }),
    "after_hours_only"
  )

  const afterHoursConfig = {
    enabled: true,
    mode: "after_hours_only" as const,
    activeStartTime: "18:00",
    activeEndTime: "08:00",
  }
  assert.equal(
    getAiAutoReplyScheduleState(afterHoursConfig, 12 * 60 + 10),
    "outside_hours"
  )
  assert.equal(
    getAiAutoReplyScheduleState(afterHoursConfig, 19 * 60),
    "active_window"
  )

  const outsideSubtitle = formatBotAutomationStatusLabel({
    locale: "en",
    isPaused: false,
    aiAutoReplyConfig: afterHoursConfig,
    ictMinutes: 12 * 60 + 10,
  })
  assert.deepEqual(outsideSubtitle, {
    label: "AI paused until 18:00 ICT",
    isAmber: true,
  })

  const onDemandConfig = {
    enabled: true,
    mode: "on_demand_support" as const,
    activeStartTime: "18:00",
    activeEndTime: "08:00",
  }
  assert.equal(
    getAiAutoReplyScheduleState(onDemandConfig, 12 * 60 + 10),
    "on_demand"
  )
  assert.deepEqual(
    formatBotAutomationStatusLabel({
      locale: "en",
      isPaused: false,
      aiAutoReplyConfig: onDemandConfig,
      ictMinutes: 12 * 60 + 10,
    }),
    { label: "AI via /support", isAmber: false }
  )
})

test("MessageThread renders AI reply and Needs human badges plus Draft AI reply button", () => {
  const html = renderToStaticMarkup(
    React.createElement(MessageThread, {
      storeId: STORE_ID,
      conversation: makeConversation(),
      messages: [
        makeMsg(1, {
          direction: "inbound",
          senderUserId: null,
          body: "Can I get a refund for my ABA transfer?",
        }),
        makeMsg(2, {
          direction: "outbound",
          senderUserId: null,
          body: "I have flagged this for our staff to check.",
          metadata: { senderType: "ai", needsHuman: true },
        }),
        makeMsg(3, {
          direction: "outbound",
          senderUserId: STAFF_ID,
          body: "Hi Sreymom, checking now.",
          metadata: {},
        }),
      ],
      messagesLoading: false,
      loadingOlder: false,
      hasMoreOlder: false,
      sending: false,
      draftingAi: false,
      togglingHandover: false,
      updatingStatus: false,
      uploadingAttachment: false,
      retryingMessageId: null,
      canReply: true,
      locale: "en",
      quickReplies: [],
      draftText: "",
      pendingAttachment: null,
      onDraftTextChange: () => {},
      onBackMobile: () => {},
      onToggleDetailsPanel: () => {},
      onOpenQuickRepliesDialog: () => {},
      onLoadOlder: () => {},
      onChangeStatus: () => {},
      onToggleAutomation: () => {},
      onUploadAttachment: () => {},
      onClearPendingAttachment: () => {},
      onUploadError: () => {},
      onSend: async () => true,
      onDraftAiReply: async () => true,
      onRetryMessage: () => {},
    })
  )

  assert.match(html, /AI reply/)
  assert.match(html, /Needs human/)
  assert.match(html, /Draft AI reply/)
  assert.match(html, /aria-label="Toggle details panel"/)
  assert.doesNotMatch(html, /aria-label="Customer details"/)
  assert.doesNotMatch(html, /Order draft/)
  assert.match(html, /data-slot="composer"/)
  assert.match(html, /data-slot="composer-card"[^>]*data-activity="idle"/)
  assert.match(html, /data-slot="composer-send-button"/)

  const pausedHtml = renderToStaticMarkup(
    React.createElement(MessageThread, {
      storeId: STORE_ID,
      conversation: makeConversation({
        automationPausedAt: new Date(Date.now() - 60_000).toISOString(),
        automationPauseExpiresAt: new Date(Date.now() + 600_000).toISOString(),
        automationPausedBy: STAFF_ID,
      }),
      messages: [],
      messagesLoading: false,
      loadingOlder: false,
      hasMoreOlder: false,
      sending: false,
      draftingAi: false,
      togglingHandover: false,
      updatingStatus: false,
      uploadingAttachment: false,
      retryingMessageId: null,
      canReply: true,
      locale: "en",
      quickReplies: [],
      draftText: "",
      pendingAttachment: null,
      onDraftTextChange: () => {},
      onBackMobile: () => {},
      onToggleDetailsPanel: () => {},
      onOpenQuickRepliesDialog: () => {},
      onLoadOlder: () => {},
      onChangeStatus: () => {},
      onToggleAutomation: () => {},
      onUploadAttachment: () => {},
      onClearPendingAttachment: () => {},
      onUploadError: () => {},
      onSend: async () => true,
      onRetryMessage: () => {},
    })
  )

  assert.match(
    pausedHtml,
    /data-slot="composer-top-element"[\s\S]*data-slot="composer-attached-wash"[\s\S]*Bot paused for human handover/
  )
  assert.match(html, /border-purple-border/)
  assert.match(html, /border-orange-border/)
  assert.match(html, /bg-orange-muted-fill/)
  assert.doesNotMatch(html, /data-variant="warning"/)
  assert.match(html, /data-variant="muted"/)
  assert.match(html, /data-variant="secondary"/)
  assert.doesNotMatch(html, /data-variant="outline"/)
  assert.match(html, /data-variant="default"/)
  assert.match(html, /bg-fill-primary/)
  assert.match(html, /justify-end/)
  assert.match(html, /sticky bottom-0/)
  assert.match(html, /bg-bot-orb/)
  assert.match(pausedHtml, /bg-bot-orb/)
  assert.match(
    html,
    /data-slot="bubble"[^>]*data-variant="secondary"[^>]*data-align="start"[^>]*[\s\S]*?I have flagged this for our staff to check\./
  )
  assert.match(
    html,
    /data-slot="bubble"[^>]*data-variant="default"[^>]*data-align="end"[^>]*[\s\S]*?Hi Sreymom, checking now\./
  )

  const warningBadgeHtml = renderToStaticMarkup(
    React.createElement(Badge, {
      title: "Warning",
      variant: "warning",
      iconStart: "warning",
      size: "micro",
    })
  )
  assert.match(warningBadgeHtml, /data-variant="warning"/)
  assert.match(warningBadgeHtml, /bg-orange-muted-fill/)
  assert.match(warningBadgeHtml, /text-orange-emphasis/)
})
