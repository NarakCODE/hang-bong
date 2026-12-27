import { randomUUID } from "node:crypto"
import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq"
import { Api, InputFile } from "grammy"

import {
  QUEUE_NAMES,
  channelOutboundJobSchema,
  isTelegramCustomEmojiError,
  stripInlineKeyboardCustomEmojis,
  type ChannelOutboundJob,
  type ChannelProvider,
} from "@hangbong/contracts"
import {
  claimMessageOutboxById,
  computeMessagingWindowState,
  decryptSecret,
  getDb,
  loadOutboundDispatchContext,
  markChannelConnectionStatus,
  markMessageOutboxResult,
  sha256Hex,
  sweepExpiredMessageOutboxLeases,
  type OutboundDispatchContext,
} from "@hangbong/db"

import {
  WorkerOutboundRegistry,
  buildStatusChangedFrame,
  buildSweepOutboundJobId,
  buildTelegramReplyMarkup,
  classifyTelegramOutboundError,
  computeOutboundBackoffMs,
  extractMediaKeyFromStoredUrl,
  type WorkerOutboundAdapter,
  type WorkerOutboundSendResult,
} from "./channel-outbound-pure.js"
import { env } from "./env.js"
import {
  isStoreScopedPrivateInboxKey,
  readMediaObject,
  readPrivateMedia,
} from "./media.js"
import {
  MessengerOutboundAdapter,
  classifyMessengerOutboundError,
} from "./messenger-outbound.js"
import { channelOutboundQueue } from "./queues.js"
import { publishWorkerInboxFrame } from "./realtime-publish.js"
import { bullConnection, redis } from "./redis.js"
import { redactOutboundSecrets } from "./telegram-outbound-pure.js"

const TELEGRAM_PER_SECOND = 25
const API_CACHE_TTL_MS = 30_000
const API_CACHE_MAX_ENTRIES = 500
const TG_FILE_CACHE_TTL_SECONDS = 2_592_000
const OUTBOX_RECOVERY_JOB_NAME = "outbox-recovery"

const TAKE_TOKEN_LUA = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], 2)
end
return count
`

const apiCache = new Map<string, { api: Api; expiresAt: number }>()

function getCachedApi(
  connectionId: string,
  token: string,
  apiRoot?: string
): Api {
  const key = apiRoot ? `${connectionId}:${apiRoot}` : connectionId
  const now = Date.now()
  const hit = apiCache.get(key)
  if (hit && hit.expiresAt > now) {
    return hit.api
  }
  const api = new Api(token, apiRoot ? { apiRoot } : undefined)
  if (apiCache.has(key)) {
    apiCache.delete(key)
  } else if (apiCache.size >= API_CACHE_MAX_ENTRIES) {
    const oldest = apiCache.keys().next().value
    if (oldest !== undefined) apiCache.delete(oldest)
  }
  apiCache.set(key, { api, expiresAt: now + API_CACHE_TTL_MS })
  return api
}

function evictCachedApi(connectionId: string, apiRoot?: string): void {
  apiCache.delete(apiRoot ? `${connectionId}:${apiRoot}` : connectionId)
}

async function takeConnectionToken(
  provider: ChannelProvider,
  connectionId: string
): Promise<boolean> {
  const bucket = Math.floor(Date.now() / 1000)
  const key = `ch:rate:${provider}:${connectionId}:${bucket}`
  const count = Number(await redis.eval(TAKE_TOKEN_LUA, 1, key))
  const limit =
    provider === "telegram"
      ? TELEGRAM_PER_SECOND
      : env.MESSENGER_RATE_LIMIT_PER_SEC
  return count <= limit
}

async function getCachedTelegramFileId(
  storeId: string,
  cacheUrl: string
): Promise<string | null> {
  const trimmed = cacheUrl.trim()
  if (!trimmed) return null
  return redis
    .hget(`tgfile:${storeId}`, sha256Hex(trimmed))
    .catch(() => null)
}

async function setCachedTelegramFileId(
  storeId: string,
  cacheUrl: string | undefined,
  fileId: string | undefined
): Promise<void> {
  const trimmed = cacheUrl?.trim()
  const cleanId = fileId?.trim()
  if (!trimmed || !cleanId) return
  const key = `tgfile:${storeId}`
  await redis.hset(key, sha256Hex(trimmed), cleanId).catch(() => {})
  await redis.expire(key, TG_FILE_CACHE_TTL_SECONDS).catch(() => {})
}

async function resolveTelegramRichMediaSource(
  storeId: string,
  metadata: Record<string, unknown>
): Promise<{ source: string | InputFile; cacheUrl?: string } | null> {
  const rawPhotoUrl =
    typeof metadata.rawPhotoUrl === "string" ? metadata.rawPhotoUrl : null
  const imageUrl =
    typeof metadata.imageUrl === "string"
      ? metadata.imageUrl
      : typeof metadata.khqrImageUrl === "string"
        ? metadata.khqrImageUrl
        : null
  const cacheUrl = imageUrl ?? rawPhotoUrl ?? undefined
  if (cacheUrl) {
    const cachedFileId = await getCachedTelegramFileId(storeId, cacheUrl)
    if (cachedFileId) {
      return { source: cachedFileId, cacheUrl }
    }
  }

  const key =
    extractMediaKeyFromStoredUrl(rawPhotoUrl) ??
    extractMediaKeyFromStoredUrl(imageUrl)
  if (key) {
    const bytes = await readMediaObject(key)
    if (bytes) {
      const filename = key.split("/").pop() || "image.jpg"
      return { source: new InputFile(bytes, filename), cacheUrl }
    }
  }

  if (imageUrl && imageUrl.startsWith("https://")) {
    return { source: imageUrl, cacheUrl }
  }
  return null
}

export class TelegramOutboundAdapter implements WorkerOutboundAdapter {
  readonly provider = "telegram" as const
  private readonly apiRoot?: string

  constructor(options?: { apiRoot?: string }) {
    this.apiRoot = options?.apiRoot
  }

  async send(input: {
    context: OutboundDispatchContext
    accessToken: string
  }): Promise<WorkerOutboundSendResult> {
    const { context, accessToken } = input
    const api = getCachedApi(context.connection.id, accessToken, this.apiRoot)
    const threadId =
      context.conversation.externalThreadId ??
      (context.conversation.externalChatId !== null
        ? String(context.conversation.externalChatId)
        : null)
    if (!threadId) {
      throw new UnrecoverableError("Conversation missing external thread id")
    }

    const msg = context.message
    const metadata = msg.metadata
    const replyMarkup = buildTelegramReplyMarkup(metadata)
    const captionHtml =
      typeof metadata.captionHtml === "string" && metadata.captionHtml.trim()
        ? metadata.captionHtml
        : null

    const firstAtt = context.attachments[0]
    if (msg.type === "image" || firstAtt) {
      if (!firstAtt) {
        throw new UnrecoverableError("Image message has no attachment")
      }
      let source: string | InputFile | null = firstAtt.providerMediaId ?? null
      if (!source) {
        if (
          !isStoreScopedPrivateInboxKey(
            context.connection.storeId,
            firstAtt.objectKey
          )
        ) {
          throw new UnrecoverableError(
            "Invalid store-scoped private attachment key"
          )
        }
        const bytes = await readPrivateMedia(firstAtt.objectKey)
        if (bytes) {
          const filename = firstAtt.objectKey.split("/").pop() || "attachment.jpg"
          source = new InputFile(bytes, filename)
        }
      }
      if (!source) {
        throw new UnrecoverableError("Private attachment bytes not found")
      }
      const sendPhotoWithFallback = async (
        targetReplyMarkup: typeof replyMarkup
      ) => {
        try {
          return await api.sendPhoto(threadId, source, {
            ...(msg.body ? { caption: msg.body } : {}),
            ...(targetReplyMarkup ? { reply_markup: targetReplyMarkup as never } : {}),
          })
        } catch (error) {
          if (!targetReplyMarkup || !isTelegramCustomEmojiError(error)) throw error
          return api.sendPhoto(threadId, source, {
            ...(msg.body ? { caption: msg.body } : {}),
            reply_markup: stripInlineKeyboardCustomEmojis(targetReplyMarkup) as never,
          })
        }
      }
      const sent = await sendPhotoWithFallback(replyMarkup)
      return {
        providerMessageId: String(sent.message_id),
        acceptedAt: new Date(),
      }
    }

    if (msg.type === "product_card" || msg.type === "payment_request") {
      const richMedia = await resolveTelegramRichMediaSource(
        context.connection.storeId,
        metadata
      )
      const text = captionHtml ?? msg.body ?? "Update from the store"
      const parseMode = captionHtml ? ("HTML" as const) : undefined
      if (richMedia) {
        let sent
        try {
          sent = await api.sendPhoto(threadId, richMedia.source, {
            caption: text,
            ...(parseMode ? { parse_mode: parseMode } : {}),
            ...(replyMarkup ? { reply_markup: replyMarkup as never } : {}),
          })
        } catch (error) {
          if (!replyMarkup || !isTelegramCustomEmojiError(error)) throw error
          sent = await api.sendPhoto(threadId, richMedia.source, {
            caption: text,
            ...(parseMode ? { parse_mode: parseMode } : {}),
            reply_markup: stripInlineKeyboardCustomEmojis(replyMarkup) as never,
          })
        }
        if (typeof richMedia.source !== "string" && richMedia.cacheUrl) {
          await setCachedTelegramFileId(
            context.connection.storeId,
            richMedia.cacheUrl,
            sent.photo.at(-1)?.file_id
          )
        }
        return {
          providerMessageId: String(sent.message_id),
          acceptedAt: new Date(),
        }
      }

      let sent
      try {
        sent = await api.sendMessage(threadId, text, {
          ...(parseMode ? { parse_mode: parseMode } : {}),
          ...(replyMarkup ? { reply_markup: replyMarkup as never } : {}),
        })
      } catch (error) {
        if (!replyMarkup || !isTelegramCustomEmojiError(error)) throw error
        sent = await api.sendMessage(threadId, text, {
          ...(parseMode ? { parse_mode: parseMode } : {}),
          reply_markup: stripInlineKeyboardCustomEmojis(replyMarkup) as never,
        })
      }
      return {
        providerMessageId: String(sent.message_id),
        acceptedAt: new Date(),
      }
    }

    let sent
    try {
      sent = await api.sendMessage(
        threadId,
        msg.body ?? "Update from the store",
        {
          ...(replyMarkup ? { reply_markup: replyMarkup as never } : {}),
        }
      )
    } catch (error) {
      if (!replyMarkup || !isTelegramCustomEmojiError(error)) throw error
      sent = await api.sendMessage(
        threadId,
        msg.body ?? "Update from the store",
        {
          reply_markup: stripInlineKeyboardCustomEmojis(replyMarkup) as never,
        }
      )
    }
    return {
      providerMessageId: String(sent.message_id),
      acceptedAt: new Date(),
    }
  }
}

export function createWorkerOutboundRegistry(options?: {
  apiRoot?: string
  messengerEnabled?: boolean
  instagramEnabled?: boolean
}): WorkerOutboundRegistry {
  const registry = new WorkerOutboundRegistry()
  registry.register(new TelegramOutboundAdapter({ apiRoot: options?.apiRoot }))
  if (options?.messengerEnabled ?? env.OMNICHANNEL_MESSENGER_ENABLED) {
    registry.register(new MessengerOutboundAdapter({ provider: "messenger" }))
  }
  if (options?.instagramEnabled ?? env.OMNICHANNEL_INSTAGRAM_ENABLED) {
    registry.register(new MessengerOutboundAdapter({ provider: "instagram" }))
  }
  return registry
}

async function publishMessageStatus(input: {
  storeId: string
  conversationId: string
  messageId: string
  deliveryStatus: OutboundDispatchContext["message"]["deliveryStatus"]
  providerMessageId: string | null
  deliveryError: string | null
}): Promise<void> {
  await publishWorkerInboxFrame(
    input.storeId,
    buildStatusChangedFrame(input)
  ).catch(() => {})
}

export async function runChannelOutboxRecoverySweep(): Promise<{
  sweptUnknown: number
  requeued: number
}> {
  const sweepStartedAt = new Date()
  const sweptUnknown = await sweepExpiredMessageOutboxLeases({ limit: 100 })
  const pool = getDb().$client

  if (sweptUnknown > 0) {
    const unknownRes = await pool.query<{
      store_id: string
      conversation_id: string
      message_id: string
      provider_message_id: string | null
      delivery_error: string | null
    }>(
      `SELECT mo.store_id, mo.conversation_id, mo.message_id,
              m.provider_message_id, m.delivery_error
       FROM message_outbox mo
       INNER JOIN messages m ON m.id = mo.message_id
       WHERE mo.state = 'unknown'
         AND mo.last_error_code = 'LEASE_EXPIRED_AMBIGUOUS'
         AND mo.updated_at >= $1
       LIMIT 100`,
      [sweepStartedAt]
    )

    for (const row of unknownRes.rows) {
      await publishMessageStatus({
        storeId: row.store_id,
        conversationId: row.conversation_id,
        messageId: row.message_id,
        deliveryStatus: "unknown",
        providerMessageId: row.provider_message_id,
        deliveryError: row.delivery_error,
      })
    }
  }

  const now = new Date()
  const stalePendingCutoff = new Date(now.getTime() - 5_000)
  const dueRes = await pool.query<{
    id: string
    message_id: string
    store_id: string
    connection_id: string
    conversation_id: string
    provider: string
    attempts: number
  }>(
    `SELECT id, message_id, store_id, connection_id, conversation_id, provider, attempts
     FROM message_outbox
     WHERE attempts < max_attempts
       AND (
         (state = 'pending' AND created_at <= $1)
         OR (state = 'failed' AND next_attempt_at <= $2 AND lease_until IS NULL)
       )
     ORDER BY next_attempt_at ASC, created_at ASC
     LIMIT 100`,
    [stalePendingCutoff, now]
  )

  let requeued = 0
  for (const row of dueRes.rows) {
    await channelOutboundQueue
      .add(
        "dispatch",
        {
          outboxId: row.id,
          messageId: row.message_id,
          storeId: row.store_id,
          connectionId: row.connection_id,
          conversationId: row.conversation_id,
          provider: row.provider as ChannelProvider,
        },
        { jobId: buildSweepOutboundJobId(row.id) }
      )
      .then(() => {
        requeued += 1
      })
      .catch(() => {})
  }

  return { sweptUnknown, requeued }
}

export async function scheduleChannelOutboxRecovery(): Promise<void> {
  await channelOutboundQueue.upsertJobScheduler(
    "channel-outbox-recovery",
    { every: 20_000 },
    {
      name: OUTBOX_RECOVERY_JOB_NAME,
      data: {} as unknown as ChannelOutboundJob,
    }
  )
}

export function startChannelOutboundWorker(options?: {
  apiRoot?: string
}): Worker<ChannelOutboundJob> {
  const workerId = `channel-outbound:${process.pid}:${randomUUID().slice(0, 8)}`
  const registry = createWorkerOutboundRegistry({ apiRoot: options?.apiRoot })

  return new Worker<ChannelOutboundJob>(
    QUEUE_NAMES.channelOutbound,
    async (job: Job<ChannelOutboundJob>) => {
      if (job.name === OUTBOX_RECOVERY_JOB_NAME) {
        return runChannelOutboxRecoverySweep()
      }

      const data = channelOutboundJobSchema.parse(job.data)
      let adapter: WorkerOutboundAdapter
      try {
        adapter = registry.get(data.provider)
      } catch (error) {
        await markMessageOutboxResult({
          outboxId: data.outboxId,
          storeId: data.storeId,
          state: "failed",
          errorCode: "CHANNEL_UNSUPPORTED",
          errorMessage:
            error instanceof Error ? error.message : "Unsupported provider",
        }).catch(() => {})
        await publishMessageStatus({
          storeId: data.storeId,
          conversationId: data.conversationId,
          messageId: data.messageId,
          deliveryStatus: "failed",
          providerMessageId: null,
          deliveryError: "Channel provider is not supported",
        })
        throw error
      }

      if (!(await takeConnectionToken(data.provider, data.connectionId))) {
        await job.moveToDelayed(Date.now() + 1_000, job.token)
        throw new DelayedError()
      }

      const claimed = await claimMessageOutboxById(
        data.outboxId,
        workerId,
        env.CHANNEL_LEASE_MS
      )
      if (!claimed) {
        return { skipped: true }
      }

      const context = await loadOutboundDispatchContext(
        data.storeId,
        data.messageId
      )
      if (!context || !context.credential) {
        const msg = "Channel connection or credential is unavailable"
        await markMessageOutboxResult({
          outboxId: data.outboxId,
          storeId: data.storeId,
          claimGeneration: claimed.claimGeneration,
          state: "failed",
          errorCode: "CHANNEL_DISCONNECTED",
          errorMessage: msg,
        })
        await publishMessageStatus({
          storeId: data.storeId,
          conversationId: data.conversationId,
          messageId: data.messageId,
          deliveryStatus: "failed",
          providerMessageId: null,
          deliveryError: msg,
        })
        throw new UnrecoverableError(msg)
      }

      if (
        context.connection.status === "disconnected" ||
        context.connection.status === "reauth_required"
      ) {
        const msg =
          context.connection.status === "reauth_required"
            ? "Channel requires re-authentication"
            : "Channel connection is disconnected"
        await markMessageOutboxResult({
          outboxId: data.outboxId,
          storeId: data.storeId,
          claimGeneration: claimed.claimGeneration,
          state: "blocked",
          errorCode:
            context.connection.status === "reauth_required"
              ? "CHANNEL_REAUTH_REQUIRED"
              : "CHANNEL_DISCONNECTED",
          errorMessage: msg,
        })
        await publishMessageStatus({
          storeId: data.storeId,
          conversationId: data.conversationId,
          messageId: data.messageId,
          deliveryStatus: "blocked",
          providerMessageId: null,
          deliveryError: msg,
        })
        throw new UnrecoverableError(msg)
      }

      const windowState = computeMessagingWindowState(
        data.provider,
        context.conversation.policyWindowExpiresAt
      )
      if (!windowState.canSend) {
        const msg = windowState.blockReason ?? "Messaging window is closed"
        await markMessageOutboxResult({
          outboxId: data.outboxId,
          storeId: data.storeId,
          claimGeneration: claimed.claimGeneration,
          state: "blocked",
          errorCode: windowState.blockCode ?? "CHANNEL_WINDOW_CLOSED",
          errorMessage: msg,
        })
        await publishMessageStatus({
          storeId: data.storeId,
          conversationId: data.conversationId,
          messageId: data.messageId,
          deliveryStatus: "blocked",
          providerMessageId: null,
          deliveryError: msg,
        })
        throw new UnrecoverableError(msg)
      }

      const accessToken = decryptSecret(
        context.credential.encryptedToken,
        context.credential.keyVersion
      )

      let dispatched = false
      try {
        dispatched = true
        const sent = await adapter.send({ context, accessToken })
        await markMessageOutboxResult({
          outboxId: data.outboxId,
          storeId: data.storeId,
          claimGeneration: claimed.claimGeneration,
          state: "sent",
          providerMessageId: sent.providerMessageId,
          acceptedAt: sent.acceptedAt,
        })
        await publishMessageStatus({
          storeId: data.storeId,
          conversationId: data.conversationId,
          messageId: data.messageId,
          deliveryStatus: "sent",
          providerMessageId: sent.providerMessageId,
          deliveryError: null,
        })
        return { ok: true, providerMessageId: sent.providerMessageId }
      } catch (error) {
        const classified =
          data.provider === "messenger" || data.provider === "instagram"
            ? classifyMessengerOutboundError(error, dispatched, data.provider)
            : classifyTelegramOutboundError(error, dispatched)

        if (classified.outcome === "rate_limited") {
          const retryMs = (classified.retryAfterSeconds ?? 1) * 1_000
          const nextAttemptAt = new Date(Date.now() + retryMs)
          await markMessageOutboxResult({
            outboxId: data.outboxId,
            storeId: data.storeId,
            claimGeneration: claimed.claimGeneration,
            state: "failed",
            errorCode: classified.errorCode,
            errorMessage: classified.errorMessage,
            nextAttemptAt,
          })
          await job.moveToDelayed(nextAttemptAt.getTime(), job.token)
          throw new DelayedError()
        }

        if (classified.outcome === "reauth_required") {
          evictCachedApi(context.connection.id, options?.apiRoot)
          const updatedConn = await markChannelConnectionStatus(
            context.connection.id,
            "reauth_required",
            "TOKEN_REVOKED"
          )
          await markMessageOutboxResult({
            outboxId: data.outboxId,
            storeId: data.storeId,
            claimGeneration: claimed.claimGeneration,
            state: "failed",
            errorCode: classified.errorCode,
            errorMessage: classified.errorMessage,
          })
          if (updatedConn) {
            await publishWorkerInboxFrame(data.storeId, {
              type: "channel.connection.updated",
              storeId: data.storeId,
              connection: updatedConn,
            }).catch(() => {})
          }
          await publishMessageStatus({
            storeId: data.storeId,
            conversationId: data.conversationId,
            messageId: data.messageId,
            deliveryStatus: "failed",
            providerMessageId: null,
            deliveryError: classified.errorMessage,
          })
          throw new UnrecoverableError(classified.errorMessage)
        }

        if (classified.outcome === "blocked") {
          await markMessageOutboxResult({
            outboxId: data.outboxId,
            storeId: data.storeId,
            claimGeneration: claimed.claimGeneration,
            state: "blocked",
            errorCode: classified.errorCode,
            errorMessage: classified.errorMessage,
          })
          await publishMessageStatus({
            storeId: data.storeId,
            conversationId: data.conversationId,
            messageId: data.messageId,
            deliveryStatus: "blocked",
            providerMessageId: null,
            deliveryError: classified.errorMessage,
          })
          throw new UnrecoverableError(classified.errorMessage)
        }

        if (classified.outcome === "unknown") {
          await markMessageOutboxResult({
            outboxId: data.outboxId,
            storeId: data.storeId,
            claimGeneration: claimed.claimGeneration,
            state: "unknown",
            errorCode: classified.errorCode,
            errorMessage: classified.errorMessage,
          })
          await publishMessageStatus({
            storeId: data.storeId,
            conversationId: data.conversationId,
            messageId: data.messageId,
            deliveryStatus: "unknown",
            providerMessageId: null,
            deliveryError: classified.errorMessage,
          })
          throw new UnrecoverableError(classified.errorMessage)
        }

        const canRetry =
          !classified.unrecoverable &&
          claimed.attempts < claimed.maxAttempts

        if (canRetry) {
          const backoffMs = computeOutboundBackoffMs(claimed.attempts - 1)
          await markMessageOutboxResult({
            outboxId: data.outboxId,
            storeId: data.storeId,
            claimGeneration: claimed.claimGeneration,
            state: "failed",
            errorCode: classified.errorCode,
            errorMessage: classified.errorMessage,
            nextAttemptAt: new Date(Date.now() + backoffMs),
          })
          throw new Error(classified.errorMessage)
        }

        await markMessageOutboxResult({
          outboxId: data.outboxId,
          storeId: data.storeId,
          claimGeneration: claimed.claimGeneration,
          state: "dead_letter",
          errorCode: classified.errorCode,
          errorMessage: classified.errorMessage,
        })
        await publishMessageStatus({
          storeId: data.storeId,
          conversationId: data.conversationId,
          messageId: data.messageId,
          deliveryStatus: "failed",
          providerMessageId: null,
          deliveryError: classified.errorMessage,
        })
        throw new UnrecoverableError(classified.errorMessage)
      }
    },
    {
      connection: bullConnection(),
      concurrency: env.OUTBOX_DISPATCH_CONCURRENCY,
    }
  )
}

export function logChannelOutboundFailure(
  job: Job<ChannelOutboundJob> | undefined,
  error: Error
): void {
  console.error(
    JSON.stringify({
      scope: "channel-outbound",
      jobId: job?.id ?? null,
      storeId: job?.data?.storeId ?? null,
      outboxId: job?.data?.outboxId ?? null,
      name: error.name,
      message: redactOutboundSecrets(error.message),
    })
  )
}
