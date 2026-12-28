import type {
  ChannelContext,
  NormalizedAttachment,
  NormalizedChannelEvent,
} from "@hangbong/contracts"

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

export function normalizeMessengerInboundPayload(
  ctx: ChannelContext,
  payload: unknown,
  dedupeKey: string,
  now: Date = new Date()
): NormalizedChannelEvent[] {
  const wrapper = asRecord(payload)
  if (!wrapper) return []

  const change = asRecord(wrapper.change)
  if (change) {
    const field = asString(change.field)
    const value = asRecord(change.value)
    if (
      value &&
      (field === "feed" || field === "comments" || field === "live_videos")
    ) {
      const commentId = asString(value.comment_id) ?? asString(value.id)
      const from = asRecord(value.from)
      const senderId = (from ? asString(from.id) : null) ?? "unknown"
      const senderName =
        (from ? asString(from.name) : null) ??
        (from ? asString(from.username) : null)
      const messageText = asString(value.message) ?? asString(value.text) ?? ""
      const createdTime =
        typeof value.created_time === "number"
          ? new Date(value.created_time * 1000).toISOString()
          : null
      if (!commentId) return []
      const externalPostId =
        asString(value.video_id) ??
        asString(value.live_video_id) ??
        asString(value.post_id) ??
        asString(asRecord(value.media)?.id) ??
        asString(wrapper.externalPostId)
      return [
        {
          provider: ctx.provider,
          storeId: ctx.storeId,
          connectionId: ctx.connectionId,
          dedupeKey,
          providerEventAt: createdTime,
          receivedAt: now.toISOString(),
          providerMetadata: { pageId: ctx.externalAccountId },
          kind: "comment",
          externalCommentId: commentId,
          externalPostId,
          externalParentCommentId: asString(value.parent_id),
          actor: {
            externalUserId: senderId,
            username: from ? asString(from.username) : null,
            displayName: senderName,
            firstName: senderName,
            lastName: null,
            avatarUrl: null,
            locale: null,
          },
          text: messageText,
          isHidden: value.is_hidden === true,
        },
      ]
    }
  }

  const item = asRecord(wrapper.event)
  if (!item) return []

  const ts = typeof item.timestamp === "number" ? new Date(item.timestamp) : null
  const providerEventAt =
    ts && !Number.isNaN(ts.getTime()) ? ts.toISOString() : null
  const base = {
    provider: ctx.provider,
    storeId: ctx.storeId,
    connectionId: ctx.connectionId,
    dedupeKey,
    providerEventAt,
    receivedAt: now.toISOString(),
    providerMetadata: {},
  }
  const senderId = asString(asRecord(item.sender)?.id)
  const recipientId = asString(asRecord(item.recipient)?.id)

  const message = asRecord(item.message)
  if (message) {
    const mid = asString(message.mid)
    const attachments: NormalizedAttachment[] = []
    let storyMention: { id: string | null; url: string | null } | null = null
    if (Array.isArray(message.attachments)) {
      for (const rawAtt of message.attachments) {
        const att = asRecord(rawAtt)
        const type = att ? asString(att.type) : null
        const p = att ? asRecord(att.payload) : null
        if (type === "image" || type === "audio" || type === "video" || type === "file") {
          attachments.push({
            kind: type,
            externalMediaId: p ? asString(p.attachment_id) : null,
            sourceUrl: p ? asString(p.url) : null,
            mimeType: null,
            byteSize: null,
            filename: null,
          })
        } else if (type === "story_mention") {
          storyMention = {
            id: p ? asString(p.id) : null,
            url: p ? asString(p.url) : null,
          }
        }
      }
    }
    const replyTo = asRecord(message.reply_to)
    const replyStory = replyTo ? asRecord(replyTo.story) : null
    const storyReply = replyStory
      ? {
          id: asString(replyStory.id),
          url: asString(replyStory.url),
        }
      : null
    const rawText = typeof message.text === "string" ? message.text : null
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
      : attachments.length > 0
        ? (attachments[0]!.kind as "audio" | "video" | "file")
        : text !== null
          ? "text"
          : "unsupported"
    if (message.is_echo === true) {
      if (!mid || !recipientId) return []
      return [
        {
          ...base,
          providerMetadata: parseEchoProviderMetadata(message.metadata),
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
    const providerMetadata: Record<string, unknown> = {}
    if (storyMention) providerMetadata.storyMention = storyMention
    if (storyReply) providerMetadata.storyReply = storyReply
    return [
      {
        ...base,
        providerMetadata,
        kind: "message",
        externalThreadId: senderId,
        externalMessageId: mid,
        replyToExternalMessageId:
          (replyTo ? asString(replyTo.mid) : null) ?? storyReply?.id ?? null,
        actor: {
          externalUserId: senderId,
          username: null,
          displayName: null,
          firstName: null,
          lastName: null,
          avatarUrl: null,
          locale: null,
        },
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
        actor: {
          externalUserId: senderId,
          username: null,
          displayName: null,
          firstName: null,
          lastName: null,
          avatarUrl: null,
          locale: null,
        },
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
      rawEventType: "unknown",
      reason: "Unsupported Messenger event",
    },
  ]
}
