"use client"

import * as React from "react"
import type {
  BotMenuAction,
  BotMenuItem,
  BotUiConfig,
} from "@hangbong/contracts"
import {
  RiUserLine,
  RiBox3Line,
  RiGlobalLine,
  RiHeadphoneLine,
  RiLinkM,
  RiMessage2Line,
  RiShoppingBag3Line,
  RiSmartphoneLine,
  RiTranslate2,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import {
  BOT_MENU_ACTION_META,
  containsKhmer,
  getMenuItemIssues,
} from "@/components/dashboard/bot-menu-editor-helpers"
import {
  formatMoney,
  type Currency,
  type ProductRecord,
} from "@/lib/hangbong-types"
import { chipColor, type ChipTone } from "@/lib/chip-color"

export function ActionIcon({
  action,
  className = "size-4 shrink-0",
}: {
  action: BotMenuAction
  className?: string
}) {
  switch (action) {
    case "catalog":
      return <RiShoppingBag3Line aria-hidden="true" className={className} />
    case "miniapp":
      return <RiSmartphoneLine aria-hidden="true" className={className} />
    case "orders":
      return <RiBox3Line aria-hidden="true" className={className} />
    case "support":
      return <RiHeadphoneLine aria-hidden="true" className={className} />
    case "reply":
      return <RiMessage2Line aria-hidden="true" className={className} />
    case "url":
      return <RiLinkM aria-hidden="true" className={className} />
    case "profile":
      return <RiUserLine aria-hidden="true" className={className} />
    case "language":
      return <RiTranslate2 aria-hidden="true" className={className} />
    default:
      return <RiGlobalLine aria-hidden="true" className={className} />
  }
}

export function actionTone(action: BotMenuAction): {
  badge: ChipTone
  accentClass: string
  dotClass: string
} {
  const group = BOT_MENU_ACTION_META[action]?.group
  if (group === "storefront") {
    return {
      badge: "blue",
      accentClass: "text-accent-600",
      dotClass: "bg-accent-500",
    }
  }
  if (group === "custom") {
    return {
      badge: "purple",
      accentClass: "text-status-purple-text",
      dotClass: "bg-purple-500",
    }
  }
  return {
    badge: "cyan",
    accentClass: "text-status-cyan-text",
    dotClass: "bg-cyan-500",
  }
}

export function CanvasDotGrid({
  id,
  panX,
  panY,
  zoom,
  step = 24,
}: {
  id: string
  panX: number
  panY: number
  zoom: number
  step?: number
}) {
  const scaled = step * zoom
  const offsetX = ((panX % scaled) + scaled) % scaled
  const offsetY = ((panY % scaled) + scaled) % scaled
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full text-separator-border"
    >
      <defs>
        <pattern
          id={id}
          width={scaled}
          height={scaled}
          patternUnits="userSpaceOnUse"
          x={offsetX}
          y={offsetY}
        >
          <circle cx={1.5} cy={1.5} r={1.15} fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  )
}

export function NodeValidationPill({
  item,
  index,
  items,
}: {
  item: BotMenuItem
  index: number
  items: readonly BotMenuItem[]
}) {
  const issues = getMenuItemIssues(item, index, items)
  const errorMsg = issues.labelError ?? issues.replyError ?? issues.urlError
  if (errorMsg) {
    return (
      <Chip variant="caption" color="rose">
        Needs fix
      </Chip>
    )
  }
  if (issues.warnings.length > 0) {
    return (
      <Chip variant="caption" color="yellow">
        Check
      </Chip>
    )
  }
  return null
}

export function SimulatedBotReplyBubble({
  item,
  config,
  storeName,
  products,
  currency,
}: {
  item: BotMenuItem
  config: BotUiConfig
  storeName: string
  products: readonly ProductRecord[]
  currency: Currency
}) {
  const sampleProducts = React.useMemo(() => {
    const published = products.filter((p) => p.active)
    const list = (published.length > 0 ? published : products).slice(
      0,
      Math.min(config.catalogPageSize, 4)
    )
    if (list.length > 0) {
      return list.map(
        (p) =>
          `${p.name} · ${formatMoney(p.variants[0]?.priceMinor ?? 0, currency)}`
      )
    }
    return ["No published products yet"]
  }, [config.catalogPageSize, currency, products])

  return (
    <div className="flex flex-col gap-2.5 rounded-3xl border border-border-button-default bg-background-full p-4 text-body-regular text-text-primary">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium text-text-primary">
          {storeName}
        </span>
        <Chip
          variant="caption"
          color={chipColor(actionTone(item.action).badge)}
        >
          {BOT_MENU_ACTION_META[item.action].shortLabel}
        </Chip>
      </div>

      {item.action === "catalog" ? (
        <div className="flex flex-col gap-2">
          <span className="text-text-secondary">
            Showing up to {config.catalogPageSize} items (
            {config.catalogView === "image" ? "photo cards" : "compact list"}):
          </span>
          <div className="grid grid-cols-2 gap-2">
            {sampleProducts.map((prod) => (
              <div
                key={prod}
                className="truncate rounded-lg bg-background-secondary-default px-3 py-2 text-body-2-medium text-text-primary"
              >
                {prod}
              </div>
            ))}
          </div>
        </div>
      ) : item.action === "miniapp" ? (
        <div className="flex flex-col gap-2.5">
          <span className="text-text-secondary">
            Tap below to open the storefront inside Telegram:
          </span>
          <span className="inline-flex w-fit items-center gap-2 rounded-lg bg-status-blue-background px-3 py-1.5 text-body-medium text-accent-600">
            <RiSmartphoneLine aria-hidden="true" className="size-4" />
            {config.menuButtonText}
          </span>
        </div>
      ) : item.action === "orders" ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-text-secondary">Recent orders:</span>
          <div className="flex items-center justify-between rounded-lg bg-background-secondary-default px-3 py-2 text-body-2-regular">
            <span className="font-mono">#HB-2048</span>
            <span className="text-status-lime-text">Paid · Preparing</span>
          </div>
        </div>
      ) : item.action === "reply" ? (
        <p
          className={cx(
            "wrap-anywhere whitespace-pre-line text-text-primary",
            containsKhmer(item.replyText ?? "") && "leading-relaxed"
          )}
        >
          {item.replyText?.trim() || "Enter a reply message for this button."}
        </p>
      ) : item.action === "url" ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-text-secondary">Opens external link:</span>
          <span className="truncate font-mono text-body-2-regular text-accent-600">
            {item.url?.trim() || "https://..."}
          </span>
        </div>
      ) : item.action === "support" ? (
        <p
          className={cx(
            "wrap-anywhere whitespace-pre-line text-text-secondary",
            containsKhmer(config.supportText ?? "") && "leading-relaxed"
          )}
        >
          {config.supportText?.trim() ||
            "Send a message here and our team will reply."}
        </p>
      ) : item.action === "language" ? (
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-background-secondary-default px-3 py-1.5 text-body-medium">
            English
          </span>
          <span className="rounded-lg bg-background-secondary-default px-3 py-1.5 text-body-medium leading-relaxed">
            ភាសាខ្មែរ
          </span>
        </div>
      ) : (
        <span className="text-text-secondary">
          Customer name · phone · saved delivery address
        </span>
      )}
    </div>
  )
}
