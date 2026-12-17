"use client"

import * as React from "react"
import type { BotMenuAction, BotMenuItem, BotUiConfig } from "@hangbong/contracts"
import {
  GlobeIcon,
  HeadphonesIcon,
  LanguagesIcon,
  Link2Icon,
  MessageSquareTextIcon,
  PackageIcon,
  ShoppingBagIcon,
  SmartphoneIcon,
  UserIcon,
} from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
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
import { cn } from "@/lib/utils"

export function ActionIcon({
  action,
  className = "size-4 shrink-0",
}: {
  action: BotMenuAction
  className?: string
}) {
  switch (action) {
    case "catalog":
      return <ShoppingBagIcon aria-hidden="true" className={className} />
    case "miniapp":
      return <SmartphoneIcon aria-hidden="true" className={className} />
    case "orders":
      return <PackageIcon aria-hidden="true" className={className} />
    case "support":
      return <HeadphonesIcon aria-hidden="true" className={className} />
    case "reply":
      return <MessageSquareTextIcon aria-hidden="true" className={className} />
    case "url":
      return <Link2Icon aria-hidden="true" className={className} />
    case "profile":
      return <UserIcon aria-hidden="true" className={className} />
    case "language":
      return <LanguagesIcon aria-hidden="true" className={className} />
    default:
      return <GlobeIcon aria-hidden="true" className={className} />
  }
}

export function actionTone(action: BotMenuAction): {
  badge: BadgeType
  accentClass: string
  dotClass: string
} {
  const group = BOT_MENU_ACTION_META[action]?.group
  if (group === "storefront") {
    return {
      badge: "blue",
      accentClass: "text-blue-emphasis",
      dotClass: "bg-blue-base",
    }
  }
  if (group === "custom") {
    return {
      badge: "purple",
      accentClass: "text-purple-emphasis",
      dotClass: "bg-purple-base",
    }
  }
  return {
    badge: "cyan",
    accentClass: "text-cyan-emphasis",
    dotClass: "bg-cyan-base",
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
      className="pointer-events-none absolute inset-0 size-full text-border-gray"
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
    return <Badge title="Needs fix" type="red" />
  }
  if (issues.warnings.length > 0) {
    return <Badge title="Check" type="amber" />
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
    <div className="flex flex-col gap-2.5 rounded-xl border border-border-gray bg-bg-primary p-4 text-body-small-regular text-text-primary">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium text-text-primary">
          {storeName}
        </span>
        <Badge
          title={BOT_MENU_ACTION_META[item.action].shortLabel}
          type={actionTone(item.action).badge}
        />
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
                className="truncate rounded-lg bg-bg-secondary px-3 py-2 text-body-mini-medium text-text-primary"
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
          <span className="inline-flex w-fit items-center gap-2 rounded-lg bg-blue-muted-fill px-3 py-1.5 text-body-small-medium text-blue-emphasis">
            <SmartphoneIcon aria-hidden="true" className="size-4" />
            {config.menuButtonText}
          </span>
        </div>
      ) : item.action === "orders" ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-text-secondary">Recent orders:</span>
          <div className="flex items-center justify-between rounded-lg bg-bg-secondary px-3 py-2 text-body-mini-regular">
            <span className="font-mono">#HB-2048</span>
            <span className="text-green-emphasis">Paid · Preparing</span>
          </div>
        </div>
      ) : item.action === "reply" ? (
        <p
          className={cn(
            "wrap-anywhere whitespace-pre-line text-text-primary",
            containsKhmer(item.replyText ?? "") && "leading-relaxed"
          )}
        >
          {item.replyText?.trim() || "Enter a reply message for this button."}
        </p>
      ) : item.action === "url" ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-text-secondary">Opens external link:</span>
          <span className="truncate font-mono text-body-mini-regular text-blue-emphasis">
            {item.url?.trim() || "https://..."}
          </span>
        </div>
      ) : item.action === "support" ? (
        <p
          className={cn(
            "wrap-anywhere whitespace-pre-line text-text-secondary",
            containsKhmer(config.supportText ?? "") && "leading-relaxed"
          )}
        >
          {config.supportText?.trim() ||
            "Send a message here and our team will reply."}
        </p>
      ) : item.action === "language" ? (
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-bg-secondary px-3 py-1.5 text-body-small-medium">
            English
          </span>
          <span className="rounded-lg bg-bg-secondary px-3 py-1.5 text-body-small-medium leading-relaxed">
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
