import type { Metadata, Viewport } from "next"
import { NextIntlClientProvider } from "next-intl"
import { getLocale, getMessages } from "next-intl/server"
import { Geist, Geist_Mono, Inter, Kantumruy_Pro } from "next/font/google"

import "@workspace/ui/globals.css"
import { AppToaster } from "@/components/app-toaster"
import { BrowserTabController } from "@/components/browser-tab-controller"
import { NavigationProgressBar } from "@/components/navigation-progress-bar"
import { QueryProvider } from "@/components/providers/query-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { resolveServerAppOrigin } from "@/lib/app-url"
import { APPEARANCE_INIT_SCRIPT } from "@/lib/appearance"
import { isLocalRuntime, resolveBrowserTabIcons } from "@/lib/browser-tab"
import { cx } from "@workspace/ui/utils/cx"

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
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

const geist = Geist({
  subsets: ["latin"],
  weight: ["600"],
  display: "optional",
  variable: "--font-wordmark",
})

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()])

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={cx(
        "antialiased font-sans",
        inter.variable,
        kantumruyPro.variable,
        geistMono.variable,
        geist.variable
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
              <NavigationProgressBar />
              {children}
              <AppToaster />
            </QueryProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
