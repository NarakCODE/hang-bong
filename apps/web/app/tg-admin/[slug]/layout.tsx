import type { Viewport } from "next"
import { TelegramWebAppScript } from "@/components/storefront/telegram-webapp-script"

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
}

export default function TmaAdminLayout({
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
