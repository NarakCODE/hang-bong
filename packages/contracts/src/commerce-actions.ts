import { z } from "zod"

import { CURRENCIES } from "./money.js"

const currencySchema = z.enum(CURRENCIES)

export const COMMERCE_LOCALES = ["km", "en"] as const
export const commerceLocaleSchema = z.enum(COMMERCE_LOCALES)
export type CommerceLocale = z.infer<typeof commerceLocaleSchema>

export const COMMERCE_ACTORS = ["customer", "merchant", "system"] as const
export const commerceActorSchema = z.enum(COMMERCE_ACTORS)
export type CommerceActor = z.infer<typeof commerceActorSchema>

export const COMMERCE_SOURCES = ["channel", "storefront", "merchant"] as const
export const commerceSourceSchema = z.enum(COMMERCE_SOURCES)
export type CommerceSource = z.infer<typeof commerceSourceSchema>

export const commerceContextSchema = z.object({
  storeId: z.string().uuid(),
  connectionId: z.string().uuid().optional(),
  conversationId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  actor: commerceActorSchema,
  locale: commerceLocaleSchema,
  source: commerceSourceSchema,
  requestId: z.string().min(1).max(128),
})
export type CommerceContext = z.infer<typeof commerceContextSchema>

export const commerceActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("catalog.browse"),
    cursor: z.string().min(1).max(256).optional(),
    categoryId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal("catalog.categories"),
  }),
  z.object({
    type: z.literal("catalog.search"),
    query: z.string().trim().min(1).max(80),
    cursor: z.string().min(1).max(256).optional(),
  }),
  z.object({
    type: z.literal("catalog.detail"),
    productId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("catalog.availability"),
    query: z.string().trim().max(80).optional(),
    productId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal("cart.view"),
  }),
  z.object({
    type: z.literal("cart.add"),
    variantId: z.string().uuid(),
    quantity: z.number().int().min(1).max(99),
    expectedRevision: z.string().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("cart.setQuantity"),
    variantId: z.string().uuid(),
    quantity: z.number().int().min(0).max(99),
    expectedRevision: z.string().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("cart.remove"),
    variantId: z.string().uuid(),
    expectedRevision: z.string().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("checkout.review"),
  }),
  z.object({
    type: z.literal("checkout.confirm"),
    quoteId: z.string().min(1).max(128),
    expectedRevision: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal("orders.list"),
  }),
  z.object({
    type: z.literal("orders.track"),
    reference: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal("support.request"),
  }),
  z.object({
    type: z.literal("help.show"),
  }),
])
export type CommerceAction = z.infer<typeof commerceActionSchema>

export const publicCatalogVariantSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  priceMinor: z.number().int().nonnegative(),
  currency: currencySchema,
  inStock: z.boolean(),
})
export type PublicCatalogVariant = z.infer<typeof publicCatalogVariantSchema>

export const publicCatalogItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  nameKm: z.string().nullable(),
  description: z.string().nullable(),
  currency: currencySchema,
  minPriceMinor: z.number().int().nonnegative(),
  maxPriceMinor: z.number().int().nonnegative(),
  inStock: z.boolean(),
  imageUrl: z.string().nullable(),
  deepLink: z.string().nullable(),
  variants: z.array(publicCatalogVariantSchema),
})
export type PublicCatalogItem = z.infer<typeof publicCatalogItemSchema>

export const commerceSemanticResponseSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("productList"),
    items: z.array(publicCatalogItemSchema),
    categoryId: z.string().uuid().optional(),
    nextCursor: z.string().nullable().optional(),
  }),
  z.object({
    kind: z.literal("productDetail"),
    item: publicCatalogItemSchema,
  }),
  z.object({
    kind: z.literal("categories"),
    items: z.array(
      z.object({
        id: z.string().uuid(),
        name: z.string(),
        nameKm: z.string().nullable(),
      })
    ),
  }),
  z.object({
    kind: z.literal("clarification"),
    prompt: z.string(),
  }),
  z.object({
    kind: z.literal("handover"),
    message: z.string(),
  }),
  z.object({
    kind: z.literal("unavailable"),
    reason: z.string(),
  }),
  z.object({
    kind: z.literal("policyBlocked"),
    code: z.string(),
    reason: z.string(),
  }),
])
export type CommerceSemanticResponse = z.infer<
  typeof commerceSemanticResponseSchema
>

const STAFF_ONLY_COMMANDS = new Set(["khqr", "approve", "reject", "refund"])
const MAX_COMMAND_INPUT_LEN = 200
const MAX_QUERY_LEN = 80

function normalizeCommandText(raw: string): string {
  return raw.normalize("NFKC").replace(/\s+/g, " ").trim()
}

export function parseCommerceCommand(
  rawText: string | null | undefined,
  options?: { allowPlainKeywords?: boolean }
): CommerceAction | null {
  if (!rawText) return null
  const normalized = normalizeCommandText(rawText)
  if (!normalized || normalized.length > MAX_COMMAND_INPUT_LEN) {
    return null
  }

  if (normalized.startsWith("/")) {
    const spaceIdx = normalized.indexOf(" ")
    const rawCmd =
      spaceIdx === -1 ? normalized.slice(1) : normalized.slice(1, spaceIdx)
    const cmd = rawCmd.split("@")[0]?.toLowerCase() ?? ""
    if (!cmd || STAFF_ONLY_COMMANDS.has(cmd)) return null

    const arg =
      spaceIdx === -1 ? "" : normalized.slice(spaceIdx + 1).trim().slice(0, MAX_QUERY_LEN)

    if (cmd === "products" || cmd === "catalog") {
      return arg
        ? { type: "catalog.search", query: arg }
        : { type: "catalog.browse" }
    }
    if (cmd === "categories") return { type: "catalog.categories" }
    if (cmd === "search" || cmd === "s") {
      return arg ? { type: "catalog.search", query: arg } : null
    }
    if (cmd === "stock") {
      return arg
        ? { type: "catalog.availability", query: arg }
        : { type: "catalog.availability" }
    }
    if (cmd === "cart") return { type: "cart.view" }
    if (cmd === "checkout") return { type: "checkout.review" }
    if (cmd === "orders") return { type: "orders.list" }
    if (cmd === "track") {
      return arg ? { type: "orders.track", reference: arg.slice(0, 64) } : null
    }
    if (cmd === "support") return { type: "support.request" }
    if (cmd === "help" || cmd === "start") return { type: "help.show" }
    return null
  }

  if (options?.allowPlainKeywords === false) return null

  const lower = normalized.toLowerCase()
  if (
    lower === "products" ||
    lower === "catalog" ||
    lower === "shop" ||
    normalized === "មើលផលិតផល" ||
    normalized === "ទំនិញ"
  ) {
    return { type: "catalog.browse" }
  }
  if (lower === "categories" || normalized === "ប្រភេទ" || normalized === "ប្រភេទទំនិញ") {
    return { type: "catalog.categories" }
  }
  if (normalized === "មានស្តុកអត់" || lower === "stock") {
    return { type: "catalog.availability" }
  }
  if (lower === "cart" || normalized === "កន្ត្រក") return { type: "cart.view" }
  if (lower === "orders" || normalized === "ការបញ្ជាទិញ") return { type: "orders.list" }
  if (lower === "support" || normalized === "ជំនួយ") return { type: "support.request" }
  if (lower === "help" || normalized === "ជួយ") return { type: "help.show" }
  return null
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type SessionActionContext = {
  step: "idle" | "browsing" | "cart" | "checkout_review" | "submitted"
  lastVariantIds: readonly string[]
  cartVariantIds: readonly string[]
  pendingQuote: { quoteId: string; cartRevision: number } | null
  revision: number
}

export function resolveCommerceInput(
  rawText: string | null | undefined,
  session?: SessionActionContext,
  options?: { allowPlainKeywords?: boolean }
): CommerceAction | null {
  const base = parseCommerceCommand(rawText, options)
  if (base) return base
  if (!rawText) return null

  const normalized = normalizeCommandText(rawText)
  if (!normalized || normalized.length > MAX_COMMAND_INPUT_LEN) return null
  const lower = normalized.toLowerCase()

  if (normalized.startsWith("/")) {
    const parts = normalized.slice(1).split(" ")
    const cmd = parts[0]?.split("@")[0]?.toLowerCase() ?? ""
    if (!cmd || STAFF_ONLY_COMMANDS.has(cmd)) return null

    if (cmd === "add" && parts[1]) {
      const target = parts[1].trim()
      const qtyRaw = parts[2] ? Number.parseInt(parts[2], 10) : 1
      const quantity =
        Number.isInteger(qtyRaw) && qtyRaw >= 1 ? Math.min(99, qtyRaw) : 1

      let variantId: string | undefined
      if (UUID_REGEX.test(target)) {
        variantId = target
      } else if (/^\d+$/.test(target) && session) {
        const index = Number.parseInt(target, 10) - 1
        if (index >= 0 && index < session.lastVariantIds.length) {
          variantId = session.lastVariantIds[index]
        }
      }
      if (!variantId) return null
      return {
        type: "cart.add",
        variantId,
        quantity,
        expectedRevision: session ? String(session.revision) : undefined,
      }
    }

    if ((cmd === "remove" || cmd === "rem") && parts[1]) {
      const target = parts[1].trim()
      let variantId: string | undefined
      if (UUID_REGEX.test(target)) {
        variantId = target
      } else if (/^\d+$/.test(target) && session) {
        const index = Number.parseInt(target, 10) - 1
        if (index >= 0 && index < session.cartVariantIds.length) {
          variantId = session.cartVariantIds[index]
        } else if (index >= 0 && index < session.lastVariantIds.length) {
          variantId = session.lastVariantIds[index]
        }
      }
      if (!variantId) return null
      return {
        type: "cart.remove",
        variantId,
        expectedRevision: session ? String(session.revision) : undefined,
      }
    }

    if (cmd === "confirm" && session?.pendingQuote) {
      return {
        type: "checkout.confirm",
        quoteId: session.pendingQuote.quoteId,
        expectedRevision: String(session.revision),
      }
    }
    return null
  }

  if (
    session?.step === "checkout_review" &&
    session.pendingQuote &&
    (lower === "confirm" || normalized === "បញ្ជាក់")
  ) {
    return {
      type: "checkout.confirm",
      quoteId: session.pendingQuote.quoteId,
      expectedRevision: String(session.revision),
    }
  }

  return null
}

export function parseCommercePostback(
  payload: string | null | undefined,
  session?: SessionActionContext
): CommerceAction | null {
  if (!payload) return null
  const trimmed = payload.trim()
  if (!trimmed || trimmed.length > 160) return null

  if (trimmed === "hb:products") return { type: "catalog.browse" }
  if (trimmed === "hb:categories") return { type: "catalog.categories" }
  if (trimmed === "hb:cart") return { type: "cart.view" }
  if (trimmed === "hb:checkout") return { type: "checkout.review" }
  if (trimmed === "hb:support") return { type: "support.request" }

  if (trimmed.startsWith("hb:add:")) {
    const [, , variantId, qtyStr] = trimmed.split(":")
    if (!variantId || !UUID_REGEX.test(variantId)) return null
    const parsedQty = qtyStr ? Number.parseInt(qtyStr, 10) : 1
    const quantity =
      Number.isInteger(parsedQty) && parsedQty >= 1
        ? Math.min(99, parsedQty)
        : 1
    return {
      type: "cart.add",
      variantId,
      quantity,
      expectedRevision: session ? String(session.revision) : undefined,
    }
  }

  if (trimmed.startsWith("hb:rem:")) {
    const variantId = trimmed.slice("hb:rem:".length).trim()
    if (!UUID_REGEX.test(variantId)) return null
    return {
      type: "cart.remove",
      variantId,
      expectedRevision: session ? String(session.revision) : undefined,
    }
  }

  if (trimmed.startsWith("hb:confirm:")) {
    const [, , quoteId, expectedRevision] = trimmed.split(":")
    if (!quoteId || !expectedRevision) return null
    return {
      type: "checkout.confirm",
      quoteId,
      expectedRevision,
    }
  }

  return parseCommerceCommand(trimmed, { allowPlainKeywords: false })
}
