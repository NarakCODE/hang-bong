"use client"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { cx } from "@workspace/ui/utils/cx"
import { ShopDock, ShopTabs } from "@/components/storefront/shop-dock"
import { TelegramAppShell } from "@/components/storefront/telegram-app-shell"

export default function StorefrontLoading() {
  return (
    <TelegramAppShell>
      <div
        role="status"
        aria-label="Loading store"
        className="flex flex-col gap-3 px-4 pt-3"
      >
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-lg" />
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-44" />
          </div>
        </div>
        <Skeleton className="h-9 w-full rounded-2lg" />
        <div className="flex gap-2 overflow-hidden">
          {["w-12", "w-24", "w-20", "w-24"].map((width, index) => (
            <Skeleton
              key={index}
              className={cx("h-8 shrink-0 rounded-full", width)}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 pt-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="aspect-square w-full rounded-2xl" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-full rounded-lg" />
            </div>
          ))}
        </div>
      </div>
      <ShopDock>
        <ShopTabs active="shop" cartCount={0} hasOrder={false} />
      </ShopDock>
    </TelegramAppShell>
  )
}
