"use client"

import { AppRoot, Skeleton, Tabbar } from "@telegram-apps/telegram-ui"
import { ReceiptTextIcon } from "lucide-react"

import { useTelegramWebApp } from "@/components/storefront/telegram-webapp"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ShoppingBag01Icon, ShoppingCart01Icon } from "@hugeicons/core-free-icons";

export default function StorefrontLoading() {
  const tg = useTelegramWebApp()

  return (
    <AppRoot
      appearance={tg.colorScheme}
      platform={tg.platform}
      className={cn(
        "hangbong-tma",
        tg.nativeTheme && "hangbong-tma-native",
        tg.colorScheme === "dark" && "dark"
      )}
    >
      <div className="hangbong-tma-shell mx-auto flex w-full max-w-lg flex-col">
        <div className="flex items-center gap-3 px-4 pt-3 pb-2.5">
          <Skeleton visible className="size-10 shrink-0 rounded-full" />
          <div className="flex flex-col gap-1.5">
            <Skeleton visible className="h-4 w-36 rounded-md" />
            <Skeleton visible className="h-3 w-44 rounded-md" />
          </div>
        </div>

        <div className="hangbong-tma-sticky-bar flex flex-col gap-2 py-2.5">
          <div className="px-4">
            <Skeleton visible className="h-10 w-full rounded-xl" />
          </div>
          <div className="hangbong-tma-chips hangbong-tma-scroll-rail">
            <Skeleton visible className="h-8 w-14 rounded-full" />
            <Skeleton visible className="h-8 w-24 rounded-full" />
            <Skeleton visible className="h-8 w-20 rounded-full" />
            <Skeleton visible className="h-8 w-24 rounded-full" />
          </div>
        </div>

        <div className="flex items-center justify-between px-4 pt-3">
          <Skeleton visible className="h-3.5 w-20 rounded-md" />
        </div>

        <div className="grid grid-cols-2 gap-2.5 px-4 pt-2 pb-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-col overflow-hidden rounded-xl border border-border-gray bg-bg-primary"
            >
              <Skeleton visible className="aspect-square w-full" />
              <div className="flex flex-col gap-2 p-2.5">
                <Skeleton visible className="h-4 w-24 rounded-md" />
                <Skeleton visible className="h-3.5 w-14 rounded-md" />
                <Skeleton visible className="h-9 w-full rounded-lg" />
              </div>
            </div>
          ))}
        </div>

        <div className="hangbong-tma-bottom-dock">
          <div className="hangbong-tma-dock-inner">
            <Tabbar
              role="navigation"
              aria-label="Storefront navigation"
              className="hangbong-tma-tabbar"
            >
              <Tabbar.Item text="Shop" selected disabled>
                <HugeiconsIcon
                  icon={ShoppingBag01Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="size-6"
                />
              </Tabbar.Item>
              <Tabbar.Item text="Cart" disabled>
                <HugeiconsIcon
                  icon={ShoppingCart01Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="size-6"
                />
              </Tabbar.Item>
              <Tabbar.Item text="Order" disabled>
                <ReceiptTextIcon aria-hidden="true" className="size-6" />
              </Tabbar.Item>
            </Tabbar>
          </div>
        </div>
      </div>
    </AppRoot>
  )
}
