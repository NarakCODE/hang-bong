import type { Metadata } from "next"
import { Geist_Mono, Kantumruy_Pro, Plus_Jakarta_Sans } from "next/font/google"
import localFont from "next/font/local"

import "@workspace/ui/globals.css"
import { DrawerProvider } from "@workspace/ui/components/ui/drawer"
import { ToastProvider } from "@workspace/ui/components/ui/toast"
import { TooltipProvider } from "@workspace/ui/components/ui/tooltip"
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
  display: "optional",
  variable: "--font-geist-rounded",
})

const geistMono = Geist_Mono({
  subsets: ["latin"],
  display: "optional",
  variable: "--font-geist-mono",
})

const kantumruyPro = Kantumruy_Pro({
  subsets: ["khmer", "latin"],
  weight: ["400", "500"],
  display: "optional",
  variable: "--font-khmer",
})

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500"],
  display: "optional",
  variable: "--font-wordmark",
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
        geistMono.variable,
        plusJakartaSans.variable
      )}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("theme")||"system";var r=t==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;var d=document.documentElement;d.classList.remove("light","dark");d.classList.add(r);d.style.colorScheme=r;}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        <ThemeProvider>
          <TooltipProvider>
            <ToastProvider>
              {children}
              <DrawerProvider />
            </ToastProvider>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
