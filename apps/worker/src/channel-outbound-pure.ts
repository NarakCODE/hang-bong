import { UnrecoverableError } from "bullmq"
import { GrammyError } from "grammy"

import {
  BOT_ICON_REGISTRY,
  applyBotButtonIcon,
  type BotIconKey,
  type ChannelProvider,
  type MessageDeliveryStatus,
  type WsServerFrame,
} from "@hangbong/contracts"
import type { OutboundDispatchContext } from "@hangbong/db"

import { redactOutboundSecrets } from "./telegram-outbound-pure.js"

export type OutboundErrorOutcome =
  | "rate_limited"
  | "reauth_required"
  | "blocked"
  | "unknown"
  | "transient"
  | "failed"

export type OutboundErrorClassification = {
  outcome: OutboundErrorOutcome
  retryAfterSeconds: number | null
  errorCode: string
  errorMessage: string
  unrecoverable: boolean
}

const TELEGRAM_BLOCKED_DESC_RE =
  /(bot was blocked by the user|user is deactivated|chat not found|peer_id_invalid|have no rights to send|bot was kicked|forbidden)/i

const AMBIGUOUS_TIMEOUT_RE =
  /(timeout|timed out|aborted|econnreset|epipe|etimedout|socket hang up|und_err_headers_timeout|und_err_body_timeout)/i

const TRANSIENT_NETWORK_RE =
  /(econnrefused|enotfound|eai_again|ehostunreach|network error|fetch failed)/i

export function classifyTelegramOutboundError(
  error: unknown,
  dispatched: boolean
): OutboundErrorClassification {
  if (error instanceof GrammyError) {
    if (error.error_code === 429) {
      const retryAfter =
        typeof error.parameters?.retry_after === "number" &&
        error.parameters.retry_after > 0
          ? error.parameters.retry_after
          : 1
      return {
        outcome: "rate_limited",
        retryAfterSeconds: retryAfter,
        errorCode: "RATE_LIMITED",
        errorMessage: `Telegram rate limit exceeded (retry after ${retryAfter}s)`,
        unrecoverable: false,
      }
    }

    if (error.error_code === 401) {
      return {
        outcome: "reauth_required",
        retryAfterSeconds: null,
        errorCode: "TOKEN_REVOKED",
        errorMessage: "Telegram bot token was revoked or rejected",
        unrecoverable: true,
      }
    }

    if (
      error.error_code === 403 ||
      (error.error_code === 400 &&
        TELEGRAM_BLOCKED_DESC_RE.test(error.description))
    ) {
      return {
        outcome: "blocked",
        retryAfterSeconds: null,
        errorCode: "CHANNEL_POLICY_BLOCKED",
        errorMessage: "Customer blocked the bot or chat is unreachable",
        unrecoverable: true,
      }
    }

    if (error.error_code >= 500) {
      return {
        outcome: "transient",
        retryAfterSeconds: null,
        errorCode: "TELEGRAM_SERVER_ERROR",
        errorMessage: redactOutboundSecrets(
          `Telegram server error (${error.error_code})`
        ),
        unrecoverable: false,
      }
    }

    return {
      outcome: "failed",
      retryAfterSeconds: null,
      errorCode: "TELEGRAM_BAD_REQUEST",
      errorMessage: redactOutboundSecrets(
        `Telegram rejected message (${error.error_code}): ${error.description}`
      ).slice(0, 500),
      unrecoverable: true,
    }
  }

  const rawMsg =
    error instanceof Error ? `${error.name} ${error.message}` : String(error)

  if (dispatched && AMBIGUOUS_TIMEOUT_RE.test(rawMsg)) {
    return {
      outcome: "unknown",
      retryAfterSeconds: null,
      errorCode: "AMBIGUOUS_TIMEOUT",
      errorMessage:
        "Delivery timed out after dispatch; confirm before retrying",
      unrecoverable: true,
    }
  }

  if (TRANSIENT_NETWORK_RE.test(rawMsg) || AMBIGUOUS_TIMEOUT_RE.test(rawMsg)) {
    return {
      outcome: "transient",
      retryAfterSeconds: null,
      errorCode: "TRANSIENT_NETWORK_ERROR",
      errorMessage: redactOutboundSecrets(rawMsg).slice(0, 500),
      unrecoverable: false,
    }
  }

  return {
    outcome: "transient",
    retryAfterSeconds: null,
    errorCode: "DELIVERY_ERROR",
    errorMessage: redactOutboundSecrets(
      error instanceof Error ? error.message : "Delivery failed"
    ).slice(0, 500),
    unrecoverable: false,
  }
}

export function computeOutboundBackoffMs(
  attemptsMade: number,
  rng: () => number = Math.random
): number {
  const baseMs = Math.min(60_000, 1_000 * 2 ** Math.max(0, attemptsMade))
  const jitterFactor = 0.75 + 0.5 * Math.min(1, Math.max(0, rng()))
  return Math.max(500, Math.round(baseMs * jitterFactor))
}

export function extractMediaKeyFromStoredUrl(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  if (trimmed.startsWith("r2:")) {
    return trimmed.slice(3).replace(/^\/+/, "") || null
  }
  const match = trimmed.match(/\/media\/([^?#]+)/)
  if (!match?.[1]) return null
  try {
    return decodeURIComponent(match[1]).replace(/^\/+/, "") || null
  } catch {
    return match[1].replace(/^\/+/, "") || null
  }
}

export function buildStatusChangedFrame(input: {
  storeId: string
  conversationId: string
  messageId: string
  deliveryStatus: MessageDeliveryStatus
  providerMessageId: string | null
  deliveryError: string | null
}): Extract<WsServerFrame, { type: "inbox.message.status_changed" }> {
  return {
    type: "inbox.message.status_changed",
    storeId: input.storeId,
    conversationId: input.conversationId,
    messageId: input.messageId,
    deliveryStatus: input.deliveryStatus,
    providerMessageId: input.providerMessageId,
    deliveryError: input.deliveryError,
  }
}

export function buildSweepOutboundJobId(
  outboxId: string,
  nowMs: number = Date.now(),
  bucketMs = 20_000
): string {
  const safeBucketMs = Math.max(1_000, Math.trunc(bucketMs))
  return `outbox:${outboxId}:sweep:${Math.floor(nowMs / safeBucketMs)}`
}

export interface WorkerOutboundSendResult {
  providerMessageId: string | null
  acceptedAt: Date
}

export interface WorkerOutboundAdapter {
  readonly provider: ChannelProvider
  send(input: {
    context: OutboundDispatchContext
    accessToken: string
  }): Promise<WorkerOutboundSendResult>
}

export class WorkerOutboundRegistry {
  private readonly adapters = new Map<ChannelProvider, WorkerOutboundAdapter>()

  register(adapter: WorkerOutboundAdapter): this {
    this.adapters.set(adapter.provider, adapter)
    return this
  }

  has(provider: ChannelProvider): boolean {
    return this.adapters.has(provider)
  }

  get(provider: ChannelProvider): WorkerOutboundAdapter {
    const adapter = this.adapters.get(provider)
    if (!adapter) {
      throw new UnrecoverableError(
        `CHANNEL_UNSUPPORTED: provider '${provider}' is not enabled`
      )
    }
    return adapter
  }
}

export type TelegramInlineButton =
  | { text: string; url: string; icon_custom_emoji_id?: string; style?: string }
  | { text: string; callback_data: string; icon_custom_emoji_id?: string; style?: string }
  | {
      text: string
      web_app: { url: string }
      icon_custom_emoji_id?: string
      style?: string
    }

function parseBotIconKey(value: unknown): BotIconKey | undefined {
  return typeof value === "string" && value in BOT_ICON_REGISTRY
    ? (value as BotIconKey)
    : undefined
}

function parseButtonStyle(value: unknown): "primary" | "success" | "danger" | undefined {
  return value === "primary" || value === "success" || value === "danger"
    ? value
    : undefined
}

function isValidHttpsWebAppUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value || /\s/.test(value)) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === "https:" && parsed.hostname.length > 0
  } catch {
    return false
  }
}

function applyInlineButtonOptions(
  base: TelegramInlineButton,
  item: object
): TelegramInlineButton {
  const icon = parseBotIconKey(
    ("iconKey" in item ? item.iconKey : undefined) ??
      ("icon" in item ? item.icon : undefined)
  )
  const iconCustomEmojiId =
    "iconCustomEmojiId" in item && typeof item.iconCustomEmojiId === "string"
      ? item.iconCustomEmojiId
      : undefined
  const style = "style" in item ? parseButtonStyle(item.style) : undefined
  if (!icon && !iconCustomEmojiId && !style) {
    return base
  }
  return applyBotButtonIcon(base, { icon, iconCustomEmojiId, style })
}

/** Builds Telegram inline_keyboard markup from outbox message callback/web_app rows and URL buttons. */
export function buildTelegramReplyMarkup(
  metadata: Record<string, unknown>
): { inline_keyboard: Array<Array<TelegramInlineButton>> } | undefined {
  const inlineKeyboard: Array<Array<TelegramInlineButton>> = []

  const rawCallbackRows = metadata.replyCallbackRows
  if (Array.isArray(rawCallbackRows)) {
    for (const row of rawCallbackRows) {
      if (!Array.isArray(row)) continue
      const parsedRow: TelegramInlineButton[] = []
      for (const item of row) {
        if (
          !item ||
          typeof item !== "object" ||
          !("text" in item) ||
          typeof item.text !== "string"
        ) {
          continue
        }
        if ("data" in item && typeof item.data === "string") {
          parsedRow.push(
            applyInlineButtonOptions(
              { text: item.text, callback_data: item.data },
              item
            )
          )
        } else if ("webAppUrl" in item && isValidHttpsWebAppUrl(item.webAppUrl)) {
          parsedRow.push(
            applyInlineButtonOptions(
              { text: item.text, web_app: { url: item.webAppUrl } },
              item
            )
          )
        }
      }
      if (parsedRow.length > 0) {
        inlineKeyboard.push(parsedRow)
      }
    }
  }

  const rawButtons = metadata.replyUrlButtons
  if (Array.isArray(rawButtons) && rawButtons.length > 0) {
    const buttons: TelegramInlineButton[] = []
    for (const item of rawButtons) {
      if (
        item &&
        typeof item === "object" &&
        "text" in item &&
        "url" in item &&
        typeof item.text === "string" &&
        typeof item.url === "string"
      ) {
        buttons.push(
          applyInlineButtonOptions({ text: item.text, url: item.url }, item)
        )
      }
    }
    if (buttons.length > 0) {
      inlineKeyboard.push(buttons)
    }
  }

  return inlineKeyboard.length > 0
    ? { inline_keyboard: inlineKeyboard }
    : undefined
}
