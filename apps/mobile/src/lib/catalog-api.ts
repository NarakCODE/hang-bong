import type {
  Currency,
  NumberedPageMeta,
  ProductListMeta,
  ProductStatusFilter,
} from '@hangbong/contracts'
import { formatMinor } from '@hangbong/contracts'
import type { QueryClient } from '@tanstack/react-query'

import { api } from './api'
import type { Tone } from './theme'

export type FulfillmentType = 'physical' | 'digital_key' | 'service'

export type StockAdjustmentReason =
  | 'restock'
  | 'damaged'
  | 'recount'
  | 'return'
  | 'order_deduction'
  | 'correction'

export type StoreDetailMinimal = {
  id: string
  name: string
  slug: string
  currency: Currency
  entitlement?: {
    plan: string
    maxProducts: number
  }
}

export type CatalogCategory = {
  id: string
  parentId: string | null
  name: string
  nameKm: string
  sortOrder: number
  active: boolean
  createdAt: string
  updatedAt: string
}

export type CatalogVariant = {
  id: string
  title: string
  sku: string
  priceMinor: number
  currency: Currency
  stockQty: number
  reservedQty: number
  availableQty: number
  lowStockThreshold: number
  barcode: string | null
  liveCode: string | null
}

export type CatalogProduct = {
  id: string
  categoryId: string | null
  name: string
  nameKm: string
  description: string
  fulfillmentType: FulfillmentType
  active: boolean
  imageLabel: string
  imageUrl: string | null
  galleryUrls: string[]
  telegramChannelMessageId: number | null
  telegramChannelPostedAt: string | null
  createdAt: string
  updatedAt: string
  variants: CatalogVariant[]
}

export type ProductPage = {
  data: CatalogProduct[]
  meta: ProductListMeta
}

export type CategoryInput = {
  name: string
  nameKm?: string
  parentId?: string | null
  sortOrder?: number
  active?: boolean
}

export type CategoryPatchInput = Partial<CategoryInput>

export type VariantInput = {
  id?: string
  title: string
  sku: string
  priceMinor: number
  stockQty?: number
  lowStockThreshold?: number
  barcode?: string | null
  liveCode?: string | null
}

export type ProductCreateInput = {
  name: string
  nameKm?: string
  description?: string
  categoryId?: string | null
  fulfillmentType: FulfillmentType
  active: boolean
  imageLabel?: string
  imageUrl?: string | null
  galleryUrls?: string[]
  postToChannel?: boolean
  variants: VariantInput[]
}

export type ProductPatchInput = {
  name?: string
  nameKm?: string
  description?: string
  categoryId?: string | null
  fulfillmentType?: FulfillmentType
  active?: boolean
  imageLabel?: string
  imageUrl?: string | null
  galleryUrls?: string[]
  postToChannel?: boolean
  variants?: VariantInput[]
}

export type StockAdjustmentInput = {
  variantId: string
  delta: number
  reason: StockAdjustmentReason
  note?: string
}

export type StockAdjustmentLog = {
  id: string
  productId: string
  variantId: string
  productName: string
  variantTitle: string
  delta: number
  resultingAvailable: number
  reason: string
  note: string | null
  actorName: string
  createdAt: string
}

export type StockAdjustmentPage = {
  data: StockAdjustmentLog[]
  meta: NumberedPageMeta
}

export type StockAdjustmentResult = {
  variantId: string
  stockQty: number
  resultingAvailable: number
}

export const FULFILLMENT_TYPES: { value: FulfillmentType; label: string }[] = [
  { value: 'physical', label: 'Physical' },
  { value: 'service', label: 'Service' },
  { value: 'digital_key', label: 'Digital' },
]

export const STOCK_ADJUSTMENT_REASONS: { value: StockAdjustmentReason; label: string }[] = [
  { value: 'restock', label: 'Restock' },
  { value: 'recount', label: 'Recount' },
  { value: 'return', label: 'Return' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'correction', label: 'Correction' },
  { value: 'order_deduction', label: 'Order deduction' },
]

export const SKU_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
export const LIVE_CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const MAX_PRICE_MINOR = 100_000_000_000

/** Generates an Idempotency-Key matching API pattern /^[A-Za-z0-9:_-]{8,128}$/. */
export function createIdempotencyKey(prefix = 'stock'): string {
  const ts = Date.now().toString(36)
  const randA = Math.random().toString(36).slice(2, 10)
  const randB = Math.random().toString(36).slice(2, 6)
  return `${prefix}_${ts}_${randA}${randB}`
}

/**
 * Safely converts a user-entered price string to integer minor units
 * using store currency rules (USD = cents, KHR = whole riels).
 */
export function parsePriceToMinor(raw: string, currency: Currency): number | null {
  const cleaned = raw.trim().replaceAll(',', '')
  if (!cleaned) return null
  if (currency === 'KHR') {
    if (!/^\d+$/.test(cleaned)) return null
    const value = Number(cleaned)
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_PRICE_MINOR) return null
    return value
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null
  const [dollarsPart = '0', centsPart = ''] = cleaned.split('.')
  const dollars = Number(dollarsPart)
  const cents = Number(centsPart.padEnd(2, '0'))
  if (!Number.isSafeInteger(dollars) || !Number.isSafeInteger(cents)) return null
  const total = dollars * 100 + cents
  if (!Number.isSafeInteger(total) || total < 0 || total > MAX_PRICE_MINOR) return null
  return total
}

export function formatMinorForInput(amountMinor: number, currency: Currency): string {
  if (currency === 'KHR') return String(amountMinor)
  const dollars = Math.trunc(amountMinor / 100)
  const cents = Math.abs(amountMinor % 100)
  return `${dollars}.${cents.toString().padStart(2, '0')}`
}

export function suggestSku(name: string): string {
  const base = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18)
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase()
  return base ? `${base}-${suffix}` : `ITEM-${suffix}`
}

export function productPriceLabel(product: CatalogProduct, fallbackCurrency: Currency): string {
  if (product.variants.length === 0) return formatMinor(0, fallbackCurrency)
  const currency = product.variants[0]?.currency ?? fallbackCurrency
  let min = product.variants[0]!.priceMinor
  let max = min
  for (const variant of product.variants) {
    if (variant.priceMinor < min) min = variant.priceMinor
    if (variant.priceMinor > max) max = variant.priceMinor
  }
  if (min === max) return formatMinor(min, currency)
  return `${formatMinor(min, currency)} – ${formatMinor(max, currency)}`
}

export function productStockSummary(product: CatalogProduct): {
  label: string
  tone: Tone
  totalAvailable: number
  totalStock: number
  totalReserved: number
} {
  const totalAvailable = product.variants.reduce((sum, v) => sum + v.availableQty, 0)
  const totalStock = product.variants.reduce((sum, v) => sum + v.stockQty, 0)
  const totalReserved = product.variants.reduce((sum, v) => sum + v.reservedQty, 0)

  if (product.fulfillmentType === 'service') {
    return {
      label: 'Service',
      tone: 'blue',
      totalAvailable,
      totalStock,
      totalReserved,
    }
  }
  if (totalAvailable <= 0) {
    return {
      label: 'Out of stock',
      tone: 'red',
      totalAvailable,
      totalStock,
      totalReserved,
    }
  }
  const hasLowVariant = product.variants.some(
    (v) => v.lowStockThreshold > 0 && v.availableQty <= v.lowStockThreshold
  )
  if (hasLowVariant) {
    return {
      label: `Low stock · ${totalAvailable}`,
      tone: 'amber',
      totalAvailable,
      totalStock,
      totalReserved,
    }
  }
  return {
    label: `${totalAvailable} in stock`,
    tone: 'green',
    totalAvailable,
    totalStock,
    totalReserved,
  }
}

export function variantStockTone(variant: CatalogVariant, fulfillmentType: FulfillmentType): Tone {
  if (fulfillmentType === 'service') return 'blue'
  if (variant.availableQty <= 0) return 'red'
  if (variant.lowStockThreshold > 0 && variant.availableQty <= variant.lowStockThreshold) {
    return 'amber'
  }
  return 'green'
}

export type OrderedCategoryItem = {
  category: CatalogCategory
  depth: 0 | 1
  parentName: string | null
}

/** Flattens 1-level nested categories in sortOrder for native pickers and lists. */
export function orderCategoriesTree(categories: CatalogCategory[]): OrderedCategoryItem[] {
  const byParent = new Map<string | null, CatalogCategory[]>()
  const byId = new Map<string, CatalogCategory>()
  for (const cat of categories) {
    byId.set(cat.id, cat)
    const key = cat.parentId && cat.parentId !== cat.id ? cat.parentId : null
    const list = byParent.get(key) ?? []
    list.push(cat)
    byParent.set(key, list)
  }
  const sortCats = (list: CatalogCategory[]) =>
    [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))

  const ordered: OrderedCategoryItem[] = []
  const visited = new Set<string>()
  const roots = sortCats(byParent.get(null) ?? [])
  for (const root of roots) {
    ordered.push({ category: root, depth: 0, parentName: null })
    visited.add(root.id)
    const children = sortCats(byParent.get(root.id) ?? [])
    for (const child of children) {
      ordered.push({ category: child, depth: 1, parentName: root.name })
      visited.add(child.id)
    }
  }
  // Keep any orphaned items visible rather than dropping them silently.
  for (const cat of sortCats(categories)) {
    if (!visited.has(cat.id)) {
      ordered.push({
        category: cat,
        depth: cat.parentId ? 1 : 0,
        parentName: cat.parentId ? (byId.get(cat.parentId)?.name ?? null) : null,
      })
    }
  }
  return ordered
}

export function fulfillmentTypeLabel(type: FulfillmentType): string {
  if (type === 'digital_key') return 'Digital key'
  if (type === 'service') return 'Service'
  return 'Physical'
}

export function stockReasonLabel(reason: string): string {
  const found = STOCK_ADJUSTMENT_REASONS.find((item) => item.value === reason)
  return found?.label ?? reason.replaceAll('_', ' ')
}

export function invalidateCatalogQueries(
  queryClient: QueryClient,
  storeId: string,
  productId?: string
): Promise<void> {
  const tasks = [
    queryClient.invalidateQueries({ queryKey: ['catalog', 'products', storeId] }),
    queryClient.invalidateQueries({ queryKey: ['catalog', 'categories', storeId] }),
    queryClient.invalidateQueries({ queryKey: ['catalog', 'stock-adjustments', storeId] }),
    queryClient.invalidateQueries({ queryKey: ['analytics', storeId] }),
  ]
  if (productId) {
    tasks.push(
      queryClient.invalidateQueries({ queryKey: ['catalog', 'product', storeId, productId] })
    )
  }
  return Promise.all(tasks).then(() => undefined)
}

export const catalogApi = {
  async getStoreDetail(storeId: string, token: string | null, signal?: AbortSignal) {
    const res = await api<{ data: StoreDetailMinimal }>(`/api/v1/stores/${storeId}`, {
      token,
      signal,
    })
    return res.data
  },

  async listCategories(storeId: string, token: string | null, signal?: AbortSignal) {
    const res = await api<{ data: CatalogCategory[] }>(
      `/api/v1/stores/${storeId}/categories`,
      { token, signal }
    )
    return res.data
  },

  async createCategory(storeId: string, token: string | null, input: CategoryInput) {
    const res = await api<{ data: CatalogCategory }>(
      `/api/v1/stores/${storeId}/categories`,
      {
        method: 'POST',
        token,
        body: {
          name: input.name.trim(),
          nameKm: (input.nameKm ?? '').trim(),
          parentId: input.parentId ?? null,
          sortOrder: input.sortOrder ?? 0,
          active: input.active ?? true,
        },
      }
    )
    return res.data
  },

  async updateCategory(
    storeId: string,
    categoryId: string,
    token: string | null,
    input: CategoryPatchInput
  ) {
    const body: Record<string, unknown> = {}
    if (input.name !== undefined) body.name = input.name.trim()
    if (input.nameKm !== undefined) body.nameKm = input.nameKm.trim()
    if (input.parentId !== undefined) body.parentId = input.parentId
    if (input.sortOrder !== undefined) body.sortOrder = input.sortOrder
    if (input.active !== undefined) body.active = input.active
    const res = await api<{ data: CatalogCategory }>(
      `/api/v1/stores/${storeId}/categories/${categoryId}`,
      { method: 'PATCH', token, body }
    )
    return res.data
  },

  async deleteCategory(storeId: string, categoryId: string, token: string | null) {
    const res = await api<{ data: { id: string; deleted: boolean } }>(
      `/api/v1/stores/${storeId}/categories/${categoryId}`,
      { method: 'DELETE', token }
    )
    return res.data
  },

  async listProducts(
    storeId: string,
    token: string | null,
    params: {
      cursor?: string | null
      limit?: number
      status?: ProductStatusFilter
      q?: string
    } = {},
    signal?: AbortSignal
  ) {
    const query = new URLSearchParams()
    query.set('limit', String(params.limit ?? 20))
    if (params.status && params.status !== 'all') query.set('status', params.status)
    if (params.q?.trim()) query.set('q', params.q.trim())
    if (params.cursor) query.set('cursor', params.cursor)
    return api<ProductPage>(`/api/v1/stores/${storeId}/products?${query.toString()}`, {
      token,
      signal,
    })
  },

  async getProduct(
    storeId: string,
    productId: string,
    token: string | null,
    signal?: AbortSignal
  ) {
    const res = await api<{ data: CatalogProduct }>(
      `/api/v1/stores/${storeId}/products/${productId}`,
      { token, signal }
    )
    return res.data
  },

  async createProduct(storeId: string, token: string | null, input: ProductCreateInput) {
    const res = await api<{ data: CatalogProduct & { channelPostError?: string | null } }>(
      `/api/v1/stores/${storeId}/products`,
      { method: 'POST', token, body: input }
    )
    return res.data
  },

  async updateProduct(
    storeId: string,
    productId: string,
    token: string | null,
    input: ProductPatchInput
  ) {
    const res = await api<{ data: CatalogProduct }>(
      `/api/v1/stores/${storeId}/products/${productId}`,
      { method: 'PATCH', token, body: input }
    )
    return res.data
  },

  async deleteProduct(storeId: string, productId: string, token: string | null) {
    const res = await api<{ data: { id: string; deleted: boolean; active?: boolean } }>(
      `/api/v1/stores/${storeId}/products/${productId}`,
      { method: 'DELETE', token }
    )
    return res.data
  },

  async listStockAdjustments(
    storeId: string,
    token: string | null,
    limit = 30,
    signal?: AbortSignal
  ) {
    const query = new URLSearchParams({ limit: String(limit) })
    return api<StockAdjustmentPage>(
      `/api/v1/stores/${storeId}/stock-adjustments?${query.toString()}`,
      { token, signal }
    )
  },

  async adjustStock(
    storeId: string,
    token: string | null,
    input: StockAdjustmentInput,
    idempotencyKey: string
  ) {
    const res = await api<{ data: StockAdjustmentResult }>(
      `/api/v1/stores/${storeId}/stock-adjustments`,
      {
        method: 'POST',
        token,
        headers: { 'Idempotency-Key': idempotencyKey },
        body: {
          variantId: input.variantId,
          delta: input.delta,
          reason: input.reason,
          ...(input.note?.trim() ? { note: input.note.trim() } : {}),
        },
      }
    )
    return res.data
  },

  async importDigitalKeys(
    storeId: string,
    variantId: string,
    token: string | null,
    keysText: string
  ) {
    const res = await api<{ data: { inserted: number; stockQty: number } }>(
      `/api/v1/stores/${storeId}/variants/${variantId}/digital-keys/bulk`,
      {
        method: 'POST',
        token,
        body: { keysText },
      }
    )
    return res.data
  },
}
