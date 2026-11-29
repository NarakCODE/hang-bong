import { cache } from "react"
import type { Metadata } from "next"
import Script from "next/script"
import { StoreIcon } from "lucide-react"

import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { MiniAppStorefront } from "@/components/storefront/mini-app-storefront"
import { loadPublicStorefront } from "@/lib/api/storefront"

const getCachedStorefront = cache((slug: string) => loadPublicStorefront(slug))

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const loaded = await getCachedStorefront(slug)
  if (!loaded.ok) {
    return { title: "Storefront" }
  }
  return {
    title: loaded.data.store.uiConfig.displayName || loaded.data.store.name,
    description:
      loaded.data.store.uiConfig.tagline ||
      `Shop ${loaded.data.store.name} on Telegram`,
  }
}

export default async function StorefrontPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const loaded = await getCachedStorefront(slug)

  if (!loaded.ok) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg-base p-6">
        <EmptyState
          size="page"
          icon={<StoreIcon aria-hidden="true" />}
          title="Storefront unavailable"
          description={loaded.message}
        />
      </main>
    )
  }

  return (
    <>
      <Script
        src="https://telegram.org/js/telegram-web-app.js"
        strategy="afterInteractive"
      />
      <MiniAppStorefront data={loaded.data} />
    </>
  )
}
