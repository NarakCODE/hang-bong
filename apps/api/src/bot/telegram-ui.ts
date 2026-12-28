import {
  GrammyError,
  InputFile,
  type Context,
  type InlineKeyboard,
} from "grammy"

import {
  isTelegramCustomEmojiError,
  stripInlineKeyboardCustomEmojis,
  type BotUiConfig,
} from "@hangbong/contracts"
import {
  sha256Hex,
  type Store,
  type StoreEntitlement,
} from "@hangbong/db"

import {
  isTelegramBotFileUrl,
  resolveLocalMediaBuffer,
} from "../lib/media.js"
import { redis } from "../lib/redis.js"
import { syncTelegramCustomerAvatar } from "../modules/customers/avatar-sync.js"
import {
  upsertTelegramCustomer,
  type CustomerWithTelegram,
} from "../modules/customers/service.js"

import { inlineRows, persistentKeyboard, type BotButtonSpec } from "./renderer.js"
import type { BotLanguage } from "./state-pure.js"
import { patchScreen, readScreen, type BotScreen } from "./state.js"

export const BACK_TO_MENU: BotButtonSpec[] = [
  { text: "🏠 Menu", data: "m:home", icon: "home" },
]

function fallbackReplyMarkup(keyboard?: InlineKeyboard) {
  if (!keyboard) return undefined
  return stripInlineKeyboardCustomEmojis({
    inline_keyboard: keyboard.inline_keyboard as unknown as Array<
      Array<Record<string, unknown> & { text: string; icon_custom_emoji_id?: string }>
    >,
  }) as unknown as InlineKeyboard
}

export async function editMarkupSafe(
  ctx: Context,
  keyboard: InlineKeyboard
): Promise<void> {
  try {
    await ctx.editMessageReplyMarkup({ reply_markup: keyboard })
  } catch (error) {
    if (isTelegramCustomEmojiError(error)) {
      await ctx
        .editMessageReplyMarkup({
          reply_markup: fallbackReplyMarkup(keyboard),
        })
        .catch(() => undefined)
    }
  }
}

export type BotStoreContext = {
  store: Store
  entitlement: StoreEntitlement
}

export function isPrivate(ctx: Context): boolean {
  return ctx.chat?.type === "private"
}

export function formatSupportTag(supportHandle: string | null): string | null {
  const trimmed = supportHandle?.trim()
  if (!trimmed) return null
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`
}

export async function sendActionHint(
  ctx: Context,
  action: "typing" | "upload_photo"
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  await ctx.api.sendChatAction(chatId, action).catch(() => undefined)
}

export async function renderReplyKeyboard(
  ctx: Context,
  text: string,
  config: BotUiConfig,
  locale: BotLanguage
): Promise<void> {
  try {
    await ctx.reply(text, {
      reply_markup: persistentKeyboard(config, locale),
    })
  } catch (error) {
    if (isTelegramCustomEmojiError(error)) {
      await ctx
        .reply(text, {
          reply_markup: persistentKeyboard(config, locale, {
            allowCustomEmoji: false,
          }),
        })
        .catch(() => undefined)
      return
    }
  }
}

export async function renderText(
  ctx: Context,
  text: string,
  keyboard?: InlineKeyboard,
  options?: { inPlace?: boolean }
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const callbackMsgId = ctx.callbackQuery?.message?.message_id ?? null

  if (options?.inPlace && callbackMsgId) {
    try {
      await ctx.api.editMessageText(chatId, callbackMsgId, text, {
        parse_mode: "HTML",
        ...(keyboard ? { reply_markup: keyboard } : {}),
      })
      return
    } catch (error) {
      if (
        error instanceof GrammyError &&
        error.description.includes("message is not modified")
      ) {
        return
      }
      if (keyboard && isTelegramCustomEmojiError(error)) {
        try {
          await ctx.api.editMessageText(chatId, callbackMsgId, text, {
            parse_mode: "HTML",
            reply_markup: fallbackReplyMarkup(keyboard),
          })
          return
        } catch {
          // Fall through to reply below
        }
      }
    }
  }

  try {
    await ctx.reply(text, {
      parse_mode: "HTML",
      ...(keyboard ? { reply_markup: keyboard } : {}),
    })
  } catch (error) {
    if (keyboard && isTelegramCustomEmojiError(error)) {
      await ctx.reply(text, {
        parse_mode: "HTML",
        reply_markup: fallbackReplyMarkup(keyboard),
      })
      return
    }
    throw error
  }
}

export async function renderPhoto(
  ctx: Context,
  source: string | InputFile,
  caption: string,
  keyboard: InlineKeyboard
): Promise<Awaited<ReturnType<Context["replyWithPhoto"]>> | null> {
  if (!ctx.chat?.id) return null
  try {
    return await ctx.replyWithPhoto(source, {
      caption,
      parse_mode: "HTML",
      reply_markup: keyboard,
    })
  } catch (error) {
    if (isTelegramCustomEmojiError(error)) {
      return ctx.replyWithPhoto(source, {
        caption,
        parse_mode: "HTML",
        reply_markup: fallbackReplyMarkup(keyboard),
      })
    }
    throw error
  }
}

export async function renderAlbum(
  ctx: Context,
  sources: Array<string | InputFile>,
  caption: string,
  actionText: string,
  keyboard: InlineKeyboard
): Promise<Awaited<ReturnType<Context["replyWithMediaGroup"]>>> {
  if (!ctx.chat?.id) return []
  const media = sources.slice(0, 10).map((source, index) => ({
    type: "photo" as const,
    media: source,
    ...(index === 0 ? { caption, parse_mode: "HTML" as const } : {}),
  }))
  const sent = await ctx.replyWithMediaGroup(media)
  try {
    await ctx.reply(actionText, {
      parse_mode: "HTML",
      reply_markup: keyboard,
    })
  } catch (error) {
    if (isTelegramCustomEmojiError(error)) {
      await ctx.reply(actionText, {
        parse_mode: "HTML",
        reply_markup: fallbackReplyMarkup(keyboard),
      })
    } else {
      throw error
    }
  }
  return sent
}

export async function clearKhqrMessage(
  ctx: Context,
  storeId: string,
  chatId: number,
  screen?: BotScreen
): Promise<BotScreen> {
  const current = screen ?? (await readScreen(storeId, chatId))
  if (!current.khqrMessageId) return current
  await ctx.api
    .deleteMessage(chatId, current.khqrMessageId)
    .catch(() => undefined)
  return patchScreen(storeId, chatId, { khqrMessageId: null }, current)
}

export async function sendQr(
  ctx: Context,
  storeId: string,
  imageUrl: string | null,
  payload: string | null,
  rows: Array<Array<BotButtonSpec>>,
  caption: string,
  screen?: BotScreen
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const cleared = await clearKhqrMessage(ctx, storeId, chatId, screen)
  const source = await photoSource(imageUrl)
  const markup = inlineRows(rows)
  if (source) {
    let sent
    try {
      sent = await ctx.replyWithPhoto(source, {
        caption,
        parse_mode: "HTML",
        reply_markup: markup,
      })
    } catch (error) {
      if (isTelegramCustomEmojiError(error)) {
        sent = await ctx.replyWithPhoto(source, {
          caption,
          parse_mode: "HTML",
          reply_markup: fallbackReplyMarkup(markup),
        })
      } else if (!(error instanceof GrammyError)) {
        throw error
      }
      // Telegram refused the image. The order exists, so send it as text below.
    }
    if (sent) {
      await patchScreen(storeId, chatId, { khqrMessageId: sent.message_id }, cleared)
      return
    }
  }
  const fallbackText = payload
    ? `${caption}\n\n${payload}`
    : `${caption}\n\nThe QR image is not ready yet.`
  let sent
  try {
    sent = await ctx.reply(fallbackText, {
      parse_mode: "HTML",
      reply_markup: markup,
    })
  } catch (error) {
    if (!isTelegramCustomEmojiError(error)) throw error
    sent = await ctx.reply(fallbackText, {
      parse_mode: "HTML",
      reply_markup: fallbackReplyMarkup(markup),
    })
  }
  await patchScreen(storeId, chatId, { khqrMessageId: sent.message_id }, cleared)
}

export async function ensureCustomer(
  ctx: Context,
  storeId: string,
  options?: { forceRefresh?: boolean }
): Promise<CustomerWithTelegram | null> {
  const from = ctx.from
  if (!from) return null
  const customer = await upsertTelegramCustomer({
    storeId,
    telegramUserId: from.id,
    username: from.username ?? null,
    firstName: from.first_name ?? null,
    lastName: from.last_name ?? null,
    languageCode: from.language_code ?? null,
    forceRefresh: options?.forceRefresh,
  })
  void syncTelegramCustomerAvatar({
    api: ctx.api,
    storeId,
    customerId: customer.id,
    currentAvatarUrl: customer.avatarUrl,
    telegramUserId: from.id,
    chatId: ctx.chat?.id ?? from.id,
  })
  return customer
}

export async function downloadTelegramFile(
  ctx: Context,
  fileId: string
): Promise<Buffer> {
  const file = await ctx.api.getFile(fileId)
  if (!file.file_path) throw new Error("Telegram file path missing")
  let response: Response
  try {
    response = await fetch(
      `https://api.telegram.org/file/bot${ctx.api.token}/${file.file_path}`,
      { signal: AbortSignal.timeout(15_000) }
    )
  } catch {
    throw new Error("Telegram file download failed")
  }
  if (!response.ok) throw new Error("Telegram file download failed")
  return Buffer.from(await response.arrayBuffer())
}

const TG_FILE_CACHE_TTL_SECONDS = 2_592_000

function tgFileCacheKey(storeId: string): string {
  return `tgfile:${storeId}`
}

function tgFileCacheField(url: string): string {
  return sha256Hex(url.trim())
}

export async function getCachedTelegramPhotoId(
  storeId: string,
  mediaUrl: string | null | undefined
): Promise<string | null> {
  const trimmed = mediaUrl?.trim()
  if (!trimmed) return null
  return redis
    .hget(tgFileCacheKey(storeId), tgFileCacheField(trimmed))
    .catch(() => null)
}

export async function setCachedTelegramPhotoId(
  storeId: string,
  mediaUrl: string | null | undefined,
  fileId: string | null | undefined
): Promise<void> {
  const trimmed = mediaUrl?.trim()
  const cleanFileId = fileId?.trim()
  if (!trimmed || !cleanFileId) return
  const cacheKey = tgFileCacheKey(storeId)
  await redis
    .hset(cacheKey, tgFileCacheField(trimmed), cleanFileId)
    .catch(() => undefined)
  await redis.expire(cacheKey, TG_FILE_CACHE_TTL_SECONDS).catch(() => undefined)
}

export async function cacheTelegramPhotoId(
  storeId: string,
  url: string | null,
  photoSizes: ReadonlyArray<{ file_id: string }> | undefined
): Promise<void> {
  const fileId = photoSizes?.at(-1)?.file_id
  await setCachedTelegramPhotoId(storeId, url, fileId)
}

export async function clearCachedTelegramFileId(
  storeId: string,
  url: string | null
): Promise<void> {
  const trimmed = url?.trim()
  if (!trimmed) return
  await redis.hdel(tgFileCacheKey(storeId), tgFileCacheField(trimmed)).catch(() => undefined)
}

export async function clearStoreTelegramFileCache(storeId: string): Promise<void> {
  await redis.del(tgFileCacheKey(storeId)).catch(() => undefined)
}

export async function photoSource(
  url: string | null,
  storeId?: string
): Promise<string | InputFile | null> {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed || isTelegramBotFileUrl(trimmed)) return null
  if (storeId) {
    const cachedFileId = await getCachedTelegramPhotoId(storeId, trimmed)
    if (cachedFileId) return cachedFileId
  }
  const local = await resolveLocalMediaBuffer(trimmed)
  if (local) return new InputFile(local.buffer, local.filename)
  if (trimmed.startsWith("https://")) return trimmed
  return null
}
