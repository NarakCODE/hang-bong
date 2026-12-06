"use server"

import {
  createStoreQrAccountBodySchema,
  orderPaymentProofSchema,
  patchStoreQrAccountBodySchema,
  slipBodySchema,
  storeQrAccountSchema,
  submitOrderPaymentProofBodySchema,
  type CreateStoreQrAccountBody,
  type OrderPaymentProofDto,
  type PatchStoreQrAccountBody,
  type StoreQrAccountDto,
  type SubmitOrderPaymentProofBody,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

const uploadedQrSchema = z.object({
  url: z.string().min(1),
})

const deletedQrSchema = z.object({
  id: z.uuid(),
  archived: z.boolean().optional(),
  deleted: z.boolean().optional(),
})

function storeQrPath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}/qr-accounts${suffix}`
}

function keyFor(call?: ApiCall): string {
  return call?.idempotencyKey ?? crypto.randomUUID()
}

export async function listStoreQrAccounts(
  storeId: string,
  query?: { activeOnly?: boolean; currency?: "USD" | "KHR" },
  call?: ApiCall
) {
  return settle(() =>
    apiData(storeQrPath(storeId), z.array(storeQrAccountSchema), {
      ...call,
      query: {
        activeOnly: query?.activeOnly,
        currency: query?.currency,
      },
    })
  )
}

export async function createStoreQrAccount(
  storeId: string,
  input: z.input<typeof createStoreQrAccountBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createStoreQrAccountBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storeQrPath(storeId), storeQrAccountSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function patchStoreQrAccount(
  storeId: string,
  qrAccountId: string,
  input: z.input<typeof patchStoreQrAccountBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchStoreQrAccountBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storeQrPath(storeId, `/${requireUuid(qrAccountId, "QR account id")}`),
      storeQrAccountSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function deleteStoreQrAccount(
  storeId: string,
  qrAccountId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      storeQrPath(storeId, `/${requireUuid(qrAccountId, "QR account id")}`),
      deletedQrSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  )
}

export async function uploadStoreQrAccountImage(
  storeId: string,
  input: z.input<typeof slipBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = slipBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storeQrPath(storeId, "/media"), uploadedQrSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function listOrderPaymentProofs(
  storeId: string,
  orderId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/orders/${requireUuid(orderId, "Order id")}/proofs`,
      z.array(orderPaymentProofSchema),
      call
    )
  )
}

export async function submitOrderPaymentProof(
  storeId: string,
  orderId: string,
  input: z.input<typeof submitOrderPaymentProofBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = submitOrderPaymentProofBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/orders/${requireUuid(orderId, "Order id")}/proofs`,
      orderPaymentProofSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor(call),
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function listPaymentRequestProofs(
  storeId: string,
  paymentRequestId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/inbox/payment-requests/${requireUuid(paymentRequestId, "Payment request id")}/proofs`,
      z.array(orderPaymentProofSchema),
      call
    )
  )
}

export type {
  CreateStoreQrAccountBody,
  OrderPaymentProofDto,
  PatchStoreQrAccountBody,
  StoreQrAccountDto,
  SubmitOrderPaymentProofBody,
}
