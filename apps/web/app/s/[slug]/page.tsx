import { cache } from "react"
import type { Metadata } from "next"

import { MiniAppStorefront } from "@/components/storefront/mini-app-storefront"
import { StorefrontUnavailable } from "@/components/storefront/storefront-unavailable"
import { loadPublicStorefront } from "@/lib/api/storefront"
import { toSafeMediaUrl } from "@/lib/media-url"
import { resolveShopLink } from "@/lib/shop-link"
import { readQueryParam } from "@/lib/storefront-post-tracking"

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
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const loaded = await getCachedStorefront(slug)

  if (!loaded.ok) {
    return <StorefrontUnavailable message={loaded.message} />
  }

  return (
    <MiniAppStorefront
      data={loaded.data}
      linkTarget={resolveShopLink(loaded.data.products, query)}
      postToken={readQueryParam(query, "post")}
      draftId={readQueryParam(query, "draft")}
    />
  )
}
