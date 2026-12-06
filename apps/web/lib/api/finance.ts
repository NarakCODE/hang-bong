"use server"

import {
  codStatusPatchBodySchema,
  createDeliveryZoneBodySchema,
  deliveryZoneSchema,
  orderRefundBodySchema,
  patchDeliveryZoneBodySchema,
  paywayCheckoutBodySchema,
  paywayCheckoutResponseSchema,
  reconciliationQuerySchema,
  reconciliationResponseSchema,
  storePaywayConfigDtoSchema,
  upsertStorePaywayConfigBodySchema,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"
import {
  orderFinanceMutationSchema,
  orderTransactionSchema,
} from "@/lib/api/schemas"

const deletedZoneSchema = z.object({
  id: z.uuid(),
  deleted: z.literal(true),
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

export async function getStorePaywayConfig(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(
      storePath(storeId, "/payment-config/payway"),
      storePaywayConfigDtoSchema,
      call
    )
  )
}

export async function upsertStorePaywayConfig(
  storeId: string,
  input: z.input<typeof upsertStorePaywayConfigBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = upsertStorePaywayConfigBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/payment-config/payway"),
      storePaywayConfigDtoSchema,
      {
        method: "PUT",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function listDeliveryZones(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/delivery-zones"), deliveryZoneSchema.array(), call)
  )
}

export async function createDeliveryZone(
  storeId: string,
  input: z.input<typeof createDeliveryZoneBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createDeliveryZoneBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/delivery-zones"), deliveryZoneSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function updateDeliveryZone(
  storeId: string,
  zoneId: string,
  input: z.input<typeof patchDeliveryZoneBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchDeliveryZoneBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const id = requireUuid(zoneId, "Delivery zone id")
    return apiData(
      storePath(storeId, `/delivery-zones/${id}`),
      deliveryZoneSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function deleteDeliveryZone(
  storeId: string,
  zoneId: string,
  call?: ApiCall
) {
  return settle(async () => {
    const id = requireUuid(zoneId, "Delivery zone id")
    return apiData(
      storePath(storeId, `/delivery-zones/${id}`),
      deletedZoneSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  })
}

export async function createPaywayCheckout(
  storeId: string,
  input: z.input<typeof paywayCheckoutBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = paywayCheckoutBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/payments/payway/checkout"),
      paywayCheckoutResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
        idempotencyKey: keyFor(call),
      }
    )
  })
}

export async function refundOrder(
  storeId: string,
  orderId: string,
  input: z.input<typeof orderRefundBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = orderRefundBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      orderPath(storeId, orderId, "/refund"),
      orderFinanceMutationSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
        idempotencyKey: keyFor(call),
      }
    )
  })
}

export async function updateOrderCodStatus(
  storeId: string,
  orderId: string,
  input: z.input<typeof codStatusPatchBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = codStatusPatchBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      orderPath(storeId, orderId, "/cod-status"),
      orderFinanceMutationSchema,
      {
        method: "PATCH",
        body: parsed.data,
        idempotencyKey: keyFor(call),
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function listOrderTransactions(
  storeId: string,
  orderId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      orderPath(storeId, orderId, "/transactions"),
      orderTransactionSchema.array(),
      call
    )
  )
}

export async function getStoreReconciliation(
  storeId: string,
  query: z.input<typeof reconciliationQuerySchema> = {},
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = reconciliationQuerySchema.safeParse(query)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/finance/reconciliation"),
      reconciliationResponseSchema,
      {
        query: parsed.data,
        ...call,
      }
    )
  })
}
