import { Api, InputFile } from "grammy"

import type {
  ChannelAdapter,
  ChannelCapabilities,
  ChannelContext,
  NormalizedChannelEvent,
  OutboundMessagePayload,
  SendResult,
} from "@hangbong/contracts"
import { getChannelConnectionDecryptedToken } from "@hangbong/db"

import { readMedia } from "../../lib/media.js"

import {
  classifyTelegramSendError,
  getTelegramCapabilities,
  normalizeTelegramUpdate,
} from "./telegram-adapter-pure.js"

export type TelegramSendTransport = (input: {
  token: string
  chatId: string
  message: OutboundMessagePayload
}) => Promise<{ providerMessageId: string | null }>

export type TelegramTokenResolver = (
  storeId: string,
  connectionId: string
) => Promise<{ accessToken: string } | null>

async function defaultTelegramSendTransport(input: {
  token: string
  chatId: string
  message: OutboundMessagePayload
}): Promise<{ providerMessageId: string | null }> {
  const api = new Api(input.token)
  const firstAtt = input.message.attachments[0]
  if (firstAtt) {
    let source: string | InputFile | null = firstAtt.providerMediaId ?? null
    if (!source) {
      const media = await readMedia(firstAtt.objectKey)
      if (media) {
        const filename = firstAtt.objectKey.split("/").pop() || "attachment.jpg"
        source = new InputFile(media.body, filename)
      }
    }
    if (!source) {
      throw new Error("Attachment media not found")
    }
    const sent = await api.sendPhoto(input.chatId, source, {
      ...(input.message.body ? { caption: input.message.body } : {}),
    })
    return { providerMessageId: String(sent.message_id) }
  }

  const sent = await api.sendMessage(
    input.chatId,
    input.message.body ?? "Update from the store"
  )
  return { providerMessageId: String(sent.message_id) }
}

export class TelegramChannelAdapter implements ChannelAdapter {
  readonly provider = "telegram" as const
  private readonly resolveToken: TelegramTokenResolver
  private readonly transport: TelegramSendTransport

  constructor(deps?: {
    resolveToken?: TelegramTokenResolver
    transport?: TelegramSendTransport
  }) {
    this.resolveToken = deps?.resolveToken ?? getChannelConnectionDecryptedToken
    this.transport = deps?.transport ?? defaultTelegramSendTransport
  }

  async capabilities(_ctx: ChannelContext): Promise<ChannelCapabilities> {
    return getTelegramCapabilities()
  }

  async normalizeEvent(
    ctx: ChannelContext,
    verifiedEvent: unknown
  ): Promise<NormalizedChannelEvent[]> {
    return normalizeTelegramUpdate(ctx, verifiedEvent)
  }

  async send(
    ctx: ChannelContext,
    message: OutboundMessagePayload
  ): Promise<SendResult> {
    const creds = await this.resolveToken(ctx.storeId, ctx.connectionId)
    if (!creds) {
      return {
        ok: false,
        status: "failed",
        providerMessageId: null,
        acceptedAt: null,
        error: {
          category: "unauthorized",
          code: "CHANNEL_DISCONNECTED",
          message: "Channel credentials are missing or revoked",
          retryable: false,
          retryAfterSeconds: null,
          providerCode: null,
          requiresReauth: true,
        },
      }
    }

    let dispatched = false
    try {
      dispatched = true
      const sent = await this.transport({
        token: creds.accessToken,
        chatId: message.externalThreadId,
        message,
      })
      return {
        ok: true,
        status: "sent",
        providerMessageId: sent.providerMessageId,
        acceptedAt: new Date().toISOString(),
        error: null,
      }
    } catch (error) {
      const normalized = classifyTelegramSendError(error, dispatched)
      const status =
        normalized.category === "ambiguous_outcome"
          ? "unknown"
          : normalized.category === "forbidden_policy" ||
              normalized.category === "invalid_recipient"
            ? "blocked"
            : "failed"
      return {
        ok: false,
        status,
        providerMessageId: null,
        acceptedAt: null,
        error: normalized,
      }
    }
  }
}
