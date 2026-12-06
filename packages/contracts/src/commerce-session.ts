import { z } from "zod"

import { commerceLocaleSchema } from "./commerce-actions.js"
import {
  deliveryFeeCollectionModeSchema,
  orderFulfillmentModeSchema,
} from "./delivery.js"
import { CURRENCIES } from "./money.js"

const currencySchema = z.enum(CURRENCIES)

export const COMMERCE_SESSION_STEPS = [
  "idle",
  "browsing",
  "cart",
  "checkout_review",
  "submitted",
] as const
export const commerceSessionStepSchema = z.enum(COMMERCE_SESSION_STEPS)
export type CommerceSessionStep = z.infer<typeof commerceSessionStepSchema>

export const commerceCartLineSchema = z.object({
  variantId: z.string().uuid(),
  qty: z.number().int().min(1).max(99),
})
export type CommerceCartLine = z.infer<typeof commerceCartLineSchema>

export const commerceQuoteItemSchema = z.object({
  variantId: z.string().uuid(),
  productId: z.string().uuid(),
  name: z.string(),
  variantTitle: z.string(),
  qty: z.number().int().min(1).max(99),
  unitPriceMinor: z.number().int().nonnegative(),
  lineTotalMinor: z.number().int().nonnegative(),
})
export type CommerceQuoteItem = z.infer<typeof commerceQuoteItemSchema>

export const commerceSessionQuoteSchema = z.object({
  quoteId: z.string().min(1).max(128),
  subtotalMinor: z.number().int().nonnegative(),
  deliveryFeeMinor: z.number().int().nonnegative(),
  courierPayableFeeMinor: z.number().int().nonnegative().optional(),
  fulfillmentMode: orderFulfillmentModeSchema.optional(),
  feeCollectionMode: deliveryFeeCollectionModeSchema.optional(),
  deliveryProviderId: z.string().uuid().nullable().optional(),
  deliveryProviderName: z.string().nullable().optional(),
  deliveryRateId: z.string().uuid().nullable().optional(),
  deliveryRateName: z.string().nullable().optional(),
  deliveryRateVersion: z.number().int().positive().nullable().optional(),
  deliveryQuoteVersion: z.number().int().positive().nullable().optional(),
  totalMinor: z.number().int().nonnegative(),
  currency: currencySchema,
  cartRevision: z.number().int().nonnegative(),
  expiresAt: z.string(),
  items: z.array(commerceQuoteItemSchema),
})
export type CommerceSessionQuote = z.infer<typeof commerceSessionQuoteSchema>

export const commerceSessionStateSchema = z.object({
  revision: z.number().int().nonnegative(),
  step: commerceSessionStepSchema,
  locale: commerceLocaleSchema.nullable(),
  lastProductIds: z.array(z.string().uuid()).max(10),
  lastVariantIds: z.array(z.string().uuid()).max(10),
  cart: z.array(commerceCartLineSchema).max(25),
  pendingQuote: commerceSessionQuoteSchema.nullable(),
  updatedAt: z.string(),
})
export type CommerceSessionState = z.infer<typeof commerceSessionStateSchema>

export const MAX_CART_LINES = 25
export const MAX_CART_LINE_QTY = 99
export const MAX_LAST_RESULTS = 10

export function formatCommerceSessionKey(input: {
  storeId: string
  provider: string
  externalThreadId: string
}): string {
  return `commerce:session:${input.storeId}:${input.provider}:${input.externalThreadId}`
}

export function createEmptyCommerceSession(
  now = new Date()
): CommerceSessionState {
  return {
    revision: 0,
    step: "idle",
    locale: null,
    lastProductIds: [],
    lastVariantIds: [],
    cart: [],
    pendingQuote: null,
    updatedAt: now.toISOString(),
  }
}

function sanitizeCartLines(raw: unknown): CommerceCartLine[] {
  if (!Array.isArray(raw)) return []
  const byVariant = new Map<string, number>()
  for (const entry of raw) {
    const parsed = commerceCartLineSchema.safeParse(entry)
    if (!parsed.success) continue
    const existing = byVariant.get(parsed.data.variantId) ?? 0
    byVariant.set(
      parsed.data.variantId,
      Math.min(MAX_CART_LINE_QTY, existing + parsed.data.qty)
    )
    if (byVariant.size >= MAX_CART_LINES && !byVariant.has(parsed.data.variantId)) {
      break
    }
  }
  return Array.from(byVariant.entries()).map(([variantId, qty]) => ({
    variantId,
    qty,
  }))
}

export function sanitizeCommerceSession(raw: unknown): CommerceSessionState {
  if (!raw || typeof raw !== "object") {
    return createEmptyCommerceSession()
  }
  const obj = raw as Record<string, unknown>
  const stepParsed = commerceSessionStepSchema.safeParse(obj.step)
  const localeParsed = commerceLocaleSchema.safeParse(obj.locale)
  const quoteParsed = commerceSessionQuoteSchema.safeParse(obj.pendingQuote)
  const revision =
    typeof obj.revision === "number" &&
    Number.isInteger(obj.revision) &&
    obj.revision >= 0
      ? obj.revision
      : 0

  const lastProductIds = Array.isArray(obj.lastProductIds)
    ? obj.lastProductIds
        .filter((v): v is string => z.string().uuid().safeParse(v).success)
        .slice(0, MAX_LAST_RESULTS)
    : []
  const lastVariantIds = Array.isArray(obj.lastVariantIds)
    ? obj.lastVariantIds
        .filter((v): v is string => z.string().uuid().safeParse(v).success)
        .slice(0, MAX_LAST_RESULTS)
    : []

  return {
    revision,
    step: stepParsed.success ? stepParsed.data : "idle",
    locale: localeParsed.success ? localeParsed.data : null,
    lastProductIds,
    lastVariantIds,
    cart: sanitizeCartLines(obj.cart),
    pendingQuote: quoteParsed.success ? quoteParsed.data : null,
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
  }
}

export function applyCartLineDelta(
  session: CommerceSessionState,
  input: { variantId: string; delta: number; maxQty?: number; now?: Date }
): { session: CommerceSessionState; itemQty: number; clamped: boolean } {
  const maxQty = Math.max(0, Math.min(MAX_CART_LINE_QTY, input.maxQty ?? MAX_CART_LINE_QTY))
  const nextCart = session.cart.map((line) => ({ ...line }))
  const idx = nextCart.findIndex((line) => line.variantId === input.variantId)
  const current = idx >= 0 ? nextCart[idx]!.qty : 0
  const rawNext = Math.max(0, current + input.delta)
  const itemQty = Math.min(maxQty, rawNext)
  const clamped = rawNext > itemQty

  if (itemQty === 0) {
    if (idx >= 0) nextCart.splice(idx, 1)
  } else if (idx >= 0) {
    nextCart[idx] = { variantId: input.variantId, qty: itemQty }
  } else if (nextCart.length < MAX_CART_LINES) {
    nextCart.push({ variantId: input.variantId, qty: itemQty })
  }

  return {
    clamped,
    itemQty,
    session: {
      ...session,
      revision: session.revision + 1,
      step: nextCart.length > 0 ? "cart" : "idle",
      cart: nextCart,
      pendingQuote: null,
      updatedAt: (input.now ?? new Date()).toISOString(),
    },
  }
}

export function setCartLineQty(
  session: CommerceSessionState,
  input: { variantId: string; qty: number; maxQty?: number; now?: Date }
): { session: CommerceSessionState; itemQty: number; clamped: boolean } {
  const current =
    session.cart.find((line) => line.variantId === input.variantId)?.qty ?? 0
  return applyCartLineDelta(session, {
    variantId: input.variantId,
    delta: Math.trunc(input.qty) - current,
    maxQty: input.maxQty,
    now: input.now,
  })
}

export function setSessionBrowseResults(
  session: CommerceSessionState,
  input: {
    productIds: readonly string[]
    variantIds: readonly string[]
    now?: Date
  }
): CommerceSessionState {
  return {
    ...session,
    revision: session.revision + 1,
    step: session.cart.length > 0 ? session.step : "browsing",
    lastProductIds: input.productIds.slice(0, MAX_LAST_RESULTS),
    lastVariantIds: input.variantIds.slice(0, MAX_LAST_RESULTS),
    updatedAt: (input.now ?? new Date()).toISOString(),
  }
}

export function setSessionQuote(
  session: CommerceSessionState,
  quote: CommerceSessionQuote,
  now = new Date()
): CommerceSessionState {
  return {
    ...session,
    revision: session.revision + 1,
    step: "checkout_review",
    pendingQuote: quote,
    updatedAt: now.toISOString(),
  }
}

export function markSessionSubmitted(
  session: CommerceSessionState,
  now = new Date()
): CommerceSessionState {
  return {
    ...session,
    revision: session.revision + 1,
    step: "submitted",
    cart: [],
    pendingQuote: null,
    updatedAt: now.toISOString(),
  }
}
