"use server"

import {
  conversationListQuerySchema,
  inboxAttachmentSchema,
  inboxConversationItemSchema,
  inboxConversationListMetaSchema,
  inboxConversationSchema,
  inboxEntryKitSchema,
  inboxMessageListMetaSchema,
  inboxMessageSchema,
  inboxQuickReplySchema,
  markConversationReadBodySchema,
  messageListQuerySchema,
  patchConversationBodySchema,
  quickReplyBodySchema,
  quickReplyPatchSchema,
  sendInboxMessageBodySchema,
  type ConversationListQuery,
  type MarkConversationReadBody,
  type MessageListQuery,
  type PatchConversationBody,
  type QuickReplyBody,
  type QuickReplyPatch,
  type SendInboxMessageBody,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData, apiPage } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

const customerOrderSummarySchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  status: z.string(),
  paymentMethod: z.string(),
  totalMinor: z.number().int(),
  currency: z.string(),
  createdAt: z.string(),
})

const customerStatsSchema = z.object({
  totalOrders: z.number().int().nonnegative(),
  paidOrders: z.number().int().nonnegative(),
  totalSpentMinor: z.number().int().nonnegative(),
})

const conversationDetailSchema = z.object({
  conversation: inboxConversationItemSchema,
  customerOrders: z.array(customerOrderSummarySchema),
  customerStats: customerStatsSchema,
})

const sendMessageResponseSchema = z.object({
  conversation: inboxConversationSchema,
  message: inboxMessageSchema,
})

const markReadResponseSchema = z.object({
  conversationId: z.string(),
  lastReadSeq: z.number().int().nonnegative(),
  unreadTotal: z.number().int().nonnegative(),
})

const uploadAttachmentBodySchema = z.object({
  imageBase64: z.string().min(1),
  contentType: z
    .enum(["image/jpeg", "image/png", "image/webp"])
    .default("image/jpeg"),
})

const deleteQuickReplyResponseSchema = z.object({
  deleted: z.boolean().optional(),
  id: z.string().optional(),
})

const entryKitProductLinkSchema = z.object({
  id: z.string(),
  name: z.string(),
  nameKm: z.string().default(""),
  deepLink: z.string().nullable(),
})

const entryKitResponseSchema = inboxEntryKitSchema.extend({
  productLinks: z.array(entryKitProductLinkSchema).optional(),
  products: z.array(entryKitProductLinkSchema).optional(),
})

export type InboxCustomerOrderSummary = z.infer<
  typeof customerOrderSummarySchema
>
export type InboxCustomerStats = z.infer<typeof customerStatsSchema>
export type InboxConversationDetail = z.infer<typeof conversationDetailSchema>
export type InboxEntryKitProductLink = z.infer<typeof entryKitProductLinkSchema>
export type InboxEntryKitData = z.infer<typeof inboxEntryKitSchema> & {
  productLinks: InboxEntryKitProductLink[]
}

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

export async function listConversations(
  storeId: string,
  query?: Partial<ConversationListQuery>,
  impersonationSessionId?: string
) {
  return settle(() => {
    const parsed = conversationListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiPage(
      inboxPath(storeId, "/conversations"),
      inboxConversationItemSchema,
      {
        impersonationSessionId,
        metaSchema: inboxConversationListMetaSchema,
        query: {
          status: parsed.data.status,
          search: parsed.data.search || undefined,
          cursor: parsed.data.cursor,
          limit: parsed.data.limit,
        },
      }
    )
  })
}

export async function getConversation(
  storeId: string,
  conversationId: string,
  impersonationSessionId?: string
) {
  return settle(() =>
    apiData(
      conversationPath(storeId, conversationId),
      conversationDetailSchema,
      { impersonationSessionId }
    )
  )
}

export async function listConversationMessages(
  storeId: string,
  conversationId: string,
  query?: Partial<MessageListQuery>,
  impersonationSessionId?: string
) {
  return settle(() => {
    const parsed = messageListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiPage(
      conversationPath(storeId, conversationId, "/messages"),
      inboxMessageSchema,
      {
        impersonationSessionId,
        metaSchema: inboxMessageListMetaSchema,
        query: {
          beforeSeq: parsed.data.beforeSeq,
          afterSeq: parsed.data.afterSeq,
          limit: parsed.data.limit,
        },
      }
    )
  })
}

export async function sendInboxMessage(
  storeId: string,
  conversationId: string,
  body: z.input<typeof sendInboxMessageBodySchema>,
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(() => {
    const parsed = sendInboxMessageBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      conversationPath(storeId, conversationId, "/messages"),
      sendMessageResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

export async function retryInboxMessage(
  storeId: string,
  conversationId: string,
  messageId: string,
  impersonationSessionId?: string,
  idempotencyKey?: string
) {
  return settle(() => {
    const validMessageId = requireUuid(messageId, "Message id")
    return apiData(
      conversationPath(
        storeId,
        conversationId,
        `/messages/${encodeURIComponent(validMessageId)}/retry`
      ),
      inboxMessageSchema,
      {
        method: "POST",
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

export async function patchConversation(
  storeId: string,
  conversationId: string,
  body: PatchConversationBody,
  impersonationSessionId?: string
) {
  return settle(() => {
    const parsed = patchConversationBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      conversationPath(storeId, conversationId),
      inboxConversationSchema,
      {
        method: "PATCH",
        body: parsed.data,
        impersonationSessionId,
      }
    )
  })
}

export async function markConversationRead(
  storeId: string,
  conversationId: string,
  body: MarkConversationReadBody = {},
  impersonationSessionId?: string
) {
  return settle(() => {
    const parsed = markConversationReadBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      conversationPath(storeId, conversationId, "/read"),
      markReadResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        impersonationSessionId,
      }
    )
  })
}

export async function uploadInboxAttachment(
  storeId: string,
  input: z.input<typeof uploadAttachmentBodySchema>,
  impersonationSessionId?: string
) {
  return settle(() => {
    const parsed = uploadAttachmentBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(inboxPath(storeId, "/attachments"), inboxAttachmentSchema, {
      method: "POST",
      body: parsed.data,
      impersonationSessionId,
    })
  })
}

export async function listQuickReplies(
  storeId: string,
  impersonationSessionId?: string
) {
  return settle(() =>
    apiData(
      inboxPath(storeId, "/quick-replies"),
      z.array(inboxQuickReplySchema),
      { impersonationSessionId }
    )
  )
}

export async function createQuickReply(
  storeId: string,
  body: z.input<typeof quickReplyBodySchema>,
  impersonationSessionId?: string
) {
  return settle(() => {
    const parsed = quickReplyBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(inboxPath(storeId, "/quick-replies"), inboxQuickReplySchema, {
      method: "POST",
      body: parsed.data,
      impersonationSessionId,
    })
  })
}

export async function updateQuickReply(
  storeId: string,
  quickReplyId: string,
  body: QuickReplyPatch,
  impersonationSessionId?: string
) {
  return settle(() => {
    const parsed = quickReplyPatchSchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validId = requireUuid(quickReplyId, "Quick reply id")
    return apiData(
      inboxPath(storeId, `/quick-replies/${encodeURIComponent(validId)}`),
      inboxQuickReplySchema,
      {
        method: "PATCH",
        body: parsed.data,
        impersonationSessionId,
      }
    )
  })
}

export async function deleteQuickReply(
  storeId: string,
  quickReplyId: string,
  impersonationSessionId?: string
) {
  return settle(() => {
    const validId = requireUuid(quickReplyId, "Quick reply id")
    return apiData(
      inboxPath(storeId, `/quick-replies/${encodeURIComponent(validId)}`),
      deleteQuickReplyResponseSchema,
      {
        method: "DELETE",
        impersonationSessionId,
      }
    )
  })
}

export async function getEntryKit(
  storeId: string,
  impersonationSessionId?: string
) {
  return settle(async (): Promise<InboxEntryKitData> => {
    const raw = await apiData(
      inboxPath(storeId, "/entry-kit"),
      entryKitResponseSchema,
      { impersonationSessionId }
    )
    return {
      storeId: raw.storeId,
      botUsername: raw.botUsername,
      deepLink: raw.deepLink,
      qrPayload: raw.qrPayload,
      botConnected: raw.botConnected,
      productLinks: raw.productLinks ?? raw.products ?? [],
    }
  })
}

// Note: synchronous helper `privateAttachmentUrl` lives in `@/lib/inbox-state`
// because Next.js `"use server"` modules only allow async function exports.
export type { SendInboxMessageBody }
