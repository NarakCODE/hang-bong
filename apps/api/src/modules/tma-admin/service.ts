import { and, desc, eq, gte, isNull, lte, or, sql } from "drizzle-orm"

import {
  ERROR_CODES,
  formatMinor,
  hasStorePermission,
  type Currency,
  type StoreRole,
  type TmaAdminFulfillOrderBody,
  type TmaAdminVerifySlipBody,
} from "@hangbong/contracts"
import {
  deriveUnifiedOrderStatus,
  getDb,
  oauthAccounts,
  orders,
  productVariants,
  products,
  storeMembers,
  users,
} from "@hangbong/db"

import { AppError } from "../../lib/errors.js"
import { resolveMediaUrl } from "../../lib/media.js"
import { decidePayment, fulfillOrder, listStoreOrders } from "../orders/service.js"

const db = getDb()

export async function resolveStoreStaffByTelegramUser(
  storeId: string,
  telegramUserId: number
): Promise<{
  userId: string
  role: StoreRole
  displayName: string
} | null> {
  const tgStr = String(telegramUserId)
  const [byChatId] = await db
    .select({
      userId: storeMembers.userId,
      role: storeMembers.role,
      displayName: users.displayName,
    })
    .from(storeMembers)
    .innerJoin(users, eq(users.id, storeMembers.userId))
    .where(
      and(
        eq(storeMembers.storeId, storeId),
        eq(storeMembers.telegramChatId, telegramUserId),
        eq(users.approvalStatus, "approved")
      )
    )
    .limit(1)
  if (byChatId) return byChatId

  const [byOAuth] = await db
    .select({
      userId: storeMembers.userId,
      role: storeMembers.role,
      displayName: users.displayName,
    })
    .from(oauthAccounts)
    .innerJoin(
      storeMembers,
      and(
        eq(storeMembers.userId, oauthAccounts.userId),
        eq(storeMembers.storeId, storeId)
      )
    )
    .innerJoin(users, eq(users.id, storeMembers.userId))
    .where(
      and(
        eq(oauthAccounts.provider, "telegram"),
        eq(oauthAccounts.externalUserId, tgStr),
        eq(users.approvalStatus, "approved")
      )
    )
    .limit(1)

  return byOAuth ?? null
}

export async function getTmaAdminOverview(input: {
  storeId: string
  storeName: string
  storeSlug: string
  currency: Currency
  logoUrl: string | null
  role: StoreRole
  staffName: string
}) {
  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)

  const [[todayRow], [queueCounts], [lowStockRow]] = await Promise.all([
    db
      .select({
        paidOrderCount: sql<number>`count(*) filter (where ${orders.paymentStatus} in ('paid', 'partially_refunded'))::int`,
        paidRevenueMinor: sql<string>`coalesce(sum(${orders.totalMinor} - ${orders.refundedMinor}) filter (where ${orders.paymentStatus} in ('paid', 'partially_refunded')), 0)::bigint`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.storeId, input.storeId),
          gte(orders.createdAt, startOfDay)
        )
      ),
    db
      .select({
        awaitingVerificationCount: sql<number>`count(*) filter (where ${orders.paymentStatus} = 'awaiting_verification')::int`,
        pendingFulfillmentCount: sql<number>`count(*) filter (where ${orders.paymentStatus} in ('paid', 'partially_refunded') and ${orders.fulfillmentStatus} = 'pending')::int`,
      })
      .from(orders)
      .where(eq(orders.storeId, input.storeId)),
    db
      .select({
        lowStockCount: sql<number>`count(*)::int`,
      })
      .from(productVariants)
      .innerJoin(
        products,
        and(
          eq(products.id, productVariants.productId),
          eq(products.storeId, productVariants.storeId)
        )
      )
      .where(
        and(
          eq(productVariants.storeId, input.storeId),
          eq(products.active, true),
          isNull(products.archivedAt),
          isNull(productVariants.archivedAt),
          sql`(${productVariants.stockQty} - ${productVariants.reservedQty}) <= ${productVariants.lowStockThreshold}`
        )
      ),
  ])

  const paidRevenueMinor = Number(todayRow?.paidRevenueMinor ?? 0)
  return {
    store: {
      id: input.storeId,
      name: input.storeName,
      slug: input.storeSlug,
      currency: input.currency,
      logoUrl: await resolveMediaUrl(input.logoUrl).catch(() => null),
    },
    staff: {
      displayName: input.staffName,
      role: input.role,
      permissions: {
        canVerifyPayment: hasStorePermission(input.role, "payment:verify"),
        canFulfill: hasStorePermission(input.role, "orders:fulfill"),
        canViewCatalog: hasStorePermission(input.role, "catalog:view"),
      },
    },
    metrics: {
      todayPaidRevenueMinor: paidRevenueMinor,
      todayPaidRevenueLabel: formatMinor(paidRevenueMinor, input.currency),
      todayPaidOrders: todayRow?.paidOrderCount ?? 0,
      awaitingVerificationCount: queueCounts?.awaitingVerificationCount ?? 0,
      pendingFulfillmentCount: queueCounts?.pendingFulfillmentCount ?? 0,
      lowStockCount: lowStockRow?.lowStockCount ?? 0,
    },
  }
}

export async function listTmaAdminOrders(
  storeId: string,
  filter: "awaiting_verification" | "to_fulfill" | "all"
) {
  const status =
    filter === "awaiting_verification"
      ? "awaiting_verification"
      : filter === "to_fulfill"
        ? "paid"
        : undefined
  const res = await listStoreOrders(storeId, { limit: 30, status })
  return res.data.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: deriveUnifiedOrderStatus(order.paymentStatus, order.fulfillmentStatus),
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    totalMinor: order.totalMinor,
    totalLabel: order.totalLabel,
    currency: order.currency,
    slipImageUrl: order.slipImageUrl,
    paymentReference: order.paymentReference,
    trackingNumber: order.trackingNumber,
    trackingToken: order.trackingToken,
    customerName: order.customer
      ? [order.customer.firstName, order.customer.lastName]
          .filter(Boolean)
          .join(" ") ||
        order.customer.telegramUsername ||
        "Telegram customer"
      : "Customer",
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    items: order.items.map((item) => ({
      name: item.name,
      variantTitle: item.variantTitle,
      quantity: item.quantity,
    })),
    createdAt: order.createdAt,
  }))
}

export async function listTmaAdminLowStock(storeId: string) {
  const rows = await db
    .select({
      productId: products.id,
      productName: products.name,
      variantId: productVariants.id,
      variantTitle: productVariants.title,
      sku: productVariants.sku,
      barcode: productVariants.barcode,
      liveCode: productVariants.liveCode,
      stockQty: productVariants.stockQty,
      reservedQty: productVariants.reservedQty,
      lowStockThreshold: productVariants.lowStockThreshold,
    })
    .from(productVariants)
    .innerJoin(
      products,
      and(
        eq(products.id, productVariants.productId),
        eq(products.storeId, productVariants.storeId)
      )
    )
    .where(
      and(
        eq(productVariants.storeId, storeId),
        eq(products.active, true),
        isNull(products.archivedAt),
        isNull(productVariants.archivedAt),
        or(
          lte(
            sql`(${productVariants.stockQty} - ${productVariants.reservedQty})`,
            productVariants.lowStockThreshold
          ),
          lte(sql`(${productVariants.stockQty} - ${productVariants.reservedQty})`, 3)
        )
      )
    )
    .orderBy(
      sql`(${productVariants.stockQty} - ${productVariants.reservedQty}) ASC`,
      desc(productVariants.updatedAt)
    )
    .limit(50)

  return rows.map((row) => ({
    ...row,
    availableQty: Math.max(0, row.stockQty - row.reservedQty),
  }))
}

export async function verifyTmaAdminSlip(
  storeId: string,
  orderId: string,
  actorUserId: string,
  body: TmaAdminVerifySlipBody
) {
  return decidePayment(
    storeId,
    orderId,
    body.decision,
    body.reason,
    actorUserId,
    { transactionRef: body.transactionRef }
  )
}

export async function fulfillTmaAdminOrder(
  storeId: string,
  orderId: string,
  body: TmaAdminFulfillOrderBody
) {
  if (!storeId || !orderId) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
  }
  return fulfillOrder(storeId, orderId, {
    status: "completed",
    trackingNumber: body.trackingNumber,
    trackingUrl: body.trackingUrl,
  })
}
