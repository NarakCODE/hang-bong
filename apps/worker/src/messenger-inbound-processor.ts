import {
  formatMinor,
  matchKeywordAutoReply,
  parseLiveCommentOrder,
  type NormalizedChannelEvent,
} from "@hangbong/contracts"
import {
  createNotificationsForStore,
  findActiveVariantsByLiveCodes,
  loadStoreLiveCommentSettings,
  type applyChannelReceiptWatermark,
  type markInboundEventProcessed,
  type recordChannelEchoMessage,
  type recordChannelInboundMessage,
} from "@hangbong/db"

import { env } from "./env.js"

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
  commentDeps?: {
    accessToken: string
    pageId: string
    fetchImpl?: typeof fetch
    loadSettings?: typeof loadStoreLiveCommentSettings
    findVariants?: typeof findActiveVariantsByLiveCodes
    createNotification?: typeof createNotificationsForStore
  }
}

async function postPublicCommentReply(
  doFetch: typeof fetch,
  graphVer: string,
  provider: NormalizedChannelEvent["provider"],
  commentId: string,
  accessToken: string,
  message: string
): Promise<void> {
  const edge = provider === "instagram" ? "replies" : "comments"
  await doFetch(
    `https://graph.facebook.com/${graphVer}/${encodeURIComponent(commentId)}/${edge}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ message: message.slice(0, 1000) }),
      signal: AbortSignal.timeout(8_000),
    }
  ).catch(() => undefined)
}

async function sendPrivateCommentDm(
  doFetch: typeof fetch,
  graphVer: string,
  pageId: string,
  commentId: string,
  accessToken: string,
  text: string
): Promise<void> {
  await doFetch(
    `https://graph.facebook.com/${graphVer}/${encodeURIComponent(pageId)}/messages`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        recipient: { comment_id: commentId },
        message: { text: text.slice(0, 1900) },
      }),
      signal: AbortSignal.timeout(8_000),
    }
  ).catch(() => undefined)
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

      const messageMetadata: Record<string, unknown> = {}
      if (event.providerMetadata.storyMention) {
        messageMetadata.storyMention = event.providerMetadata.storyMention
      }
      if (event.providerMetadata.storyReply) {
        messageMetadata.storyReply = event.providerMetadata.storyReply
      }

      const recorded = await deps.recordInbound({
        storeId: event.storeId,
        connectionId: event.connectionId,
        provider: event.provider,
        externalThreadId: event.externalThreadId,
        externalUserId: event.actor.externalUserId,
        providerMessageId: event.externalMessageId,
        type: attachments.length > 0 ? "image" : "text",
        body: event.text,
        ...(Object.keys(messageMetadata).length > 0
          ? { metadata: messageMetadata }
          : {}),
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
        provider: event.provider,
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
        provider: event.provider,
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

    if (event.kind === "comment") {
      const pageId = deps.commentDeps?.pageId
      // Skip the Page's own replies to prevent infinite webhook reply loops.
      if (pageId && event.actor.externalUserId === pageId) {
        continue
      }
      const loadSettings =
        deps.commentDeps?.loadSettings ?? loadStoreLiveCommentSettings
      const findVariants =
        deps.commentDeps?.findVariants ?? findActiveVariantsByLiveCodes
      const createNotification =
        deps.commentDeps?.createNotification ?? createNotificationsForStore

      const store = await loadSettings(event.storeId).catch(() => null)
      const captureCfg = store?.growthConfigJson?.liveCommentCapture
      if (store && captureCfg?.enabled) {
        const parsed = parseLiveCommentOrder(event.text)
        const doFetch = deps.commentDeps?.fetchImpl ?? fetch
        const accessToken = deps.commentDeps?.accessToken
        const graphVer = env.META_GRAPH_API_VERSION
        const autoReplyPublic = captureCfg.autoReplyOnComment ?? true
        const sendDm = captureCfg.sendPrivateDm ?? true
        const replyKeywordComments = captureCfg.replyToKeywordComments ?? true
        const replyAllComments = captureCfg.replyToAllComments ?? false

        if (parsed.hasPhone && captureCfg.autoHidePhoneComments && accessToken) {
          const hideParam =
            event.provider === "instagram" ? "hide" : "is_hidden"
          await doFetch(
            `https://graph.facebook.com/${graphVer}/${encodeURIComponent(event.externalCommentId)}`,
            {
              method: "POST",
              headers: { "content-type": "application/x-www-form-urlencoded" },
              body: new URLSearchParams({
                [hideParam]: "true",
                access_token: accessToken,
              }).toString(),
              signal: AbortSignal.timeout(8_000),
            }
          ).catch(() => undefined)
        }

        let handled = false

        if (parsed.hasOrderIntent) {
          const matched = await findVariants(
            event.storeId,
            parsed.items.map((item) => item.code)
          )
          if (matched.length > 0) {
            handled = true
            const byCode = new Map<string, (typeof matched)[number]>()
            for (const row of matched) {
              if (row.liveCode) byCode.set(row.liveCode.toUpperCase(), row)
              byCode.set(row.sku.toUpperCase(), row)
            }
            const resolvedSummary = parsed.items
              .map((item) => {
                const hit = byCode.get(item.code.toUpperCase())
                return hit
                  ? `${hit.productName} (${hit.liveCode ?? hit.sku}) x${item.quantity} · ${formatMinor(hit.priceMinor * item.quantity, hit.currency)}`
                  : `${item.code} x${item.quantity}`
              })
              .join(", ")

            const storefrontBase = env.MINI_APP_BASE_URL
            const checkoutUrl = `${storefrontBase}/s/${encodeURIComponent(store.slug)}?live=${encodeURIComponent(
              parsed.items.map((i) => `${i.code}:${i.quantity}`).join(",")
            )}`
            const publicMessage = (
              captureCfg.publicReplyTemplate ??
              (event.provider === "instagram"
                ? "Thanks! We sent your checkout link in Instagram DM."
                : "Thanks! We sent your checkout link in Messenger.")
            ).replaceAll("{{itemsSummary}}", resolvedSummary)
            const replyMessage = `${captureCfg.replyTemplate.replaceAll("{{itemsSummary}}", resolvedSummary)}\n\n${checkoutUrl}`

            if (autoReplyPublic && accessToken) {
              await postPublicCommentReply(
                doFetch,
                graphVer,
                event.provider,
                event.externalCommentId,
                accessToken,
                publicMessage
              )
            }

            if (sendDm && accessToken && pageId) {
              await sendPrivateCommentDm(
                doFetch,
                graphVer,
                pageId,
                event.externalCommentId,
                accessToken,
                replyMessage
              )
            }

            await createNotification({
              storeId: event.storeId,
              permission: "orders:view",
              type: "live_comment.captured",
              severity: "info",
              title: `Live comment order · ${event.actor.displayName || "Buyer"}`,
              body: `${resolvedSummary}${parsed.hasPhone ? " (phone hidden automatically)" : ""}`,
              href: "/dashboard/inbox",
              entityType: "comment",
              entityId: event.externalCommentId,
              dedupeKey: `live-comment:${event.externalCommentId}`,
            }).catch(() => undefined)
          }
        }

        if (!handled && replyKeywordComments) {
          const matchedRule = matchKeywordAutoReply(
            store.growthConfigJson?.keywordRules ?? [],
            event.text
          )
          if (matchedRule) {
            handled = true
            const targetUrl = matchedRule.productId
              ? `${env.MINI_APP_BASE_URL}/s/${encodeURIComponent(store.slug)}?product=${encodeURIComponent(matchedRule.productId)}`
              : `${env.MINI_APP_BASE_URL}/s/${encodeURIComponent(store.slug)}`
            const ruleMessage = matchedRule.attachStorefrontButton
              ? `${matchedRule.replyText}\n\n${targetUrl}`
              : matchedRule.replyText

            if (autoReplyPublic && accessToken) {
              await postPublicCommentReply(
                doFetch,
                graphVer,
                event.provider,
                event.externalCommentId,
                accessToken,
                ruleMessage
              )
            }
            if (sendDm && accessToken && pageId) {
              await sendPrivateCommentDm(
                doFetch,
                graphVer,
                pageId,
                event.externalCommentId,
                accessToken,
                ruleMessage
              )
            }
          }
        }

        if (!handled && replyAllComments) {
          const isTopLevel =
            !event.externalParentCommentId ||
            event.externalParentCommentId === event.externalPostId
          if (isTopLevel) {
            const fallbackText =
              captureCfg.defaultReplyTemplate ??
              "Thanks for commenting! Please check your inbox for details."
            if (autoReplyPublic && accessToken) {
              await postPublicCommentReply(
                doFetch,
                graphVer,
                event.provider,
                event.externalCommentId,
                accessToken,
                fallbackText
              )
            }
            if (sendDm && accessToken && pageId) {
              await sendPrivateCommentDm(
                doFetch,
                graphVer,
                pageId,
                event.externalCommentId,
                accessToken,
                fallbackText
              )
            }
          }
        }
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
