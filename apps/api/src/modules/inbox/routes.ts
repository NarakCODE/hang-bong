import { z } from "zod"

import {
  confirmOrderDraftBodySchema,
  confirmPaymentRequestStaffBodySchema,
  conversationListQuerySchema,
  createOrderDraftBodySchema,
  createPaymentRequestBodySchema,
  hasStorePermission,
  inboxProductSearchQuerySchema,
  markConversationReadBodySchema,
  messageListQuerySchema,
  patchConversationBodySchema,
  paymentRequestListQuerySchema,
  quickReplyBodySchema,
  quickReplyPatchSchema,
  rejectPaymentRequestStaffBodySchema,
  sendInboxMessageBodySchema,
  sendProductCardBodySchema,
  setMessageReactionBodySchema,
  submitOrderPaymentProofBodySchema,
  updateOrderDraftBodySchema,
} from "@hangbong/contracts"

import { parseByteRangeHeader } from "../../lib/media-pure.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireIdempotency } from "../../middleware/idempotency.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  cancelInboxOrderDraft,
  checkInboxPaymentRequest,
  checkPublicPaymentRequest,
  confirmInboxOrderDraft,
  confirmPaymentRequestStaff,
  createInboxOrderDraft,
  createInboxPaymentRequest,
  createInboxQuickReply,
  deleteInboxQuickReply,
  draftInboxAiReply,
  getInboxConversationDetail,
  getInboxEntryKit,
  getPublicPaymentRequest,
  initiatePublicPaywayCheckout,
  listConversationOrderDraftsForInbox,
  listInboxConversations,
  listInboxMessages,
  listInboxPaymentRequests,
  listInboxQuickReplies,
  markInboxConversationRead,
  patchInboxConversation,
  reactInboxMessage,
  readInboxAttachment,
  rejectPaymentRequestStaff,
  retryInboxMessage,
  searchInboxProducts,
  sendInboxMessage,
  sendInboxProductCard,
  submitPublicPaymentRequestProof,
  updateInboxOrderDraft,
  updateInboxQuickReply,
  uploadInboxAttachment,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const conversationParams = z.object({
  storeId: z.uuid(),
  conversationId: z.uuid(),
})
const messageParams = z.object({
  storeId: z.uuid(),
  conversationId: z.uuid(),
  messageId: z.uuid(),
})
const attachmentParams = z.object({
  storeId: z.uuid(),
  attachmentId: z.uuid(),
})
const quickReplyParams = z.object({
  storeId: z.uuid(),
  quickReplyId: z.uuid(),
})
const draftParams = z.object({
  storeId: z.uuid(),
  draftId: z.uuid(),
})
const paymentRequestParams = z.object({
  storeId: z.uuid(),
  paymentRequestId: z.uuid(),
})
const publicPayParams = z.object({
  token: z.string().trim().min(8).max(128),
})
const publicPaywayCheckoutBodySchema = z.object({
  paymentOption: z
    .enum(["abapay_khqr", "abapay_deeplink", "cards"])
    .default("abapay_khqr"),
})
const uploadAttachmentBodySchema = z.object({
  imageBase64: z.string().min(16).max(8_000_000),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
})
const retryMessageBodySchema = z
  .object({
    confirmDuplicate: z.boolean().optional(),
  })
  .optional()

export async function registerInboxRoutes(app: ZodApp): Promise<void> {
  const view = [
    requireUser,
    requireStoreAccess("inbox:view", { isWrite: false }),
  ]
  const replyAccess = [
    requireUser,
    requireStoreAccess("inbox:reply", { isWrite: true }),
  ]
  const verifyPaymentAccess = [
    requireUser,
    requireStoreAccess("payment:verify", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/inbox/conversations",
    {
      preHandler: view,
      schema: {
        params: storeParams,
        querystring: conversationListQuerySchema,
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return listInboxConversations(
        request.params.storeId,
        request.auth!.userId,
        request.query
      )
    }
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId",
    {
      preHandler: view,
      schema: { params: conversationParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getInboxConversationDetail(
          request.params.storeId,
          request.params.conversationId,
          request.auth!.userId
        ),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/messages",
    {
      preHandler: view,
      schema: {
        params: conversationParams,
        querystring: messageListQuerySchema,
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return listInboxMessages(
        request.params.storeId,
        request.params.conversationId,
        request.query
      )
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/messages",
    {
      preHandler: [...replyAccess, requireIdempotency],
      schema: {
        params: conversationParams,
        body: sendInboxMessageBodySchema,
      },
    },
    async (request, reply) => {
      const result = await sendInboxMessage(
        request.params.storeId,
        request.params.conversationId,
        request.auth!.userId,
        request.body
      )
      return reply.code(201).send({ data: result })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/draft-reply",
    {
      preHandler: replyAccess,
      schema: { params: conversationParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await draftInboxAiReply(
          request.params.storeId,
          request.params.conversationId
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/messages/:messageId/retry",
    {
      preHandler: [...replyAccess, requireIdempotency],
      schema: { params: messageParams, body: retryMessageBodySchema },
    },
    async (request, reply) => {
      const message = await retryInboxMessage(
        request.params.storeId,
        request.params.conversationId,
        request.params.messageId,
        request.body
      )
      return reply.code(200).send({ data: message })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/messages/:messageId/reaction",
    {
      preHandler: replyAccess,
      schema: { params: messageParams, body: setMessageReactionBodySchema },
    },
    async (request, reply) => {
      const message = await reactInboxMessage(
        request.params.storeId,
        request.params.conversationId,
        request.params.messageId,
        request.body
      )
      return reply.code(200).send({ data: message })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId",
    {
      preHandler: replyAccess,
      schema: {
        params: conversationParams,
        body: patchConversationBodySchema,
      },
    },
    async (request) => ({
      data: await patchInboxConversation(
        request.params.storeId,
        request.params.conversationId,
        request.auth!.userId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/read",
    {
      preHandler: replyAccess,
      schema: {
        params: conversationParams,
        body: markConversationReadBodySchema,
      },
    },
    async (request) => ({
      data: await markInboxConversationRead(
        request.params.storeId,
        request.params.conversationId,
        request.auth!.userId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/attachments",
    {
      preHandler: replyAccess,
      schema: {
        params: storeParams,
        body: uploadAttachmentBodySchema,
      },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const attachment = await uploadInboxAttachment(
        request.params.storeId,
        request.body
      )
      return reply.code(201).send({ data: attachment })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/attachments/:attachmentId",
    {
      preHandler: view,
      schema: { params: attachmentParams },
    },
    async (request, reply) => {
      const result = await readInboxAttachment(
        request.params.storeId,
        request.params.attachmentId
      )
      const totalBytes = result.body.length
      const rawRange = Array.isArray(request.headers.range)
        ? request.headers.range[0]
        : request.headers.range
      const parsedRange = parseByteRangeHeader(rawRange, totalBytes)

      reply
        .header("accept-ranges", "bytes")
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")

      if (parsedRange?.status === "invalid") {
        return reply
          .code(416)
          .header("content-range", `bytes */${totalBytes}`)
          .send()
      }

      if (parsedRange?.status === "ok") {
        const slice = result.body.subarray(
          parsedRange.start,
          parsedRange.end + 1
        )
        return reply
          .code(206)
          .header(
            "content-range",
            `bytes ${parsedRange.start}-${parsedRange.end}/${totalBytes}`
          )
          .header("content-length", String(slice.length))
          .type(result.contentType)
          .send(slice)
      }

      return reply
        .header("content-length", String(totalBytes))
        .type(result.contentType)
        .send(result.body)
    }
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/quick-replies",
    {
      preHandler: view,
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listInboxQuickReplies(request.params.storeId),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/quick-replies",
    {
      preHandler: replyAccess,
      schema: {
        params: storeParams,
        body: quickReplyBodySchema,
      },
    },
    async (request, reply) => {
      const created = await createInboxQuickReply(
        request.params.storeId,
        request.body
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/inbox/quick-replies/:quickReplyId",
    {
      preHandler: replyAccess,
      schema: {
        params: quickReplyParams,
        body: quickReplyPatchSchema,
      },
    },
    async (request) => ({
      data: await updateInboxQuickReply(
        request.params.storeId,
        request.params.quickReplyId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/inbox/quick-replies/:quickReplyId",
    {
      preHandler: replyAccess,
      schema: { params: quickReplyParams },
    },
    async (request) => ({
      data: await deleteInboxQuickReply(
        request.params.storeId,
        request.params.quickReplyId
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/entry-kit",
    {
      preHandler: view,
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getInboxEntryKit(request.params.storeId),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/products",
    {
      preHandler: view,
      schema: {
        params: storeParams,
        querystring: inboxProductSearchQuerySchema,
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await searchInboxProducts(request.params.storeId, request.query),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/product-card",
    {
      preHandler: [...replyAccess, requireIdempotency],
      schema: {
        params: conversationParams,
        body: sendProductCardBodySchema,
      },
    },
    async (request, reply) => {
      const created = await sendInboxProductCard(
        request.params.storeId,
        request.params.conversationId,
        request.auth!.userId,
        request.body
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/order-drafts",
    {
      preHandler: view,
      schema: { params: conversationParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listConversationOrderDraftsForInbox(
          request.params.storeId,
          request.params.conversationId
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/conversations/:conversationId/order-drafts",
    {
      preHandler: [...replyAccess, requireIdempotency],
      schema: {
        params: conversationParams,
        body: createOrderDraftBodySchema,
      },
    },
    async (request, reply) => {
      const draft = await createInboxOrderDraft(
        request.params.storeId,
        request.params.conversationId,
        request.auth!.userId,
        request.body,
        {
          canOverrideDeliveryFee: request.storeRole
            ? hasStorePermission(
                request.storeRole,
                "orders:override_delivery_fee"
              )
            : false,
        }
      )
      return reply.code(201).send({ data: draft })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/inbox/order-drafts/:draftId",
    {
      preHandler: replyAccess,
      schema: {
        params: draftParams,
        body: updateOrderDraftBodySchema,
      },
    },
    async (request) => ({
      data: await updateInboxOrderDraft(
        request.params.storeId,
        request.params.draftId,
        request.body,
        {
          canOverrideDeliveryFee: request.storeRole
            ? hasStorePermission(
                request.storeRole,
                "orders:override_delivery_fee"
              )
            : false,
        }
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/order-drafts/:draftId/cancel",
    {
      preHandler: replyAccess,
      schema: { params: draftParams },
    },
    async (request) => ({
      data: await cancelInboxOrderDraft(
        request.params.storeId,
        request.params.draftId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/order-drafts/:draftId/confirm",
    {
      preHandler: [...replyAccess, requireIdempotency],
      schema: {
        params: draftParams,
        body: confirmOrderDraftBodySchema,
      },
    },
    async (request) => ({
      data: await confirmInboxOrderDraft(
        request.params.storeId,
        request.params.draftId,
        request.auth!.userId,
        request.body,
        {
          canOverrideDeliveryFee: request.storeRole
            ? hasStorePermission(
                request.storeRole,
                "orders:override_delivery_fee"
              )
            : false,
        }
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/payment-requests",
    {
      preHandler: view,
      schema: {
        params: storeParams,
        querystring: paymentRequestListQuerySchema,
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return listInboxPaymentRequests(request.params.storeId, request.query)
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/payment-requests",
    {
      preHandler: [...replyAccess, requireIdempotency],
      schema: {
        params: storeParams,
        body: createPaymentRequestBodySchema,
      },
    },
    async (request, reply) => {
      const created = await createInboxPaymentRequest(
        request.params.storeId,
        request.auth!.userId,
        request.body
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/payment-requests/:paymentRequestId/confirm-staff",
    {
      preHandler: [...verifyPaymentAccess, requireIdempotency],
      schema: {
        params: paymentRequestParams,
        body: confirmPaymentRequestStaffBodySchema,
      },
    },
    async (request) => ({
      data: await confirmPaymentRequestStaff(
        request.params.storeId,
        request.params.paymentRequestId,
        request.auth!.userId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/payment-requests/:paymentRequestId/reject-staff",
    {
      preHandler: [...verifyPaymentAccess, requireIdempotency],
      schema: {
        params: paymentRequestParams,
        body: rejectPaymentRequestStaffBodySchema,
      },
    },
    async (request) => ({
      data: await rejectPaymentRequestStaff(
        request.params.storeId,
        request.params.paymentRequestId,
        request.auth!.userId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/inbox/payment-requests/:paymentRequestId/check",
    {
      preHandler: view,
      schema: { params: paymentRequestParams },
    },
    async (request) => ({
      data: await checkInboxPaymentRequest(
        request.params.storeId,
        request.params.paymentRequestId
      ),
    })
  )
}

export async function registerPublicPayRoutes(app: ZodApp): Promise<void> {
  app.get(
    "/api/v1/pay/:token",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: { params: publicPayParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getPublicPaymentRequest(request.params.token),
      }
    }
  )

  app.post(
    "/api/v1/pay/:token/check",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { params: publicPayParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await checkPublicPaymentRequest(request.params.token),
      }
    }
  )

  app.post(
    "/api/v1/pay/:token/payway/checkout",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        params: publicPayParams,
        body: publicPaywayCheckoutBodySchema,
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return reply.code(201).send({
        data: await initiatePublicPaywayCheckout(
          request.params.token,
          request.body.paymentOption
        ),
      })
    }
  )

  app.post(
    "/api/v1/pay/:token/proof",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        params: publicPayParams,
        body: submitOrderPaymentProofBodySchema,
      },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return reply.code(201).send({
        data: await submitPublicPaymentRequestProof(
          request.params.token,
          request.body
        ),
      })
    }
  )
}
