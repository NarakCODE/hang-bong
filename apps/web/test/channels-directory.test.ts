import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import {
  defaultAiAutoReplyConfig,
  defaultUiConfig,
} from "@hangbong/contracts"
import { QrCodeIcon, ShoppingBag01Icon } from "@hugeicons/core-free-icons"
import { SettingsAiAutoReplySection } from "@/components/dashboard/settings-ai-auto-reply-section"
import {
  ChannelDetailsDialog,
  SettingsChannelsSection,
} from "@/components/dashboard/settings-channels-section"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import type { StoreWorkspace } from "@/lib/hangbong-types"

function makeStore(overrides: Partial<StoreWorkspace> = {}): StoreWorkspace {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Roast & Co.",
    slug: "roast-co",
    location: "Phnom Penh",
    logoUrl: "",
    currency: "USD",
    plan: "Growth",
    maxProducts: 100,
    botUsername: "",
    botConnected: false,
    webhookHealthy: false,
    supportHandle: "@roastco",
    telegramChannelId: "",
    paymentMode: "emvco_khqr",
    bakongAccountId: "roast@aclb",
    kycStatus: "verified",
    onboarding: {
      basicsDone: true,
      botDone: false,
      khqrDone: true,
      dismissed: false,
    },
    uiConfig: defaultUiConfig("Roast & Co."),
    aiAutoReplyConfig: defaultAiAutoReplyConfig(),
    ...overrides,
  }
}

function renderDirectory(overrides: Partial<StoreWorkspace> = {}): string {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  })
  const store = makeStore(overrides)
  try {
    return renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(SettingsChannelsSection, {
          storeId: store.id,
          activeStore: store,
          locale: "en",
          botHealthy: store.webhookHealthy,
          telegramChannelId: store.telegramChannelId ?? "",
          onTelegramChannelIdChange: () => {},
          settingsBusy: false,
          pendingAction: null,
          botConnecting: false,
          onOpenBotConnect: () => {},
          onReconnectBot: () => {},
          onDisconnectBot: () => {},
          fieldClass: "w-full sm:w-72",
          aiAutoReplyConfig: store.aiAutoReplyConfig,
          canManageAutomation: true,
        })
      )
    )
  } finally {
    client.clear()
  }
}

test("SettingsChannelsSection renders Connect Apps directory with search, Tabs, and live/connected states", () => {
  const disconnectedHtml = renderDirectory()

  assert.match(disconnectedHtml, /Search channels/)
  assert.match(disconnectedHtml, /role="tablist"/)
  assert.match(disconnectedHtml, /role="tab"/)
  assert.match(disconnectedHtml, /role="tabpanel"/)
  assert.match(disconnectedHtml, /aria-label="Channel categories"/)
  assert.match(disconnectedHtml, /aria-selected="true"/)
  assert.doesNotMatch(disconnectedHtml, /data-slot="tag"/)
  assert.doesNotMatch(disconnectedHtml, />connected</)
  assert.match(disconnectedHtml, /Recommended for you/)
  assert.match(disconnectedHtml, /Coming soon/)
  assert.match(disconnectedHtml, /Automation/)
  assert.match(disconnectedHtml, /Telegram/)
  assert.match(disconnectedHtml, /Messenger/)
  assert.doesNotMatch(disconnectedHtml, /Facebook Messenger/)
  assert.match(disconnectedHtml, /Instagram/)
  assert.match(disconnectedHtml, /WhatsApp/)
  assert.match(disconnectedHtml, /AI auto-reply/)
  assert.match(disconnectedHtml, /Off · On-demand via \/support/)
  assert.match(disconnectedHtml, />Connect</)
  assert.doesNotMatch(disconnectedHtml, /data-slot="badge"/)
  assert.match(disconnectedHtml, /role="status" aria-live="polite"/)
  assert.match(disconnectedHtml, /aria-label="Connect Telegram"/)
  assert.match(disconnectedHtml, /data-slot="channel-item-trigger"/)
  assert.match(disconnectedHtml, /data-slot="channel-icon-tile"/)
  assert.match(disconnectedHtml, /aria-label="Telegram — view details"/)
  assert.match(disconnectedHtml, /aria-label="AI auto-reply — configure"/)
  assert.match(disconnectedHtml, /aria-describedby="[^"]*-channel-desc-telegram"/)
  assert.match(disconnectedHtml, /hover:bg-bg-tertiary dark:hover:bg-bg-secondary/)
  assert.match(disconnectedHtml, /focus-visible:ring-2 focus-visible:ring-ring/)

  const readOnlyHtml = (() => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    })
    const store = makeStore()
    try {
      return renderToStaticMarkup(
        React.createElement(
          QueryClientProvider,
          { client },
          React.createElement(SettingsChannelsSection, {
            storeId: store.id,
            activeStore: store,
            locale: "en",
            botHealthy: false,
            telegramChannelId: "",
            onTelegramChannelIdChange: () => {},
            settingsBusy: false,
            pendingAction: null,
            botConnecting: false,
            onOpenBotConnect: () => {},
            onReconnectBot: () => {},
            onDisconnectBot: () => {},
            readOnly: true,
            fieldClass: "w-full sm:w-72",
            aiAutoReplyConfig: store.aiAutoReplyConfig,
            canManageAutomation: false,
          })
        )
      )
    } finally {
      client.clear()
    }
  })()

  assert.doesNotMatch(readOnlyHtml, />Connect</)
  assert.doesNotMatch(readOnlyHtml, /data-slot="badge"/)

  const connectedHtml = renderDirectory({
    botConnected: true,
    webhookHealthy: true,
    botUsername: "roastco_bot",
    telegramChannelId: "@roastco_updates",
    aiAutoReplyConfig: {
      ...defaultAiAutoReplyConfig(),
      enabled: true,
      mode: "after_hours_only",
    },
  })

  assert.doesNotMatch(connectedHtml, />connected</)
  assert.match(connectedHtml, /data-slot="badge"/)
  assert.match(connectedHtml, /Active/)
  assert.match(connectedHtml, /@roastco_bot/)
  assert.match(connectedHtml, /@roastco_updates/)
  assert.doesNotMatch(connectedHtml, />Configure</)
  assert.match(connectedHtml, /aria-label="Telegram — configure"/)
  assert.match(connectedHtml, /aria-label="AI auto-reply — configure"/)
  assert.match(connectedHtml, /rtl:rotate-180/)
  assert.match(connectedHtml, /After hours \(18:00–08:00\)/)
  assert.doesNotMatch(connectedHtml, /settings-ai-enabled/)
  assert.doesNotMatch(connectedHtml, /settings-ai-daily-cap/)

  const embeddedAiHtml = renderToStaticMarkup(
    React.createElement(SettingsAiAutoReplySection, {
      embedded: true,
      config: {
        ...defaultAiAutoReplyConfig(),
        enabled: true,
        mode: "after_hours_only",
      },
      locale: "en",
      onSave: async () => true,
    })
  )

  assert.match(embeddedAiHtml, /@container flex flex-col gap-6/)
  assert.match(embeddedAiHtml, /@md:grid-cols-2/)
  assert.match(embeddedAiHtml, /Asia\/Phnom_Penh \(ICT, UTC\+7\)/)
  assert.doesNotMatch(embeddedAiHtml, /border-border-gray bg-bg-primary/)

  const detailsDialogHtml = renderToStaticMarkup(
    React.createElement(ChannelDetailsDialog, {
      isKm: false,
      disablePortal: true,
      onClose: () => {},
      item: {
        id: "telegram",
        name: "Telegram",
        icon: React.createElement(ChannelProviderIcon, {
          provider: "telegram",
          className: "size-8",
        }),
        details: {
          categoryLabel: "Messaging",
          summary:
            "Connect a store bot for Mini App shopping, automated order updates, and channel publishing.",
          statusLabel: "Connected",
          statusSummary: "@roastco_bot · @roastco_updates",
          features: [
            {
              title: "In-chat Mini App storefront",
              description:
                "Customers browse catalog items and check out inside Telegram.",
              icon: ShoppingBag01Icon,
            },
            {
              title: "Order & KHQR notifications",
              description:
                "Send payment receipts and order status updates directly via bot chat.",
              icon: QrCodeIcon,
            },
          ],
          primaryActionLabel: "Configure",
          onPrimaryAction: () => {},
        },
      },
    })
  )

  assert.match(detailsDialogHtml, /role="dialog"/)
  assert.match(detailsDialogHtml, /aria-label="Close Telegram details"/)
  assert.doesNotMatch(detailsDialogHtml, /data-slot="badge"/)
  assert.match(detailsDialogHtml, /Channel features/)
  assert.match(detailsDialogHtml, /In-chat Mini App storefront/)
  assert.match(detailsDialogHtml, />Configure</)
  assert.match(detailsDialogHtml, /@roastco_bot/)
})
