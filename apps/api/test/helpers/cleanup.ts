import { inArray } from "drizzle-orm"

import {
  adminImpersonationSessions,
  categories,
  channelConnections,
  channelContacts,
  channelCredentials,
  conversationReads,
  conversations,
  customerWallets,
  customers,
  deliveryZones,
  digitalStockItems,
  idempotencyKeys,
  inboundEvents,
  kycSubmissions,
  messageAttachments,
  messageOutbox,
  messages,
  notifications,
  orderDrafts,
  orderItems,
  orderStatusEvents,
  orders,
  outboxEvents,
  paymentRequests,
  paymentTransactions,
  productVariants,
  products,
  quickReplies,
  settlementLogs,
  stockAdjustmentLogs,
  stockReservations,
  storeEntitlements,
  storeInvitations,
  storeMembers,
  storePaymentConfigs,
  stores,
  walletTransactions,
  type getDb,
} from "@hangbong/db"

export async function cleanupTestStores(
  db: ReturnType<typeof getDb>,
  storeIds: readonly string[]
): Promise<void> {
  if (storeIds.length === 0) return
  const ids = [...storeIds]
  const tables = [
    idempotencyKeys,
    adminImpersonationSessions,
    notifications,
    orderStatusEvents,
    messageAttachments,
    messageOutbox,
    inboundEvents,
    conversationReads,
    paymentTransactions,
    paymentRequests,
    orderDrafts,
    walletTransactions,
    stockReservations,
    digitalStockItems,
    stockAdjustmentLogs,
    settlementLogs,
    outboxEvents,
    orderItems,
    orders,
    messages,
    conversations,
    quickReplies,
    channelContacts,
    channelCredentials,
    channelConnections,
    customerWallets,
    customers,
    productVariants,
    products,
    categories,
    deliveryZones,
    storePaymentConfigs,
    storeEntitlements,
    storeInvitations,
    storeMembers,
    kycSubmissions,
  ] as const

  for (const table of tables) {
    await db
      .delete(table)
      .where(inArray(table.storeId, ids))
      .catch(() => {})
  }
  await db.delete(stores).where(inArray(stores.id, ids)).catch(() => {})
}
