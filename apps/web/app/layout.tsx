import type { Metadata, Viewport } from "next"
import { NextIntlClientProvider } from "next-intl"
import { getLocale, getMessages } from "next-intl/server"
import { Geist_Mono, Inter, Kantumruy_Pro, Plus_Jakarta_Sans } from "next/font/google"
import localFont from "next/font/local"

import "@workspace/ui/globals.css"
import { TooltipProvider } from "@workspace/ui/components/ui/tooltip"
import { AppToaster } from "@/components/app-toaster"
import { BrowserTabController } from "@/components/browser-tab-controller"
import { NavigationProgressBar } from "@/components/navigation-progress-bar"
import { QueryProvider } from "@/components/providers/query-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { resolveServerAppOrigin } from "@/lib/app-url"
import { APPEARANCE_INIT_SCRIPT } from "@/lib/appearance"
import { isLocalRuntime, resolveBrowserTabIcons } from "@/lib/browser-tab"
import { cn } from "@workspace/ui/lib/utils"

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#2563FF",
}

const OG_TITLE = "HangBong — Chat. Live. Orders."
const OG_DESCRIPTION =
  "One platform for Telegram, Messenger, and Instagram chats, live comment capture, and order tracking."

export async function generateMetadata(): Promise<Metadata> {
  const isLocal = isLocalRuntime({ nodeEnv: process.env.NODE_ENV })
  const icons = resolveBrowserTabIcons({ isLocal })
  const siteUrl = resolveServerAppOrigin()

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: isLocal ? "[Local] HangBong" : "HangBong",
      template: isLocal ? "[Local] %s | HangBong" : "%s | HangBong",
    },
    description: OG_DESCRIPTION,
    openGraph: {
      type: "website",
      siteName: "HangBong",
      title: OG_TITLE,
      description: OG_DESCRIPTION,
      url: siteUrl,
      images: [
        {
          url: "/og-image.png",
          width: 1200,
          height: 630,
          alt: OG_TITLE,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: OG_TITLE,
      description: OG_DESCRIPTION,
      images: [
        {
          url: "/og-image.png",
          alt: OG_TITLE,
        },
      ],
    },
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

// BoardUI pages (`.boardui` scope) use Inter.
const inter = Inter({
  subsets: ["latin"],
  display: "optional",
  variable: "--font-inter",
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const locale = await getLocale()
  const messages = await getMessages()

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={cn(
        "antialiased font-sans",
        geistRounded.variable,
        inter.variable,
        kantumruyPro.variable,
        geistMono.variable,
        plusJakartaSans.variable
      )}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: APPEARANCE_INIT_SCRIPT,
          }}
        />
      </head>
      <body className={locale === "km" ? "leading-relaxed" : undefined}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider>
            <QueryProvider>
              <BrowserTabController />
              <TooltipProvider>
                <NavigationProgressBar />
                {children}
                <AppToaster />
              </TooltipProvider>
            </QueryProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
