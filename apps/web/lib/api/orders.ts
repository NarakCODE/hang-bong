"use server"

import {
  analyticsQuerySchema,
  createOrderBodySchema,
  fulfillBodySchema,
  markOrdersPrintedBodySchema,
  markOrdersPrintedResultSchema,
  orderDocumentsBatchContextBodySchema,
  orderDocumentsBatchContextResultSchema,
  orderListQuerySchema,
  sendOrderDocumentBodySchema,
  sendOrderDocumentResultSchema,
  storePrintConfigSchema,
  updateStorePrintConfigBodySchema,
  verifyPaymentBodySchema,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData, apiPage } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"
import {
  orderSchema,
  resendDeliverySchema,
  storeAnalyticsSchema,
  type OrderStatus,
} from "@/lib/api/schemas"

const staffOrderBodySchema = createOrderBodySchema.extend({
  customerId: z.uuid(),
})

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

function orderPath(storeId: string, orderId: string, suffix = ""): string {
  return `${storePath(storeId)}/orders/${requireUuid(orderId, "Order id")}${suffix}`
}

function keyFor(call?: ApiCall): string {
  return call?.idempotencyKey ?? crypto.randomUUID()
}

export async function getStoreAnalytics(
  storeId: string,
  range: "today" | "7d" | "30d" = "today",
  call?: ApiCall
) {
  return settle(() => {
    const parsed = analyticsQuerySchema.safeParse({ range })
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/analytics"), storeAnalyticsSchema, {
      ...call,
      query: { range: parsed.data.range },
    })
  })
}

export async function listOrders(
  storeId: string,
  query?: {
    cursor?: string
    limit?: number
    status?: OrderStatus
    updatedAfter?: string
  },
  call?: ApiCall
) {
  return settle(() => {
    const parsed = orderListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiPage(storePath(storeId, "/orders"), orderSchema, {
      ...call,
      query: {
        cursor: parsed.data.cursor,
        limit: parsed.data.limit,
        status: parsed.data.status,
        updatedAfter: parsed.data.updatedAfter,
      },
    })
  })
}

export async function getOrder(
  storeId: string,
  orderId: string,
  call?: ApiCall
) {
  return settle(() => apiData(orderPath(storeId, orderId), orderSchema, call))
}

export async function createStaffOrder(
  storeId: string,
  input: z.input<typeof staffOrderBodySchema> & ApiCall
) {
  return settle(async () => {
    const { idempotencyKey, impersonationSessionId, ...body } = input
    const parsed = staffOrderBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/orders"), orderSchema, {
      method: "POST",
      body: parsed.data,
      idempotencyKey: keyFor({ idempotencyKey }),
      impersonationSessionId,
    })
  })
}

export async function verifyOrderPayment(
  storeId: string,
  orderId: string,
  input: z.input<typeof verifyPaymentBodySchema> & ApiCall
) {
  return settle(async () => {
    const { idempotencyKey, impersonationSessionId, ...body } = input
    const parsed = verifyPaymentBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      orderPath(storeId, orderId, "/verify-payment"),
      orderSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

export async function fulfillOrder(
  storeId: string,
  orderId: string,
  input: z.input<typeof fulfillBodySchema> & ApiCall
) {
  return settle(async () => {
    const { idempotencyKey, impersonationSessionId, ...body } = input
    const parsed = fulfillBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(orderPath(storeId, orderId, "/fulfill"), orderSchema, {
      method: "POST",
      body: parsed.data,
      idempotencyKey,
      impersonationSessionId,
    })
  })
}

export async function cancelOrder(
  storeId: string,
  orderId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(orderPath(storeId, orderId, "/cancel"), orderSchema, {
      method: "POST",
      idempotencyKey: keyFor(call),
      impersonationSessionId: call?.impersonationSessionId,
    })
  )
}

export async function updateStorePrintSettingsAction(
  storeId: string,
  input: z.input<typeof updateStorePrintConfigBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = updateStorePrintConfigBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/print-settings"), storePrintConfigSchema, {
      method: "PATCH",
      body: parsed.data,
      impersonationSessionId: call?.impersonationSessionId,
    })
  })
}

export async function markOrdersPrintedAction(
  storeId: string,
  input: z.input<typeof markOrdersPrintedBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = markOrdersPrintedBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/orders/mark-printed"),
      markOrdersPrintedResultSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: call?.idempotencyKey,
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function getOrdersBatchDocumentContextAction(
  storeId: string,
  input: z.input<typeof orderDocumentsBatchContextBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = orderDocumentsBatchContextBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/orders/documents/batch-context"),
      orderDocumentsBatchContextResultSchema,
      {
        method: "POST",
        body: parsed.data,
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function sendOrderDocumentAction(
  storeId: string,
  orderId: string,
  input: z.input<typeof sendOrderDocumentBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = sendOrderDocumentBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      orderPath(storeId, orderId, "/send-document"),
      sendOrderDocumentResultSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor(call),
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function resendOrderDelivery(
  storeId: string,
  orderId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(orderPath(storeId, orderId, "/resend"), resendDeliverySchema, {
      method: "POST",
      ...call,
    })
  )
}
