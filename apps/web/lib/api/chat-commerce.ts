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
  rejectPaymentRequestStaffBodySchema,
  sendProductCardBodySchema,
  updateOrderDraftBodySchema,
  type ConfirmOrderDraftBody,
  type ConfirmPaymentRequestStaffBody,
  type CreateOrderDraftBody,
  type CreatePaymentRequestBody,
  type InboxProductSearchQuery,
  type PaymentRequestListQuery,
  type RejectPaymentRequestStaffBody,
  type SendProductCardBody,
  type UpdateOrderDraftBody,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData, apiPage } from "@/lib/api/http"
import { beginInboxMock, inboxMock } from "@/lib/api/inbox-mock"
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

const rejectPaymentRequestStaffResponseSchema = z.object({
  applied: z.boolean(),
  alreadyRejected: z.boolean(),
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
  return settle(async () => {
    const rawQuery = typeof query === "string" ? { search: query } : (query ?? {})
    const parsed = inboxProductSearchQuerySchema.safeParse(rawQuery)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    if (await beginInboxMock()) {
      return inboxMock.searchProducts(
        validStoreId,
        parsed.data.search,
        parsed.data.limit
      )
    }
    return apiData(
      inboxPath(validStoreId, "/products"),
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
  return settle(async () => {
    const parsed = sendProductCardBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    const key = keyFor({ idempotencyKey })
    if (await beginInboxMock()) {
      return inboxMock.sendProductCard(
        validStoreId,
        validConversationId,
        parsed.data,
        key
      )
    }
    return apiData(
      conversationPath(validStoreId, validConversationId, "/product-card"),
      sendProductCardResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: key,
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
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    if (await beginInboxMock()) {
      return inboxMock.listDrafts(validStoreId, validConversationId)
    }
    return apiData(
      conversationPath(validStoreId, validConversationId, "/order-drafts"),
      z.array(orderDraftSchema),
      { impersonationSessionId }
    )
  })
}

export async function createConversationOrderDraft(
  storeId: string,
  conversationId: string,
  body: z.input<typeof createOrderDraftBodySchema>,
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(async () => {
    const parsed = createOrderDraftBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    const key = keyFor({ idempotencyKey })
    if (await beginInboxMock()) {
      return inboxMock.createDraft(validStoreId, validConversationId, parsed.data, key)
    }
    return apiData(
      conversationPath(validStoreId, validConversationId, "/order-drafts"),
      orderDraftSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: key,
        impersonationSessionId,
      }
    )
  })
}

export async function updateConversationOrderDraft(
  storeId: string,
  draftId: string,
  body: z.input<typeof updateOrderDraftBodySchema>,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validDraftId = requireUuid(draftId, "Order draft id")
    const parsed = updateOrderDraftBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    if (await beginInboxMock()) {
      return inboxMock.updateDraft(validStoreId, validDraftId, parsed.data)
    }
    return apiData(
      inboxPath(validStoreId, `/order-drafts/${encodeURIComponent(validDraftId)}`),
      orderDraftSchema,
      {
        method: "PATCH",
        body: parsed.data,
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
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validDraftId = requireUuid(draftId, "Order draft id")
    const parsed = confirmOrderDraftBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    if (await beginInboxMock()) {
      return inboxMock.confirmDraft(validStoreId, validDraftId)
    }
    return apiData(
      inboxPath(validStoreId, `/order-drafts/${encodeURIComponent(validDraftId)}/confirm`),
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
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validDraftId = requireUuid(draftId, "Order draft id")
    if (await beginInboxMock()) {
      return inboxMock.cancelDraft(validStoreId, validDraftId)
    }
    return apiData(
      inboxPath(validStoreId, `/order-drafts/${encodeURIComponent(validDraftId)}/cancel`),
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
  return settle(async () => {
    const parsed = paymentRequestListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    if (await beginInboxMock()) {
      return inboxMock.listPayments(validStoreId, parsed.data)
    }
    return apiPage(inboxPath(validStoreId, "/payment-requests"), paymentRequestSchema, {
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
  return settle(async () => {
    const parsed = createPaymentRequestBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const key = keyFor({ idempotencyKey })
    if (await beginInboxMock()) {
      return inboxMock.createPayment(validStoreId, parsed.data, key)
    }
    return apiData(
      inboxPath(validStoreId, "/payment-requests"),
      createPaymentRequestResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: key,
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
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validId = requireUuid(paymentRequestId, "Payment request id")
    const parsed = confirmPaymentRequestStaffBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    if (await beginInboxMock()) {
      return inboxMock.confirmPayment(
        validStoreId,
        validId,
        parsed.data.auditNote,
        parsed.data.slipAttachmentId
      )
    }
    return apiData(
      inboxPath(
        validStoreId,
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

export async function rejectPaymentRequestStaff(
  storeId: string,
  paymentRequestId: string,
  body: z.input<typeof rejectPaymentRequestStaffBodySchema>,
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validId = requireUuid(paymentRequestId, "Payment request id")
    const parsed = rejectPaymentRequestStaffBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      inboxPath(
        validStoreId,
        `/payment-requests/${encodeURIComponent(validId)}/reject-staff`
      ),
      rejectPaymentRequestStaffResponseSchema,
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
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validId = requireUuid(paymentRequestId, "Payment request id")
    if (await beginInboxMock()) {
      return inboxMock.checkPayment(validStoreId, validId)
    }
    return apiData(
      inboxPath(validStoreId, `/payment-requests/${encodeURIComponent(validId)}/check`),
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
  RejectPaymentRequestStaffBody,
  SendProductCardBody,
}
