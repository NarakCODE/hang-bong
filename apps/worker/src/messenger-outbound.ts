import { UnrecoverableError } from "bullmq"

import type { OutboundDispatchContext } from "@hangbong/db"

import {
  extractMediaKeyFromStoredUrl,
  type OutboundErrorClassification,
  type WorkerOutboundAdapter,
  type WorkerOutboundSendResult,
} from "./channel-outbound-pure.js"
import { env } from "./env.js"
import {
  isStoreScopedPrivateInboxKey,
  readMediaObject,
  readPrivateMedia,
} from "./media.js"
import { redactOutboundSecrets } from "./telegram-outbound-pure.js"

export class MetaSendApiError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly graphCode: number | null,
    readonly graphSubcode: number | null,
    readonly retryAfterSeconds: number | null,
    message: string
  ) {
    super(message)
    this.name = "MetaSendApiError"
  }
}

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613])
const POLICY_BLOCKED_CODES = new Set([10, 2018278, 551, 2018001, 2018109])
const AMBIGUOUS_TIMEOUT_RE =
  /(timeout|timed out|aborted|econnreset|epipe|etimedout|socket hang up|und_err_headers_timeout|und_err_body_timeout)/i
const TRANSIENT_NETWORK_RE =
  /(econnrefused|enotfound|eai_again|ehostunreach|network error|fetch failed)/i

export function classifyMessengerOutboundError(
  error: unknown,
  dispatched: boolean,
  provider: "messenger" | "instagram" = "messenger"
): OutboundErrorClassification {
  const label = provider === "instagram" ? "Instagram" : "Messenger"
  if (error instanceof MetaSendApiError) {
    if (error.graphCode === 190 || error.httpStatus === 401) {
      return {
        outcome: "reauth_required",
        retryAfterSeconds: null,
        errorCode: "TOKEN_REVOKED",
        errorMessage:
          provider === "instagram"
            ? "Instagram access token expired or was revoked"
            : "Facebook Page access token expired or was revoked",
        unrecoverable: true,
      }
    }
    if (
      error.httpStatus === 429 ||
      (error.graphCode !== null && RATE_LIMIT_CODES.has(error.graphCode))
    ) {
      const retryAfter = error.retryAfterSeconds ?? 5
      return {
        outcome: "rate_limited",
        retryAfterSeconds: retryAfter,
        errorCode: "RATE_LIMITED",
        errorMessage: `${label} rate limit exceeded (retry after ${retryAfter}s)`,
        unrecoverable: false,
      }
    }
    if (
      error.graphCode === 2018278 ||
      error.graphCode === 10 ||
      error.graphSubcode === 2018278
    ) {
      return {
        outcome: "blocked",
        retryAfterSeconds: null,
        errorCode: "CHANNEL_WINDOW_CLOSED",
        errorMessage: `24-hour ${label} policy window is closed`,
        unrecoverable: true,
      }
    }
    if (
      error.graphCode !== null &&
      POLICY_BLOCKED_CODES.has(error.graphCode)
    ) {
      return {
        outcome: "blocked",
        retryAfterSeconds: null,
        errorCode:
          error.graphCode === 551 ? "INVALID_RECIPIENT" : "CHANNEL_POLICY_BLOCKED",
        errorMessage: `Recipient unavailable or blocked by ${label} policy`,
        unrecoverable: true,
      }
    }
    if (error.httpStatus >= 500 || error.httpStatus === 0) {
      return {
        outcome: "transient",
        retryAfterSeconds: null,
        errorCode:
          provider === "instagram"
            ? "INSTAGRAM_SERVER_ERROR"
            : "MESSENGER_SERVER_ERROR",
        errorMessage: `${label} server error (${error.httpStatus})`,
        unrecoverable: false,
      }
    }
    return {
      outcome: "failed",
      retryAfterSeconds: null,
      errorCode: error.graphCode
        ? `META_${error.graphCode}`
        : provider === "instagram"
          ? "INSTAGRAM_BAD_REQUEST"
          : "MESSENGER_BAD_REQUEST",
      errorMessage: `${label} rejected message (${error.httpStatus}${
        error.graphCode ? `/${error.graphCode}` : ""
      })`,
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
      errorMessage: `${label} delivery timed out after dispatch; confirm before retrying`,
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

export function buildMessengerSendPayload(
  context: OutboundDispatchContext
): Record<string, unknown> {
  const recipientId = context.conversation.externalThreadId ?? null
  if (!recipientId) {
    throw new UnrecoverableError("Messenger conversation missing PSID")
  }

  const msg = context.message
  const metadata = msg.metadata
  const rawButtons = Array.isArray(metadata.replyUrlButtons)
    ? metadata.replyUrlButtons
    : []
  const firstBtn = rawButtons.find(
    (b): b is { text: string; url: string } =>
      Boolean(b) &&
      typeof b === "object" &&
      "text" in b &&
      "url" in b &&
      typeof b.text === "string" &&
      typeof b.url === "string"
  )

  if (msg.type === "product_card") {
    const title =
      typeof metadata.name === "string" && metadata.name.trim()
        ? metadata.name.trim().slice(0, 80)
        : (msg.body ?? "Product").slice(0, 80)
    const subtitle =
      typeof metadata.priceLabel === "string" && metadata.priceLabel.trim()
        ? metadata.priceLabel.trim().slice(0, 80)
        : undefined
    const imageUrl =
      typeof metadata.imageUrl === "string" && metadata.imageUrl.startsWith("https://")
        ? metadata.imageUrl
        : undefined
    const url =
      typeof metadata.deepLink === "string" && metadata.deepLink.startsWith("https://")
        ? metadata.deepLink
        : firstBtn?.url

    if (url) {
      return {
        recipient: { id: recipientId },
        messaging_type: "RESPONSE",
        message: {
          metadata: JSON.stringify({ hbMsgId: msg.id }),
          attachment: {
            type: "template",
            payload: {
              template_type: "generic",
              elements: [
                {
                  title,
                  ...(subtitle ? { subtitle } : {}),
                  ...(imageUrl ? { image_url: imageUrl } : {}),
                  buttons: [{ type: "web_url", url, title: "View item" }],
                },
              ],
            },
          },
        },
      }
    }
  }

  if (msg.type === "payment_request" && firstBtn?.url) {
    const text = (msg.body ?? "Payment request").slice(0, 640)
    return {
      recipient: { id: recipientId },
      messaging_type: "RESPONSE",
      message: {
        metadata: JSON.stringify({ hbMsgId: msg.id }),
        attachment: {
          type: "template",
          payload: {
            template_type: "button",
            text,
            buttons: [
              {
                type: "web_url",
                url: firstBtn.url,
                title: firstBtn.text.slice(0, 20),
              },
            ],
          },
        },
      },
    }
  }

  const maxTextLength =
    context.connection.provider === "instagram" ? 1000 : 2000

  return {
    recipient: { id: recipientId },
    messaging_type: "RESPONSE",
    message: {
      text: (msg.body ?? "Update from the store").slice(0, maxTextLength),
      metadata: JSON.stringify({ hbMsgId: msg.id }),
    },
  }
}

export type MessengerFetchImpl = (
  url: string,
  init: RequestInit
) => Promise<Response>

async function sendMetaGraphJson(input: {
  url: string
  accessToken: string
  body: Record<string, unknown>
  fetchImpl: MessengerFetchImpl
}): Promise<{ message_id?: unknown }> {
  const response = await input.fetchImpl(input.url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${input.accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(input.body),
    signal: AbortSignal.timeout(15_000),
  })
  return parseMetaSendResponse(response)
}

async function sendMetaGraphMultipartImage(input: {
  url: string
  accessToken: string
  recipientId: string
  bytes: Buffer
  mimeType: string
  filename: string
  metadata?: string
  fetchImpl: MessengerFetchImpl
}): Promise<{ message_id?: unknown }> {
  const form = new FormData()
  form.set("recipient", JSON.stringify({ id: input.recipientId }))
  form.set("messaging_type", "RESPONSE")
  form.set(
    "message",
    JSON.stringify({
      attachment: { type: "image", payload: { is_reusable: true } },
      ...(input.metadata ? { metadata: input.metadata } : {}),
    })
  )
  form.set(
    "filedata",
    new Blob([new Uint8Array(input.bytes)], { type: input.mimeType }),
    input.filename
  )

  const response = await input.fetchImpl(input.url, {
    method: "POST",
    headers: { authorization: `Bearer ${input.accessToken}` },
    body: form,
    signal: AbortSignal.timeout(20_000),
  })
  return parseMetaSendResponse(response)
}

async function parseMetaSendResponse(
  response: Response
): Promise<{ message_id?: unknown }> {
  const json = (await response.json().catch(() => null)) as {
    message_id?: unknown
    error?: { code?: unknown; error_subcode?: unknown }
  } | null
  if (!response.ok || json?.error) {
    const retryAfterHeader = response.headers.get("retry-after")
    const retryParsed = retryAfterHeader ? Number(retryAfterHeader) : NaN
    const retryAfterSeconds =
      Number.isFinite(retryParsed) && retryParsed > 0
        ? Math.ceil(retryParsed)
        : null
    throw new MetaSendApiError(
      response.status,
      typeof json?.error?.code === "number" ? json.error.code : null,
      typeof json?.error?.error_subcode === "number"
        ? json.error.error_subcode
        : null,
      retryAfterSeconds,
      `Messenger Send API failed (${response.status})`
    )
  }
  return json ?? {}
}

export class MessengerOutboundAdapter implements WorkerOutboundAdapter {
  readonly provider: "messenger" | "instagram"
  private readonly graphVersion: string
  private readonly fetchImpl: MessengerFetchImpl

  constructor(options?: {
    provider?: "messenger" | "instagram"
    graphVersion?: string
    fetchImpl?: MessengerFetchImpl
  }) {
    this.provider = options?.provider ?? "messenger"
    this.graphVersion = options?.graphVersion ?? env.META_GRAPH_API_VERSION
    this.fetchImpl = options?.fetchImpl ?? fetch
  }

  async send(input: {
    context: OutboundDispatchContext
    accessToken: string
  }): Promise<WorkerOutboundSendResult> {
    const { context, accessToken } = input
    const recipientId = context.conversation.externalThreadId ?? null
    if (!recipientId) {
      throw new UnrecoverableError(
        this.provider === "instagram"
          ? "Instagram conversation missing IGSID"
          : "Messenger conversation missing PSID"
      )
    }

    const isInstagram =
      this.provider === "instagram" ||
      context.connection.provider === "instagram"
    const maxTextLength = isInstagram ? 1000 : 2000
    const url = isInstagram
      ? `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(context.connection.externalAccountId)}/messages`
      : `https://graph.facebook.com/${this.graphVersion}/me/messages`
    const firstAtt = context.attachments[0]

    if (context.message.type === "image" || firstAtt) {
      if (!firstAtt) {
        throw new UnrecoverableError("Image message has no attachment")
      }
      if (
        !isStoreScopedPrivateInboxKey(
          context.connection.storeId,
          firstAtt.objectKey
        )
      ) {
        throw new UnrecoverableError("Invalid store-scoped private attachment key")
      }
      const bytes = await readPrivateMedia(firstAtt.objectKey)
      if (!bytes) {
        throw new UnrecoverableError("Private attachment bytes not found")
      }
      const filename = firstAtt.objectKey.split("/").pop() || "attachment.jpg"
      const res = await sendMetaGraphMultipartImage({
        url,
        accessToken,
        recipientId,
        bytes,
        mimeType: firstAtt.mimeType || "image/jpeg",
        filename,
        metadata: JSON.stringify({ hbMsgId: context.message.id }),
        fetchImpl: this.fetchImpl,
      })
      if (context.message.body?.trim()) {
        await sendMetaGraphJson({
          url,
          accessToken,
          body: {
            recipient: { id: recipientId },
            messaging_type: "RESPONSE",
            message: {
              text: context.message.body.trim().slice(0, maxTextLength),
              metadata: JSON.stringify({ hbMsgId: context.message.id, hbAux: 1 }),
            },
          },
          fetchImpl: this.fetchImpl,
        })
      }
      return {
        providerMessageId:
          typeof res.message_id === "string" ? res.message_id : null,
        acceptedAt: new Date(),
      }
    }

    if (context.message.type === "payment_request") {
      const publicQrUrl =
        typeof context.message.metadata.khqrImageUrl === "string" &&
        context.message.metadata.khqrImageUrl.startsWith("https://")
          ? context.message.metadata.khqrImageUrl
          : typeof context.message.metadata.rawPhotoUrl === "string" &&
              context.message.metadata.rawPhotoUrl.startsWith("https://")
            ? context.message.metadata.rawPhotoUrl
            : null
      if (isInstagram && publicQrUrl) {
        await sendMetaGraphJson({
          url,
          accessToken,
          body: {
            recipient: { id: recipientId },
            messaging_type: "RESPONSE",
            message: {
              attachment: {
                type: "image",
                payload: { url: publicQrUrl, is_reusable: true },
              },
              metadata: JSON.stringify({ hbMsgId: context.message.id, hbAux: 1 }),
            },
          },
          fetchImpl: this.fetchImpl,
        }).catch(() => undefined)
      } else {
        const rawKey =
          extractMediaKeyFromStoredUrl(
            typeof context.message.metadata.rawPhotoUrl === "string"
              ? context.message.metadata.rawPhotoUrl
              : null
          ) ??
          extractMediaKeyFromStoredUrl(
            typeof context.message.metadata.khqrImageUrl === "string"
              ? context.message.metadata.khqrImageUrl
              : null
          )
        if (rawKey) {
          const qrBytes = await readMediaObject(rawKey).catch(() => null)
          if (qrBytes) {
            await sendMetaGraphMultipartImage({
              url,
              accessToken,
              recipientId,
              bytes: qrBytes,
              mimeType: "image/png",
              filename: "khqr.png",
              metadata: JSON.stringify({ hbMsgId: context.message.id, hbAux: 1 }),
              fetchImpl: this.fetchImpl,
            }).catch(() => undefined)
          }
        }
      }
    }

    const payload = buildMessengerSendPayload(context)
    const res = await sendMetaGraphJson({
      url,
      accessToken,
      body: payload,
      fetchImpl: this.fetchImpl,
    })
    return {
      providerMessageId:
        typeof res.message_id === "string" ? res.message_id : null,
      acceptedAt: new Date(),
    }
  }
}
