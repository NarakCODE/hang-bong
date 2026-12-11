"use server"

import { z } from "zod"

import {
  tmaAdminFulfillOrderBodySchema,
  tmaAdminVerifySlipBodySchema,
} from "@hangbong/contracts"
import { apiBaseUrl, applyNgrokBypassHeader } from "@/lib/auth/dal"

const API_TIMEOUT_MS = 15_000

const tmaAdminMetaSchema = z.object({
  name: z.string(),
  slug: z.string(),
  logoUrl: z.string().nullable(),
  currency: z.enum(["USD", "KHR"]),
  botConnected: z.boolean(),
})

const tmaAdminOverviewSchema = z.object({
  store: z.object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    currency: z.enum(["USD", "KHR"]),
    logoUrl: z.string().nullable(),
  }),
  staff: z.object({
    displayName: z.string(),
    role: z.string(),
    permissions: z.object({
      canVerifyPayment: z.boolean(),
      canFulfill: z.boolean(),
      canViewCatalog: z.boolean(),
    }),
  }),
  metrics: z.object({
    todayPaidRevenueMinor: z.number().int(),
    todayPaidRevenueLabel: z.string(),
    todayPaidOrders: z.number().int(),
    awaitingVerificationCount: z.number().int(),
    pendingFulfillmentCount: z.number().int(),
    lowStockCount: z.number().int(),
  }),
})

const tmaAdminOrderSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: z.string(),
  paymentStatus: z.string(),
  fulfillmentStatus: z.string(),
  totalMinor: z.number().int(),
  totalLabel: z.string(),
  currency: z.enum(["USD", "KHR"]),
  slipImageUrl: z.string().nullable(),
  paymentReference: z.string().nullable(),
  trackingNumber: z.string().nullable(),
  trackingToken: z.string().optional(),
  customerName: z.string(),
  itemCount: z.number().int(),
  items: z.array(
    z.object({
      name: z.string(),
      variantTitle: z.string(),
      quantity: z.number().int(),
    })
  ),
  createdAt: z.string(),
})

const tmaAdminLowStockItemSchema = z.object({
  productId: z.uuid(),
  productName: z.string(),
  variantId: z.uuid(),
  variantTitle: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  liveCode: z.string().nullable(),
  stockQty: z.number().int(),
  reservedQty: z.number().int(),
  availableQty: z.number().int(),
  lowStockThreshold: z.number().int(),
})

export type TmaAdminMeta = z.infer<typeof tmaAdminMetaSchema>
export type TmaAdminOverview = z.infer<typeof tmaAdminOverviewSchema>
export type TmaAdminOrderItem = z.infer<typeof tmaAdminOrderSchema>
export type TmaAdminLowStockItem = z.infer<typeof tmaAdminLowStockItemSchema>

type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string }

async function tmaFetch<T>(input: {
  path: string
  schema: z.ZodType<T>
  initData?: string
  method?: "GET" | "POST"
  body?: unknown
}): Promise<ActionResult<T>> {
  const baseUrl = apiBaseUrl()
  const headers = new Headers({ accept: "application/json" })
  applyNgrokBypassHeader(baseUrl, headers)
  if (input.initData) {
    headers.set("authorization", `tma ${input.initData}`)
  }
  if (input.body !== undefined) {
    headers.set("content-type", "application/json")
  }
  try {
    const response = await fetch(`${baseUrl}${input.path}`, {
      method: input.method ?? "GET",
      headers,
      body: input.body !== undefined ? JSON.stringify(input.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    const json = (await response.json().catch(() => null)) as {
      data?: unknown
      error?: { message?: string }
    } | null
    if (!response.ok || !json || !("data" in json)) {
      return {
        ok: false,
        status: response.status,
        message: json?.error?.message ?? "Request failed",
      }
    }
    const parsed = input.schema.safeParse(json.data)
    if (!parsed.success) {
      return {
        ok: false,
        status: 500,
        message: "Unexpected response shape",
      }
    }
    return { ok: true, data: parsed.data }
  } catch {
    return {
      ok: false,
      status: 503,
      message: "Could not reach HangBong API",
    }
  }
}

export async function loadTmaAdminMeta(storeSlug: string) {
  return tmaFetch({
    path: `/api/v1/public/tma-admin/${encodeURIComponent(storeSlug)}/meta`,
    schema: tmaAdminMetaSchema,
  })
}

export async function loadTmaAdminOverviewAction(
  storeSlug: string,
  initData: string
) {
  return tmaFetch({
    path: `/api/v1/tma-admin/${encodeURIComponent(storeSlug)}/overview`,
    schema: tmaAdminOverviewSchema,
    initData,
  })
}

export async function loadTmaAdminOrdersAction(
  storeSlug: string,
  initData: string,
  filter: "awaiting_verification" | "to_fulfill" | "all"
) {
  return tmaFetch({
    path: `/api/v1/tma-admin/${encodeURIComponent(storeSlug)}/orders?filter=${encodeURIComponent(filter)}`,
    schema: z.array(tmaAdminOrderSchema),
    initData,
  })
}

export async function loadTmaAdminLowStockAction(
  storeSlug: string,
  initData: string
) {
  return tmaFetch({
    path: `/api/v1/tma-admin/${encodeURIComponent(storeSlug)}/low-stock`,
    schema: z.array(tmaAdminLowStockItemSchema),
    initData,
  })
}

export async function verifyTmaAdminSlipAction(
  storeSlug: string,
  initData: string,
  orderId: string,
  body: z.input<typeof tmaAdminVerifySlipBodySchema>
) {
  const parsed = tmaAdminVerifySlipBodySchema.parse(body)
  return tmaFetch({
    path: `/api/v1/tma-admin/${encodeURIComponent(storeSlug)}/orders/${encodeURIComponent(orderId)}/verify-payment`,
    schema: z.unknown(),
    initData,
    method: "POST",
    body: parsed,
  })
}

export async function fulfillTmaAdminOrderAction(
  storeSlug: string,
  initData: string,
  orderId: string,
  body: z.input<typeof tmaAdminFulfillOrderBodySchema>
) {
  const parsed = tmaAdminFulfillOrderBodySchema.parse(body)
  return tmaFetch({
    path: `/api/v1/tma-admin/${encodeURIComponent(storeSlug)}/orders/${encodeURIComponent(orderId)}/fulfill`,
    schema: z.unknown(),
    initData,
    method: "POST",
    body: parsed,
  })
}
