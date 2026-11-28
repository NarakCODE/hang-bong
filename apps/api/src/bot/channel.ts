import { and, eq } from "drizzle-orm"
import { Api, GrammyError, InputFile } from "grammy"

import {
  ERROR_CODES,
  buildChannelProductCard,
} from "@hangbong/contracts"
import {
  decryptSecret,
  getDb,
  orderProductIdsForChannelSync,
  productVariants,
  products,
  stores,
} from "@hangbong/db"

import { AppError } from "../lib/errors.js"
import { readLocalMedia } from "../lib/media.js"
import { enqueueTelegram } from "../queues.js"

const db = getDb()

async function resolveChannelPhoto(
  imageUrl: string | null
): Promise<string | InputFile | null> {
  if (!imageUrl || !imageUrl.trim()) return null
  const trimmed = imageUrl.trim()
  const marker = "/media/"
  const idx = trimmed.indexOf(marker)
  if (idx !== -1) {
    const key = trimmed.slice(idx + marker.length).split("?")[0] ?? ""
    if (key) {
      const bytes = await readLocalMedia(key)
      if (bytes) {
        const filename = key.split("/").pop() || "product.jpg"
        return new InputFile(bytes, filename)
      }
    }
  }
  if (/^https:\/\//i.test(trimmed)) return trimmed
  return null
}

export async function postProductToChannel(
  storeId: string,
  productId: string
): Promise<{
  channelChatId: string
  channelMessageId: number
  channelPostedAt: string
}> {
  const [store] = await db
    .select()
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1)
  if (!store) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  if (!store.botTokenEncrypted || !store.botUsername) {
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

  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
    .limit(1)
  if (!product) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product not found")
  }

  const variants = await db
    .select()
    .from(productVariants)
    .where(
      and(
        eq(productVariants.productId, product.id),
        eq(productVariants.storeId, storeId)
      )
    )

  const card = buildChannelProductCard({
    botUsername: store.botUsername,
    productId: product.id,
    name: product.name,
    nameKm: product.nameKm,
    description: product.description,
    active: product.active,
    variants: variants.map((v) => ({
      title: v.title,
      priceMinor: v.priceMinor,
      currency: v.currency,
      availableQty: Math.max(0, v.stockQty - v.reservedQty),
    })),
  })

  const api = new Api(decryptSecret(store.botTokenEncrypted))
  const replyMarkup = {
    inline_keyboard: [[{ text: card.buttonText, url: card.buttonUrl }]],
  }
  const photo = await resolveChannelPhoto(
    product.imageUrl ?? product.galleryUrlsJson?.[0] ?? null
  )

  let sentMessageId: number
  let hasPhoto = false
  try {
    if (photo) {
      const sent = await api.sendPhoto(channelId, photo, {
        caption: card.captionHtml,
        parse_mode: "HTML",
        reply_markup: replyMarkup,
      })
      sentMessageId = sent.message_id
      hasPhoto = true
    } else {
      const sent = await api.sendMessage(channelId, card.captionHtml, {
        parse_mode: "HTML",
        reply_markup: replyMarkup,
      })
      sentMessageId = sent.message_id
      hasPhoto = false
    }
  } catch (error) {
    if (error instanceof GrammyError) {
      if (error.error_code === 403 || error.error_code === 400) {
        throw new AppError(
          ERROR_CODES.TELEGRAM_API_ERROR,
          502,
          `Telegram could not post to ${channelId}. Make sure @${store.botUsername} is an Admin with Post Messages permission.`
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
  await db
    .update(products)
    .set({
      telegramChannelChatId: channelId,
      telegramChannelMessageId: sentMessageId,
      telegramChannelHasPhoto: hasPhoto,
      telegramChannelPostedAt: postedAt,
      updatedAt: postedAt,
    })
    .where(and(eq(products.id, product.id), eq(products.storeId, storeId)))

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
    for (const productId of productIds) {
      await enqueueChannelProductSync(storeId, productId)
    }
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
