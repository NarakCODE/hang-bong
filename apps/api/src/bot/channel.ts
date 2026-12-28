import { and, eq, isNull } from "drizzle-orm"
import { Api, GrammyError } from "grammy"

import {
  ERROR_CODES,
  applyBotButtonIcon,
  buildChannelProductCard,
  isTelegramCustomEmojiError,
  stripInlineKeyboardCustomEmojis,
  type PostToChannelBody,
} from "@hangbong/contracts"
import {
  decryptSecret,
  getActiveTelegramConnection,
  getDb,
  newChannelPostToken,
  orderProductIdsForChannelSync,
  productVariants,
  products,
  recordChannelPost,
  stores,
} from "@hangbong/db"

import { AppError } from "../lib/errors.js"
import { enqueueTelegram, enqueueTelegramBulk } from "../queues.js"

import { cacheTelegramPhotoId, photoSource } from "./telegram-ui.js"

const db = getDb()

export async function postProductToChannel(
  storeId: string,
  productId: string,
  custom?: PostToChannelBody
): Promise<{
  channelChatId: string
  channelMessageId: number
  channelPostedAt: string
}> {
  const [[store], [product], variants, activeTelegram] = await Promise.all([
    db
      .select()
      .from(stores)
      .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
      .limit(1),
    db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
      .limit(1),
    db
      .select()
      .from(productVariants)
      .where(
        and(
          eq(productVariants.productId, productId),
          eq(productVariants.storeId, storeId)
        )
      ),
    getActiveTelegramConnection(storeId),
  ])
  if (!store) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  const botUsername = activeTelegram?.connection.handle ?? null
  if (!activeTelegram || !botUsername) {
    throw new AppError(
      ERROR_CODES.BOT_TOKEN_INVALID,
      409,
      "Connect your Telegram bot before posting to a channel"
    )
  }
  const channelId = store.telegramChannelId?.trim()
  if (!channelId) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Configure a Telegram Channel in Store Settings first"
    )
  }
  if (!product) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product not found")
  }

  const postToken = newChannelPostToken()
  const card = buildChannelProductCard({
    botUsername,
    postToken,
    productId: product.id,
    name: product.name,
    nameKm: product.nameKm,
    description: product.description,
    caption: custom?.caption,
    active: product.active,
    variants: variants.map((v) => ({
      title: v.title,
      priceMinor: v.priceMinor,
      currency: v.currency,
      availableQty: Math.max(0, v.stockQty - v.reservedQty),
    })),
  })

  const api = new Api(decryptSecret(activeTelegram.encryptedToken))
  const channelButtonIcon = card.soldOut
    ? product.active
      ? ("cross" as const)
      : ("catalog" as const)
    : ("cart" as const)
  // Channel posts require Fragment usernames for custom emoji (owner Premium does not cover channels).
  const replyMarkup = {
    inline_keyboard: [
      [
        applyBotButtonIcon(
          { text: card.buttonText, url: card.buttonUrl },
          {
            icon: channelButtonIcon,
            customEmojis: store.botUiConfigJson.customEmojis,
            allowCustomEmoji: false,
          }
        ),
      ],
    ],
  }
  const fallbackReplyMarkup = stripInlineKeyboardCustomEmojis(replyMarkup)
  const channelPhotoUrl =
    product.imageUrl ?? product.galleryUrlsJson?.[0] ?? null
  const photo = await photoSource(channelPhotoUrl, storeId)

  let sentMessageId: number
  let hasPhoto = false
  try {
    if (photo) {
      let sent
      try {
        sent = await api.sendPhoto(channelId, photo, {
          caption: card.captionHtml,
          parse_mode: "HTML",
          reply_markup: replyMarkup as never,
        })
      } catch (error) {
        if (!isTelegramCustomEmojiError(error)) throw error
        sent = await api.sendPhoto(channelId, photo, {
          caption: card.captionHtml,
          parse_mode: "HTML",
          reply_markup: fallbackReplyMarkup as never,
        })
      }
      await cacheTelegramPhotoId(storeId, channelPhotoUrl, sent.photo)
      sentMessageId = sent.message_id
      hasPhoto = true
    } else {
      let sent
      try {
        sent = await api.sendMessage(channelId, card.captionHtml, {
          parse_mode: "HTML",
          reply_markup: replyMarkup as never,
        })
      } catch (error) {
        if (!isTelegramCustomEmojiError(error)) throw error
        sent = await api.sendMessage(channelId, card.captionHtml, {
          parse_mode: "HTML",
          reply_markup: fallbackReplyMarkup as never,
        })
      }
      sentMessageId = sent.message_id
      hasPhoto = false
    }
  } catch (error) {
    if (error instanceof GrammyError) {
      if (error.error_code === 403 || error.error_code === 400) {
        throw new AppError(
          ERROR_CODES.TELEGRAM_API_ERROR,
          502,
          `Telegram could not post to ${channelId}. Make sure @${botUsername} is an Admin with Post Messages permission.`
        )
      }
    }
    throw new AppError(
      ERROR_CODES.TELEGRAM_API_ERROR,
      502,
      "Failed to post product to Telegram channel"
    )
  }

  const postedAt = new Date()
  await db.transaction(async (tx) => {
    await tx
      .update(products)
      .set({
        telegramChannelChatId: channelId,
        telegramChannelMessageId: sentMessageId,
        telegramChannelHasPhoto: hasPhoto,
        telegramChannelPostedAt: postedAt,
        updatedAt: postedAt,
      })
      .where(and(eq(products.id, product.id), eq(products.storeId, storeId)))
    await recordChannelPost(tx, {
      storeId,
      productId: product.id,
      productName: product.name,
      productNameKm: product.nameKm,
      token: postToken,
      chatId: channelId,
      messageId: sentMessageId,
      caption: custom?.caption ?? null,
      captionGoal: custom?.caption ? (custom.goal ?? null) : null,
      postedAt,
    })
  })

  return {
    channelChatId: channelId,
    channelMessageId: sentMessageId,
    channelPostedAt: postedAt.toISOString(),
  }
}

export async function enqueueChannelProductSync(
  storeId: string,
  productId: string
): Promise<void> {
  try {
    await enqueueTelegram({
      groupKey: storeId,
      storeId,
      chatId: 0,
      kind: "channel_product_sync",
      productId,
    })
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "channel-product-sync-enqueue",
        storeId,
        productId,
        message: error instanceof Error ? error.message : "Error",
      })
    )
  }
}

export async function enqueueOrderChannelSync(
  storeId: string,
  orderId: string
): Promise<void> {
  try {
    const productIds = await orderProductIdsForChannelSync(orderId)
    if (productIds.length === 0) return
    await enqueueTelegramBulk(
      productIds.map((productId) => ({
        groupKey: storeId,
        storeId,
        chatId: 0,
        kind: "channel_product_sync" as const,
        productId,
      }))
    )
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "order-channel-sync-enqueue",
        storeId,
        orderId,
        message: error instanceof Error ? error.message : "Error",
      })
    )
  }
}
