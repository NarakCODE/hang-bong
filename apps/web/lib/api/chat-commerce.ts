"use server"

import {
  confirmOrderDraftBodySchema,
  confirmPaymentRequestStaffBodySchema,
  createOrderDraftBodySchema,
  createPaymentRequestBodySchema,
  inboxConversationSchema,
  inboxMessageSchema,
  inboxProductItemSchema,
  inboxProductSearchQuerySchema,
  orderDraftSchema,
  paymentRequestListMetaSchema,
  paymentRequestListQuerySchema,
  paymentRequestSchema,
  sendProductCardBodySchema,
  type ConfirmOrderDraftBody,
  type ConfirmPaymentRequestStaffBody,
  type CreateOrderDraftBody,
  type CreatePaymentRequestBody,
  type InboxProductSearchQuery,
  type PaymentRequestListQuery,
  type SendProductCardBody,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData, apiPage } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

const sendProductCardResponseSchema = z.object({
  conversation: inboxConversationSchema,
  message: inboxMessageSchema,
})

const confirmOrderDraftResponseSchema = z.object({
  draft: orderDraftSchema,
  orderId: z.string().uuid(),
  alreadyConfirmed: z.boolean(),
})

const createPaymentRequestResponseSchema = z.object({
  paymentRequest: paymentRequestSchema,
  message: inboxMessageSchema.nullable().default(null),
  conversation: inboxConversationSchema.nullable().default(null),
})

const confirmPaymentRequestStaffResponseSchema = z.object({
  applied: z.boolean(),
  alreadyVerified: z.boolean(),
  paymentRequest: paymentRequestSchema,
})

const checkPaymentRequestResponseSchema = z.union([
  z.object({
    paymentRequest: paymentRequestSchema,
    status: z.string().optional(),
    applied: z.boolean().optional(),
  }),
  paymentRequestSchema.transform((paymentRequest) => ({
    paymentRequest,
    status: paymentRequest.status,
    applied: paymentRequest.status === "verified",
  })),
])

function inboxPath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}/inbox${suffix}`
}

function conversationPath(
  storeId: string,
  conversationId: string,
  suffix = ""
): string {
  return `${inboxPath(storeId, "/conversations")}/${requireUuid(conversationId, "Conversation id")}${suffix}`
}

function keyFor(call?: ApiCall): string {
  return call?.idempotencyKey ?? crypto.randomUUID()
}

export async function searchInboxProducts(
  storeId: string,
  query?: string | Partial<InboxProductSearchQuery>,
  impersonationSessionId?: string
) {
  return settle(() => {
    const rawQuery = typeof query === "string" ? { search: query } : (query ?? {})
    const parsed = inboxProductSearchQuerySchema.safeParse(rawQuery)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      inboxPath(storeId, "/products"),
      z.array(inboxProductItemSchema),
      {
        impersonationSessionId,
        query: {
          search: parsed.data.search || undefined,
          limit: parsed.data.limit,
        },
      }
    )
  })
}

export async function sendInboxProductCard(
  storeId: string,
  conversationId: string,
  body: z.input<typeof sendProductCardBodySchema>,
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(() => {
    const parsed = sendProductCardBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      conversationPath(storeId, conversationId, "/product-card"),
      sendProductCardResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

export async function listConversationOrderDrafts(
  storeId: string,
  conversationId: string,
  impersonationSessionId?: string
) {
  return settle(() =>
    apiData(
      conversationPath(storeId, conversationId, "/order-drafts"),
      z.array(orderDraftSchema),
      { impersonationSessionId }
    )
  )
}

export async function createConversationOrderDraft(
  storeId: string,
  conversationId: string,
  body: z.input<typeof createOrderDraftBodySchema>,
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(() => {
    const parsed = createOrderDraftBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      conversationPath(storeId, conversationId, "/order-drafts"),
      orderDraftSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

export async function confirmOrderDraft(
  storeId: string,
  draftId: string,
  body: z.input<typeof confirmOrderDraftBodySchema> = {},
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(() => {
    const validDraftId = requireUuid(draftId, "Order draft id")
    const parsed = confirmOrderDraftBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      inboxPath(storeId, `/order-drafts/${encodeURIComponent(validDraftId)}/confirm`),
      confirmOrderDraftResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

export async function cancelOrderDraft(
  storeId: string,
  draftId: string,
  impersonationSessionId?: string
) {
  return settle(() => {
    const validDraftId = requireUuid(draftId, "Order draft id")
    return apiData(
      inboxPath(storeId, `/order-drafts/${encodeURIComponent(validDraftId)}/cancel`),
      orderDraftSchema,
      {
        method: "POST",
        impersonationSessionId,
      }
    )
  })
}

export async function listStorePaymentRequests(
  storeId: string,
  query?: Partial<PaymentRequestListQuery>,
  impersonationSessionId?: string
) {
  return settle(() => {
    const parsed = paymentRequestListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiPage(inboxPath(storeId, "/payment-requests"), paymentRequestSchema, {
      impersonationSessionId,
      metaSchema: paymentRequestListMetaSchema,
      query: {
        status: parsed.data.status,
        conversationId: parsed.data.conversationId,
        currency: parsed.data.currency,
        cursor: parsed.data.cursor,
        limit: parsed.data.limit,
      },
    })
  })
}

export async function createStorePaymentRequest(
  storeId: string,
  body: z.input<typeof createPaymentRequestBodySchema>,
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(() => {
    const parsed = createPaymentRequestBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      inboxPath(storeId, "/payment-requests"),
      createPaymentRequestResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

export async function confirmPaymentRequestStaff(
  storeId: string,
  paymentRequestId: string,
  body: z.input<typeof confirmPaymentRequestStaffBodySchema>,
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(() => {
    const validId = requireUuid(paymentRequestId, "Payment request id")
    const parsed = confirmPaymentRequestStaffBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      inboxPath(
        storeId,
        `/payment-requests/${encodeURIComponent(validId)}/confirm-staff`
      ),
      confirmPaymentRequestStaffResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

export async function checkStorePaymentRequest(
  storeId: string,
  paymentRequestId: string,
  impersonationSessionId?: string
) {
  return settle(() => {
    const validId = requireUuid(paymentRequestId, "Payment request id")
    return apiData(
      inboxPath(storeId, `/payment-requests/${encodeURIComponent(validId)}/check`),
      checkPaymentRequestResponseSchema,
      {
        method: "POST",
        impersonationSessionId,
      }
    )
  })
}

export type {
  ConfirmOrderDraftBody,
  ConfirmPaymentRequestStaffBody,
  CreateOrderDraftBody,
  CreatePaymentRequestBody,
  SendProductCardBody,
}
