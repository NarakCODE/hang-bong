import { randomUUID } from "node:crypto"

import {
  ERROR_CODES,
  parseLiveCommentOrder,
  type CreateLiveCaptureBody,
  type CreateLiveSessionBody,
  type LiveBuyerMergedCartDto,
  type LiveCapturesListQuery,
  type LiveCommentCaptureDto,
  type LiveMatchedItem,
  type LiveSessionDetailDto,
  type LiveSessionDto,
  type LiveSessionsListQuery,
  type ReplyLiveCaptureBody,
} from "@hangbong/contracts"
import {
  captureLiveCommentWithStockHold,
  createLiveSession,
  dismissLiveCapture,
  endLiveSession,
  getChannelConnectionDecryptedToken,
  getLiveCaptureById,
  getLiveOrderDraft,
  getLiveSessionDetail,
  getStoreChannelConnections,
  listLiveCommentCaptures,
  listLiveSessions,
  markLiveCaptureReplied,
  recordUnmatchedCommentCapture,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"
import { invalidatePublicCatalog } from "../catalog/service.js"
import { loadStore } from "../stores/service.js"

import { buildLiveBuyerUserId, buildLiveCheckoutUrl } from "./pure.js"

export { buildLiveBuyerUserId, buildLiveCheckoutUrl }

export async function listStoreLiveSessions(
  storeId: string,
  query: LiveSessionsListQuery
): Promise<LiveSessionDto[]> {
  return listLiveSessions(storeId, query)
}

export async function startStoreLiveSession(
  storeId: string,
  userId: string,
  body: CreateLiveSessionBody
): Promise<LiveSessionDto> {
  const session = await createLiveSession({
    storeId,
    title: body.title,
    platform: body.platform,
    externalVideoId: body.externalVideoId ?? null,
    reservationTtlMinutes: body.reservationTtlMinutes,
    createdBy: userId,
  })
  publishInboxEvent(storeId, {
    type: "live.session.updated",
    storeId,
    session,
  })
  return session
}

export async function getStoreLiveSessionDetail(
  storeId: string,
  sessionId: string
): Promise<LiveSessionDetailDto> {
  const { store } = await loadStore(storeId)
  const detail = await getLiveSessionDetail(storeId, sessionId, store.slug)
  if (!detail) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Live session not found")
  }
  return detail
}

export async function endStoreLiveSession(
  storeId: string,
  sessionId: string
): Promise<LiveSessionDto> {
  const session = await endLiveSession(storeId, sessionId)
  if (!session) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Live session not found")
  }
  publishInboxEvent(storeId, {
    type: "live.session.updated",
    storeId,
    session,
  })
  return session
}

export async function listStoreLiveComments(
  storeId: string,
  query: LiveCapturesListQuery
): Promise<LiveCommentCaptureDto[]> {
  return listLiveCommentCaptures(storeId, query)
}

export async function captureStoreLiveComment(
  storeId: string,
  sessionId: string,
  body: CreateLiveCaptureBody
): Promise<{
  capture: LiveCommentCaptureDto
  cart: LiveBuyerMergedCartDto | null
  matchedAnyCode: boolean
  deduplicated: boolean
  reservedItems: LiveMatchedItem[]
  waitlistedItems: LiveMatchedItem[]
}> {
  const { store } = await loadStore(storeId)
  const detail = await getLiveSessionDetail(storeId, sessionId, store.slug)
  if (!detail) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Live session not found")
  }
  if (detail.session.status !== "active") {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Live session has already ended"
    )
  }

  const parsed = parseLiveCommentOrder(body.commentText)
  const externalUserId = buildLiveBuyerUserId(body)
  const externalCommentId =
    body.externalCommentId?.trim() || `manual:${randomUUID()}`
  const externalPostId =
    body.externalPostId?.trim() || detail.session.externalVideoId || null

  if (parsed.hasOrderIntent) {
    const result = await captureLiveCommentWithStockHold({
      storeId,
      liveSessionId: detail.session.id,
      provider: body.provider,
      externalPostId,
      externalCommentId,
      externalUserId,
      buyerName: body.buyerName,
      commentText: body.commentText,
      parsedItems: parsed.items,
      phoneHidden: parsed.hasPhone,
      ttlMinutes: detail.session.reservationTtlMinutes,
    })

    if (result.matchedAnyCode && result.capture) {
      if (result.reservedItems.length > 0 && !result.deduplicated) {
        await invalidatePublicCatalog(storeId).catch(() => undefined)
      }
      if (!result.deduplicated) {
        publishInboxEvent(storeId, {
          type: "live.comment.captured",
          storeId,
          liveSessionId: detail.session.id,
          capture: result.capture,
          cart: result.cart,
        })
      }
      return {
        capture: result.capture,
        cart: result.cart,
        matchedAnyCode: true,
        deduplicated: result.deduplicated,
        reservedItems: result.reservedItems,
        waitlistedItems: result.waitlistedItems,
      }
    }
  }

  const unmatched = await recordUnmatchedCommentCapture({
    storeId,
    liveSessionId: detail.session.id,
    provider: body.provider,
    externalPostId,
    externalCommentId,
    externalUserId,
    buyerName: body.buyerName,
    commentText: body.commentText,
    status: "unmatched",
    phoneHidden: parsed.hasPhone,
  })
  if (!unmatched.deduplicated) {
    publishInboxEvent(storeId, {
      type: "live.comment.captured",
      storeId,
      liveSessionId: detail.session.id,
      capture: unmatched.capture,
      cart: null,
    })
  }
  return {
    capture: unmatched.capture,
    cart: null,
    matchedAnyCode: false,
    deduplicated: unmatched.deduplicated,
    reservedItems: [],
    waitlistedItems: [],
  }
}

export async function dismissStoreLiveComment(
  storeId: string,
  captureId: string
): Promise<LiveCommentCaptureDto> {
  const capture = await dismissLiveCapture(storeId, captureId)
  if (!capture) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Live comment not found")
  }
  publishInboxEvent(storeId, {
    type: "live.comment.captured",
    storeId,
    liveSessionId: capture.liveSessionId,
    capture,
    cart: null,
  })
  return capture
}

async function sendMetaCommentReplies(input: {
  storeId: string
  capture: LiveCommentCaptureDto
  replyText: string
  sendPublicReply: boolean
  sendPrivateDm: boolean
  fetchImpl?: typeof fetch
}): Promise<{ deliveredPublicReply: boolean; deliveredPrivateDm: boolean }> {
  if (
    (input.capture.provider !== "messenger" &&
      input.capture.provider !== "instagram") ||
    (!input.sendPublicReply && !input.sendPrivateDm)
  ) {
    return { deliveredPublicReply: false, deliveredPrivateDm: false }
  }

  const connections = await getStoreChannelConnections(
    input.storeId,
    input.capture.provider
  )
  const activeConn = connections.find((c) => c.status === "active")
  if (!activeConn) {
    return { deliveredPublicReply: false, deliveredPrivateDm: false }
  }

  const tokenInfo = await getChannelConnectionDecryptedToken(
    input.storeId,
    activeConn.id
  ).catch(() => null)
  if (!tokenInfo?.accessToken) {
    return { deliveredPublicReply: false, deliveredPrivateDm: false }
  }

  const doFetch = input.fetchImpl ?? fetch
  const graphVer = env.META_GRAPH_API_VERSION
  let deliveredPublicReply = false
  let deliveredPrivateDm = false

  if (input.sendPublicReply) {
    const edge = input.capture.provider === "instagram" ? "replies" : "comments"
    const res = await doFetch(
      `https://graph.facebook.com/${graphVer}/${encodeURIComponent(input.capture.externalCommentId)}/${edge}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${tokenInfo.accessToken}`,
        },
        body: JSON.stringify({ message: input.replyText.slice(0, 1000) }),
        signal: AbortSignal.timeout(8_000),
      }
    ).catch(() => null)
    deliveredPublicReply = Boolean(res?.ok)
  }

  if (input.sendPrivateDm) {
    const linkedPageId =
      input.capture.provider === "instagram" &&
      typeof (activeConn.metadata as Record<string, unknown> | undefined)
        ?.linkedPageId === "string"
        ? ((activeConn.metadata as Record<string, unknown>)
            .linkedPageId as string)
        : activeConn.externalAccountId

    if (linkedPageId) {
      const res = await doFetch(
        `https://graph.facebook.com/${graphVer}/${encodeURIComponent(linkedPageId)}/messages`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${tokenInfo.accessToken}`,
          },
          body: JSON.stringify({
            recipient: { comment_id: input.capture.externalCommentId },
            message: { text: input.replyText.slice(0, 1900) },
          }),
          signal: AbortSignal.timeout(8_000),
        }
      ).catch(() => null)
      deliveredPrivateDm = Boolean(res?.ok)
    }
  }

  return { deliveredPublicReply, deliveredPrivateDm }
}

export async function replyToStoreLiveComment(
  storeId: string,
  captureId: string,
  body: ReplyLiveCaptureBody
): Promise<{
  capture: LiveCommentCaptureDto
  checkoutUrl: string | null
  deliveredPublicReply: boolean
  deliveredPrivateDm: boolean
}> {
  const existing = await getLiveCaptureById(storeId, captureId)
  if (!existing) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Live comment not found")
  }
  const { store } = await loadStore(storeId)
  const cart = existing.orderDraftId
    ? await getLiveOrderDraft(storeId, existing.orderDraftId).catch(() => null)
    : null

  const checkoutUrl = body.includeCheckoutLink
    ? buildLiveCheckoutUrl({
        miniAppBaseUrl: env.MINI_APP_BASE_URL,
        storeSlug: store.slug,
        liveSessionId: existing.liveSessionId,
        draftId: existing.orderDraftId,
        cart,
        reservedItems: existing.matchedItems,
      })
    : null

  const trimmedReply = body.replyText.trim()
  const finalReplyText =
    checkoutUrl && !trimmedReply.includes(checkoutUrl)
      ? `${trimmedReply}\n\n${checkoutUrl}`
      : trimmedReply

  const delivery = await sendMetaCommentReplies({
    storeId,
    capture: existing,
    replyText: finalReplyText,
    sendPublicReply: body.sendPublicReply,
    sendPrivateDm: body.sendPrivateDm,
  })

  const updated = await markLiveCaptureReplied({
    storeId,
    captureId,
    replyText: finalReplyText,
    ...(existing.status === "unmatched" ? { status: "keyword_replied" } : {}),
  })
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Live comment not found")
  }

  publishInboxEvent(storeId, {
    type: "live.comment.captured",
    storeId,
    liveSessionId: updated.liveSessionId,
    capture: updated,
    cart,
  })

  return {
    capture: updated,
    checkoutUrl,
    deliveredPublicReply: delivery.deliveredPublicReply,
    deliveredPrivateDm: delivery.deliveredPrivateDm,
  }
}
