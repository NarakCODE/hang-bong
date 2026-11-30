import { cache } from "react"
import type { Metadata } from "next"

import { MiniAppStorefront } from "@/components/storefront/mini-app-storefront"
import { StorefrontUnavailable } from "@/components/storefront/storefront-unavailable"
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
    return <StorefrontUnavailable message={loaded.message} />
  }

  return <MiniAppStorefront data={loaded.data} />
}
