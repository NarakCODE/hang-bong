import { cache } from "react"
import type { Metadata } from "next"

import { MiniAppStorefront } from "@/components/storefront/mini-app-storefront"
import { StorefrontUnavailable } from "@/components/storefront/storefront-unavailable"
import { loadPublicStorefront } from "@/lib/api/storefront"
import { toSafeMediaUrl } from "@/lib/media-url"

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
  const title = loaded.data.store.uiConfig.displayName || loaded.data.store.name
  const description =
    loaded.data.store.uiConfig.tagline ||
    `Shop ${loaded.data.store.name} on Telegram`
  const coverUrl = toSafeMediaUrl(loaded.data.store.uiConfig.coverImageUrl)
  return {
    title,
    description,
    ...(coverUrl
      ? {
          openGraph: {
            title,
            description,
            images: [{ url: coverUrl, alt: `${title} storefront cover` }],
          },
          twitter: {
            card: "summary_large_image",
            title,
            description,
            images: [coverUrl],
          },
        }
      : {}),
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
