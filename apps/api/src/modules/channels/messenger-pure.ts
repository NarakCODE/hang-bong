import { createHash, createHmac, timingSafeEqual } from "node:crypto"

import type {
  ChannelContext,
  NormalizedActor,
  NormalizedAttachment,
  NormalizedChannelEvent,
} from "@hangbong/contracts"

export const MESSENGER_OAUTH_SCOPES = [
  "pages_messaging",
  "pages_show_list",
  "pages_manage_metadata",
  "pages_read_engagement",
  "pages_manage_engagement",
] as const

export const INSTAGRAM_OAUTH_SCOPES = [
  "instagram_basic",
  "instagram_manage_messages",
  "instagram_manage_comments",
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_metadata",
] as const

export const MESSENGER_SUBSCRIBED_FIELDS = [
  "messages",
  "messaging_postbacks",
  "message_deliveries",
  "message_reads",
  "message_echoes",
  "feed",
] as const

export const MESSENGER_MAX_TEXT_LENGTH = 2000
export const INSTAGRAM_MAX_TEXT_LENGTH = 1000

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8")
  const right = Buffer.from(b, "utf8")
  return left.length === right.length && timingSafeEqual(left, right)
}

export function computeMetaSignature(
  appSecret: string,
  rawBody: Buffer | string
): string {
  return `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`
}

/** Constant-time `X-Hub-Signature-256` check over the exact raw request bytes. */
export function verifyMetaSignature(input: {
  appSecret: string | undefined
  header: string | string[] | undefined
  rawBody: Buffer | string | undefined
}): boolean {
  if (!input.appSecret || input.rawBody === undefined) return false
  const presented = Array.isArray(input.header) ? input.header[0] : input.header
  if (typeof presented !== "string" || !presented.startsWith("sha256=")) {
    return false
  }
  const expected = computeMetaSignature(input.appSecret, input.rawBody)
  return safeEqual(presented.trim().toLowerCase(), expected)
}

export function resolveWebhookChallenge(input: {
  mode: unknown
  verifyToken: unknown
  challenge: unknown
  expectedToken: string | undefined
}): string | null {
  if (!input.expectedToken) return null
  if (input.mode !== "subscribe") return null
  if (typeof input.verifyToken !== "string") return null
  if (!safeEqual(input.verifyToken, input.expectedToken)) return null
  if (typeof input.challenge !== "string" || input.challenge.length === 0) {
    return null
  }
  return input.challenge
}

function shortHash(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex")
    .slice(0, 32)
}

type MessagingItem = Record<string, unknown>

export type MessengerWebhookEvent = {
  provider: "messenger" | "instagram"
  pageId: string
  eventType: string
  dedupeKey: string
  providerEventAt: Date | null
  payload: Record<string, unknown>
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return null
}

export function classifyMessengerItem(
  pageId: string,
  item: MessagingItem
): { eventType: string; dedupeKey: string } {
  const message = asRecord(item.message)
  if (message) {
    const mid = asString(message.mid)
    const isEcho = message.is_echo === true
    if (mid) {
      return isEcho
        ? { eventType: "message_echo", dedupeKey: `fb:echo:${mid}` }
        : { eventType: "message", dedupeKey: `fb:mid:${mid}` }
    }
    return {
      eventType: isEcho ? "message_echo" : "message",
      dedupeKey: `fb:msg:${shortHash([pageId, item])}`,
    }
  }
  const delivery = asRecord(item.delivery)
  if (delivery) {
    return {
      eventType: "delivery_receipt",
      dedupeKey: `fb:delivery:${shortHash([
        pageId,
        asRecord(item.sender)?.id,
        delivery.watermark,
        delivery.mids,
      ])}`,
    }
  }
  const read = asRecord(item.read)
  if (read) {
    return {
      eventType: "read_receipt",
      dedupeKey: `fb:read:${shortHash([
        pageId,
        asRecord(item.sender)?.id,
        read.watermark,
      ])}`,
    }
  }
  const postback = asRecord(item.postback)
  if (postback) {
    return {
      eventType: "postback",
      dedupeKey: `fb:postback:${shortHash([
        pageId,
        asRecord(item.sender)?.id,
        item.timestamp,
        postback.mid,
        postback.payload,
      ])}`,
    }
  }
  return {
    eventType: "unsupported",
    dedupeKey: `fb:other:${shortHash([pageId, item])}`,
  }
}

/**
 * Flattens a verified Meta webhook body (batched `entry[]`, possibly several
 * Pages) into one durable event per messaging item.
 */
export function splitMessengerWebhookBody(body: unknown): {
  events: MessengerWebhookEvent[]
  ignored: number
} {
  const root = asRecord(body)
  const events: MessengerWebhookEvent[] = []
  let ignored = 0
  const rootObject = root ? asString(root.object) : null
  if (
    !root ||
    (rootObject !== "page" && rootObject !== "instagram") ||
    !Array.isArray(root.entry)
  ) {
    return { events, ignored: 1 }
  }
  const provider: "messenger" | "instagram" =
    rootObject === "instagram" ? "instagram" : "messenger"

  for (const rawEntry of root.entry) {
    const entry = asRecord(rawEntry)
    const pageId = entry ? asString(entry.id) : null
    if (!entry || !pageId) {
      ignored += 1
      continue
    }
    const items = Array.isArray(entry.messaging) ? entry.messaging : []
    const changes = Array.isArray(entry.changes) ? entry.changes : []
    if (items.length === 0 && changes.length === 0) {
      ignored += 1
      continue
    }
    for (const rawItem of items) {
      const item = asRecord(rawItem)
      if (!item) {
        ignored += 1
        continue
      }
      const { eventType, dedupeKey } = classifyMessengerItem(pageId, item)
      const ts =
        typeof item.timestamp === "number" && Number.isFinite(item.timestamp)
          ? new Date(item.timestamp)
          : null
      events.push({
        provider,
        pageId,
        eventType,
        dedupeKey,
        providerEventAt: ts && !Number.isNaN(ts.getTime()) ? ts : null,
        payload: { provider, pageId, event: item },
      })
    }
    for (const rawChange of changes) {
      const change = asRecord(rawChange)
      const field = change ? asString(change.field) : null
      const value = change ? asRecord(change.value) : null
      if (
        !change ||
        !value ||
        (field !== "feed" && field !== "comments" && field !== "live_videos")
      ) {
        ignored += 1
        continue
      }
      const itemKind = asString(value.item)
      const verb = asString(value.verb)
      const hasLiveCommentId = Boolean(
        asString(value.comment_id) ??
          (asString(value.message) ?? asString(value.text)
            ? asString(value.id)
            : null)
      )
      const isComment =
        (field === "feed" && itemKind === "comment" && verb === "add") ||
        (field === "comments" && Boolean(asString(value.id))) ||
        (field === "live_videos" &&
          (verb === "add" || itemKind === "comment" || !verb) &&
          hasLiveCommentId)
      if (!isComment) {
        ignored += 1
        continue
      }
      const commentId =
        asString(value.comment_id) ?? asString(value.id) ?? shortHash([pageId, value])
      const externalPostId =
        asString(value.video_id) ??
        asString(value.live_video_id) ??
        asString(value.post_id) ??
        asString(asRecord(value.media)?.id)
      const tsSec =
        typeof value.created_time === "number" ? value.created_time * 1000 : NaN
      events.push({
        provider,
        pageId,
        eventType: "comment",
        dedupeKey: `${provider}:comment:${pageId}:${commentId}`,
        providerEventAt: Number.isFinite(tsSec) ? new Date(tsSec) : null,
        payload: {
          provider,
          pageId,
          ...(externalPostId ? { externalPostId } : {}),
          change,
        },
      })
    }
  }
  return { events, ignored }
}

function buildActor(psid: string): NormalizedActor {
  return {
    externalUserId: psid,
    username: null,
    displayName: null,
    firstName: null,
    lastName: null,
    avatarUrl: null,
    locale: null,
  }
}

function normalizeAttachments(
  raw: unknown,
  topLevelStickerId: string | null
): {
  attachments: NormalizedAttachment[]
  hasUnsupported: boolean
  storyMention: { id: string | null; url: string | null } | null
  isSticker: boolean
  stickerId: string | null
  sharedAttachment: { kind: string; title: string | null; url: string | null } | null
  attachmentKind: string | null
} {
  const attachments: NormalizedAttachment[] = []
  let hasUnsupported = false
  let storyMention: { id: string | null; url: string | null } | null = null
  let isSticker = Boolean(topLevelStickerId)
  let stickerId: string | null = topLevelStickerId
  let sharedAttachment: {
    kind: string
    title: string | null
    url: string | null
  } | null = null
  let attachmentKind: string | null = null
  if (!Array.isArray(raw)) {
    return {
      attachments,
      hasUnsupported,
      storyMention,
      isSticker,
      stickerId,
      sharedAttachment,
      attachmentKind,
    }
  }
  for (const entry of raw) {
    const att = asRecord(entry)
    const type = att ? asString(att.type)?.toLowerCase() ?? null : null
    const payload = att ? asRecord(att.payload) : null
    if (
      type === "image" ||
      type === "audio" ||
      type === "video" ||
      type === "file"
    ) {
      const payloadStickerId = payload ? asString(payload.sticker_id) : null
      if (payloadStickerId) {
        isSticker = true
        stickerId ??= payloadStickerId
      }
      attachments.push({
        kind: type,
        externalMediaId:
          (payload ? asString(payload.attachment_id) : null) ?? payloadStickerId,
        sourceUrl: payload ? asString(payload.url) : null,
        mimeType: null,
        byteSize: null,
        filename: payloadStickerId ? "sticker" : null,
      })
    } else if (type === "sticker") {
      isSticker = true
      const payloadStickerId =
        (payload ? asString(payload.sticker_id) : null) ??
        (payload ? asString(payload.attachment_id) : null)
      if (payloadStickerId) stickerId ??= payloadStickerId
      const stickerUrl = payload ? asString(payload.url) : null
      if (stickerUrl) {
        attachments.push({
          kind: "image",
          externalMediaId: payloadStickerId,
          sourceUrl: stickerUrl,
          mimeType: null,
          byteSize: null,
          filename: "sticker",
        })
      } else {
        attachmentKind ??= "sticker"
      }
    } else if (type === "story_mention") {
      storyMention = {
        id: payload ? asString(payload.id) : null,
        url: payload ? asString(payload.url) : null,
      }
    } else if (
      type === "fallback" ||
      type === "template" ||
      type === "reel" ||
      type === "ig_reel" ||
      type === "share" ||
      type === "post" ||
      type === "ig_post" ||
      type === "location"
    ) {
      attachmentKind ??= type
      if (!sharedAttachment) {
        const elements = Array.isArray(payload?.elements)
          ? payload.elements
          : Array.isArray(asRecord(payload?.generic)?.elements)
            ? (asRecord(payload?.generic)?.elements as unknown[])
            : []
        const firstEl = asRecord(elements[0])
        const firstElAction = asRecord(firstEl?.default_action)
        const coords = asRecord(payload?.coordinates)
        const lat =
          typeof coords?.lat === "number" && Number.isFinite(coords.lat)
            ? coords.lat
            : null
        const lng =
          typeof coords?.long === "number" && Number.isFinite(coords.long)
            ? coords.long
            : null
        const title =
          asString(att?.title) ??
          asString(payload?.title) ??
          asString(payload?.text) ??
          asString(firstEl?.title) ??
          null
        const url =
          asString(att?.url) ??
          asString(payload?.url) ??
          asString(firstElAction?.url) ??
          (lat !== null && lng !== null
            ? `https://maps.google.com/?q=${lat},${lng}`
            : null)
        if (title || url || type === "location") {
          sharedAttachment = { kind: type, title, url }
        }
      }
    } else {
      hasUnsupported = true
      if (type) attachmentKind ??= type
    }
  }
  return {
    attachments,
    hasUnsupported,
    storyMention,
    isSticker,
    stickerId,
    sharedAttachment,
    attachmentKind,
  }
}

function parseEchoProviderMetadata(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string" || !raw.trim()) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const rec = parsed as Record<string, unknown>
    const out: Record<string, unknown> = {}
    if (typeof rec.hbMsgId === "string" && rec.hbMsgId) out.hbMsgId = rec.hbMsgId
    if (rec.hbAux === 1) out.hbAux = 1
    return out
  } catch {
    return {}
  }
}

export function normalizeMessengerEvent(
  ctx: ChannelContext,
  verifiedEvent: unknown,
  now: Date = new Date()
): NormalizedChannelEvent[] {
  const wrapper = asRecord(verifiedEvent)
  const pageId = wrapper ? (asString(wrapper.pageId) ?? ctx.externalAccountId) : null
  const item = wrapper ? asRecord(wrapper.event) : null
  if (!wrapper || !item || !pageId) return []

  const { dedupeKey } = classifyMessengerItem(pageId, item)
  const receivedAt = now.toISOString()
  const ts = typeof item.timestamp === "number" ? new Date(item.timestamp) : null
  const providerEventAt =
    ts && !Number.isNaN(ts.getTime()) ? ts.toISOString() : null
  const base = {
    provider: ctx.provider,
    storeId: ctx.storeId,
    connectionId: ctx.connectionId,
    dedupeKey,
    providerEventAt,
    receivedAt,
    providerMetadata: {},
  }
  const senderId = asString(asRecord(item.sender)?.id)
  const recipientId = asString(asRecord(item.recipient)?.id)

  const message = asRecord(item.message)
  if (message) {
    const mid = asString(message.mid)
    const {
      attachments,
      hasUnsupported,
      storyMention,
      isSticker,
      stickerId,
      sharedAttachment,
      attachmentKind,
    } = normalizeAttachments(message.attachments, asString(message.sticker_id))
    const replyTo = asRecord(message.reply_to)
    const replyStory = replyTo ? asRecord(replyTo.story) : null
    const storyReply = replyStory
      ? {
          id: asString(replyStory.id),
          url: asString(replyStory.url),
        }
      : null
    const rawText =
      typeof message.text === "string" && message.text.trim().length > 0
        ? message.text
        : null
    const text =
      rawText !== null
        ? rawText
        : attachments.length === 0 && storyMention
          ? "[Mentioned your story]"
          : attachments.length === 0 && storyReply
            ? "[Replied to your story]"
            : null
    const messageKind = attachments.some((a) => a.kind === "image")
      ? "image"
      : attachments.some((a) => a.kind === "audio")
        ? "audio"
        : attachments.length > 0
          ? (attachments[0]!.kind as "video" | "file")
          : text !== null
            ? "text"
            : "unsupported"
    const contentMetadata: Record<string, unknown> = {}
    if (hasUnsupported) contentMetadata.hasUnsupportedAttachment = true
    if (storyMention) contentMetadata.storyMention = storyMention
    if (storyReply) contentMetadata.storyReply = storyReply
    if (isSticker) contentMetadata.isSticker = true
    if (stickerId) contentMetadata.stickerId = stickerId
    if (sharedAttachment) contentMetadata.sharedAttachment = sharedAttachment
    if (attachmentKind) contentMetadata.attachmentKind = attachmentKind
    if (message.is_unsupported === true) contentMetadata.isUnsupported = true

    if (message.is_echo === true) {
      if (!mid || !recipientId) return []
      return [
        {
          ...base,
          providerMetadata: {
            ...contentMetadata,
            ...parseEchoProviderMetadata(message.metadata),
          },
          kind: "echo",
          externalThreadId: recipientId,
          externalMessageId: mid,
          externalRecipientId: recipientId,
          messageKind,
          text,
          attachments,
        },
      ]
    }
    if (!mid || !senderId) return []
    return [
      {
        ...base,
        providerMetadata: contentMetadata,
        kind: "message",
        externalThreadId: senderId,
        externalMessageId: mid,
        replyToExternalMessageId:
          (replyTo ? asString(replyTo.mid) : null) ?? storyReply?.id ?? null,
        actor: buildActor(senderId),
        messageKind,
        text,
        attachments,
      },
    ]
  }

  const delivery = asRecord(item.delivery)
  if (delivery && senderId) {
    const watermark =
      typeof delivery.watermark === "number" ? new Date(delivery.watermark) : null
    return [
      {
        ...base,
        kind: "delivery_receipt",
        externalThreadId: senderId,
        externalMessageIds: Array.isArray(delivery.mids)
          ? delivery.mids.filter((m): m is string => typeof m === "string")
          : [],
        watermarkAt:
          watermark && !Number.isNaN(watermark.getTime())
            ? watermark.toISOString()
            : null,
      },
    ]
  }

  const read = asRecord(item.read)
  if (read && senderId) {
    const watermark =
      typeof read.watermark === "number" ? new Date(read.watermark) : null
    return [
      {
        ...base,
        kind: "read_receipt",
        externalThreadId: senderId,
        externalMessageIds: [],
        watermarkAt:
          watermark && !Number.isNaN(watermark.getTime())
            ? watermark.toISOString()
            : null,
      },
    ]
  }

  const postback = asRecord(item.postback)
  if (postback && senderId) {
    return [
      {
        ...base,
        kind: "postback",
        externalThreadId: senderId,
        externalEventId: asString(postback.mid) ?? dedupeKey,
        actor: buildActor(senderId),
        payload: typeof postback.payload === "string" ? postback.payload : "",
        title: typeof postback.title === "string" ? postback.title : null,
      },
    ]
  }

  return [
    {
      ...base,
      kind: "unsupported",
      externalThreadId: senderId,
      rawEventType:
        Object.keys(item).find(
          (key) => !["sender", "recipient", "timestamp"].includes(key)
        ) ?? "unknown",
      reason: "Messenger event type is not mapped to an inbox event",
    },
  ]
}

export function parseMetaSignedRequest(
  signedRequest: unknown,
  appSecret: string | undefined
): { userId: string } | null {
  if (!appSecret || typeof signedRequest !== "string") return null
  const parts = signedRequest.split(".")
  if (parts.length !== 2) return null
  const [sigB64, payloadB64] = parts as [string, string]
  const expected = createHmac("sha256", appSecret)
    .update(payloadB64)
    .digest("base64url")
  if (!safeEqual(sigB64.replace(/=+$/, ""), expected)) return null
  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { algorithm?: unknown; user_id?: unknown }
    if (
      typeof payload.algorithm !== "string" ||
      payload.algorithm.toUpperCase() !== "HMAC-SHA256"
    ) {
      return null
    }
    const userId = asString(payload.user_id)
    return userId ? { userId } : null
  } catch {
    return null
  }
}

export function buildMessengerAuthorizationUrl(input: {
  graphVersion: string
  appId: string
  redirectUri: string
  state: string
  codeChallenge?: string
  scopes?: readonly string[]
}): string {
  const url = new URL(
    `https://www.facebook.com/${input.graphVersion}/dialog/oauth`
  )
  url.searchParams.set("client_id", input.appId)
  url.searchParams.set("redirect_uri", input.redirectUri)
  url.searchParams.set("state", input.state)
  url.searchParams.set("response_type", "code")
  url.searchParams.set(
    "scope",
    (input.scopes ?? MESSENGER_OAUTH_SCOPES).join(",")
  )
  if (input.codeChallenge) {
    url.searchParams.set("code_challenge", input.codeChallenge)
    url.searchParams.set("code_challenge_method", "S256")
  }
  return url.toString()
}

export function buildInstagramAuthorizationUrl(input: {
  graphVersion: string
  appId: string
  redirectUri: string
  state: string
  codeChallenge?: string
}): string {
  return buildMessengerAuthorizationUrl({
    ...input,
    scopes: INSTAGRAM_OAUTH_SCOPES,
  })
}
