"use client"

import type { ReactNode } from "react"
import {
  RiFileListFill,
  RiFileListLine,
  RiShoppingBagFill,
  RiShoppingBagLine,
  RiShoppingCartFill,
  RiShoppingCartLine,
} from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import { triggerHaptic } from "@/components/storefront/telegram-webapp"

export type StorefrontTab = "shop" | "cart" | "order"

const TABS = [
  {
    id: "shop",
    label: "Shop",
    icon: RiShoppingBagLine,
    activeIcon: RiShoppingBagFill,
  },
  {
    id: "cart",
    label: "Cart",
    icon: RiShoppingCartLine,
    activeIcon: RiShoppingCartFill,
  },
  {
    id: "order",
    label: "Order",
    icon: RiFileListLine,
    activeIcon: RiFileListFill,
  },
] as const

/** Bar fixed to the bottom of the shop. */
export function ShopDock({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-separator-border bg-background-full pb-(--tma-safe-bottom)">
      <div className="mx-auto flex w-full max-w-lg flex-col">{children}</div>
    </div>
  )
}

/** Without `onSelect` the tabs are a placeholder while the shop loads. */
export function ShopTabs({
  active,
  cartCount,
  hasOrder,
  onSelect,
}: {
  active: StorefrontTab
  cartCount: number
  hasOrder: boolean
  onSelect?: (tab: StorefrontTab) => void
}) {
  return (
    <nav aria-label="Storefront navigation" className="grid grid-cols-3 px-2">
      {TABS.map((tab) => {
        const selected = tab.id === active
        const Icon = selected ? tab.activeIcon : tab.icon
        return (
          <button
            key={tab.id}
            type="button"
            disabled={!onSelect}
            aria-current={selected ? "page" : undefined}
            onClick={() => {
              triggerHaptic("selection")
              onSelect?.(tab.id)
            }}
            className={cx(
              "flex cursor-pointer flex-col items-center gap-0.5 rounded-2lg py-2 text-caption-1-medium transition-colors duration-150 ease-out outline-none active:bg-background-secondary-default focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset",
              selected ? "text-button-ghost-foreground" : "text-text-secondary"
            )}
          >
            <span className="relative">
              <Icon aria-hidden="true" className="size-6" />
              {tab.id === "cart" && cartCount > 0 ? (
                <span className="absolute start-4 -top-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent-600 px-1 text-caption-1-medium text-white tabular-nums ring-2 ring-background-full transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity starting:opacity-0 motion-safe:starting:scale-75">
                  {cartCount}
                </span>
              ) : null}
              {tab.id === "order" && hasOrder ? (
                <span className="absolute start-5 -top-0.5 size-2.5 rounded-full bg-accent-600 ring-2 ring-background-full transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity starting:opacity-0 motion-safe:starting:scale-75" />
              ) : null}
            </span>
            {tab.label}
          </button>
        )
      })}
    </nav>
  )
}
