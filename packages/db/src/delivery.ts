import { and, eq, isNotNull, isNull } from "drizzle-orm"

import { getDb } from "./client.js"
import {
  channelConnections,
  channelContacts,
  channelCredentials,
  conversations,
  digitalStockItems,
  orderItems,
  productVariants,
  products,
  storeMembers,
  stores,
  type StoreMember,
} from "./schema.js"

export async function deliveredKeyCiphertexts(
  orderId: string
): Promise<string[]> {
  const rows = await getDb()
    .select({ payloadEncrypted: digitalStockItems.payloadEncrypted })
    .from(digitalStockItems)
    .where(
      and(
        eq(digitalStockItems.deliveredOrderId, orderId),
        eq(digitalStockItems.status, "delivered")
      )
    )
  return rows.map((row) => row.payloadEncrypted)
}

export async function orderHasDigitalFulfillment(
  orderId: string
): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(
      and(
        eq(orderItems.orderId, orderId),
        eq(orderItems.fulfillmentType, "digital_key")
      )
    )
    .limit(1)
  return Boolean(row)
}

export async function customerChatId(
  customerId: string
): Promise<number | null> {
  const [row] = await getDb()
    .select({ externalUserId: channelContacts.externalUserId })
    .from(channelContacts)
    .innerJoin(
      channelConnections,
      and(
        eq(channelConnections.id, channelContacts.connectionId),
        eq(channelConnections.storeId, channelContacts.storeId),
        eq(channelConnections.provider, "telegram"),
        isNull(channelConnections.deletedAt)
      )
    )
    .where(eq(channelContacts.customerId, customerId))
    .limit(1)
  if (!row) return null
  const parsed = Number(row.externalUserId)
  return Number.isSafeInteger(parsed) ? parsed : null
}

export async function staffAlertChats(
  storeId: string
): Promise<Array<{ chatId: number; role: StoreMember["role"] }>> {
  const rows = await getDb()
    .select({
      chatId: storeMembers.telegramChatId,
      role: storeMembers.role,
    })
    .from(storeMembers)
    .where(
      and(
        eq(storeMembers.storeId, storeId),
        eq(storeMembers.receiveOrderAlerts, true),
        isNotNull(storeMembers.telegramChatId)
      )
    )
  return rows.flatMap((row) =>
    row.chatId === null ? [] : [{ chatId: row.chatId, role: row.role }]
  )
}

export async function storeBotTokenCiphertext(
  storeId: string
): Promise<string | null> {
  const [row] = await getDb()
    .select({ encryptedToken: channelCredentials.encryptedToken })
    .from(channelConnections)
    .innerJoin(
      channelCredentials,
      and(
        eq(channelCredentials.connectionId, channelConnections.id),
        eq(channelCredentials.storeId, channelConnections.storeId),
        isNull(channelCredentials.revokedAt)
      )
    )
    .innerJoin(
      stores,
      and(eq(stores.id, channelConnections.storeId), isNull(stores.deletedAt))
    )
    .where(
      and(
        eq(channelConnections.storeId, storeId),
        eq(channelConnections.provider, "telegram"),
        eq(channelConnections.status, "active"),
        isNull(channelConnections.deletedAt)
      )
    )
    .limit(1)
  return row?.encryptedToken ?? null
}

export async function storeChannelCredentialCiphertext(
  storeId: string,
  connectionId: string
): Promise<{ encryptedToken: string; keyVersion: number } | null> {
  const [row] = await getDb()
    .select({
      encryptedToken: channelCredentials.encryptedToken,
      keyVersion: channelCredentials.keyVersion,
    })
    .from(channelCredentials)
    .where(
      and(
        eq(channelCredentials.storeId, storeId),
        eq(channelCredentials.connectionId, connectionId),
        isNull(channelCredentials.revokedAt)
      )
    )
    .limit(1)
  return row ?? null
}

export async function conversationChannelTarget(
  storeId: string,
  conversationId: string
): Promise<{
  channel: string
  connectionId: string | null
  externalThreadId: string | null
  externalChatId: number | null
} | null> {
  const [row] = await getDb()
    .select({
      channel: conversations.channel,
      connectionId: conversations.connectionId,
      externalThreadId: conversations.externalThreadId,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.id, conversationId),
        eq(conversations.storeId, storeId)
      )
    )
    .limit(1)
  if (!row) return null
  const numeric =
    row.channel === "telegram" && /^\d+$/.test(row.externalThreadId)
      ? Number(row.externalThreadId)
      : null
  return {
    channel: row.channel,
    connectionId: row.connectionId,
    externalThreadId: row.externalThreadId,
    externalChatId: Number.isSafeInteger(numeric) ? numeric : null,
  }
}

export async function orderProductIdsForChannelSync(
  orderId: string
): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ productId: products.id })
    .from(orderItems)
    .innerJoin(products, eq(products.id, orderItems.productId))
    .where(
      and(
        eq(orderItems.orderId, orderId),
        isNotNull(products.telegramChannelMessageId),
        isNotNull(products.telegramChannelChatId)
      )
    )
  return rows.map((row) => row.productId)
}

export async function productChannelSyncSnapshot(
  storeId: string,
  productId: string
) {
  const db = getDb()
  const [productRows, connRows, variants] = await Promise.all([
    db
      .select({
        id: products.id,
        name: products.name,
        nameKm: products.nameKm,
        description: products.description,
        active: products.active,
        telegramChannelChatId: products.telegramChannelChatId,
        telegramChannelMessageId: products.telegramChannelMessageId,
        telegramChannelHasPhoto: products.telegramChannelHasPhoto,
      })
      .from(products)
      .innerJoin(stores, eq(stores.id, products.storeId))
      .where(
        and(
          eq(products.id, productId),
          eq(products.storeId, storeId),
          isNull(stores.deletedAt)
        )
      )
      .limit(1),
    db
      .select({
        handle: channelConnections.handle,
        encryptedToken: channelCredentials.encryptedToken,
      })
      .from(channelConnections)
      .innerJoin(
        channelCredentials,
        and(
          eq(channelCredentials.connectionId, channelConnections.id),
          eq(channelCredentials.storeId, channelConnections.storeId),
          isNull(channelCredentials.revokedAt)
        )
      )
      .where(
        and(
          eq(channelConnections.storeId, storeId),
          eq(channelConnections.provider, "telegram"),
          eq(channelConnections.status, "active"),
          isNull(channelConnections.deletedAt)
        )
      )
      .limit(1),
    db
      .select({
        title: productVariants.title,
        priceMinor: productVariants.priceMinor,
        currency: productVariants.currency,
        stockQty: productVariants.stockQty,
        reservedQty: productVariants.reservedQty,
      })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.productId, productId),
          eq(productVariants.storeId, storeId)
        )
      ),
  ])

  const row = productRows[0]
  const conn = connRows[0]
  if (
    !row ||
    !conn?.encryptedToken ||
    !conn.handle ||
    !row.telegramChannelChatId ||
    row.telegramChannelMessageId === null
  ) {
    return null
  }

  return {
    botUsername: conn.handle,
    botTokenEncrypted: conn.encryptedToken,
    product: {
      id: row.id,
      name: row.name,
      nameKm: row.nameKm,
      description: row.description,
      active: row.active,
      telegramChannelChatId: row.telegramChannelChatId,
      telegramChannelMessageId: row.telegramChannelMessageId,
      telegramChannelHasPhoto: row.telegramChannelHasPhoto,
    },
    variants: variants.map((v) => ({
      title: v.title,
      priceMinor: v.priceMinor,
      currency: v.currency,
      availableQty: Math.max(0, v.stockQty - v.reservedQty),
    })),
  }
}

export async function clearProductChannelMessage(
  storeId: string,
  productId: string
): Promise<void> {
  await getDb()
    .update(products)
    .set({
      telegramChannelChatId: null,
      telegramChannelMessageId: null,
      telegramChannelHasPhoto: false,
      telegramChannelPostedAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
}
