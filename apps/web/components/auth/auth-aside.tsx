"use client"

import * as React from "react"
import Link from "next/link"
import { Check, PackageMinus, ShoppingBag, Star, Undo2 } from "lucide-react"

import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { cn } from "@/lib/utils"

export interface AuthAsideProps {
  logoHref?: string
}

type ActivityTone = "order" | "review" | "inventory" | "exchange"

interface MarqueeActivityItem {
  id: string
  tone: ActivityTone
  title: string
  subtitle: string
  metric: string
}

interface MarqueeColumn {
  id: string
  speed: string
  offsetClass?: string
  items: readonly MarqueeActivityItem[]
}

const BADGE_TONE_CLASS: Record<ActivityTone, string> = {
  order: "bg-green-muted-fill text-green-emphasis",
  review: "bg-amber-muted-fill text-amber-emphasis",
  inventory: "bg-orange-muted-fill text-orange-emphasis",
  exchange: "bg-cyan-muted-fill text-cyan-emphasis",
}

const BADGE_ICONS: Record<ActivityTone, React.ComponentType<{ className?: string }>> = {
  order: ShoppingBag,
  review: Star,
  inventory: PackageMinus,
  exchange: Undo2,
}

export const AUTH_MARQUEE_COLUMNS: readonly MarqueeColumn[] = [
  {
    id: "primary",
    speed: "38s",
    items: [
      {
        id: "order-3531",
        tone: "order",
        title: "New order #3531",
        subtitle: "Iced Pandan Latte · BKK1",
        metric: "$4.50",
      },
      {
        id: "review-roast",
        tone: "review",
        title: "“Paid in seconds via KHQR”",
        subtitle: "Single Origin Roast · Telegram",
        metric: "5.0",
      },
      {
        id: "order-3532",
        tone: "order",
        title: "New order #3532",
        subtitle: "Handwoven Krama · Siem Reap",
        metric: "$18.00",
      },
      {
        id: "low-stock-pepper",
        tone: "inventory",
        title: "Low stock",
        subtitle: "Kampot Black Pepper, 250g",
        metric: "4 left",
      },
      {
        id: "bulk-3533",
        tone: "order",
        title: "Bulk order #3533",
        subtitle: "Ceramic Travel Tumbler × 6",
        metric: "$96.00",
      },
    ],
  },
  {
    id: "secondary",
    speed: "46s",
    offsetClass: "mt-12",
    items: [
      {
        id: "exchange-cold-brew",
        tone: "exchange",
        title: "Order updated",
        subtitle: "Cold Brew Bottle, 500ml → 1L",
        metric: "Exchange",
      },
      {
        id: "order-3534",
        tone: "order",
        title: "New order #3534",
        subtitle: "Matcha Oat Latte · Toul Kork",
        metric: "$5.25",
      },
      {
        id: "review-croissant",
        tone: "review",
        title: "“Clear menu right in Telegram”",
        subtitle: "Morning Croissant Box",
        metric: "5.0",
      },
      {
        id: "order-3535",
        tone: "order",
        title: "New order #3535",
        subtitle: "Pour-over Dripper · Mini App",
        metric: "$24.00",
      },
      {
        id: "restock-espresso",
        tone: "inventory",
        title: "Restocked",
        subtitle: "House Espresso Blend, 1kg",
        metric: "+40",
      },
    ],
  },
] as const

export const AUTH_HIGHLIGHTS = [
  {
    title: "One stock count",
    description: "Shared by your Mini App, store bot and counter",
  },
  {
    title: "Instant KHQR verification",
    description: "Bakong payments clear without checking screenshots",
  },
  {
    title: "Two-step sign-in",
    description: "A code from your authenticator app",
  },
] as const

function MarqueeCard({ item }: { item: MarqueeActivityItem }) {
  const Icon = BADGE_ICONS[item.tone]

  return (
    <div className="flex items-center gap-3 rounded-2xl bg-bg-primary p-3 ring-1 ring-border-gray">
      <div className="relative shrink-0">
        <div
          aria-hidden="true"
          className="size-12 rounded-xl bg-bg-tertiary"
        />
        <span
          aria-hidden="true"
          className={cn(
            "absolute -end-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full ring-2 ring-bg-primary [&>svg]:size-3",
            BADGE_TONE_CLASS[item.tone]
          )}
        >
          <Icon />
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body-small-medium text-text-primary">
          {item.title}
        </span>
        <span className="truncate text-body-mini-regular text-text-secondary">
          {item.subtitle}
        </span>
      </div>
      <span className="shrink-0 font-mono text-body-small-medium text-text-primary tabular-nums">
        {item.metric}
      </span>
    </div>
  )
}

/** Light-and-dark adaptive aside panel for authentication screens displaying live commerce activity. */
export function AuthAside({ logoHref = "/" }: AuthAsideProps) {
  return (
    <aside
      aria-label="Workspace overview"
      className="relative hidden min-h-screen flex-col overflow-hidden bg-bg-secondary lg:col-span-7 lg:flex xl:col-span-8"
    >
      <div className="relative flex flex-1 flex-col justify-between gap-8 p-10 xl:p-12">
        <div className="flex items-center justify-between gap-4">
          <Link
            href={logoHref}
            aria-label="HangBong home"
            className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo className="h-5 w-auto text-text-primary" />
          </Link>

          <span className="flex items-center gap-2 rounded-full border border-border-gray bg-bg-primary px-3 py-1 text-body-mini-regular text-text-secondary">
            <span className="relative flex size-1.5" aria-hidden="true">
              <span className="relative inline-flex size-1.5 rounded-full bg-green-base" />
            </span>
            Telegram · Bakong KHQR · Mini App
          </span>
        </div>

        <div className="flex max-w-md flex-col gap-3 starting:opacity-0 transition-opacity duration-200 ease-out motion-reduce:transition-none">
          <h2 className="text-3xl leading-tight font-medium tracking-tight text-balance text-text-primary xl:text-4xl">
            Every order, payment and store in one place.
          </h2>
          <p className="max-w-prose text-base text-pretty text-text-secondary">
            Orders, Bakong KHQR verification, stock and customers for your
            Telegram storefront and branches, in one workspace.
          </p>
        </div>

        <div className="flex flex-col gap-6">
          <div className="auth-marquee-mask relative grid h-88 grid-cols-2 gap-3 overflow-hidden">
            {AUTH_MARQUEE_COLUMNS.map((column) => (
              <div
                key={column.id}
                className={cn(
                  "auth-marquee-track flex flex-col",
                  column.offsetClass
                )}
                style={{ "--speed": column.speed } as React.CSSProperties}
              >
                {[0, 1].map((pass) => (
                  <div
                    key={pass}
                    aria-hidden={pass === 1 ? "true" : undefined}
                    className="flex flex-col gap-3 pb-3"
                  >
                    {column.items.map((item) => (
                      <MarqueeCard key={`${pass}-${item.id}`} item={item} />
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-border-gray pt-5">
            {AUTH_HIGHLIGHTS.map((highlight) => (
              <div key={highlight.title} className="flex flex-col gap-1.5">
                <span
                  aria-hidden="true"
                  className="flex size-6 items-center justify-center rounded-full border border-border-gray bg-bg-primary text-text-primary"
                >
                  <Check className="size-3.5" strokeWidth={2.5} />
                </span>
                <span className="text-body-small-medium text-text-primary">
                  {highlight.title}
                </span>
                <span className="text-body-mini-regular text-text-secondary">
                  {highlight.description}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  )
}
