import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq"
import { Api, GrammyError, InputFile } from "grammy"

import {
  QUEUE_NAMES,
  buildChannelProductCard,
  telegramOutboundJobSchema,
  type InboxMessage,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  clearProductChannelMessage,
  decryptSecret,
  deliveredKeyCiphertexts,
  productChannelSyncSnapshot,
  sha256Hex,
  storeBotTokenCiphertext,
  updateMessageDeliveryStatus,
} from "@hangbong/db"

import { readPrivateMedia } from "./media.js"
import { publishWorkerInboxFrame } from "./realtime-publish.js"
import { bullConnection, redis } from "./redis.js"
import {
  buildInboxStatusChangedFrame,
  isFinalOutboundFailure,
  redactOutboundSecrets,
} from "./telegram-outbound-pure.js"

const PER_SECOND = 25
const API_CACHE_TTL_MS = 30_000
const API_CACHE_MAX_ENTRIES = 500

const TAKE_TOKEN_LUA = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], 2)
end
return count
`

const storeApiCache = new Map<string, { api: Api; expiresAt: number }>()

async function publishInboxStatusChanged(
  storeId: string,
  conversationId: string,
  message: InboxMessage
): Promise<void> {
  const frame = buildInboxStatusChangedFrame(storeId, conversationId, message)
  await publishWorkerInboxFrame(storeId, frame).catch(() => {})
}

async function getStoreApi(storeId: string, apiRoot?: string): Promise<Api> {
  const cacheKey = apiRoot ? `${storeId}:${apiRoot}` : storeId
  const now = Date.now()
  const hit = storeApiCache.get(cacheKey)
  if (hit && hit.expiresAt > now) {
    return hit.api
  }
  const ciphertext = await storeBotTokenCiphertext(storeId)
  if (!ciphertext) throw new UnrecoverableError("store bot is not connected")
  const api = new Api(
    decryptSecret(ciphertext),
    apiRoot ? { apiRoot } : undefined
  )
  if (storeApiCache.has(cacheKey)) {
    storeApiCache.delete(cacheKey)
  } else if (storeApiCache.size >= API_CACHE_MAX_ENTRIES) {
    const oldest = storeApiCache.keys().next().value
    if (oldest !== undefined) storeApiCache.delete(oldest)
  }
  storeApiCache.set(cacheKey, { api, expiresAt: now + API_CACHE_TTL_MS })
  return api
}

export function startTelegramOutboundWorker(options?: {
  apiRoot?: string
}): Worker<TelegramOutboundJob> {
  return new Worker<TelegramOutboundJob>(
    QUEUE_NAMES.telegramOutbound,
    async (job) => {
      const data = telegramOutboundJobSchema.parse(job.data)
      if (!(await takeToken(data.storeId))) {
        await job.moveToDelayed(Date.now() + 1000, job.token)
        throw new DelayedError()
      }
      try {
        const result = await deliver(data, options?.apiRoot)
        if (data.inboxMessageId) {
          const updated = await updateMessageDeliveryStatus({
            storeId: data.storeId,
            messageId: data.inboxMessageId,
            deliveryStatus: "sent",
            providerMessageId: result.providerMessageId,
          })
          if (updated) {
            await publishInboxStatusChanged(
              data.storeId,
              data.conversationId ?? updated.conversationId,
              updated
            )
          }
        }
      } catch (error) {
        if (error instanceof GrammyError && error.error_code === 429) {
          const retryAfter = error.parameters.retry_after ?? 1
          await job.moveToDelayed(Date.now() + retryAfter * 1000, job.token)
          throw new DelayedError()
        }
        const finalError =
          error instanceof GrammyError &&
          (error.error_code === 400 ||
            error.error_code === 401 ||
            error.error_code === 403)
            ? (() => {
                if (error.error_code === 401) {
                  storeApiCache.delete(
                    options?.apiRoot ? `${data.storeId}:${options.apiRoot}` : data.storeId
                  )
                }
                return new UnrecoverableError(`telegram ${error.error_code}`)
              })()
            : error

        if (
          data.inboxMessageId &&
          isFinalOutboundFailure(
            finalError,
            job.attemptsMade,
            job.opts.attempts ?? 1
          )
        ) {
          const errMsg =
            finalError instanceof Error ? finalError.message : "Delivery failed"
          const updated = await updateMessageDeliveryStatus({
            storeId: data.storeId,
            messageId: data.inboxMessageId,
            deliveryStatus: "failed",
            deliveryError: redactOutboundSecrets(errMsg).slice(0, 500),
          }).catch(() => null)
          if (updated) {
            await publishInboxStatusChanged(
              data.storeId,
              data.conversationId ?? updated.conversationId,
              updated
            )
          }
        }
        throw finalError
      }
    },
    { connection: bullConnection(), concurrency: 10 }
  )
}

async function takeToken(storeId: string): Promise<boolean> {
  const bucket = Math.floor(Date.now() / 1000)
  const key = `tg:rate:${storeId}:${bucket}`
  const count = Number(await redis.eval(TAKE_TOKEN_LUA, 1, key))
  return count <= PER_SECOND
}

const TG_FILE_CACHE_TTL_SECONDS = 2_592_000

type InlineButton =
  | { text: string; callback_data: string }
  | { text: string; url: string }

function buildReplyMarkup(
  job: TelegramOutboundJob
): { inline_keyboard: InlineButton[][] } | undefined {
  const inlineKeyboard: InlineButton[][] = []
  if (job.replyRows) {
    for (const row of job.replyRows) {
      if (row.length === 0) continue
      inlineKeyboard.push(
        row.map((button) => ({
          text: button.text,
          callback_data: button.callbackData,
        }))
      )
    }
  }
  if (job.replyUrlButtons && job.replyUrlButtons.length > 0) {
    inlineKeyboard.push(
      job.replyUrlButtons.map((button) => ({
        text: button.text,
        url: button.url,
      }))
    )
  }
  return inlineKeyboard.length > 0
    ? { inline_keyboard: inlineKeyboard }
    : undefined
}

async function cachePhotoFileId(
  storeId: string,
  photoCacheUrl: string | undefined,
  fileId: string | undefined
): Promise<void> {
  const trimmedUrl = photoCacheUrl?.trim()
  const cleanFileId = fileId?.trim()
  if (!trimmedUrl || !cleanFileId) return
  const cacheKey = `tgfile:${storeId}`
  const field = sha256Hex(trimmedUrl)
  await redis.hset(cacheKey, field, cleanFileId).catch(() => {})
  await redis.expire(cacheKey, TG_FILE_CACHE_TTL_SECONDS).catch(() => {})
}

async function deliver(
  job: TelegramOutboundJob,
  apiRoot?: string
): Promise<{ providerMessageId: string | null }> {
  if (job.kind === "channel_product_sync") {
    if (!job.productId) {
      throw new UnrecoverableError("channel sync job has no productId")
    }
    await syncChannelProduct(job.storeId, job.productId, apiRoot)
    return { providerMessageId: null }
  }
  const api = await getStoreApi(job.storeId, apiRoot)
  const replyMarkup = buildReplyMarkup(job)
  const parseMode =
    job.replyUrlButtons && job.replyUrlButtons.length > 0
      ? ("HTML" as const)
      : undefined

  if (job.kind === "digital_keys") {
    if (!job.orderId)
      throw new UnrecoverableError("digital key job has no order")
    const keys = (await deliveredKeyCiphertexts(job.orderId)).map((payload) =>
      decryptSecret(payload)
    )
    const text = ["Your keys", ...keys].join("\n").slice(0, 4000)
    await api.sendMessage(job.chatId, text)
    return { providerMessageId: null }
  }
  if (job.kind === "photo") {
    const photo = await resolvePhotoInput(job)
    if (!photo) throw new UnrecoverableError("photo job has no image")
    const sent = await api.sendPhoto(job.chatId, photo, {
      caption: job.text,
      ...(parseMode ? { parse_mode: parseMode } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    })
    if (!job.photoFileId && job.photoCacheUrl) {
      await cachePhotoFileId(
        job.storeId,
        job.photoCacheUrl,
        sent.photo.at(-1)?.file_id
      )
    }
    return { providerMessageId: String(sent.message_id) }
  }
  const sent = await api.sendMessage(
    job.chatId,
    job.text ?? "Update from the store",
    {
      ...(parseMode ? { parse_mode: parseMode } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    }
  )
  return { providerMessageId: String(sent.message_id) }
}

async function syncChannelProduct(
  storeId: string,
  productId: string,
  apiRoot?: string
): Promise<void> {
  const snapshot = await productChannelSyncSnapshot(storeId, productId)
  if (!snapshot) return
  const { product, variants, botUsername, botTokenEncrypted } = snapshot
  const chatId = product.telegramChannelChatId
  const messageId = product.telegramChannelMessageId
  if (!chatId || messageId === null) return

  const card = buildChannelProductCard({
    botUsername,
    productId: product.id,
    name: product.name,
    nameKm: product.nameKm,
    description: product.description,
    active: product.active,
    variants,
  })
  const api = new Api(
    decryptSecret(botTokenEncrypted),
    apiRoot ? { apiRoot } : undefined
  )
  const replyMarkup = {
    inline_keyboard: [[{ text: card.buttonText, url: card.buttonUrl }]],
  }

  try {
    if (product.telegramChannelHasPhoto) {
      await api.editMessageCaption(chatId, messageId, {
        caption: card.captionHtml,
        parse_mode: "HTML",
        reply_markup: replyMarkup,
      })
    } else {
      await api.editMessageText(chatId, messageId, card.captionHtml, {
        parse_mode: "HTML",
        reply_markup: replyMarkup,
      })
    }
  } catch (error) {
    if (error instanceof GrammyError && error.error_code === 400) {
      const desc = error.description.toLowerCase()
      if (desc.includes("message is not modified")) {
        return
      }
      if (
        desc.includes("message to edit not found") ||
        desc.includes("message_id_invalid")
      ) {
        await clearProductChannelMessage(storeId, productId)
        return
      }
    }
    throw error
  }
}

async function resolvePhotoInput(
  job: TelegramOutboundJob
): Promise<string | InputFile | null> {
  if (job.photoFileId) return job.photoFileId
  if (job.photoUrl) return job.photoUrl
  if (job.photoBase64) {
    return new InputFile(Buffer.from(job.photoBase64, "base64"), "attachment.jpg")
  }
  if (job.attachmentObjectKey) {
    const bytes = await readPrivateMedia(job.attachmentObjectKey)
    if (bytes) {
      const filename = job.attachmentObjectKey.split("/").pop() || "attachment.jpg"
      return new InputFile(bytes, filename)
    }
  }
  return null
}

export function logJobFailure(
  job: Job<TelegramOutboundJob> | undefined,
  error: Error
): void {
  console.error(
    JSON.stringify({
      scope: "telegram-outbound",
      jobId: job?.id ?? null,
      storeId: job?.data.storeId ?? null,
      name: error.name,
      message: redactOutboundSecrets(error.message),
    })
  )
}
