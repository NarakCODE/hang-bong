import * as React from "react"
import type { Viewport } from "next"
import "@telegram-apps/telegram-ui/dist/styles.css"

import "./storefront.css"
import { TelegramWebAppScript } from "@/components/storefront/telegram-webapp-script"

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function StorefrontLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <>
      <TelegramWebAppScript />
      {children}
    </>
  )
}
