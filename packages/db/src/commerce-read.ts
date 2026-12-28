import { and, asc, eq, exists, ilike, inArray, or, sql } from "drizzle-orm"

import {
  buildProductDeepLink,
  type ChannelProvider,
  type PublicCatalogItem,
} from "@hangbong/contracts"

import { getDb } from "./client.js"
import { channelConnections, categories, products, productVariants, stores, type ProductVariant } from "./schema.js"

const DEFAULT_LIMIT = 5
const MAX_LIMIT = 10

export function escapeLike(raw: string): string {
  return raw.replace(/[\\%_]/g, (match) => `\\${match}`)
}

export function shouldAutomateChannelConversation(
  conversation: {
    automationPausedAt: Date | string | null
    automationPauseExpiresAt?: Date | string | null
  } | null,
  now = new Date()
): boolean {
  if (!conversation) return true
  if (conversation.automationPausedAt === null) return true
  if (conversation.automationPauseExpiresAt != null) {
    const expiresAtMs =
      conversation.automationPauseExpiresAt instanceof Date
        ? conversation.automationPauseExpiresAt.getTime()
        : Date.parse(conversation.automationPauseExpiresAt)
    if (!Number.isNaN(expiresAtMs) && expiresAtMs <= now.getTime()) {
      return true
    }
  }
  return false
}

export async function listActiveStoreCategories(
  storeId: string
): Promise<Array<{ id: string; name: string; nameKm: string }>> {
  return getDb()
    .select({
      id: categories.id,
      name: categories.name,
      nameKm: categories.nameKm,
    })
    .from(categories)
    .where(and(eq(categories.storeId, storeId), eq(categories.active, true)))
    .orderBy(asc(categories.sortOrder), asc(categories.name))
}

export async function searchPublicCatalogItems(input: {
  storeId: string
  search?: string
  categoryId?: string
  limit?: number
  provider?: ChannelProvider
  storefrontBaseUrl?: string
}): Promise<PublicCatalogItem[]> {
  const db = getDb()
  const limit = Math.min(MAX_LIMIT, Math.max(1, input.limit ?? DEFAULT_LIMIT))

  const [store] = await db
    .select({
      slug: stores.slug,
      currency: stores.currency,
    })
    .from(stores)
    .where(eq(stores.id, input.storeId))
    .limit(1)

  if (!store) return []

  const [tgConn] = await db
    .select({ handle: channelConnections.handle })
    .from(channelConnections)
    .where(
      and(
        eq(channelConnections.storeId, input.storeId),
        eq(channelConnections.provider, "telegram"),
        eq(channelConnections.status, "active")
      )
    )
    .limit(1)

  const trimmedSearch = input.search?.trim()
  const pattern = trimmedSearch ? `%${escapeLike(trimmedSearch)}%` : null
  const searchFilter = pattern
    ? or(
        ilike(products.name, pattern),
        ilike(products.nameKm, pattern),
        exists(
          db
            .select({ one: sql`1` })
            .from(productVariants)
            .where(
              and(
                eq(productVariants.storeId, input.storeId),
                eq(productVariants.productId, products.id),
                ilike(productVariants.sku, pattern)
              )
            )
        )
      )
    : undefined

  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      nameKm: products.nameKm,
      description: products.description,
      imageUrl: products.imageUrl,
      galleryUrlsJson: products.galleryUrlsJson,
    })
    .from(products)
    .where(
      and(
        eq(products.storeId, input.storeId),
        eq(products.active, true),
        input.categoryId ? eq(products.categoryId, input.categoryId) : undefined,
        searchFilter
      )
    )
    .orderBy(asc(products.name), asc(products.id))
    .limit(limit)

  if (rows.length === 0) return []

  const variants = await db
    .select()
    .from(productVariants)
    .where(
      and(
        eq(productVariants.storeId, input.storeId),
        inArray(
          productVariants.productId,
          rows.map((row) => row.id)
        )
      )
    )
    .orderBy(asc(productVariants.createdAt), asc(productVariants.id))

  const byProduct = new Map<string, ProductVariant[]>()
  for (const variant of variants) {
    const list = byProduct.get(variant.productId) ?? []
    list.push(variant)
    byProduct.set(variant.productId, list)
  }

  const baseUrl = input.storefrontBaseUrl?.trim().replace(/\/$/, "") || null
  const botUsername = tgConn?.handle?.trim().replace(/^@+/, "") || null

  return rows.map((product) => {
    const list = byProduct.get(product.id) ?? []
    const mappedVariants = list.map((variant) => ({
      id: variant.id,
      title: variant.title,
      priceMinor: variant.priceMinor,
      currency: variant.currency,
      inStock: variant.stockQty - variant.reservedQty > 0,
    }))
    const prices = mappedVariants.map((variant) => variant.priceMinor)
    const rawImage = product.imageUrl ?? product.galleryUrlsJson?.[0] ?? null
    const imageUrl = rawImage && rawImage.startsWith("https://") ? rawImage : null

    let deepLink: string | null = null
    if (input.provider === "telegram" && botUsername) {
      deepLink = buildProductDeepLink(botUsername, product.id)
    } else if (baseUrl) {
      deepLink = `${baseUrl}/s/${encodeURIComponent(store.slug)}?product=${encodeURIComponent(product.id)}`
    }

    return {
      id: product.id,
      name: product.name,
      nameKm: product.nameKm || null,
      description: product.description ? product.description.slice(0, 240) : null,
      currency: mappedVariants[0]?.currency ?? store.currency,
      minPriceMinor: prices.length > 0 ? Math.min(...prices) : 0,
      maxPriceMinor: prices.length > 0 ? Math.max(...prices) : 0,
      inStock: mappedVariants.some((variant) => variant.inStock),
      imageUrl,
      deepLink,
      variants: mappedVariants,
    }
  })
}
