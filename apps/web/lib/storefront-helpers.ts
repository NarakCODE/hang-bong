import type {
  StorefrontPaymentMethod,
  StorefrontPaywayConfig,
} from "@/lib/api/storefront"
import type { ProductRecord } from "@/lib/api/schemas"

export type TelegramColorScheme = "light" | "dark"
export type OrderStatusTone = "green" | "amber" | "red"

export interface StorefrontVariantInfo {
  productId: string
  productName: string
  variantTitle: string
  priceMinor: number
  availableQty: number
  imageUrl: string | null
}

export interface CartSummaryItem extends StorefrontVariantInfo {
  variantId: string
  qty: number
  lineTotalMinor: number
  note?: string
}

export interface CartSummary {
  count: number
  subtotalMinor: number
  deliveryFeeMinor: number
  totalMinor: number
  items: CartSummaryItem[]
}

export interface CartProductGroup {
  productId: string
  productName: string
  variants: readonly ProductRecord["variants"][number][]
  items: CartSummaryItem[]
  totalCount: number
  totalMinor: number
}

/**
 * The payment methods this order can use, in the order checkout lists them.
 * Empty when the shop cannot take payment: the API leaves out KHQR for a shop
 * without a QR.
 */
export function resolveCheckoutMethods(input: {
  enabledMethods: StorefrontPaywayConfig["enabledMethods"]
  walletEnabled: boolean
  codSupported: boolean
}): StorefrontPaymentMethod[] {
  const enabled = new Set(input.enabledMethods)
  const methods: StorefrontPaymentMethod[] = []
  if (enabled.has("khqr")) methods.push("khqr_direct")
  if (enabled.has("cod") && input.codSupported) methods.push("cod")
  if (enabled.has("wallet") && input.walletEnabled) methods.push("wallet")
  return methods
}

/** The customer's choice while it is still possible, otherwise the default. */
export function resolveSelectedMethod(
  methods: readonly StorefrontPaymentMethod[],
  chosen: StorefrontPaymentMethod | null
): StorefrontPaymentMethod | null {
  if (chosen && methods.includes(chosen)) return chosen
  const preferred: StorefrontPaymentMethod[] = ["khqr_direct", "wallet", "cod"]
  return preferred.find((method) => methods.includes(method)) ?? null
}

export function buildVariantLookup(
  products: readonly ProductRecord[]
): Map<string, StorefrontVariantInfo> {
  const map = new Map<string, StorefrontVariantInfo>()
  for (const product of products) {
    for (const variant of product.variants) {
      map.set(variant.id, {
        productId: product.id,
        productName: product.name,
        variantTitle: variant.title,
        priceMinor: variant.priceMinor,
        availableQty: variant.availableQty,
        imageUrl: product.imageUrl,
      })
    }
  }
  return map
}

export function filterStorefrontProducts(
  products: readonly ProductRecord[],
  opts: {
    activeCategory: string
    categories?: ReadonlyArray<{ id: string; parentId?: string | null }>
    search: string
    outOfStockBehavior: "show_badge" | "hide"
  }
): ProductRecord[] {
  const query = opts.search.trim().toLowerCase()
  const allowedCategoryIds =
    opts.activeCategory === "all"
      ? null
      : new Set<string>([
          opts.activeCategory,
          ...(opts.categories ?? [])
            .filter((cat) => cat.parentId === opts.activeCategory)
            .map((cat) => cat.id),
        ])
  return products.filter((product) => {
    if (
      allowedCategoryIds &&
      (!product.categoryId || !allowedCategoryIds.has(product.categoryId))
    ) {
      return false
    }
    const totalAvailable = product.variants.reduce(
      (sum, variant) => sum + Math.max(0, variant.availableQty),
      0
    )
    if (opts.outOfStockBehavior === "hide" && totalAvailable === 0) {
      return false
    }
    if (!query) return true
    return (
      product.name.toLowerCase().includes(query) ||
      product.nameKm.toLowerCase().includes(query) ||
      product.description.toLowerCase().includes(query)
    )
  })
}

export function computeNextCartState(
  prev: Record<string, number>,
  variantId: string,
  delta: number,
  maxQty: number
): Record<string, number> {
  const current = prev[variantId] ?? 0
  const safeMax = Math.max(0, maxQty)
  const next = Math.max(0, Math.min(safeMax, current + delta))
  if (next === 0) {
    if (!(variantId in prev)) return prev
    const copy = { ...prev }
    delete copy[variantId]
    return copy
  }
  return { ...prev, [variantId]: next }
}

export function computeSwitchedVariantCartState(
  prev: Record<string, number>,
  fromVariantId: string,
  toVariantId: string,
  toMaxQty: number
): Record<string, number> {
  if (fromVariantId === toVariantId) return prev
  const fromQty = prev[fromVariantId] ?? 0
  const safeMax = Math.max(0, toMaxQty)
  if (fromQty <= 0 || safeMax <= 0) return prev
  const merged = Math.min(safeMax, (prev[toVariantId] ?? 0) + fromQty)
  const copy = { ...prev }
  delete copy[fromVariantId]
  copy[toVariantId] = merged
  return copy
}

export function groupCartItemsByProduct(
  items: readonly CartSummaryItem[],
  products: readonly ProductRecord[]
): CartProductGroup[] {
  const productById = new Map<string, ProductRecord>()
  for (const product of products) {
    productById.set(product.id, product)
  }

  const groups: CartProductGroup[] = []
  const groupByProductId = new Map<string, CartProductGroup>()

  for (const item of items) {
    let group = groupByProductId.get(item.productId)
    if (!group) {
      const product = productById.get(item.productId)
      group = {
        productId: item.productId,
        productName: product?.name ?? item.productName,
        variants: product?.variants ?? [],
        items: [],
        totalCount: 0,
        totalMinor: 0,
      }
      groupByProductId.set(item.productId, group)
      groups.push(group)
    }
    group.items.push(item)
    group.totalCount += item.qty
    group.totalMinor += item.lineTotalMinor
  }

  return groups
}

export function computeCartSummary(
  cart: Record<string, number>,
  variantLookup: ReadonlyMap<string, StorefrontVariantInfo>,
  deliveryFeeMinor: number
): CartSummary {
  let count = 0
  let subtotalMinor = 0
  const items: CartSummaryItem[] = []

  for (const [variantId, qty] of Object.entries(cart)) {
    if (qty <= 0) continue
    const info = variantLookup.get(variantId)
    if (!info) continue
    const lineTotalMinor = info.priceMinor * qty
    count += qty
    subtotalMinor += lineTotalMinor
    items.push({
      ...info,
      variantId,
      qty,
      lineTotalMinor,
    })
  }

  const appliedDeliveryFee = count > 0 ? Math.max(0, deliveryFeeMinor) : 0
  return {
    count,
    subtotalMinor,
    deliveryFeeMinor: appliedDeliveryFee,
    totalMinor: subtotalMinor + appliedDeliveryFee,
    items,
  }
}

export function getProductCartQty(
  product: Pick<ProductRecord, "variants">,
  cart: Record<string, number>
): number {
  let total = 0
  for (const variant of product.variants) {
    const qty = cart[variant.id] ?? 0
    if (qty > 0) total += qty
  }
  return total
}

export function getProductPriceSummary(
  product: Pick<ProductRecord, "variants">
): {
  minPriceMinor: number
  hasMultiplePrices: boolean
  totalAvailable: number
} {
  if (product.variants.length === 0) {
    return { minPriceMinor: 0, hasMultiplePrices: false, totalAvailable: 0 }
  }
  let minPriceMinor = Infinity
  let maxPriceMinor = -Infinity
  let totalAvailable = 0

  for (const variant of product.variants) {
    if (variant.priceMinor < minPriceMinor) minPriceMinor = variant.priceMinor
    if (variant.priceMinor > maxPriceMinor) maxPriceMinor = variant.priceMinor
    totalAvailable += Math.max(0, variant.availableQty)
  }

  return {
    minPriceMinor: Number.isFinite(minPriceMinor) ? minPriceMinor : 0,
    hasMultiplePrices: minPriceMinor !== maxPriceMinor,
    totalAvailable,
  }
}

export function formatOrderStatusLabel(status: string): string {
  const cleaned = status.replace(/_/g, " ").trim().toLowerCase()
  if (!cleaned) return ""
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

export function getOrderStatusTone(status: string): OrderStatusTone {
  if (
    status === "paid" ||
    status === "completed" ||
    status === "preparing" ||
    status === "shipped" ||
    status === "ready_for_pickup"
  ) {
    return "green"
  }
  if (
    status === "rejected" ||
    status === "cancelled" ||
    status === "expired"
  ) {
    return "red"
  }
  return "amber"
}
