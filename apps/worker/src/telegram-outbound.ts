import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq"
import { Api, GrammyError, InputFile } from "grammy"

import {
  QUEUE_NAMES,
  telegramOutboundJobSchema,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  decryptSecret,
  deliveredKeyCiphertexts,
  storeBotTokenCiphertext,
} from "@hangbong/db"

import { bullConnection, redis } from "./redis.js"

const PER_SECOND = 25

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
  const count = await redis.incr(key)
  if (count === 1) await redis.expire(key, 2)
  return count <= PER_SECOND
}

async function deliver(job: TelegramOutboundJob): Promise<void> {
  const ciphertext = await storeBotTokenCiphertext(job.storeId)
  if (!ciphertext) throw new UnrecoverableError("store bot is not connected")
  const api = new Api(decryptSecret(ciphertext))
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
      message: error.name,
    })
  )
}
