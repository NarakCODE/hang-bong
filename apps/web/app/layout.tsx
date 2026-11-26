import type { Metadata } from "next"
import { Geist_Mono, Kantumruy_Pro } from "next/font/google"
import localFont from "next/font/local"

import "@workspace/ui/globals.css"
import { DrawerProvider } from "@workspace/ui/components/ui/drawer"
import { ToastProvider } from "@workspace/ui/components/ui/toast"
import { TooltipProvider } from "@workspace/ui/components/ui/tooltip"
import { AdminProvider } from "@/components/admin/admin-provider"
import { HangBongProvider } from "@/components/dashboard/hangbong-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { cn } from "@workspace/ui/lib/utils"

export const metadata: Metadata = {
  title: {
    default: "HangBong",
    template: "%s | HangBong",
  },
  description:
    "HangBong — Telegram Mini App commerce & KHQR merchant dashboard for Cambodia SMEs.",
}

const geistRounded = localFont({
  src: "./fonts/GeistRounded.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-geist-rounded",
})

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
})

const kantumruyPro = Kantumruy_Pro({
  subsets: ["khmer", "latin"],
  weight: ["400", "500"],
  variable: "--font-khmer",
})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased font-sans",
        geistRounded.variable,
        kantumruyPro.variable,
        geistMono.variable
      )}
    >
      <body>
        <ThemeProvider>
          <TooltipProvider>
            <ToastProvider>
              <AdminProvider>
                <HangBongProvider>
                  {children}
                  <DrawerProvider />
                </HangBongProvider>
              </AdminProvider>
            </ToastProvider>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
