import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import { defaultAiAutoReplyConfig, defaultUiConfig } from "@hangbong/contracts"
import { RiQrCodeLine, RiShoppingBag3Line } from "@remixicon/react"
import {
  ChannelDetails,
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

/** The HTML of one group of the list, from its heading to the next one. */
function groupHtml(html: string, title: string): string {
  const start = html.indexOf(`>${title}</h2>`)
  if (start === -1) return ""
  const next = html.indexOf("<h2", start)
  return html.slice(start, next === -1 ? undefined : next)
}

test("SettingsChannelsSection lists apps by whether they are in use, available or not available yet", () => {
  const disconnectedHtml = renderDirectory()

  assert.match(disconnectedHtml, /Search apps/)
  assert.match(disconnectedHtml, /All types/)
  assert.doesNotMatch(disconnectedHtml, /role="tablist"/)
  assert.doesNotMatch(disconnectedHtml, />In use</)

  const available = groupHtml(disconnectedHtml, "Available")
  assert.match(available, /Telegram/)
  assert.match(available, /aria-label="Connect Telegram"/)
  assert.match(available, /AI auto-reply/)
  assert.match(available, /Off · On-demand via \/support/)
  assert.match(available, /aria-label="Manage AI auto-reply"/)

  const notAvailable = groupHtml(disconnectedHtml, "Not available yet")
  assert.match(notAvailable, /Messenger/)
  assert.match(notAvailable, /Instagram/)
  assert.match(notAvailable, /WhatsApp/)
  assert.match(notAvailable, /Coming soon/)
  assert.doesNotMatch(notAvailable, />Connect</)

  assert.match(disconnectedHtml, /role="status" aria-live="polite"/)
  assert.match(disconnectedHtml, /data-slot="channel-icon-tile"/)
  for (const name of [
    "Telegram",
    "Messenger",
    "Instagram",
    "WhatsApp",
    "AI auto-reply",
  ]) {
    assert.ok(disconnectedHtml.includes(`aria-label="${name} — view details"`))
  }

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
  assert.doesNotMatch(readOnlyHtml, />Active</)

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

  const inUse = groupHtml(connectedHtml, "In use")
  assert.match(inUse, />Connected</)
  assert.match(inUse, />Active</)
  assert.match(inUse, /@roastco_bot/)
  assert.match(inUse, /@roastco_updates/)
  assert.match(inUse, /aria-label="Manage Telegram"/)
  assert.match(inUse, /aria-label="Manage AI auto-reply"/)
  assert.match(inUse, /After hours \(18:00–08:00\)/)
  assert.equal(groupHtml(connectedHtml, "Available"), "")
  assert.doesNotMatch(connectedHtml, /settings-ai-enabled/)
  assert.doesNotMatch(connectedHtml, /settings-ai-daily-cap/)

  const detailsDialogHtml = renderToStaticMarkup(
    React.createElement(ChannelDetails, {
      isKm: false,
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
              icon: RiShoppingBag3Line,
            },
            {
              title: "Order & KHQR notifications",
              description:
                "Send payment receipts and order status updates directly via bot chat.",
              icon: RiQrCodeLine,
            },
          ],
          primaryActionLabel: "Configure",
          onPrimaryAction: () => {},
        },
      },
    })
  )

  assert.match(detailsDialogHtml, /aria-label="Close Telegram details"/)
  assert.match(detailsDialogHtml, /Channel features/)
  assert.match(detailsDialogHtml, /In-chat Mini App storefront/)
  assert.match(detailsDialogHtml, />Configure</)
  assert.match(detailsDialogHtml, /@roastco_bot/)
})
