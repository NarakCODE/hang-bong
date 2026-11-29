import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq"
import { Api, GrammyError, InputFile } from "grammy"

import {
  QUEUE_NAMES,
  buildChannelProductCard,
  telegramOutboundJobSchema,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  clearProductChannelMessage,
  decryptSecret,
  deliveredKeyCiphertexts,
  productChannelSyncSnapshot,
  storeBotTokenCiphertext,
} from "@hangbong/db"

import { bullConnection, redis } from "./redis.js"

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

const TELEGRAM_SECRET_PATTERN =
  /(?:https?:\/\/api\.telegram\.org\/file\/bot[^\s"'<>]+|\bbot\d{5,}:[A-Za-z0-9_-]{15,}\b|\b\d{6,16}:[A-Za-z0-9_-]{20,}\b)/gi

const storeApiCache = new Map<string, { api: Api; expiresAt: number }>()

function redactSecrets(value: string): string {
  return value.replace(TELEGRAM_SECRET_PATTERN, "[REDACTED_TELEGRAM_SECRET]")
}

async function getStoreApi(storeId: string): Promise<Api> {
  const now = Date.now()
  const hit = storeApiCache.get(storeId)
  if (hit && hit.expiresAt > now) {
    return hit.api
  }
  const ciphertext = await storeBotTokenCiphertext(storeId)
  if (!ciphertext) throw new UnrecoverableError("store bot is not connected")
  const api = new Api(decryptSecret(ciphertext))
  if (storeApiCache.has(storeId)) {
    storeApiCache.delete(storeId)
  } else if (storeApiCache.size >= API_CACHE_MAX_ENTRIES) {
    const oldest = storeApiCache.keys().next().value
    if (oldest !== undefined) storeApiCache.delete(oldest)
  }
  storeApiCache.set(storeId, { api, expiresAt: now + API_CACHE_TTL_MS })
  return api
}

export function startTelegramOutboundWorker(): Worker<TelegramOutboundJob> {
  return new Worker<TelegramOutboundJob>(
    QUEUE_NAMES.telegramOutbound,
    async (job) => {
      const data = telegramOutboundJobSchema.parse(job.data)
      if (!(await takeToken(data.storeId))) {
        await job.moveToDelayed(Date.now() + 1000, job.token)
        throw new DelayedError()
      }
      try {
        await deliver(data)
      } catch (error) {
        if (error instanceof GrammyError && error.error_code === 429) {
          const retryAfter = error.parameters.retry_after ?? 1
          await job.moveToDelayed(Date.now() + retryAfter * 1000, job.token)
          throw new DelayedError()
        }
        if (
          error instanceof GrammyError &&
          (error.error_code === 400 ||
            error.error_code === 401 ||
            error.error_code === 403)
        ) {
          if (error.error_code === 401) {
            storeApiCache.delete(data.storeId)
          }
          throw new UnrecoverableError(`telegram ${error.error_code}`)
        }
        throw error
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

async function deliver(job: TelegramOutboundJob): Promise<void> {
  if (job.kind === "channel_product_sync") {
    if (!job.productId) {
      throw new UnrecoverableError("channel sync job has no productId")
    }
    await syncChannelProduct(job.storeId, job.productId)
    return
  }
  const api = await getStoreApi(job.storeId)
  const replyMarkup = job.replyRows
    ? {
        inline_keyboard: job.replyRows.map((row) =>
          row.map((button) => ({
            text: button.text,
            callback_data: button.callbackData,
          }))
        ),
      }
    : undefined
  if (job.kind === "digital_keys") {
    if (!job.orderId)
      throw new UnrecoverableError("digital key job has no order")
    const keys = (await deliveredKeyCiphertexts(job.orderId)).map((payload) =>
      decryptSecret(payload)
    )
    const text = ["Your keys", ...keys].join("\n").slice(0, 4000)
    await api.sendMessage(job.chatId, text)
    return
  }
  if (job.kind === "photo") {
    const photo = photoInput(job)
    if (!photo) throw new UnrecoverableError("photo job has no image")
    await api.sendPhoto(job.chatId, photo, {
      caption: job.text,
      reply_markup: replyMarkup,
    })
    return
  }
  await api.sendMessage(job.chatId, job.text ?? "Update from the store", {
    reply_markup: replyMarkup,
  })
}

async function syncChannelProduct(
  storeId: string,
  productId: string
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
  const api = new Api(decryptSecret(botTokenEncrypted))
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

function photoInput(job: TelegramOutboundJob): string | InputFile | null {
  if (job.photoFileId) return job.photoFileId
  if (job.photoUrl) return job.photoUrl
  if (job.photoBase64) {
    return new InputFile(Buffer.from(job.photoBase64, "base64"), "slip.jpg")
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
      message: redactSecrets(error.message),
    })
  )
}
