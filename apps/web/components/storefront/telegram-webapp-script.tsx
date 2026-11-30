"use client"

import * as React from "react"
import Script from "next/script"

import type { TelegramWebAppWindow } from "@/components/storefront/telegram-webapp"

export function TelegramWebAppScript() {
  React.useEffect(() => {
    if (typeof window === "undefined") return
    if ((window as TelegramWebAppWindow).Telegram?.WebApp) {
      window.dispatchEvent(new Event("telegram-webapp-ready"))
    }
  }, [])

  return (
    <Script
      src="https://telegram.org/js/telegram-web-app.js"
      strategy="afterInteractive"
      onLoad={() => {
        window.dispatchEvent(new Event("telegram-webapp-ready"))
      }}
    />
  )
}
