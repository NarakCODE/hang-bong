import type { Metadata, Viewport } from "next"
import { Geist_Mono, Kantumruy_Pro, Plus_Jakarta_Sans } from "next/font/google"
import localFont from "next/font/local"

import "@workspace/ui/globals.css"
import { DrawerProvider } from "@workspace/ui/components/ui/drawer"
import { TooltipProvider } from "@workspace/ui/components/ui/tooltip"
import { AppToaster } from "@/components/app-toaster"
import { BrowserTabController } from "@/components/browser-tab-controller"
import { QueryProvider } from "@/components/providers/query-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { isLocalRuntime, resolveBrowserTabIcons } from "@/lib/browser-tab"
import { cn } from "@workspace/ui/lib/utils"

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
}

export async function generateMetadata(): Promise<Metadata> {
  const isLocal = isLocalRuntime({ nodeEnv: process.env.NODE_ENV })
  const icons = resolveBrowserTabIcons({ isLocal })

  return {
    title: {
      default: isLocal ? "[Local] HangBong" : "HangBong",
      template: isLocal ? "[Local] %s | HangBong" : "%s | HangBong",
    },
    description:
      "HangBong — Telegram Mini App commerce & KHQR merchant dashboard for Cambodia SMEs.",
    icons: {
      icon: [
        {
          url: icons.light,
          type: "image/svg+xml",
          media: "(prefers-color-scheme: light)",
        },
        {
          url: icons.dark,
          type: "image/svg+xml",
          media: "(prefers-color-scheme: dark)",
        },
        {
          url: icons.fallback,
          type: "image/svg+xml",
        },
      ],
    },
  }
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
          <QueryProvider>
            <BrowserTabController />
            <TooltipProvider>
              {children}
              <DrawerProvider />
              <AppToaster />
            </TooltipProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
