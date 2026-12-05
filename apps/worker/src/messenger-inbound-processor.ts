import type { NormalizedChannelEvent } from "@hangbong/contracts"
import type {
  applyChannelReceiptWatermark,
  markInboundEventProcessed,
  recordChannelEchoMessage,
  recordChannelInboundMessage,
} from "@hangbong/db"

import type { downloadAndStoreMetaImage } from "./media-fetch.js"
import {
  maybeHandleMessengerCommerceTrigger,
  type MessengerCommerceDeps,
} from "./messenger-commerce.js"
import type { publishWorkerInboxFrame } from "./realtime-publish.js"

export type MessengerInboundDeps = {
  downloadImage: typeof downloadAndStoreMetaImage
  recordInbound: typeof recordChannelInboundMessage
  recordEcho: typeof recordChannelEchoMessage
  applyReceipt: typeof applyChannelReceiptWatermark
  markProcessed: typeof markInboundEventProcessed
  publishFrame: typeof publishWorkerInboxFrame
  commerceDeps?: MessengerCommerceDeps
  handleCommerce?: typeof maybeHandleMessengerCommerceTrigger
}

export async function processNormalizedMessengerEvents(
  inboundEventId: string,
  normalized: NormalizedChannelEvent[],
  deps: MessengerInboundDeps,
  claimGeneration?: number
): Promise<{ processed: boolean; insertedMessages: number }> {
  let insertedMessages = 0
  for (const event of normalized) {
    if (event.kind === "message") {
      const attachments: Array<{
        objectKey: string
        mimeType: string
        byteSize: number
        providerMediaId?: string | null
      }> = []

      const firstImg = event.attachments.find(
        (att) => att.kind === "image" && Boolean(att.sourceUrl)
      )
      if (firstImg?.sourceUrl) {
        const stored = await deps.downloadImage({
          storeId: event.storeId,
          url: firstImg.sourceUrl,
        })
        attachments.push({
          objectKey: stored.objectKey,
          mimeType: stored.mimeType,
          byteSize: stored.byteSize,
          providerMediaId: firstImg.externalMediaId,
        })
      }

      const recorded = await deps.recordInbound({
        storeId: event.storeId,
        connectionId: event.connectionId,
        provider: "messenger",
        externalThreadId: event.externalThreadId,
        externalUserId: event.actor.externalUserId,
        providerMessageId: event.externalMessageId,
        type: attachments.length > 0 ? "image" : "text",
        body: event.text,
        providerEventAt: event.providerEventAt
          ? new Date(event.providerEventAt)
          : null,
        actor: {
          displayName: event.actor.displayName,
          firstName: event.actor.firstName,
          lastName: event.actor.lastName,
        },
        attachments,
      })

      if (recorded.inserted) {
        insertedMessages += 1
        await deps.publishFrame(event.storeId, {
          type: "inbox.message.created",
          storeId: event.storeId,
          conversationId: recorded.conversation.id,
          message: recorded.message,
        }).catch(() => {})
        await deps.publishFrame(event.storeId, {
          type: "inbox.conversation.updated",
          storeId: event.storeId,
          conversation: recorded.conversation,
        }).catch(() => {})
        if (deps.handleCommerce || deps.commerceDeps) {
          await (deps.handleCommerce ?? maybeHandleMessengerCommerceTrigger)({
            storeId: event.storeId,
            text: event.text,
            conversation: recorded.conversation,
            message: recorded.message,
            deps: deps.commerceDeps!,
          }).catch(() => {})
        }
      }
      continue
    }

    if (event.kind === "postback") {
      const body = event.title?.trim() || event.payload || "[Button tap]"
      const recorded = await deps.recordInbound({
        storeId: event.storeId,
        connectionId: event.connectionId,
        provider: "messenger",
        externalThreadId: event.externalThreadId,
        externalUserId: event.actor.externalUserId,
        providerMessageId: event.externalEventId,
        type: "text",
        body,
        metadata: {
          postbackPayload: event.payload,
          postbackTitle: event.title,
        },
        providerEventAt: event.providerEventAt
          ? new Date(event.providerEventAt)
          : null,
        actor: {
          displayName: event.actor.displayName,
          firstName: event.actor.firstName,
          lastName: event.actor.lastName,
        },
      })

      if (recorded.inserted) {
        insertedMessages += 1
        await deps.publishFrame(event.storeId, {
          type: "inbox.message.created",
          storeId: event.storeId,
          conversationId: recorded.conversation.id,
          message: recorded.message,
        }).catch(() => {})
        await deps.publishFrame(event.storeId, {
          type: "inbox.conversation.updated",
          storeId: event.storeId,
          conversation: recorded.conversation,
        }).catch(() => {})
        if (deps.handleCommerce || deps.commerceDeps) {
          await (deps.handleCommerce ?? maybeHandleMessengerCommerceTrigger)({
            storeId: event.storeId,
            text: event.title?.trim() || null,
            postbackPayload: event.payload?.trim() || null,
            conversation: recorded.conversation,
            message: recorded.message,
            deps: deps.commerceDeps!,
          }).catch(() => {})
        }
      }
      continue
    }

    if (event.kind === "echo") {
      if (event.providerMetadata.hbAux === 1) {
        continue
      }
      const reconcileMessageId =
        typeof event.providerMetadata.hbMsgId === "string"
          ? event.providerMetadata.hbMsgId
          : null
      const recorded = await deps.recordEcho({
        storeId: event.storeId,
        connectionId: event.connectionId,
        provider: "messenger",
        externalThreadId: event.externalThreadId,
        externalUserId: event.externalRecipientId,
        providerMessageId: event.externalMessageId,
        type: event.messageKind === "image" ? "image" : "text",
        body: event.text,
        providerEventAt: event.providerEventAt
          ? new Date(event.providerEventAt)
          : null,
        reconcileMessageId,
      })
      if (recorded?.reconciled) {
        await deps.publishFrame(event.storeId, {
          type: "inbox.message.status_changed",
          storeId: event.storeId,
          conversationId: recorded.conversation.id,
          messageId: recorded.message.id,
          deliveryStatus: recorded.message.deliveryStatus,
          providerMessageId: recorded.message.providerMessageId,
          deliveryError: null,
        }).catch(() => {})
      } else if (recorded?.inserted) {
        insertedMessages += 1
        await deps.publishFrame(event.storeId, {
          type: "inbox.message.created",
          storeId: event.storeId,
          conversationId: recorded.conversation.id,
          message: recorded.message,
        }).catch(() => {})
        await deps.publishFrame(event.storeId, {
          type: "inbox.conversation.updated",
          storeId: event.storeId,
          conversation: recorded.conversation,
        }).catch(() => {})
      }
      continue
    }

    if (event.kind === "delivery_receipt" || event.kind === "read_receipt") {
      const updated = await deps.applyReceipt({
        storeId: event.storeId,
        connectionId: event.connectionId,
        externalThreadId: event.externalThreadId,
        receiptKind: event.kind,
        externalMessageIds: event.externalMessageIds,
        watermarkAt: event.watermarkAt ? new Date(event.watermarkAt) : null,
      })
      for (const msg of updated) {
        await deps.publishFrame(event.storeId, {
          type: "inbox.message.status_changed",
          storeId: event.storeId,
          conversationId: msg.conversationId,
          messageId: msg.id,
          deliveryStatus: msg.deliveryStatus,
          providerMessageId: msg.providerMessageId,
          deliveryError: msg.deliveryError,
        }).catch(() => {})
      }
      continue
    }
  }

  await deps.markProcessed(inboundEventId, claimGeneration)
  return { processed: true, insertedMessages }
}
