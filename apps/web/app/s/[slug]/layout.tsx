import * as React from "react"
import "@telegram-apps/telegram-ui/dist/styles.css"

import "./storefront.css"
import { TelegramWebAppScript } from "@/components/storefront/telegram-webapp-script"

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
