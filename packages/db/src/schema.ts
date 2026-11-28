import { relations, sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import type { BotUiConfig, PaymentConfig, UiConfig } from "@hangbong/contracts"

/**
 * Money columns are BIGINT minor units: USD cents or KHR riels. Never floats.
 * Tenant indexes on store-owned tables lead with store_id.
 */

export const platformRoleEnum = pgEnum("platform_role", [
  "user",
  "platform_support",
  "platform_admin",
  "super_admin",
])

export const storeStatusEnum = pgEnum("store_status", [
  "draft",
  "active",
  "suspended",
])

export const storeRoleEnum = pgEnum("store_role", [
  "owner",
  "manager",
  "cashier",
  "fulfillment",
  "catalog_editor",
])

export const currencyEnum = pgEnum("currency", ["USD", "KHR"])

export const planEnum = pgEnum("entitlement_plan", [
  "free",
  "starter",
  "growth",
  "pro",
])

export const khqrTierEnum = pgEnum("khqr_tier", ["tier1", "tier2"])

export const impersonationModeEnum = pgEnum("impersonation_mode", ["read_only"])

export const fulfillmentTypeEnum = pgEnum("fulfillment_type", [
  "physical",
  "digital_key",
  "service",
])

export const walletTxTypeEnum = pgEnum("wallet_tx_type", [
  "topup",
  "purchase",
  "refund",
  "adjustment",
])

export const orderStatusEnum = pgEnum("order_status", [
  "pending_payment",
  "awaiting_verification",
  "paid",
  "preparing",
  "shipped",
  "completed",
  "rejected",
  "expired",
  "cancelled",
])

export const paymentMethodEnum = pgEnum("payment_method", [
  "khqr_direct",
  "wallet",
])

export const paymentPurposeEnum = pgEnum("payment_purpose", [
  "order",
  "wallet_topup",
])

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "succeeded",
  "failed",
  "rejected",
])

export const reservationStatusEnum = pgEnum("reservation_status", [
  "active",
  "committed",
  "released",
])

export const digitalStockStatusEnum = pgEnum("digital_stock_status", [
  "available",
  "reserved",
  "delivered",
  "revoked",
])

export const kycSubmissionStatusEnum = pgEnum("kyc_submission_status", [
  "pending",
  "approved",
  "rejected",
])

export const oauthProviderEnum = pgEnum("oauth_provider", ["google"])

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow()

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    passwordHash: text("password_hash"),
    displayName: text("display_name").notNull(),
    platformRole: platformRoleEnum("platform_role").notNull().default("user"),
    mfaEnabled: boolean("mfa_enabled").notNull().default(false),
    mfaSecretEncrypted: text("mfa_secret_encrypted"),
    sessionVersion: integer("session_version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("users_email_uidx").on(table.email)]
)

export const oauthAccounts = pgTable(
  "oauth_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: oauthProviderEnum("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    email: text("email").notNull(),
    avatarUrl: text("avatar_url"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("oauth_accounts_provider_account_uidx").on(
      table.provider,
      table.providerAccountId
    ),
    uniqueIndex("oauth_accounts_user_provider_uidx").on(
      table.userId,
      table.provider
    ),
    index("oauth_accounts_user_idx").on(table.userId),
  ]
)

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("password_reset_tokens_token_hash_uidx").on(table.tokenHash),
    index("password_reset_tokens_user_created_idx").on(
      table.userId,
      table.createdAt
    ),
  ]
)

export const stores = pgTable(
  "stores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    location: text("location"),
    currency: currencyEnum("currency").notNull(),
    status: storeStatusEnum("status").notNull().default("draft"),
    logoUrl: text("logo_url"),
    supportHandle: text("support_handle"),
    telegramChannelId: text("telegram_channel_id"),
    botId: text("bot_id"),
    botUsername: text("bot_username"),
    botTokenEncrypted: text("bot_token_encrypted"),
    webhookSecretHash: text("webhook_secret_hash"),
    botUiConfigJson: jsonb("bot_ui_config_json").$type<BotUiConfig>().notNull(),
    uiConfigJson: jsonb("ui_config_json").$type<UiConfig>().notNull(),
    paymentConfigJson: jsonb("payment_config_json")
      .$type<PaymentConfig>()
      .notNull(),
    suspendedReason: text("suspended_reason"),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("stores_slug_uidx").on(table.slug)]
)

export const storeMembers = pgTable(
  "store_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: storeRoleEnum("role").notNull(),
    telegramChatId: bigint("telegram_chat_id", { mode: "number" }),
    telegramUsername: text("telegram_username"),
    receiveOrderAlerts: boolean("receive_order_alerts").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("store_members_store_user_uidx").on(
      table.storeId,
      table.userId
    ),
    uniqueIndex("store_members_store_telegram_uidx")
      .on(table.storeId, table.telegramChatId)
      .where(sql`${table.telegramChatId} IS NOT NULL`),
    index("store_members_store_role_idx").on(table.storeId, table.role),
  ]
)

export const storeInvitations = pgTable(
  "store_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: storeRoleEnum("role").notNull(),
    tokenHash: text("token_hash").notNull(),
    invitedByUserId: uuid("invited_by_user_id")
      .notNull()
      .references(() => users.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index("store_invitations_store_email_idx").on(table.storeId, table.email),
    uniqueIndex("store_invitations_token_hash_uidx").on(table.tokenHash),
  ]
)

export const storeEntitlements = pgTable(
  "store_entitlements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    plan: planEnum("plan").notNull().default("free"),
    maxProducts: integer("max_products").notNull().default(20),
    khqrTier: khqrTierEnum("khqr_tier").notNull().default("tier1"),
    walletEnabled: boolean("wallet_enabled").notNull().default(true),
    overridesJson: jsonb("overrides_json").$type<Record<string, unknown>>(),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("store_entitlements_store_uidx").on(table.storeId)]
)

export const adminImpersonationSessions = pgTable(
  "admin_impersonation_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminUserId: uuid("admin_user_id")
      .notNull()
      .references(() => users.id),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    mode: impersonationModeEnum("mode").notNull().default("read_only"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index("admin_impersonation_store_expires_idx").on(
      table.storeId,
      table.expiresAt
    ),
    index("admin_impersonation_admin_created_idx").on(
      table.adminUserId,
      table.createdAt
    ),
  ]
)

export const platformAuditLogs = pgTable(
  "platform_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    storeId: uuid("store_id").references(() => stores.id),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull(),
    requestId: text("request_id"),
    createdAt: createdAt(),
  },
  (table) => [
    index("platform_audit_logs_store_created_idx").on(
      table.storeId,
      table.createdAt
    ),
    index("platform_audit_logs_actor_created_idx").on(
      table.actorUserId,
      table.createdAt
    ),
  ]
)

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKm: text("name_km").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("categories_store_sort_idx").on(table.storeId, table.sortOrder),
  ]
)

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "restrict",
    }),
    name: text("name").notNull(),
    nameKm: text("name_km").notNull().default(""),
    description: text("description").notNull().default(""),
    fulfillmentType: fulfillmentTypeEnum("fulfillment_type").notNull(),
    active: boolean("active").notNull().default(true),
    imageUrl: text("image_url"),
    galleryUrlsJson: jsonb("gallery_urls_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    imageLabel: text("image_label").notNull().default(""),
    telegramChannelChatId: text("telegram_channel_chat_id"),
    telegramChannelMessageId: bigint("telegram_channel_message_id", {
      mode: "number",
    }),
    telegramChannelHasPhoto: boolean("telegram_channel_has_photo")
      .notNull()
      .default(false),
    telegramChannelPostedAt: timestamp("telegram_channel_posted_at", {
      withTimezone: true,
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("products_store_category_idx").on(table.storeId, table.categoryId),
    index("products_store_active_idx").on(table.storeId, table.active),
  ]
)

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    sku: text("sku").notNull(),
    priceMinor: bigint("price_minor", { mode: "number" }).notNull(),
    currency: currencyEnum("currency").notNull(),
    stockQty: integer("stock_qty").notNull().default(0),
    reservedQty: integer("reserved_qty").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("product_variants_store_sku_uidx").on(table.storeId, table.sku),
    index("product_variants_store_product_idx").on(
      table.storeId,
      table.productId
    ),
    check(
      "product_variants_stock_check",
      sql`${table.stockQty} >= 0 AND ${table.reservedQty} >= 0 AND ${table.reservedQty} <= ${table.stockQty}`
    ),
    check("product_variants_price_check", sql`${table.priceMinor} >= 0`),
  ]
)

export const stockAdjustmentLogs = pgTable(
  "stock_adjustment_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    delta: integer("delta").notNull(),
    resultingAvailable: integer("resulting_available").notNull(),
    reason: text("reason").notNull(),
    note: text("note"),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [
    index("stock_adjustment_logs_store_created_idx").on(
      table.storeId,
      table.createdAt
    ),
  ]
)

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    telegramUserId: bigint("telegram_user_id", { mode: "number" }).notNull(),
    telegramUsername: text("telegram_username"),
    firstName: text("first_name"),
    lastName: text("last_name"),
    phone: text("phone"),
    avatarUrl: text("avatar_url"),
    languageCode: text("language_code"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("customers_store_telegram_uidx").on(
      table.storeId,
      table.telegramUserId
    ),
  ]
)

export const customerWallets = pgTable(
  "customer_wallets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    currency: currencyEnum("currency").notNull(),
    balanceMinor: bigint("balance_minor", { mode: "number" })
      .notNull()
      .default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("customer_wallets_store_customer_currency_uidx").on(
      table.storeId,
      table.customerId,
      table.currency
    ),
    check("customer_wallets_balance_check", sql`${table.balanceMinor} >= 0`),
  ]
)

export const walletTransactions = pgTable(
  "wallet_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => customerWallets.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    type: walletTxTypeEnum("type").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    balanceAfterMinor: bigint("balance_after_minor", {
      mode: "number",
    }).notNull(),
    currency: currencyEnum("currency").notNull(),
    orderId: uuid("order_id"),
    paymentTransactionId: uuid("payment_transaction_id"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (table) => [
    index("wallet_transactions_store_customer_created_idx").on(
      table.storeId,
      table.customerId,
      table.createdAt
    ),
  ]
)

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    orderNumber: text("order_number").notNull(),
    status: orderStatusEnum("status").notNull().default("pending_payment"),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    khqrTier: khqrTierEnum("khqr_tier"),
    currency: currencyEnum("currency").notNull(),
    subtotalMinor: bigint("subtotal_minor", { mode: "number" }).notNull(),
    deliveryFeeMinor: bigint("delivery_fee_minor", { mode: "number" })
      .notNull()
      .default(0),
    totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
    khqrString: text("khqr_string"),
    khqrMd5: text("khqr_md5"),
    khqrImageUrl: text("khqr_image_url"),
    slipImageUrl: text("slip_image_url"),
    slipJson: jsonb("slip_json").$type<Record<string, unknown>>(),
    checkoutPhone: text("checkout_phone"),
    checkoutAddress: text("checkout_address"),
    checkoutNote: text("checkout_note"),
    rejectionReason: text("rejection_reason"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("orders_store_number_uidx").on(
      table.storeId,
      table.orderNumber
    ),
    index("orders_store_status_created_idx").on(
      table.storeId,
      table.status,
      table.createdAt
    ),
    index("orders_store_customer_created_idx").on(
      table.storeId,
      table.customerId,
      table.createdAt
    ),
    check(
      "orders_totals_check",
      sql`${table.subtotalMinor} >= 0 AND ${table.deliveryFeeMinor} >= 0 AND ${table.totalMinor} >= 0`
    ),
  ]
)

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    variantTitle: text("variant_title").notNull(),
    fulfillmentType: fulfillmentTypeEnum("fulfillment_type").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceMinor: bigint("unit_price_minor", { mode: "number" }).notNull(),
    lineTotalMinor: bigint("line_total_minor", { mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("order_items_store_order_idx").on(table.storeId, table.orderId),
    check(
      "order_items_qty_check",
      sql`${table.quantity} > 0 AND ${table.unitPriceMinor} >= 0 AND ${table.lineTotalMinor} >= 0`
    ),
  ]
)

export const stockReservations = pgTable(
  "stock_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    digitalStockItemId: uuid("digital_stock_item_id"),
    qty: integer("qty").notNull(),
    status: reservationStatusEnum("status").notNull().default("active"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("stock_reservations_store_status_expires_idx").on(
      table.storeId,
      table.status,
      table.expiresAt
    ),
    index("stock_reservations_active_expires_idx")
      .on(table.expiresAt)
      .where(sql`${table.status} = 'active'`),
    index("stock_reservations_store_order_idx").on(
      table.storeId,
      table.orderId
    ),
    check("stock_reservations_qty_check", sql`${table.qty} > 0`),
  ]
)

export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "cascade",
    }),
    customerId: uuid("customer_id").references(() => customers.id),
    walletId: uuid("wallet_id").references(() => customerWallets.id),
    purpose: paymentPurposeEnum("purpose").notNull(),
    method: paymentMethodEnum("method").notNull(),
    tier: khqrTierEnum("tier"),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: currencyEnum("currency").notNull(),
    status: paymentStatusEnum("status").notNull().default("pending"),
    externalRef: text("external_ref"),
    khqrMd5: text("khqr_md5"),
    khqrString: text("khqr_string"),
    khqrImageUrl: text("khqr_image_url"),
    rawJson: jsonb("raw_json").$type<Record<string, unknown>>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("payment_transactions_store_order_idx").on(
      table.storeId,
      table.orderId
    ),
    index("payment_transactions_store_status_idx").on(
      table.storeId,
      table.status,
      table.createdAt
    ),
    index("payment_transactions_tier2_pending_idx")
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending' AND ${table.tier} = 'tier2'`),
    check("payment_transactions_amount_check", sql`${table.amountMinor} >= 0`),
  ]
)

export const digitalStockItems = pgTable(
  "digital_stock_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    payloadEncrypted: text("payload_encrypted").notNull(),
    status: digitalStockStatusEnum("status").notNull().default("available"),
    reservedOrderId: uuid("reserved_order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    deliveredOrderId: uuid("delivered_order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index("digital_stock_items_store_variant_status_idx").on(
      table.storeId,
      table.variantId,
      table.status
    ),
  ]
)

export interface KycDocumentItem {
  label: string
  filename: string
  uploadedAt: string
}

export const kycSubmissions = pgTable(
  "kyc_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    businessType: text("business_type").notNull(),
    registrationNo: text("registration_no").notNull(),
    bakongAccountId: text("bakong_account_id").notNull(),
    bankName: text("bank_name").notNull(),
    status: kycSubmissionStatusEnum("status").notNull().default("pending"),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewNote: text("review_note"),
    documentsJson: jsonb("documents_json")
      .$type<KycDocumentItem[]>()
      .notNull()
      .default([]),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("kyc_submissions_store_status_idx").on(table.storeId, table.status),
    index("kyc_submissions_status_submitted_idx").on(
      table.status,
      table.submittedAt
    ),
  ]
)

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(storeMembers),
  oauthAccounts: many(oauthAccounts),
  passwordResetTokens: many(passwordResetTokens),
}))

export const oauthAccountsRelations = relations(oauthAccounts, ({ one }) => ({
  user: one(users, {
    fields: [oauthAccounts.userId],
    references: [users.id],
  }),
}))

export const passwordResetTokensRelations = relations(
  passwordResetTokens,
  ({ one }) => ({
    user: one(users, {
      fields: [passwordResetTokens.userId],
      references: [users.id],
    }),
  })
)

export const storesRelations = relations(stores, ({ many, one }) => ({
  members: many(storeMembers),
  entitlement: one(storeEntitlements, {
    fields: [stores.id],
    references: [storeEntitlements.storeId],
  }),
  categories: many(categories),
  products: many(products),
  customers: many(customers),
  orders: many(orders),
}))

export const storeMembersRelations = relations(storeMembers, ({ one }) => ({
  store: one(stores, {
    fields: [storeMembers.storeId],
    references: [stores.id],
  }),
  user: one(users, {
    fields: [storeMembers.userId],
    references: [users.id],
  }),
}))

export const productsRelations = relations(products, ({ one, many }) => ({
  store: one(stores, { fields: [products.storeId], references: [stores.id] }),
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  variants: many(productVariants),
}))

export const productVariantsRelations = relations(
  productVariants,
  ({ one, many }) => ({
    product: one(products, {
      fields: [productVariants.productId],
      references: [products.id],
    }),
    digitalItems: many(digitalStockItems),
  })
)

export const customersRelations = relations(customers, ({ one, many }) => ({
  store: one(stores, { fields: [customers.storeId], references: [stores.id] }),
  wallets: many(customerWallets),
  orders: many(orders),
}))

export const customerWalletsRelations = relations(
  customerWallets,
  ({ one, many }) => ({
    customer: one(customers, {
      fields: [customerWallets.customerId],
      references: [customers.id],
    }),
    transactions: many(walletTransactions),
  })
)

export const ordersRelations = relations(orders, ({ one, many }) => ({
  store: one(stores, { fields: [orders.storeId], references: [stores.id] }),
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  items: many(orderItems),
  reservations: many(stockReservations),
  payments: many(paymentTransactions),
}))

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
}))

export const stockReservationsRelations = relations(
  stockReservations,
  ({ one }) => ({
    order: one(orders, {
      fields: [stockReservations.orderId],
      references: [orders.id],
    }),
  })
)

export const digitalStockItemsRelations = relations(
  digitalStockItems,
  ({ one }) => ({
    variant: one(productVariants, {
      fields: [digitalStockItems.variantId],
      references: [productVariants.id],
    }),
  })
)

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  store: one(stores, { fields: [categories.storeId], references: [stores.id] }),
  products: many(products),
}))

export type User = typeof users.$inferSelect
export type OAuthAccount = typeof oauthAccounts.$inferSelect
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect
export type Store = typeof stores.$inferSelect
export type StoreMember = typeof storeMembers.$inferSelect
export type StoreEntitlement = typeof storeEntitlements.$inferSelect
export type Category = typeof categories.$inferSelect
export type Product = typeof products.$inferSelect
export type ProductVariant = typeof productVariants.$inferSelect
export type Customer = typeof customers.$inferSelect
export type CustomerWallet = typeof customerWallets.$inferSelect
export type WalletTransaction = typeof walletTransactions.$inferSelect
export type Order = typeof orders.$inferSelect
export type OrderItem = typeof orderItems.$inferSelect
export type StockReservation = typeof stockReservations.$inferSelect
export type PaymentTransaction = typeof paymentTransactions.$inferSelect
export type DigitalStockItem = typeof digitalStockItems.$inferSelect
export type PlatformAuditLog = typeof platformAuditLogs.$inferSelect
export type AdminImpersonationSession =
  typeof adminImpersonationSessions.$inferSelect
export type KycSubmission = typeof kycSubmissions.$inferSelect
