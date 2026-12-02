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
        "hangbong-tma",
        tg.nativeTheme && "hangbong-tma-native",
        tg.colorScheme === "dark" && "dark"
      )}
    >
      <div className="hangbong-tma-shell mx-auto flex w-full max-w-lg flex-col justify-center px-4">
        <Placeholder header="Storefront unavailable" description={message}>
          <StoreIcon aria-hidden="true" className="size-10" />
        </Placeholder>
      </div>
    </AppRoot>
  )
}
