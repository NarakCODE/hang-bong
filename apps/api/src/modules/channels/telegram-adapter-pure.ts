import { GrammyError } from "grammy"
import type { Message, Update, User } from "grammy/types"

import {
  getDefaultChannelCapabilities,
  type ChannelCapabilities,
  type ChannelContext,
  type MessageKind,
  type NormalizedActor,
  type NormalizedAttachment,
  type NormalizedChannelEvent,
  type NormalizedSendError,
} from "@hangbong/contracts"

export function getTelegramCapabilities(): ChannelCapabilities {
  return getDefaultChannelCapabilities("telegram")
}

function buildActor(from: User | undefined, fallbackId: string): NormalizedActor {
  if (!from) {
    return {
      externalUserId: fallbackId,
      username: null,
      displayName: null,
      firstName: null,
      lastName: null,
      avatarUrl: null,
      locale: null,
    }
  }
  const firstName = from.first_name?.trim() || null
  const lastName = from.last_name?.trim() || null
  const displayName =
    [firstName, lastName].filter((v): v is string => Boolean(v)).join(" ") ||
    null
  return {
    externalUserId: String(from.id),
    username: from.username?.trim() || null,
    displayName,
    firstName,
    lastName,
    avatarUrl: null,
    locale: from.language_code?.trim() || null,
  }
}

function extractMessageContent(msg: Message): {
  messageKind: MessageKind
  text: string | null
  attachments: NormalizedAttachment[]
} {
  const caption =
    "caption" in msg && typeof msg.caption === "string"
      ? msg.caption.trim() || null
      : null

  if ("text" in msg && typeof msg.text === "string") {
    return {
      messageKind: "text",
      text: msg.text,
      attachments: [],
    }
  }

  if ("photo" in msg && Array.isArray(msg.photo) && msg.photo.length > 0) {
    const largest = msg.photo.at(-1)
    return {
      messageKind: "image",
      text: caption,
      attachments: largest
        ? [
            {
              kind: "image",
              externalMediaId: largest.file_id,
              sourceUrl: null,
              mimeType: "image/jpeg",
              byteSize: largest.file_size ?? null,
              filename: null,
            },
          ]
        : [],
    }
  }

  if ("document" in msg && msg.document) {
    return {
      messageKind: "file",
      text: caption,
      attachments: [
        {
          kind: "file",
          externalMediaId: msg.document.file_id,
          sourceUrl: null,
          mimeType: msg.document.mime_type ?? null,
          byteSize: msg.document.file_size ?? null,
          filename: msg.document.file_name ?? null,
        },
      ],
    }
  }

  if ("audio" in msg && msg.audio) {
    return {
      messageKind: "audio",
      text: caption,
      attachments: [
        {
          kind: "audio",
          externalMediaId: msg.audio.file_id,
          sourceUrl: null,
          mimeType: msg.audio.mime_type ?? null,
          byteSize: msg.audio.file_size ?? null,
          filename: msg.audio.file_name ?? null,
        },
      ],
    }
  }

  if ("voice" in msg && msg.voice) {
    return {
      messageKind: "audio",
      text: caption,
      attachments: [
        {
          kind: "audio",
          externalMediaId: msg.voice.file_id,
          sourceUrl: null,
          mimeType: msg.voice.mime_type ?? "audio/ogg",
          byteSize: msg.voice.file_size ?? null,
          filename: null,
        },
      ],
    }
  }

  if ("video" in msg && msg.video) {
    return {
      messageKind: "video",
      text: caption,
      attachments: [
        {
          kind: "video",
          externalMediaId: msg.video.file_id,
          sourceUrl: null,
          mimeType: msg.video.mime_type ?? null,
          byteSize: msg.video.file_size ?? null,
          filename: msg.video.file_name ?? null,
        },
      ],
    }
  }

  return {
    messageKind: "unsupported",
    text: caption,
    attachments: [],
  }
}

export function normalizeTelegramUpdate(
  ctx: ChannelContext,
  verifiedEvent: unknown,
  now: Date = new Date()
): NormalizedChannelEvent[] {
  if (!verifiedEvent || typeof verifiedEvent !== "object") {
    return []
  }
  const update = verifiedEvent as Partial<Update>
  const updateId =
    typeof update.update_id === "number" ? update.update_id : null
  if (updateId === null) {
    return []
  }

  const receivedAt = now.toISOString()
  const dedupeKey = `tg:upd:${updateId}`
  const msg = update.message ?? update.edited_message
  if (msg) {
    const content = extractMessageContent(msg)
    const threadId = String(msg.chat.id)
    return [
      {
        kind: "message",
        provider: "telegram",
        storeId: ctx.storeId,
        connectionId: ctx.connectionId,
        dedupeKey,
        providerEventAt: new Date(msg.date * 1000).toISOString(),
        receivedAt,
        providerMetadata: {
          updateId,
          chatType: msg.chat.type,
          isEdited: Boolean(update.edited_message),
        },
        externalThreadId: threadId,
        externalMessageId: String(msg.message_id),
        replyToExternalMessageId: msg.reply_to_message
          ? String(msg.reply_to_message.message_id)
          : null,
        actor: buildActor(msg.from, threadId),
        messageKind: content.messageKind,
        text: content.text,
        attachments: content.attachments,
      },
    ]
  }

  const cb = update.callback_query
  if (cb) {
    const chatId = cb.message?.chat.id ?? cb.from.id
    return [
      {
        kind: "postback",
        provider: "telegram",
        storeId: ctx.storeId,
        connectionId: ctx.connectionId,
        dedupeKey,
        providerEventAt: null,
        receivedAt,
        providerMetadata: {
          updateId,
          chatType: cb.message?.chat.type ?? "private",
        },
        externalThreadId: String(chatId),
        externalEventId: cb.id,
        actor: buildActor(cb.from, String(cb.from.id)),
        payload: cb.data ?? "",
        title: null,
      },
    ]
  }

  const rawEventType =
    Object.keys(update).find((key) => key !== "update_id") ?? "unknown"

  return [
    {
      kind: "unsupported",
      provider: "telegram",
      storeId: ctx.storeId,
      connectionId: ctx.connectionId,
      dedupeKey,
      providerEventAt: null,
      receivedAt,
      providerMetadata: { updateId },
      externalThreadId: null,
      rawEventType,
      reason: `Telegram update '${rawEventType}' is not mapped to an inbox event`,
    },
  ]
}

const TELEGRAM_BLOCKED_DESC_RE =
  /(bot was blocked by the user|user is deactivated|chat not found|peer_id_invalid|have no rights to send|bot was kicked|forbidden)/i

const AMBIGUOUS_NETWORK_RE =
  /(timeout|timed out|aborted|econnreset|epipe|etimedout|socket hang up|und_err_headers_timeout|und_err_body_timeout)/i

const TRANSIENT_NETWORK_RE =
  /(econnrefused|enotfound|eai_again|ehostunreach|network error|fetch failed)/i

export function classifyTelegramSendError(
  error: unknown,
  dispatched: boolean
): NormalizedSendError {
  if (error instanceof GrammyError) {
    if (error.error_code === 429) {
      const retryAfter =
        typeof error.parameters?.retry_after === "number" &&
        error.parameters.retry_after > 0
          ? error.parameters.retry_after
          : 1
      return {
        category: "rate_limited",
        code: "RATE_LIMITED",
        message: `Telegram rate limit exceeded (retry after ${retryAfter}s)`,
        retryable: true,
        retryAfterSeconds: retryAfter,
        providerCode: "429",
        requiresReauth: false,
      }
    }

    if (error.error_code === 401) {
      return {
        category: "unauthorized",
        code: "TOKEN_REVOKED",
        message: "Telegram bot token was revoked or rejected",
        retryable: false,
        retryAfterSeconds: null,
        providerCode: "401",
        requiresReauth: true,
      }
    }

    if (
      error.error_code === 403 ||
      (error.error_code === 400 &&
        TELEGRAM_BLOCKED_DESC_RE.test(error.description))
    ) {
      return {
        category: error.error_code === 403 ? "forbidden_policy" : "invalid_recipient",
        code: "CHANNEL_POLICY_BLOCKED",
        message: "Customer blocked the bot or chat is no longer reachable",
        retryable: false,
        retryAfterSeconds: null,
        providerCode: String(error.error_code),
        requiresReauth: false,
      }
    }

    if (error.error_code >= 500) {
      return {
        category: "transient_failure",
        code: "TELEGRAM_SERVER_ERROR",
        message: `Telegram server error (${error.error_code})`,
        retryable: true,
        retryAfterSeconds: null,
        providerCode: String(error.error_code),
        requiresReauth: false,
      }
    }

    return {
      category: "permanent_failure",
      code: "TELEGRAM_BAD_REQUEST",
      message: `Telegram rejected message (${error.error_code})`,
      retryable: false,
      retryAfterSeconds: null,
      providerCode: String(error.error_code),
      requiresReauth: false,
    }
  }

  const rawMsg =
    error instanceof Error ? `${error.name} ${error.message}` : String(error)
  if (dispatched && AMBIGUOUS_NETWORK_RE.test(rawMsg)) {
    return {
      category: "ambiguous_outcome",
      code: "AMBIGUOUS_TIMEOUT",
      message:
        "Delivery timed out after request dispatch; confirm before retrying",
      retryable: false,
      retryAfterSeconds: null,
      providerCode: null,
      requiresReauth: false,
    }
  }

  if (TRANSIENT_NETWORK_RE.test(rawMsg) || AMBIGUOUS_NETWORK_RE.test(rawMsg)) {
    return {
      category: "transient_failure",
      code: "TRANSIENT_NETWORK_ERROR",
      message: "Temporary network error contacting Telegram",
      retryable: true,
      retryAfterSeconds: null,
      providerCode: null,
      requiresReauth: false,
    }
  }

  return {
    category: "transient_failure",
    code: "DELIVERY_ERROR",
    message: "Failed to deliver Telegram message",
    retryable: true,
    retryAfterSeconds: null,
    providerCode: null,
    requiresReauth: false,
  }
}

export function buildChannelOutboundJobId(
  outboxId: string,
  retryNonce?: string
): string {
  const cleanNonce = retryNonce?.trim()
  return cleanNonce
    ? `outbox:${outboxId}:retry:${cleanNonce}`
    : `outbox:${outboxId}`
}
