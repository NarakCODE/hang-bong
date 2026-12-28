import {
  formatMinor,
  matchKeywordAutoReply,
  parseLiveCommentOrder,
  type LiveCommentProvider,
  type NormalizedChannelEvent,
} from "@hangbong/contracts"
import {
  captureLiveCommentWithStockHold,
  createNotificationsForStore,
  findActiveLiveSession,
  findActiveVariantsByLiveCodes,
  loadStoreLiveCommentSettings,
  markLiveCaptureReplied,
  recordUnmatchedCommentCapture,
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
    dmPageId?: string
    fetchImpl?: typeof fetch
    loadSettings?: typeof loadStoreLiveCommentSettings
    findVariants?: typeof findActiveVariantsByLiveCodes
    findActiveSession?: typeof findActiveLiveSession
    captureLiveComment?: typeof captureLiveCommentWithStockHold
    recordUnmatchedComment?: typeof recordUnmatchedCommentCapture
    markCaptureReplied?: typeof markLiveCaptureReplied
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
      const dmPageId = deps.commentDeps?.dmPageId ?? pageId
      // Skip the Page's own replies to prevent infinite webhook reply loops.
      if (pageId && event.actor.externalUserId === pageId) {
        continue
      }
      const loadSettings =
        deps.commentDeps?.loadSettings ?? loadStoreLiveCommentSettings
      const useLegacyVariantsOnly =
        Boolean(deps.commentDeps?.findVariants) &&
        !deps.commentDeps?.captureLiveComment
      const findVariants =
        deps.commentDeps?.findVariants ?? findActiveVariantsByLiveCodes
      const findActiveSession =
        deps.commentDeps?.findActiveSession ??
        (useLegacyVariantsOnly ? undefined : findActiveLiveSession)
      const captureLiveComment =
        deps.commentDeps?.captureLiveComment ??
        (useLegacyVariantsOnly ? undefined : captureLiveCommentWithStockHold)
      const recordUnmatchedComment =
        deps.commentDeps?.recordUnmatchedComment ??
        (useLegacyVariantsOnly ? undefined : recordUnmatchedCommentCapture)
      const markCaptureReplied =
        deps.commentDeps?.markCaptureReplied ??
        (useLegacyVariantsOnly ? undefined : markLiveCaptureReplied)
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
        const buyerName =
          event.actor.displayName ||
          event.actor.username ||
          event.actor.firstName ||
          "Buyer"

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

        const livePlatform =
          event.provider === "instagram"
            ? "instagram"
            : event.provider === "telegram"
              ? "telegram"
              : "facebook"
        const commentProvider: LiveCommentProvider =
          event.provider === "instagram"
            ? "instagram"
            : event.provider === "telegram"
              ? "telegram"
              : "messenger"
        const activeSession = findActiveSession
          ? await findActiveSession(event.storeId, {
              platform: livePlatform,
              externalVideoId: event.externalPostId ?? null,
            }).catch(() => null)
          : null

        let handled = false

        if (parsed.hasOrderIntent && captureLiveComment) {
          const captureResult = await captureLiveComment({
            storeId: event.storeId,
            liveSessionId: activeSession?.id ?? null,
            provider: commentProvider,
            externalPostId: event.externalPostId ?? null,
            externalCommentId: event.externalCommentId,
            externalUserId: event.actor.externalUserId,
            buyerName,
            commentText: event.text,
            parsedItems: parsed.items,
            phoneHidden: parsed.hasPhone,
            ttlMinutes: activeSession?.reservationTtlMinutes,
            connectionId: event.connectionId,
          })

          if (captureResult.matchedAnyCode && captureResult.capture) {
            handled = true
            if (!captureResult.deduplicated) {
              await deps
                .publishFrame(event.storeId, {
                  type: "live.comment.captured",
                  storeId: event.storeId,
                  liveSessionId: captureResult.capture.liveSessionId,
                  capture: captureResult.capture,
                  cart: captureResult.cart,
                })
                .catch(() => {})

              const reservedItems = captureResult.reservedItems
              const waitlistedItems = captureResult.waitlistedItems
              const cart = captureResult.cart

              if (reservedItems.length > 0 && cart) {
                const codeByVariantId = new Map<string, string>()
                for (const item of reservedItems) {
                  codeByVariantId.set(item.variantId, item.code)
                }
                const mergedSummary = cart.items
                  .map((item) => {
                    const code =
                      item.liveCode ?? codeByVariantId.get(item.variantId)
                    const codeSuffix = code ? ` (${code})` : ""
                    return `${item.title}${codeSuffix} x${item.qty} · ${formatMinor(item.lineTotalMinor, cart.currency)}`
                  })
                  .join(", ")
                const liveItemsParam = cart.items
                  .map((item) => {
                    const code =
                      item.liveCode ?? codeByVariantId.get(item.variantId)
                    return code ? `${code}:${item.qty}` : null
                  })
                  .filter((v): v is string => Boolean(v))
                  .join(",")
                const checkoutParams = new URLSearchParams()
                if (liveItemsParam) checkoutParams.set("live", liveItemsParam)
                else if (captureResult.capture.liveSessionId) {
                  checkoutParams.set("live", captureResult.capture.liveSessionId)
                }
                checkoutParams.set("draft", cart.draftId)
                const checkoutUrl = `${env.MINI_APP_BASE_URL}/s/${encodeURIComponent(store.slug)}?${checkoutParams.toString()}`
                const waitlistNote =
                  waitlistedItems.length > 0
                    ? `\n(Waitlisted / sold out: ${waitlistedItems.map((w) => `${w.productName} (${w.code}) x${w.waitlistedQty}`).join(", ")})`
                    : ""
                const publicMessage = (
                  captureCfg.publicReplyTemplate ??
                  (event.provider === "instagram"
                    ? "Thanks! We sent your checkout link in Instagram DM."
                    : "Thanks! We sent your checkout link in Messenger.")
                ).replaceAll("{{itemsSummary}}", mergedSummary)
                const replyMessage = `${captureCfg.replyTemplate.replaceAll("{{itemsSummary}}", mergedSummary)}${waitlistNote}\n\n${checkoutUrl}`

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

                if (sendDm && accessToken && dmPageId) {
                  await sendPrivateCommentDm(
                    doFetch,
                    graphVer,
                    dmPageId,
                    event.externalCommentId,
                    accessToken,
                    replyMessage
                  )
                }

                if (markCaptureReplied) {
                  await markCaptureReplied({
                    storeId: event.storeId,
                    captureId: captureResult.capture.id,
                    replyText: replyMessage,
                  }).catch(() => undefined)
                }

                await createNotification({
                  storeId: event.storeId,
                  permission: "orders:view",
                  type: "live_comment.captured",
                  severity: "info",
                  title: `Live comment order · ${buyerName}`,
                  body: `${mergedSummary}${parsed.hasPhone ? " (phone hidden automatically)" : ""}`,
                  href: "/dashboard/live",
                  entityType: "comment",
                  entityId: event.externalCommentId,
                  dedupeKey: `live-comment:${event.externalCommentId}`,
                }).catch(() => undefined)
              } else if (waitlistedItems.length > 0) {
                const waitlistSummary = waitlistedItems
                  .map((w) => `${w.productName} (${w.code}) x${w.waitlistedQty}`)
                  .join(", ")
                const waitlistReply = `Sorry ${buyerName}, ${waitlistSummary} is currently out of stock! You're on our waitlist — we'll notify you right away if stock becomes available.`

                if (autoReplyPublic && accessToken) {
                  await postPublicCommentReply(
                    doFetch,
                    graphVer,
                    event.provider,
                    event.externalCommentId,
                    accessToken,
                    waitlistReply
                  )
                }

                if (sendDm && accessToken && dmPageId) {
                  await sendPrivateCommentDm(
                    doFetch,
                    graphVer,
                    dmPageId,
                    event.externalCommentId,
                    accessToken,
                    waitlistReply
                  )
                }

                if (markCaptureReplied) {
                  await markCaptureReplied({
                    storeId: event.storeId,
                    captureId: captureResult.capture.id,
                    replyText: waitlistReply,
                  }).catch(() => undefined)
                }

                await createNotification({
                  storeId: event.storeId,
                  permission: "orders:view",
                  type: "live_comment.captured",
                  severity: "warning",
                  title: `Waitlisted live comment · ${buyerName}`,
                  body: `${waitlistSummary} (out of stock)`,
                  href: "/dashboard/live",
                  entityType: "comment",
                  entityId: event.externalCommentId,
                  dedupeKey: `live-comment:${event.externalCommentId}`,
                }).catch(() => undefined)
              }
            }
          }
        } else if (parsed.hasOrderIntent) {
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

            if (sendDm && accessToken && dmPageId) {
              await sendPrivateCommentDm(
                doFetch,
                graphVer,
                dmPageId,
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
              title: `Live comment order · ${buyerName}`,
              body: `${resolvedSummary}${parsed.hasPhone ? " (phone hidden automatically)" : ""}`,
              href: "/dashboard/live",
              entityType: "comment",
              entityId: event.externalCommentId,
              dedupeKey: `live-comment:${event.externalCommentId}`,
            }).catch(() => undefined)
          }
        }

        if (!handled && replyKeywordComments) {
          const matchedRule = matchKeywordAutoReply(
            store.growthConfigJson?.keywordRules ?? [],
            event.text,
            { externalPostId: event.externalPostId ?? null }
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
            if (sendDm && accessToken && dmPageId) {
              await sendPrivateCommentDm(
                doFetch,
                graphVer,
                dmPageId,
                event.externalCommentId,
                accessToken,
                ruleMessage
              )
            }

            if (recordUnmatchedComment) {
              const recordedKw = await recordUnmatchedComment({
                storeId: event.storeId,
                liveSessionId: activeSession?.id ?? null,
                provider: commentProvider,
                externalPostId: event.externalPostId ?? null,
                externalCommentId: event.externalCommentId,
                externalUserId: event.actor.externalUserId,
                buyerName,
                commentText: event.text,
                status: "keyword_replied",
                phoneHidden: parsed.hasPhone,
                replyText: ruleMessage,
                repliedAt: new Date(),
              }).catch(() => null)
              if (recordedKw && !recordedKw.deduplicated) {
                await deps
                  .publishFrame(event.storeId, {
                    type: "live.comment.captured",
                    storeId: event.storeId,
                    liveSessionId: recordedKw.capture.liveSessionId,
                    capture: recordedKw.capture,
                    cart: null,
                  })
                  .catch(() => {})
              }
            }
          }
        }

        if (!handled && replyAllComments) {
          const isTopLevel =
            !event.externalParentCommentId ||
            event.externalParentCommentId === event.externalPostId
          if (isTopLevel) {
            handled = true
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
            if (sendDm && accessToken && dmPageId) {
              await sendPrivateCommentDm(
                doFetch,
                graphVer,
                dmPageId,
                event.externalCommentId,
                accessToken,
                fallbackText
              )
            }
          }
        }

        if (
          !handled &&
          captureCfg.surfaceUnmatchedComments !== false &&
          recordUnmatchedComment
        ) {
          const unmatched = await recordUnmatchedComment({
            storeId: event.storeId,
            liveSessionId: activeSession?.id ?? null,
            provider: commentProvider,
            externalPostId: event.externalPostId ?? null,
            externalCommentId: event.externalCommentId,
            externalUserId: event.actor.externalUserId,
            buyerName,
            commentText: event.text,
            status: "unmatched",
            phoneHidden: parsed.hasPhone,
          }).catch(() => null)
          if (unmatched && !unmatched.deduplicated) {
            await deps
              .publishFrame(event.storeId, {
                type: "live.comment.captured",
                storeId: event.storeId,
                liveSessionId: unmatched.capture.liveSessionId,
                capture: unmatched.capture,
                cart: null,
              })
              .catch(() => {})
            await createNotification({
              storeId: event.storeId,
              permission: "orders:view",
              type: "live_comment.captured",
              severity: "info",
              title: `Missed buying comment · ${buyerName}`,
              body: event.text.slice(0, 140),
              href: "/dashboard/live",
              entityType: "comment",
              entityId: event.externalCommentId,
              dedupeKey: `live-comment-unmatched:${event.externalCommentId}`,
            }).catch(() => undefined)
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
