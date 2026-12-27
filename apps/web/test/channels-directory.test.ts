import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import {
  defaultAiAutoReplyConfig,
  defaultUiConfig,
  getDefaultChannelCapabilities,
} from "@hangbong/contracts"
import { RiQrCodeLine, RiShoppingBag3Line } from "@remixicon/react"
import {
  ChannelDetails,
  SettingsChannelsSection,
} from "@/components/dashboard/settings-channels-section"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import type { StoreWorkspace } from "@/lib/hangbong-types"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"
import type { StoreChannelsOverview } from "@/lib/api/channels"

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

function renderDirectory(
  overrides: Partial<StoreWorkspace> = {},
  channelsOverview?: StoreChannelsOverview
): string {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  })
  const store = makeStore(overrides)
  if (channelsOverview) {
    client.setQueryData(
      queryKeys.channels(
        createMerchantScope({ principalId: "", storeId: store.id })
      ),
      channelsOverview
    )
  }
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
  // AI auto-reply is set up under Auto-replies, not here.
  assert.doesNotMatch(disconnectedHtml, /AI auto-reply/)

  const notAvailable = groupHtml(disconnectedHtml, "Not available yet")
  assert.match(notAvailable, /Messenger/)
  assert.match(notAvailable, /Instagram/)
  assert.match(notAvailable, /WhatsApp/)
  assert.match(notAvailable, /src="\/brand\/whatsapp\.svg"/)
  assert.match(notAvailable, /Coming soon/)
  assert.doesNotMatch(notAvailable, />Connect</)

  assert.match(disconnectedHtml, /role="status" aria-live="polite"/)
  assert.match(disconnectedHtml, /data-slot="channel-icon-tile"/)
  for (const name of ["Telegram", "Messenger", "Instagram", "WhatsApp"]) {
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
  assert.match(inUse, /@roastco_bot/)
  assert.match(inUse, /@roastco_updates/)
  assert.match(inUse, /aria-label="Manage Telegram"/)
  assert.doesNotMatch(connectedHtml, /AI auto-reply/)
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

test("SettingsChannelsSection exposes Instagram under Available when enabled and In use when connected", () => {
  const store = makeStore()
  const availableHtml = renderDirectory(
    {},
    {
      connections: [],
      supportedProviders: ["telegram", "messenger", "instagram"],
      entitlements: {
        plan: "growth",
        maxConnectionsPerProvider: 5,
        activeCountsByProvider: {
          telegram: 0,
          messenger: 0,
          instagram: 0,
          whatsapp: 0,
        },
      },
      flags: {
        telegramAdapterEnabled: true,
        durableInboundEnabled: true,
        messengerEnabled: false,
        instagramEnabled: true,
      },
    }
  )

  const igAvailable = groupHtml(availableHtml, "Available")
  assert.match(igAvailable, /Instagram/)
  assert.match(igAvailable, /aria-label="Connect Instagram"/)
  assert.doesNotMatch(groupHtml(availableHtml, "Not available yet"), /Instagram/)

  const connectedHtml = renderDirectory(
    {},
    {
      connections: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          storeId: store.id,
          provider: "instagram",
          externalAccountId: "ig-acct-1",
          displayName: "Roast & Co IG",
          handle: "@roastco.ig",
          status: "active",
          capabilitiesVersion: 1,
          capabilities: getDefaultChannelCapabilities("instagram"),
          metadata: {
            linkedPageId: "page-1",
            linkedPageName: "Roast & Co Page",
          },
          lastWebhookAt: null,
          lastSyncAt: null,
          lastErrorCode: null,
          createdAt: "2026-12-27T00:00:00.000Z",
          updatedAt: "2026-12-27T00:00:00.000Z",
        },
      ],
      supportedProviders: ["telegram", "instagram"],
      entitlements: {
        plan: "growth",
        maxConnectionsPerProvider: 5,
        activeCountsByProvider: {
          telegram: 0,
          messenger: 0,
          instagram: 1,
          whatsapp: 0,
        },
      },
      flags: {
        telegramAdapterEnabled: true,
        durableInboundEnabled: true,
        messengerEnabled: false,
        instagramEnabled: true,
      },
    }
  )

  const igInUse = groupHtml(connectedHtml, "In use")
  assert.match(igInUse, /Instagram/)
  assert.match(igInUse, /@roastco\.ig/)
  assert.match(igInUse, /aria-label="Manage Instagram"/)
})
