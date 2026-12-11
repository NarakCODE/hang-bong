import {
  ERROR_CODES,
  getDefaultChannelCapabilities,
  type ChannelAdapter,
  type ChannelCapabilities,
  type ChannelContext,
  type NormalizedChannelEvent,
  type OutboundMessagePayload,
  type SendResult,
} from "@hangbong/contracts"

import { normalizeMessengerEvent } from "./messenger-pure.js"

/**
 * Instagram Messaging & Comment adapter backed by Meta Graph webhooks and
 * worker-owned outbound dispatch.
 */
export class InstagramChannelAdapter implements ChannelAdapter {
  readonly provider = "instagram" as const

  async capabilities(_ctx: ChannelContext): Promise<ChannelCapabilities> {
    return getDefaultChannelCapabilities("instagram")
  }

  async normalizeEvent(
    ctx: ChannelContext,
    verifiedEvent: unknown
  ): Promise<NormalizedChannelEvent[]> {
    return normalizeMessengerEvent({ ...ctx, provider: "instagram" }, verifiedEvent)
  }

  async send(
    _ctx: ChannelContext,
    _message: OutboundMessagePayload
  ): Promise<SendResult> {
    return {
      ok: false,
      status: "failed",
      providerMessageId: null,
      acceptedAt: null,
      error: {
        category: "unsupported_type",
        code: ERROR_CODES.CHANNEL_UNSUPPORTED,
        message:
          "Instagram messages are dispatched by the outbound worker, not the API process",
        retryable: false,
        retryAfterSeconds: null,
        providerCode: null,
        requiresReauth: false,
      },
    }
  }
}
