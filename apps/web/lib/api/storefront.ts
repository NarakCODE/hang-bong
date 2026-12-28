"use server"

import {
  PAYWAY_METHODS,
  checkoutFlowModeSchema,
  deliveryQuoteExpectationSchema,
  deliveryZoneSchema,
  publicStoreDeliverySchema,
  publicStoreQrAccountSchema,
  slipBodySchema,
  structuredLocationSnapshotSchema,
  type StructuredLocationInputDto,
  uiConfigSchema,
} from "@hangbong/contracts"
import { z } from "zod"

import {
  categorySchema,
  orderSchema,
  productSchema,
  type OrderRecord,
} from "@/lib/api/schemas"
import { apiBaseUrl } from "@/lib/auth/dal"

const API_TIMEOUT_MS = 15_000

const storefrontStoreSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  location: z.string().nullable().optional(),
  locationDetail: structuredLocationSnapshotSchema.nullable().optional(),
  currency: z.enum(["USD", "KHR"]),
  logoUrl: z.string().nullable(),
  botUsername: z.string().nullable(),
  supportHandle: z.string().nullable(),
  uiConfig: uiConfigSchema,
  checkoutFlowMode: checkoutFlowModeSchema.optional().default("mini_app"),
  walletEnabled: z.boolean(),
  deliveryFeeMinor: z.number().int(),
})

const storefrontPaywaySchema = z.object({
  enabledMethods: z.array(z.enum(PAYWAY_METHODS)),
  usdToKhrRate: z.number().int().positive(),
  allowDeposits: z.boolean(),
  defaultDepositPercent: z.number().int().min(1).max(99),
})

export type StorefrontPaywayConfig = z.infer<typeof storefrontPaywaySchema>
export type StorefrontPaymentMethod =
  | "khqr_direct"
  | "aba_payway"
  | "cod"
  | "wallet"

const publicStorefrontSchema = z.object({
  store: storefrontStoreSchema,
  categories: z.array(categorySchema),
  products: z.array(productSchema),
  deliveryZones: z.array(deliveryZoneSchema).optional().default([]),
  delivery: publicStoreDeliverySchema.optional(),
  payway: storefrontPaywaySchema.optional(),
  qrAccounts: z.array(publicStoreQrAccountSchema).optional().default([]),
})

export type PublicStorefrontData = z.infer<typeof publicStorefrontSchema>

type StorefrontResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string }

function extractError(payload: unknown, fallback: string): string {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    payload.error &&
    typeof payload.error === "object" &&
    "message" in payload.error &&
    typeof payload.error.message === "string"
  ) {
    return payload.error.message
  }
  return fallback
}

export async function loadPublicStorefront(
  slug: string
): Promise<StorefrontResult<PublicStorefrontData>> {
  try {
    const response = await fetch(
      `${apiBaseUrl()}/api/v1/storefront/${encodeURIComponent(slug)}/catalog`,
      {
        headers: { accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      }
    )
    const payload = (await response.json().catch(() => null)) as unknown
    if (!response.ok) {
      return {
        ok: false,
        message: extractError(payload, "This store is not available."),
      }
    }
    const parsed = z
      .object({ data: publicStorefrontSchema })
      .safeParse(payload)
    if (!parsed.success) {
      return { ok: false, message: "Storefront data could not be loaded." }
    }
    return { ok: true, data: parsed.data.data }
  } catch {
    return { ok: false, message: "HangBong API is unavailable." }
  }
}

async function tmaPost<T>(
  path: string,
  initData: string,
  schema: z.ZodType<T>,
  body?: unknown,
  idempotent = false
): Promise<StorefrontResult<T>> {
  if (!initData.trim()) {
    return {
      ok: false,
      message: "Open this shop from Telegram after sending /start to the bot.",
    }
  }
  const headers = new Headers({
    accept: "application/json",
    authorization: `tma ${initData.trim()}`,
  })
  if (body !== undefined) headers.set("content-type", "application/json")
  if (idempotent) headers.set("idempotency-key", crypto.randomUUID())

  try {
    const response = await fetch(`${apiBaseUrl()}${path}`, {
      method: "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    const payload = (await response.json().catch(() => null)) as unknown
    if (!response.ok) {
      return {
        ok: false,
        message: extractError(payload, "Request failed."),
      }
    }
    const parsed = z.object({ data: schema }).safeParse(payload)
    if (!parsed.success) {
      return { ok: false, message: "Unexpected API response." }
    }
    return { ok: true, data: parsed.data.data }
  } catch {
    return { ok: false, message: "HangBong API is unavailable." }
  }
}

export async function createStorefrontOrder(
  slug: string,
  initData: string,
  input: {
    items: Array<{ variantId: string; qty: number; note?: string }>
    paymentMethod: StorefrontPaymentMethod
    qrAccountId?: string
    fulfillmentMode?: "delivery" | "pickup"
    deliveryProviderId?: string
    deliveryRateId?: string
    deliveryZoneId?: string
    deliveryQuote?: z.input<typeof deliveryQuoteExpectationSchema>
    phone?: string
    address?: string
    deliveryLocation?: StructuredLocationInputDto
    note?: string
  }
): Promise<StorefrontResult<OrderRecord>> {
  return tmaPost(
    `/api/v1/storefront/${encodeURIComponent(slug)}/orders`,
    initData,
    orderSchema,
    input,
    true
  )
}

export async function checkStorefrontOrderPayment(
  slug: string,
  initData: string,
  orderId: string
): Promise<StorefrontResult<OrderRecord>> {
  return tmaPost(
    `/api/v1/storefront/${encodeURIComponent(slug)}/orders/${encodeURIComponent(orderId)}/check-payment`,
    initData,
    orderSchema
  )
}

const walletSummarySchema = z.object({
  id: z.uuid(),
  currency: z.enum(["USD", "KHR"]),
  balanceMinor: z.number().int(),
  balanceLabel: z.string(),
})

export type WalletSummary = z.infer<typeof walletSummarySchema>

export async function getStorefrontWallet(
  slug: string,
  initData: string
): Promise<StorefrontResult<WalletSummary>> {
  if (!initData.trim()) {
    return {
      ok: false,
      message: "Open this shop from Telegram after sending /start to the bot.",
    }
  }
  try {
    const response = await fetch(
      `${apiBaseUrl()}/api/v1/storefront/${encodeURIComponent(slug)}/wallet`,
      {
        headers: {
          accept: "application/json",
          authorization: `tma ${initData.trim()}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      }
    )
    const payload = (await response.json().catch(() => null)) as unknown
    if (!response.ok) {
      return {
        ok: false,
        message: extractError(payload, "Could not load wallet."),
      }
    }
    const parsed = z.object({ data: walletSummarySchema }).safeParse(payload)
    if (!parsed.success) {
      return { ok: false, message: "Unexpected wallet response." }
    }
    return { ok: true, data: parsed.data.data }
  } catch {
    return { ok: false, message: "HangBong API is unavailable." }
  }
}

export async function cancelStorefrontOrder(
  slug: string,
  initData: string,
  orderId: string
): Promise<StorefrontResult<OrderRecord>> {
  return tmaPost(
    `/api/v1/storefront/${encodeURIComponent(slug)}/orders/${encodeURIComponent(orderId)}/cancel`,
    initData,
    orderSchema
  )
}

export async function uploadStorefrontOrderSlip(
  slug: string,
  initData: string,
  orderId: string,
  input: z.input<typeof slipBodySchema> & {
    transactionRef?: string
    senderBankName?: string
  }
): Promise<StorefrontResult<OrderRecord>> {
  return tmaPost(
    `/api/v1/storefront/${encodeURIComponent(slug)}/orders/${encodeURIComponent(orderId)}/slip`,
    initData,
    orderSchema,
    input
  )
}

const activeDraftSchema = z.object({
  draftId: z.string().uuid().nullable(),
  items: z.array(
    z.object({
      variantId: z.string().uuid(),
      qty: z.number().int().min(1).max(99),
      note: z.string().optional(),
    })
  ),
})

const savedDraftResponseSchema = z.object({
  draftId: z.string().uuid().nullable(),
  itemCount: z.number().int().nonnegative(),
  stage: z.string(),
})

export async function getActiveStorefrontDraft(
  slug: string,
  initData: string
): Promise<StorefrontResult<z.infer<typeof activeDraftSchema>>> {
  if (!initData.trim()) {
    return { ok: false, message: "Telegram session required." }
  }
  try {
    const response = await fetch(
      `${apiBaseUrl()}/api/v1/storefront/${encodeURIComponent(slug)}/drafts/active`,
      {
        headers: {
          accept: "application/json",
          authorization: `tma ${initData.trim()}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      }
    )
    const payload = (await response.json().catch(() => null)) as unknown
    if (!response.ok) {
      return { ok: false, message: extractError(payload, "Could not load draft.") }
    }
    const parsed = z.object({ data: activeDraftSchema }).safeParse(payload)
    if (!parsed.success) {
      return { ok: false, message: "Unexpected draft response." }
    }
    return { ok: true, data: parsed.data.data }
  } catch {
    return { ok: false, message: "HangBong API is unavailable." }
  }
}

export async function clearStorefrontDraft(
  slug: string,
  initData: string
): Promise<StorefrontResult<null>> {
  try {
    const response = await fetch(
      `${apiBaseUrl()}/api/v1/storefront/${encodeURIComponent(slug)}/drafts/active`,
      {
        method: "DELETE",
        headers: {
          accept: "application/json",
          authorization: `tma ${initData.trim()}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      }
    )
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as unknown
      return {
        ok: false,
        message: extractError(payload, "Could not clear your cart. Try again."),
      }
    }
    return { ok: true, data: null }
  } catch {
    return { ok: false, message: "HangBong API is unavailable." }
  }
}

export async function saveStorefrontDraft(
  slug: string,
  initData: string,
  input: {
    items: Array<{ variantId: string; qty: number; note?: string }>
  }
): Promise<StorefrontResult<z.infer<typeof savedDraftResponseSchema>>> {
  return tmaPost(
    `/api/v1/storefront/${encodeURIComponent(slug)}/drafts`,
    initData,
    savedDraftResponseSchema,
    input,
    true
  )
}
