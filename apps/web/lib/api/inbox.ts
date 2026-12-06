"use server"

import {
  conversationListQuerySchema,
  draftAiReplyResponseSchema,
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
  setMessageReactionBodySchema,
  type ConversationListQuery,
  type MarkConversationReadBody,
  type MessageListQuery,
  type PatchConversationBody,
  type QuickReplyBody,
  type QuickReplyPatch,
  type SendInboxMessageBody,
  type SetMessageReactionBody,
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
  return settle(async () => {
    const parsed = conversationListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    if (await beginInboxMock()) {
      return inboxMock.listConversations(validStoreId, parsed.data)
    }
    return apiPage(
      inboxPath(validStoreId, "/conversations"),
      inboxConversationItemSchema,
      {
        impersonationSessionId,
        metaSchema: inboxConversationListMetaSchema,
        query: {
          status: parsed.data.status,
          provider: parsed.data.provider,
          connectionId: parsed.data.connectionId,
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
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    if (await beginInboxMock()) {
      return inboxMock.getConversation(validStoreId, validConversationId)
    }
    return apiData(
      conversationPath(validStoreId, validConversationId),
      conversationDetailSchema,
      { impersonationSessionId }
    )
  })
}

export async function listConversationMessages(
  storeId: string,
  conversationId: string,
  query?: Partial<MessageListQuery>,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const parsed = messageListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    if (await beginInboxMock()) {
      return inboxMock.listMessages(validStoreId, validConversationId, parsed.data)
    }
    return apiPage(
      conversationPath(validStoreId, validConversationId, "/messages"),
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
  return settle(async () => {
    const parsed = sendInboxMessageBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    const key = keyFor({ idempotencyKey })
    if (await beginInboxMock()) {
      return inboxMock.sendMessage(validStoreId, validConversationId, parsed.data, key)
    }
    return apiData(
      conversationPath(validStoreId, validConversationId, "/messages"),
      sendMessageResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: key,
        impersonationSessionId,
      }
    )
  })
}

export async function draftInboxAiReply(
  storeId: string,
  conversationId: string,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    if (await beginInboxMock()) {
      return inboxMock.draftAiReply(validStoreId, validConversationId)
    }
    return apiData(
      conversationPath(validStoreId, validConversationId, "/draft-reply"),
      draftAiReplyResponseSchema,
      {
        method: "POST",
        impersonationSessionId,
      }
    )
  })
}

export async function reactInboxMessage(
  storeId: string,
  conversationId: string,
  messageId: string,
  body: SetMessageReactionBody,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const parsed = setMessageReactionBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    const validMessageId = requireUuid(messageId, "Message id")
    if (await beginInboxMock()) {
      return inboxMock.reactMessage(
        validStoreId,
        validConversationId,
        validMessageId,
        parsed.data
      )
    }
    return apiData(
      conversationPath(
        validStoreId,
        validConversationId,
        `/messages/${encodeURIComponent(validMessageId)}/reaction`
      ),
      inboxMessageSchema,
      {
        method: "POST",
        body: parsed.data,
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
  idempotencyKey?: string,
  options?: { confirmDuplicate?: boolean }
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    const validMessageId = requireUuid(messageId, "Message id")
    if (await beginInboxMock()) {
      return inboxMock.retryMessage(
        validStoreId,
        validConversationId,
        validMessageId,
        options
      )
    }
    return apiData(
      conversationPath(
        validStoreId,
        validConversationId,
        `/messages/${encodeURIComponent(validMessageId)}/retry`
      ),
      inboxMessageSchema,
      {
        method: "POST",
        body: options?.confirmDuplicate ? { confirmDuplicate: true } : undefined,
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
  return settle(async () => {
    const parsed = patchConversationBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    if (await beginInboxMock()) {
      return inboxMock.patchConversation(validStoreId, validConversationId, parsed.data)
    }
    return apiData(
      conversationPath(validStoreId, validConversationId),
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
  return settle(async () => {
    const parsed = markConversationReadBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const validConversationId = requireUuid(conversationId, "Conversation id")
    if (await beginInboxMock()) {
      return inboxMock.markRead(validStoreId, validConversationId, parsed.data)
    }
    return apiData(
      conversationPath(validStoreId, validConversationId, "/read"),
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
  return settle(async () => {
    const parsed = uploadAttachmentBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    if (await beginInboxMock()) {
      return inboxMock.uploadAttachment(validStoreId, parsed.data)
    }
    return apiData(inboxPath(validStoreId, "/attachments"), inboxAttachmentSchema, {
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
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    if (await beginInboxMock()) {
      return inboxMock.listQuickReplies(validStoreId)
    }
    return apiData(
      inboxPath(validStoreId, "/quick-replies"),
      z.array(inboxQuickReplySchema),
      { impersonationSessionId }
    )
  })
}

export async function createQuickReply(
  storeId: string,
  body: z.input<typeof quickReplyBodySchema>,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const parsed = quickReplyBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    if (await beginInboxMock()) {
      return inboxMock.createQuickReply(validStoreId, parsed.data)
    }
    return apiData(inboxPath(validStoreId, "/quick-replies"), inboxQuickReplySchema, {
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
  return settle(async () => {
    const parsed = quickReplyPatchSchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    const validStoreId = requireUuid(storeId, "Store id")
    const validId = requireUuid(quickReplyId, "Quick reply id")
    if (await beginInboxMock()) {
      return inboxMock.updateQuickReply(validStoreId, validId, parsed.data)
    }
    return apiData(
      inboxPath(validStoreId, `/quick-replies/${encodeURIComponent(validId)}`),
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
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validId = requireUuid(quickReplyId, "Quick reply id")
    if (await beginInboxMock()) {
      return inboxMock.deleteQuickReply(validStoreId, validId)
    }
    return apiData(
      inboxPath(validStoreId, `/quick-replies/${encodeURIComponent(validId)}`),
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
    const validStoreId = requireUuid(storeId, "Store id")
    if (await beginInboxMock()) {
      return inboxMock.getEntryKit(validStoreId)
    }
    const raw = await apiData(
      inboxPath(validStoreId, "/entry-kit"),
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
