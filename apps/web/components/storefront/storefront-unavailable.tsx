"use client"

import { AppRoot, Placeholder } from "@telegram-apps/telegram-ui"
import { StoreIcon } from "lucide-react"

import { useTelegramWebApp } from "@/components/storefront/telegram-webapp"
import { cn } from "@/lib/utils"

export function StorefrontUnavailable({ message }: { message: string }) {
  const tg = useTelegramWebApp()

  return (
    <AppRoot
      appearance={tg.colorScheme}
      platform={tg.platform}
      className={cn(
        "hangbong-tma flex items-center justify-center p-6",
        tg.colorScheme === "dark" && "dark"
      )}
    >
      <div className="w-full max-w-md">
        <Placeholder header="Storefront unavailable" description={message}>
          <StoreIcon aria-hidden="true" className="size-10 hangbong-tma-hint" />
        </Placeholder>
      </div>
    </AppRoot>
  )
}
