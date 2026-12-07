import * as React from "react"
import type { Viewport } from "next"
import "@telegram-apps/telegram-ui/dist/styles.css"

import "./storefront.css"
import { StorefrontChrome } from "@/components/storefront/storefront-chrome"
import { TelegramWebAppScript } from "@/components/storefront/telegram-webapp-script"

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121110" },
  ],
}

export default function StorefrontLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <>
      <TelegramWebAppScript />
      <StorefrontChrome />
      {children}
    </>
  )
}
