import { and, eq, isNotNull } from "drizzle-orm"

import { getDb } from "./client.js"
import {
  customers,
  digitalStockItems,
  orderItems,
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
    .select({ telegramUserId: customers.telegramUserId })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1)
  return row?.telegramUserId ?? null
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
    .select({ botTokenEncrypted: stores.botTokenEncrypted })
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1)
  return row?.botTokenEncrypted ?? null
}
