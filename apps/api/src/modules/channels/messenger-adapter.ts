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
 * API-side Messenger adapter. Capabilities and event normalization are real;
 * outbound delivery is intentionally owned by the worker (`channel-outbound`)
 * so Page tokens are only ever decrypted in the worker process.
 */
export class MessengerChannelAdapter implements ChannelAdapter {
  readonly provider = "messenger" as const

  async capabilities(_ctx: ChannelContext): Promise<ChannelCapabilities> {
    return getDefaultChannelCapabilities("messenger")
  }

  async normalizeEvent(
    ctx: ChannelContext,
    verifiedEvent: unknown
  ): Promise<NormalizedChannelEvent[]> {
    return normalizeMessengerEvent(ctx, verifiedEvent)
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
          "Messenger messages are dispatched by the outbound worker, not the API process",
        retryable: false,
        retryAfterSeconds: null,
        providerCode: null,
        requiresReauth: false,
      },
    }
  }
}
