import { sql } from "drizzle-orm"
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import type {
  AiAutoReplyConfig,
  BotUiConfig,
  CaptionGoal,
  CaptionLanguage,
  CaptionTone,
  DeliveryFeeCollectionMode,
  DeliveryFeeSource,
  DeliveryZoneCoverageDto,
  LiveCaptureStatus,
  LiveCommentProvider,
  LiveMatchedItem,
  LiveSessionPlatform,
  LiveSessionStatus,
  OnboardingMeta,
  OrderDraftItem,
  OrderFulfillmentMode,
  PaymentConfig,
  PlannedPostNetwork,
  PlannedPostProblem,
  PlannedPostStatus,
  StoreGrowthConfig,
  StorePrintConfig,
  StructuredLocationSnapshotDto,
  UiConfig,
} from "@hangbong/contracts"

/**
 * Money columns are BIGINT minor units: USD cents or KHR riels. Never floats.
 * Tenant parent unique constraints lead with store_id: UNIQUE (store_id, id).
 */

export const platformRoleEnum = pgEnum("platform_role", [
  "user",
  "platform_support",
  "platform_admin",
  "super_admin",
])

export const userApprovalStatusEnum = pgEnum("user_approval_status", [
  "pending",
  "approved",
  "rejected",
])

export const storeStatusEnum = pgEnum("store_status", [
  "draft",
  "active",
  "suspended",
])

export const businessTypeEnum = pgEnum("business_type", [
  "clothing_fashion",
  "electronics_gadgets",
  "accessories_jewelry",
  "food_beverage",
  "beauty_skincare",
  "digital_goods",
  "services_bookings",
  "general_retail",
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

export const orderPaymentStatusEnum = pgEnum("order_payment_status", [
  "unpaid",
  "awaiting_verification",
  "partially_paid",
  "paid",
  "partially_refunded",
  "refunded",
  "failed",
  "expired",
  "rejected",
])

export const orderFulfillmentStatusEnum = pgEnum("order_fulfillment_status", [
  "pending",
  "preparing",
  "shipped",
  "ready_for_pickup",
  "completed",
  "cancelled",
])

export const orderOriginEnum = pgEnum("order_origin", [
  "telegram",
  "storefront",
  "inbox",
  "pos",
])

export const paymentMethodEnum = pgEnum("payment_method", [
  "khqr_direct",
  "aba_payway",
  "cod",
  "wallet",
])

export const paywayEnabledMethodEnum = pgEnum("payway_enabled_method", [
  "khqr",
  "abapay",
  "cards",
  "cod",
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

export const oauthProviderEnum = pgEnum("oauth_provider", [
  "google",
  "telegram",
  "facebook",
])

export const notificationSeverityEnum = pgEnum("notification_severity", [
  "info",
  "success",
  "warning",
  "critical",
])

export const channelProviderEnum = pgEnum("channel_provider", [
  "telegram",
  "messenger",
  "instagram",
  "whatsapp",
])

export const channelConnectionStatusEnum = pgEnum("channel_connection_status", [
  "pending",
  "active",
  "degraded",
  "reauth_required",
  "disconnected",
])

export const inboundEventStatusEnum = pgEnum("inbound_event_status", [
  "pending",
  "processing",
  "processed",
  "failed",
  "quarantined",
])

export const messageOutboxStateEnum = pgEnum("message_outbox_state", [
  "pending",
  "processing",
  "sent",
  "failed",
  "unknown",
  "blocked",
  "dead_letter",
])

export const conversationStatusEnum = pgEnum("conversation_status", [
  "open",
  "pending",
  "resolved",
])

export const messageDirectionEnum = pgEnum("message_direction", [
  "inbound",
  "outbound",
  "system",
])

export const messageTypeEnum = pgEnum("message_type", [
  "text",
  "image",
  "audio",
  "product_card",
  "payment_request",
  "receipt",
])

export const messageDeliveryStatusEnum = pgEnum("message_delivery_status", [
  "pending",
  "sending",
  "sent",
  "delivered",
  "read",
  "failed",
  "unknown",
  "blocked",
])

export const orderDraftStatusEnum = pgEnum("order_draft_status", [
  "draft",
  "confirmed",
  "cancelled",
  "expired",
])

export const deliveryFeeCollectionModeEnum = pgEnum(
  "delivery_fee_collection_mode",
  ["included_in_order", "pay_to_courier"]
)

export const orderFulfillmentModeEnum = pgEnum("order_fulfillment_mode", [
  "delivery",
  "pickup",
])

export const paymentRequestStatusEnum = pgEnum("payment_request_status", [
  "pending",
  "verified",
  "rejected",
  "expired",
  "review_required",
  "cancelled",
])

export const orderPaymentProofStatusEnum = pgEnum("order_payment_proof_status", [
  "pending",
  "approved",
  "rejected",
])

export const orderPaymentProofSubmitterEnum = pgEnum(
  "order_payment_proof_submitter",
  ["customer", "staff"]
)

export const subscriptionBillingCycleEnum = pgEnum(
  "subscription_billing_cycle",
  ["monthly", "yearly"]
)

export const storeSubscriptionStatusEnum = pgEnum("store_subscription_status", [
  "trialing",
  "active",
  "past_due",
  "expired",
  "cancelled",
])

export const subscriptionInvoiceStatusEnum = pgEnum(
  "subscription_invoice_status",
  ["open", "awaiting_verification", "paid", "rejected", "void", "expired"]
)

export const subscriptionSubmissionStatusEnum = pgEnum(
  "subscription_submission_status",
  ["pending", "approved", "rejected"]
)

export const subscriptionAlertMilestoneEnum = pgEnum(
  "subscription_alert_milestone",
  ["7d", "3d", "1d", "past_due", "expired", "manual"]
)

export const subscriptionAlertChannelEnum = pgEnum(
  "subscription_alert_channel",
  ["email", "telegram", "in_app"]
)

export const subscriptionAlertDeliveryStatusEnum = pgEnum(
  "subscription_alert_delivery_status",
  ["pending", "sent", "failed", "skipped"]
)

export const paymentVerificationSourceEnum = pgEnum(
  "payment_verification_source",
  ["provider_verified", "staff_confirmed"]
)

export const organizationRoleEnum = pgEnum("organization_role", [
  "org_owner",
  "org_admin",
  "org_member",
])

export const organizationPlanEnum = pgEnum("organization_plan", [
  "starter",
  "pro",
  "multi_branch",
])

export const paywayEnvironmentEnum = pgEnum("payway_environment", [
  "sandbox",
  "production",
])

export const paymentProviderEnum = pgEnum("payment_provider", [
  "khqr_direct",
  "aba_payway",
  "cod",
  "wallet",
])

export const paymentTxTypeEnum = pgEnum("payment_tx_type", [
  "full",
  "deposit",
  "balance",
  "refund",
])

export const codStatusEnum = pgEnum("cod_status", [
  "unpaid",
  "collected",
  "failed",
])

export const outboxEventStatusEnum = pgEnum("outbox_event_status", [
  "pending",
  "processing",
  "processed",
  "dead_letter",
])

export const idempotencyStatusEnum = pgEnum("idempotency_status", [
  "in_progress",
  "completed",
  "failed",
])

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow()

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email"),
    passwordHash: text("password_hash"),
    displayName: text("display_name").notNull(),
    avatarUrl: text("avatar_url"),
    platformRole: platformRoleEnum("platform_role").notNull().default("user"),
    mfaEnabled: boolean("mfa_enabled").notNull().default(false),
    mfaSecretEncrypted: text("mfa_secret_encrypted"),
    sessionVersion: integer("session_version").notNull().default(1),
    signupCountryCode: text("signup_country_code"),
    approvalStatus: userApprovalStatusEnum("approval_status")
      .notNull()
      .default("pending"),
    reviewedByUserId: uuid("reviewed_by_user_id"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    assignedPlanCode: planEnum("assigned_plan_code"),
    assignedPlanCycle: subscriptionBillingCycleEnum("assigned_plan_cycle"),
    assignedPlanDurationDays: integer("assigned_plan_duration_days"),
    assignedPlanNoExpiry: boolean("assigned_plan_no_expiry")
      .notNull()
      .default(false),
    assignedPlanStatus: storeSubscriptionStatusEnum("assigned_plan_status")
      .notNull()
      .default("active"),
    assignedPlanAppliedAt: timestamp("assigned_plan_applied_at", {
      withTimezone: true,
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("users_email_uidx").on(table.email),
    index("users_approval_status_created_idx").on(
      table.approvalStatus,
      table.createdAt
    ),
    foreignKey({
      name: "users_reviewed_by_user_id_users_id_fk",
      columns: [table.reviewedByUserId],
      foreignColumns: [table.id],
    }).onDelete("set null"),
    check(
      "users_assigned_plan_duration_check",
      sql`${table.assignedPlanDurationDays} IS NULL OR ${table.assignedPlanDurationDays} BETWEEN 1 AND 3650`
    ),
  ]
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
    email: text("email"),
    username: text("username"),
    externalUserId: text("external_user_id"),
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
    index("password_reset_tokens_expires_at_idx").on(table.expiresAt),
  ]
)

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    billingEmail: text("billing_email"),
    plan: organizationPlanEnum("plan").notNull().default("starter"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("organizations_slug_active_uidx")
      .on(table.slug)
      .where(sql`${table.deletedAt} IS NULL`),
    index("organizations_owner_idx").on(table.ownerUserId),
  ]
)

export const organizationMembers = pgTable(
  "organization_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: organizationRoleEnum("role").notNull().default("org_member"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("organization_members_org_user_uidx").on(
      table.organizationId,
      table.userId
    ),
    index("organization_members_user_idx").on(table.userId),
  ]
)

export const stores = pgTable(
  "stores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    location: text("location"),
    locationJson: jsonb("location_json").$type<StructuredLocationSnapshotDto | null>(),
    countryCode: text("country_code").notNull().default("KH"),
    currency: currencyEnum("currency").notNull(),
    status: storeStatusEnum("status").notNull().default("draft"),
    businessType: businessTypeEnum("business_type")
      .notNull()
      .default("general_retail"),
    onboardingMetaJson: jsonb("onboarding_meta_json")
      .$type<OnboardingMeta>()
      .notNull()
      .default({ presetVersion: 1, completedSteps: [], skippedSteps: [] }),
    logoUrl: text("logo_url"),
    supportHandle: text("support_handle"),
    telegramChannelId: text("telegram_channel_id"),
    botUiConfigJson: jsonb("bot_ui_config_json").$type<BotUiConfig>().notNull(),
    uiConfigJson: jsonb("ui_config_json").$type<UiConfig>().notNull(),
    paymentConfigJson: jsonb("payment_config_json")
      .$type<PaymentConfig>()
      .notNull(),
    aiAutoReplyConfigJson: jsonb("ai_auto_reply_config_json")
      .$type<AiAutoReplyConfig>()
      .notNull()
      .default({
        enabled: false,
        mode: "on_demand_support",
        timezone: "Asia/Phnom_Penh",
        activeStartTime: "18:00",
        activeEndTime: "08:00",
        customPolicyNote: "",
        dailyReplyCap: 50,
      }),
    growthConfigJson: jsonb("growth_config_json")
      .$type<StoreGrowthConfig>()
      .notNull()
      .default({
        autoPrint80mmOnPaid: false,
        unpaidReminder: {
          enabled: false,
          delayMinutes: 30,
          messageTemplate:
            "Hi {{name}}, your order {{orderNumber}} ({{total}}) is still awaiting payment. Complete your payment before it expires.",
        },
        liveCommentCapture: {
          enabled: false,
          autoHidePhoneComments: true,
          autoReplyOnComment: true,
          publicReplyTemplate: "Thanks! We sent your checkout link in Messenger.",
          sendPrivateDm: true,
          replyTemplate:
            "Got your order {{itemsSummary}}! Tap the link below to confirm quantity and pay quickly.",
          replyToKeywordComments: true,
          replyToAllComments: false,
          surfaceUnmatchedComments: true,
          defaultReplyTemplate:
            "Thanks for commenting! Please check your inbox for details.",
        },
        securityAlerts: {
          notifyOnLogin: false,
        },
        keywordRules: [],
      }),
    printConfigJson: jsonb("print_config_json")
      .$type<StorePrintConfig>()
      .notNull()
      .default({
        defaultPaperSize: "80mm",
        defaultParcelLabelSize: "100x150",
        defaultDocumentType: "receipt",
        autoPrint80mmOnPaid: false,
        hidePricesOnParcelLabel: false,
        showStoreLogo: true,
        showTrackingQr: true,
        locale: "en",
        headerText: "",
        footerTextEn: "Thank you for your order.",
        footerTextKm: "អរគុណសម្រាប់ការបញ្ជាទិញរបស់អ្នក។",
      }),
    suspendedReason: text("suspended_reason"),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedByUserId: uuid("deleted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("stores_slug_active_uidx")
      .on(table.slug)
      .where(sql`${table.deletedAt} IS NULL`),
    index("stores_org_idx").on(table.organizationId),
    index("stores_location_province_idx")
      .on(sql`((${table.locationJson}->>'provinceCode'))`)
      .where(sql`${table.deletedAt} IS NULL AND ${table.locationJson} IS NOT NULL`),
  ]
)

export const storeMembers = pgTable(
  "store_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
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
    index("store_members_user_idx").on(table.userId),
  ]
)

export const storeInvitations = pgTable(
  "store_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    email: text("email").notNull(),
    role: storeRoleEnum("role").notNull(),
    tokenHash: text("token_hash").notNull(),
    invitedByUserId: uuid("invited_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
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
      .references(() => stores.id, { onDelete: "restrict" }),
    plan: planEnum("plan").notNull().default("free"),
    maxProducts: integer("max_products").notNull().default(20),
    khqrTier: khqrTierEnum("khqr_tier").notNull().default("tier1"),
    walletEnabled: boolean("wallet_enabled").notNull().default(true),
    overridesJson: jsonb("overrides_json").$type<Record<string, unknown>>(),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("store_entitlements_store_uidx").on(table.storeId)]
)

export const storePaymentConfigs = pgTable(
  "store_payment_configs",
  {
    storeId: uuid("store_id")
      .primaryKey()
      .references(() => stores.id, { onDelete: "restrict" }),
    provider: paymentProviderEnum("provider").notNull(),
    environment: paywayEnvironmentEnum("environment")
      .notNull()
      .default("sandbox"),
    merchantIdEncrypted: text("merchant_id_encrypted"),
    apiKeyEncrypted: text("api_key_encrypted"),
    rsaPublicKeyEncrypted: text("rsa_public_key_encrypted"),
    enabledMethods: paywayEnabledMethodEnum("enabled_methods")
      .array()
      .notNull()
      .default(sql`ARRAY['khqr','abapay','cod']::payway_enabled_method[]`),
    usdToKhrRate: integer("usd_to_khr_rate").notNull().default(4100),
    allowDeposits: boolean("allow_deposits").notNull().default(false),
    defaultDepositPercent: integer("default_deposit_percent")
      .notNull()
      .default(30),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "store_payment_configs_fx_rate_check",
      sql`${table.usdToKhrRate} > 0`
    ),
    check(
      "store_payment_configs_deposit_pct_check",
      sql`${table.defaultDepositPercent} BETWEEN 1 AND 99`
    ),
  ]
)

export const storeQrAccounts = pgTable(
  "store_qr_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    bankName: text("bank_name").notNull(),
    accountName: text("account_name").notNull(),
    accountNumberMasked: text("account_number_masked"),
    currency: currencyEnum("currency").notNull(),
    qrImageUrl: text("qr_image_url").notNull(),
    instructions: text("instructions").notNull().default(""),
    isDefault: boolean("is_default").notNull().default(false),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("store_qr_accounts_store_id_id_uq").on(table.storeId, table.id),
    uniqueIndex("store_qr_accounts_default_active_uidx")
      .on(table.storeId)
      .where(sql`${table.isDefault} = true AND ${table.archivedAt} IS NULL`),
    index("store_qr_accounts_store_active_sort_idx").on(
      table.storeId,
      table.active,
      table.sortOrder
    ),
    index("store_qr_accounts_store_archived_idx").on(
      table.storeId,
      table.archivedAt
    ),
    check("store_qr_accounts_sort_order_check", sql`${table.sortOrder} >= 0`),
  ]
)

export const platformQrAccounts = pgTable(
  "platform_qr_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bankName: text("bank_name").notNull(),
    accountName: text("account_name").notNull(),
    accountNumberMasked: text("account_number_masked"),
    currency: currencyEnum("currency").notNull(),
    qrImageUrl: text("qr_image_url").notNull(),
    instructions: text("instructions").notNull().default(""),
    isDefault: boolean("is_default").notNull().default(false),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("platform_qr_accounts_default_active_uidx")
      .on(table.isDefault)
      .where(sql`${table.isDefault} = true AND ${table.archivedAt} IS NULL`),
    index("platform_qr_accounts_active_sort_idx").on(
      table.active,
      table.sortOrder
    ),
    check("platform_qr_accounts_sort_order_check", sql`${table.sortOrder} >= 0`),
  ]
)

export const subscriptionPlans = pgTable(
  "subscription_plans",
  {
    code: planEnum("code").primaryKey(),
    name: text("name").notNull(),
    tagline: text("tagline").notNull().default(""),
    monthlyPriceUsdMinor: bigint("monthly_price_usd_minor", {
      mode: "number",
    })
      .notNull()
      .default(0),
    yearlyPriceUsdMinor: bigint("yearly_price_usd_minor", {
      mode: "number",
    })
      .notNull()
      .default(0),
    maxStores: integer("max_stores").notNull().default(1),
    maxProducts: integer("max_products").notNull().default(20),
    maxStaff: integer("max_staff").notNull().default(3),
    maxBroadcastsPerMonth: integer("max_broadcasts_per_month")
      .notNull()
      .default(0),
    maxMediaStorageMb: integer("max_media_storage_mb").notNull().default(50),
    maxMediaAssets: integer("max_media_assets").notNull().default(150),
    khqrTier: khqrTierEnum("khqr_tier").notNull().default("tier1"),
    walletEnabled: boolean("wallet_enabled").notNull().default(true),
    featuresJson: jsonb("features_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "subscription_plans_prices_check",
      sql`${table.monthlyPriceUsdMinor} >= 0 AND ${table.yearlyPriceUsdMinor} >= 0`
    ),
    check(
      "subscription_plans_limits_check",
      sql`${table.maxStores} >= 1 AND ${table.maxProducts} >= 1 AND ${table.maxStaff} >= 1 AND ${table.maxBroadcastsPerMonth} >= 0`
    ),
  ]
)

export const storeMediaAssets = pgTable(
  "store_media_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    objectKey: text("object_key").notNull(),
    filename: text("filename").notNull().default(""),
    altText: text("alt_text").notNull().default(""),
    source: text("source").notNull().default("product"),
    mimeType: text("mime_type").notNull().default("image/jpeg"),
    byteSize: integer("byte_size").notNull().default(0),
    width: integer("width").notNull().default(1),
    height: integer("height").notNull().default(1),
    sha256: text("sha256"),
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("store_media_assets_store_key_uidx").on(
      table.storeId,
      table.objectKey
    ),
    index("store_media_assets_store_created_idx").on(
      table.storeId,
      table.createdAt,
      table.id
    ),
    index("store_media_assets_store_sha256_idx").on(
      table.storeId,
      table.sha256
    ),
    check(
      "store_media_assets_size_check",
      sql`${table.byteSize} >= 0 AND ${table.width} >= 1 AND ${table.height} >= 1`
    ),
  ]
)

export const storeSubscriptions = pgTable(
  "store_subscriptions",
  {
    storeId: uuid("store_id")
      .primaryKey()
      .references(() => stores.id, { onDelete: "restrict" }),
    planCode: planEnum("plan_code")
      .notNull()
      .default("free")
      .references(() => subscriptionPlans.code, { onDelete: "restrict" }),
    billingCycle: subscriptionBillingCycleEnum("billing_cycle")
      .notNull()
      .default("monthly"),
    status: storeSubscriptionStatusEnum("status").notNull().default("active"),
    currentPeriodStart: timestamp("current_period_start", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    graceEndsAt: timestamp("grace_ends_at", { withTimezone: true }),
    lastRemindedAt: timestamp("last_reminded_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("store_subscriptions_status_period_end_idx").on(
      table.status,
      table.currentPeriodEnd
    ),
  ]
)

export const subscriptionInvoices = pgTable(
  "subscription_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceNumber: text("invoice_number").notNull(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    planCode: planEnum("plan_code")
      .notNull()
      .references(() => subscriptionPlans.code, { onDelete: "restrict" }),
    billingCycle: subscriptionBillingCycleEnum("billing_cycle")
      .notNull()
      .default("monthly"),
    currency: currencyEnum("currency").notNull().default("USD"),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    usdToKhrRate: integer("usd_to_khr_rate").notNull().default(4100),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    status: subscriptionInvoiceStatusEnum("status").notNull().default("open"),
    platformQrAccountId: uuid("platform_qr_account_id").references(
      () => platformQrAccounts.id,
      { onDelete: "restrict" }
    ),
    qrBankName: text("qr_bank_name"),
    qrAccountName: text("qr_account_name"),
    qrAccountNumberMasked: text("qr_account_number_masked"),
    qrImageUrl: text("qr_image_url"),
    qrInstructions: text("qr_instructions"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("subscription_invoices_number_uidx").on(table.invoiceNumber),
    index("subscription_invoices_store_created_idx").on(
      table.storeId,
      table.createdAt.desc()
    ),
    index("subscription_invoices_status_due_idx").on(table.status, table.dueAt),
    index("subscription_invoices_paid_at_idx").on(table.paidAt),
    check(
      "subscription_invoices_amount_check",
      sql`${table.amountMinor} > 0 AND ${table.usdToKhrRate} > 0`
    ),
  ]
)

export const subscriptionPaymentSubmissions = pgTable(
  "subscription_payment_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => subscriptionInvoices.id, { onDelete: "restrict" }),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    platformQrAccountId: uuid("platform_qr_account_id").references(
      () => platformQrAccounts.id,
      { onDelete: "restrict" }
    ),
    submittedByUserId: uuid("submitted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    transactionRef: text("transaction_ref").notNull(),
    normalizedTxRef: text("normalized_tx_ref").notNull(),
    senderBankName: text("sender_bank_name").notNull(),
    senderAccountName: text("sender_account_name"),
    transferredAmountMinor: bigint("transferred_amount_minor", {
      mode: "number",
    }).notNull(),
    currency: currencyEnum("currency").notNull(),
    transferredAt: timestamp("transferred_at", { withTimezone: true }),
    slipObjectKey: text("slip_object_key"),
    slipHashSha256: text("slip_hash_sha256"),
    status: subscriptionSubmissionStatusEnum("status")
      .notNull()
      .default("pending"),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    bankStatementRef: text("bank_statement_ref"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("sub_pay_submissions_tx_ref_active_uidx")
      .on(table.normalizedTxRef)
      .where(sql`${table.status} IN ('pending', 'approved')`),
    index("sub_pay_submissions_invoice_created_idx").on(
      table.invoiceId,
      table.createdAt.desc()
    ),
    index("sub_pay_submissions_status_created_idx").on(
      table.status,
      table.createdAt.desc(),
      table.id.desc()
    ),
    index("sub_pay_submissions_store_created_idx").on(
      table.storeId,
      table.createdAt.desc()
    ),
    index("sub_pay_submissions_slip_hash_idx")
      .on(table.slipHashSha256)
      .where(sql`${table.slipHashSha256} IS NOT NULL`),
    check(
      "sub_pay_submissions_amount_check",
      sql`${table.transferredAmountMinor} > 0`
    ),
  ]
)

export const subscriptionAlertDeliveries = pgTable(
  "subscription_alert_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    periodKey: text("period_key").notNull(),
    milestone: subscriptionAlertMilestoneEnum("milestone").notNull(),
    channel: subscriptionAlertChannelEnum("channel").notNull(),
    recipient: text("recipient").notNull(),
    status: subscriptionAlertDeliveryStatusEnum("status")
      .notNull()
      .default("pending"),
    providerMessageId: text("provider_message_id"),
    errorMessage: text("error_message"),
    metadataJson: jsonb("metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    triggeredByUserId: uuid("triggered_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("subscription_alert_deliveries_dedupe_uidx").on(
      table.storeId,
      table.periodKey,
      table.milestone,
      table.channel,
      table.recipient
    ),
    index("subscription_alert_deliveries_store_created_idx").on(
      table.storeId,
      table.createdAt.desc()
    ),
  ]
)

export const adminImpersonationSessions = pgTable(
  "admin_impersonation_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminUserId: uuid("admin_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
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
      .references(() => users.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    storeId: uuid("store_id").references(() => stores.id, {
      onDelete: "restrict",
    }),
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
    index("platform_audit_logs_created_id_idx").on(
      table.createdAt.desc(),
      table.id.desc()
    ),
  ]
)

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    parentId: uuid("parent_id"),
    name: text("name").notNull(),
    nameKm: text("name_km").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("categories_store_id_id_uq").on(table.storeId, table.id),
    index("categories_store_sort_idx").on(table.storeId, table.sortOrder),
    index("categories_store_parent_idx").on(table.storeId, table.parentId),
    check(
      "categories_parent_not_self_check",
      sql`${table.parentId} IS NULL OR ${table.parentId} <> ${table.id}`
    ),
  ]
)

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id"),
    name: text("name").notNull(),
    nameKm: text("name_km").notNull().default(""),
    description: text("description").notNull().default(""),
    fulfillmentType: fulfillmentTypeEnum("fulfillment_type").notNull(),
    active: boolean("active").notNull().default(true),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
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
    unique("products_store_id_id_uq").on(table.storeId, table.id),
    index("products_store_category_idx").on(table.storeId, table.categoryId),
    index("products_store_active_idx").on(table.storeId, table.active),
    index("products_store_updated_id_idx").on(
      table.storeId,
      table.updatedAt.asc(),
      table.id.asc()
    ),
    foreignKey({
      name: "products_cat_store_fk",
      columns: [table.storeId, table.categoryId],
      foreignColumns: [categories.storeId, categories.id],
    }).onDelete("restrict"),
  ]
)

/** Every product post in a store's Telegram channel, kept after a repost. */
export const channelPosts = pgTable(
  "channel_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    productName: text("product_name").notNull(),
    productNameKm: text("product_name_km").notNull().default(""),
    token: text("token").notNull(),
    chatId: text("chat_id").notNull(),
    messageId: bigint("message_id", { mode: "number" }).notNull(),
    /** The seller's caption. Null when the post uses the product's own text. */
    caption: text("caption"),
    captionGoal: text("caption_goal"),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("channel_posts_token_uidx").on(table.token),
    uniqueIndex("channel_posts_store_message_uidx").on(
      table.storeId,
      table.chatId,
      table.messageId
    ),
    index("channel_posts_store_posted_idx").on(
      table.storeId,
      table.postedAt.desc(),
      table.id.desc()
    ),
    index("channel_posts_product_idx").on(table.productId),
  ]
)

/** A post on the content calendar. The worker acts on it at its time. */
export const plannedPosts = pgTable(
  "planned_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    network: text("network").$type<PlannedPostNetwork>().notNull(),
    caption: text("caption").notNull(),
    captionGoal: text("caption_goal").$type<CaptionGoal>(),
    status: text("status")
      .$type<PlannedPostStatus>()
      .notNull()
      .default("scheduled"),
    problem: text("problem").$type<PlannedPostProblem>(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    channelPostId: uuid("channel_post_id").references(() => channelPosts.id, {
      onDelete: "set null",
    }),
    trackingToken: text("tracking_token")
      .notNull()
      .default(sql`left(replace(gen_random_uuid()::text, '-', ''), 16)`),
    externalPostId: text("external_post_id"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("planned_posts_store_scheduled_idx").on(
      table.storeId,
      table.scheduledAt
    ),
    index("planned_posts_due_idx")
      .on(table.scheduledAt)
      .where(sql`${table.status} IN ('scheduled', 'publishing')`),
    index("planned_posts_product_idx").on(table.productId),
    index("planned_posts_channel_post_idx").on(table.channelPostId),
    uniqueIndex("planned_posts_store_tracking_token_uidx").on(
      table.storeId,
      table.trackingToken
    ),
    index("planned_posts_store_external_post_idx")
      .on(table.storeId, table.externalPostId)
      .where(sql`${table.externalPostId} IS NOT NULL`),
  ]
)

/** Cross-platform visits to a planned post tracking link (?post=token). */
export const plannedPostVisits = pgTable(
  "planned_post_visits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    plannedPostId: uuid("planned_post_id")
      .notNull()
      .references(() => plannedPosts.id, { onDelete: "cascade" }),
    visitorKey: text("visitor_key").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    network: text("network").$type<PlannedPostNetwork>().notNull(),
    firstVisitedAt: timestamp("first_visited_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastVisitedAt: timestamp("last_visited_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("planned_post_visits_post_visitor_uidx").on(
      table.plannedPostId,
      table.visitorKey
    ),
    index("planned_post_visits_store_post_idx").on(
      table.storeId,
      table.plannedPostId
    ),
    index("planned_post_visits_store_customer_idx")
      .on(table.storeId, table.customerId, table.lastVisitedAt.desc())
      .where(sql`${table.customerId} IS NOT NULL`),
  ]
)

/** The caption a shop is working on, one for each product. */
export const productCaptionDrafts = pgTable(
  "product_caption_drafts",
  {
    productId: uuid("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    caption: text("caption").notNull(),
    goal: text("goal").$type<CaptionGoal>().notNull(),
    language: text("language").$type<CaptionLanguage>().notNull(),
    tone: text("tone").$type<CaptionTone>().notNull(),
    note: text("note").notNull().default(""),
    updatedAt: updatedAt(),
  },
  (table) => [index("product_caption_drafts_store_idx").on(table.storeId)]
)

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    productId: uuid("product_id").notNull(),
    title: text("title").notNull(),
    sku: text("sku").notNull(),
    priceMinor: bigint("price_minor", { mode: "number" }).notNull(),
    currency: currencyEnum("currency").notNull(),
    stockQty: integer("stock_qty").notNull().default(0),
    reservedQty: integer("reserved_qty").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(0),
    barcode: text("barcode"),
    liveCode: text("live_code"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("product_variants_store_id_id_uq").on(table.storeId, table.id),
    unique("product_variants_store_product_id_uq").on(
      table.storeId,
      table.productId,
      table.id
    ),
    uniqueIndex("product_variants_store_sku_uidx").on(table.storeId, table.sku),
    index("product_variants_store_product_idx").on(
      table.storeId,
      table.productId
    ),
    foreignKey({
      name: "product_variants_prod_store_fk",
      columns: [table.storeId, table.productId],
      foreignColumns: [products.storeId, products.id],
    }).onDelete("restrict"),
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
      .references(() => stores.id, { onDelete: "restrict" }),
    variantId: uuid("variant_id").notNull(),
    productId: uuid("product_id").notNull(),
    delta: integer("delta").notNull(),
    resultingAvailable: integer("resulting_available").notNull(),
    reason: text("reason").notNull(),
    note: text("note"),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (table) => [
    index("stock_adjustment_logs_store_created_idx").on(
      table.storeId,
      table.createdAt
    ),
    foreignKey({
      name: "stock_adj_variant_store_fk",
      columns: [table.storeId, table.productId, table.variantId],
      foreignColumns: [
        productVariants.storeId,
        productVariants.productId,
        productVariants.id,
      ],
    }).onDelete("restrict"),
  ]
)

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    firstName: text("first_name"),
    lastName: text("last_name"),
    phone: text("phone"),
    defaultAddress: text("default_address"),
    defaultLocationJson: jsonb("default_location_json").$type<StructuredLocationSnapshotDto | null>(),
    lastReviewPromptedAt: timestamp("last_review_prompted_at", {
      withTimezone: true,
    }),
    notes: text("notes"),
    avatarUrl: text("avatar_url"),
    languageCode: text("language_code"),
    profileCustomized: boolean("profile_customized").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("customers_store_id_id_uq").on(table.storeId, table.id),
    index("customers_store_archived_updated_idx").on(
      table.storeId,
      table.archivedAt,
      table.updatedAt.desc()
    ),
  ]
)

/** One row per customer and post, moved forward on every new tap. */
export const channelPostVisits = pgTable(
  "channel_post_visits",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => channelPosts.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    firstVisitedAt: timestamp("first_visited_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastVisitedAt: timestamp("last_visited_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "channel_post_visits_pk",
      columns: [table.postId, table.customerId],
    }),
    index("channel_post_visits_customer_last_idx").on(
      table.storeId,
      table.customerId,
      table.lastVisitedAt.desc()
    ),
  ]
)

export const customerLabels = pgTable(
  "customer_labels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("blue"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("customer_labels_store_id_id_uq").on(table.storeId, table.id),
    uniqueIndex("customer_labels_store_name_lower_uidx").on(
      table.storeId,
      sql`lower(${table.name})`
    ),
  ]
)

export const customerLabelAssignments = pgTable(
  "customer_label_assignments",
  {
    storeId: uuid("store_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    labelId: uuid("label_id").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      name: "customer_label_assignments_pk",
      columns: [table.customerId, table.labelId],
    }),
    index("customer_label_assignments_store_label_idx").on(
      table.storeId,
      table.labelId,
      table.customerId
    ),
    foreignKey({
      name: "customer_label_assignments_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "customer_label_assignments_label_store_fk",
      columns: [table.storeId, table.labelId],
      foreignColumns: [customerLabels.storeId, customerLabels.id],
    }).onDelete("cascade"),
  ]
)

export const customerBroadcasts = pgTable(
  "customer_broadcasts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    messageText: text("message_text").notNull(),
    photoUrl: text("photo_url"),
    attachmentObjectKey: text("attachment_object_key"),
    ctaLabel: text("cta_label"),
    ctaUrl: text("cta_url"),
    audienceMode: text("audience_mode").notNull(),
    includeLabelIds: jsonb("include_label_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    excludeLabelIds: jsonb("exclude_label_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    status: text("status").notNull().default("queued"),
    totalRecipients: integer("total_recipients").notNull().default(0),
    sentCount: integer("sent_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("customer_broadcasts_store_id_id_uq").on(table.storeId, table.id),
    index("customer_broadcasts_store_created_idx").on(
      table.storeId,
      table.createdAt.desc(),
      table.id.desc()
    ),
  ]
)

export const customerBroadcastRecipients = pgTable(
  "customer_broadcast_recipients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id").notNull(),
    broadcastId: uuid("broadcast_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    externalUserId: text("external_user_id").notNull(),
    status: text("status").notNull().default("pending"),
    providerMessageId: text("provider_message_id"),
    errorMessage: text("error_message"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("customer_broadcast_recipients_broadcast_customer_uq").on(
      table.broadcastId,
      table.customerId
    ),
    index("customer_broadcast_recipients_store_broadcast_status_idx").on(
      table.storeId,
      table.broadcastId,
      table.status
    ),
    foreignKey({
      name: "customer_broadcast_recipients_broadcast_store_fk",
      columns: [table.storeId, table.broadcastId],
      foreignColumns: [customerBroadcasts.storeId, customerBroadcasts.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "customer_broadcast_recipients_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("cascade"),
  ]
)

export const channelConnections = pgTable(
  "channel_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    provider: channelProviderEnum("provider").notNull(),
    externalAccountId: text("external_account_id").notNull(),
    displayName: text("display_name"),
    handle: text("handle"),
    status: channelConnectionStatusEnum("status").notNull().default("pending"),
    capabilitiesVersion: integer("capabilities_version").notNull().default(1),
    webhookSecretHash: text("webhook_secret_hash"),
    metadataJson: jsonb("metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    lastWebhookAt: timestamp("last_webhook_at", { withTimezone: true }),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    unique("channel_connections_store_id_id_uq").on(table.storeId, table.id),
    uniqueIndex("channel_connections_active_provider_account_uidx")
      .on(table.provider, table.externalAccountId)
      .where(
        sql`${table.status} <> 'disconnected' AND ${table.deletedAt} IS NULL`
      ),
    index("channel_connections_store_provider_status_idx").on(
      table.storeId,
      table.provider,
      table.status
    ),
  ]
)

export const channelCredentials = pgTable(
  "channel_credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    connectionId: uuid("connection_id").notNull(),
    encryptedToken: text("encrypted_token").notNull(),
    encryptedRefreshToken: text("encrypted_refresh_token"),
    keyVersion: integer("key_version").notNull().default(1),
    scopes: text("scopes")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channel_credentials_connection_uidx").on(table.connectionId),
    index("channel_credentials_store_idx").on(table.storeId),
    foreignKey({
      name: "channel_credentials_conn_store_fk",
      columns: [table.storeId, table.connectionId],
      foreignColumns: [channelConnections.storeId, channelConnections.id],
    }).onDelete("restrict"),
  ]
)

export const channelContacts = pgTable(
  "channel_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    connectionId: uuid("connection_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    externalUserId: text("external_user_id").notNull(),
    displayName: text("display_name"),
    username: text("username"),
    avatarUrl: text("avatar_url"),
    locale: text("locale"),
    metadataJson: jsonb("metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    lastInteractionAt: timestamp("last_interaction_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("channel_contacts_store_id_id_uq").on(table.storeId, table.id),
    unique("channel_contacts_store_conn_cust_id_uq").on(
      table.storeId,
      table.connectionId,
      table.customerId,
      table.id
    ),
    uniqueIndex("channel_contacts_conn_ext_user_uidx").on(
      table.connectionId,
      table.externalUserId
    ),
    index("channel_contacts_store_customer_idx").on(
      table.storeId,
      table.customerId
    ),
    foreignKey({
      name: "channel_contacts_conn_store_fk",
      columns: [table.storeId, table.connectionId],
      foreignColumns: [channelConnections.storeId, channelConnections.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "channel_contacts_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("restrict"),
  ]
)

export const inboundEvents = pgTable(
  "inbound_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    connectionId: uuid("connection_id").notNull(),
    provider: channelProviderEnum("provider").notNull(),
    eventType: text("event_type").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    payloadJson: jsonb("payload_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    status: inboundEventStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    claimGeneration: bigint("claim_generation", { mode: "number" })
      .notNull()
      .default(0),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    lockedBy: text("locked_by"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastError: text("last_error"),
    providerEventAt: timestamp("provider_event_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("inbound_events_conn_dedupe_uidx").on(
      table.connectionId,
      table.dedupeKey
    ),
    index("inbound_events_claim_idx")
      .on(table.status, table.nextAttemptAt, table.leaseUntil)
      .where(sql`${table.status} IN ('pending', 'failed', 'processing')`),
    index("inbound_events_store_created_idx").on(
      table.storeId,
      table.createdAt.desc()
    ),
    foreignKey({
      name: "inbound_events_conn_store_fk",
      columns: [table.storeId, table.connectionId],
      foreignColumns: [channelConnections.storeId, channelConnections.id],
    }).onDelete("restrict"),
  ]
)

export const customerWallets = pgTable(
  "customer_wallets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id").notNull(),
    currency: currencyEnum("currency").notNull(),
    balanceMinor: bigint("balance_minor", { mode: "number" })
      .notNull()
      .default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("customer_wallets_store_id_id_uq").on(table.storeId, table.id),
    unique("customer_wallets_store_cust_cur_id_uq").on(
      table.storeId,
      table.customerId,
      table.currency,
      table.id
    ),
    uniqueIndex("customer_wallets_store_customer_currency_uidx").on(
      table.storeId,
      table.customerId,
      table.currency
    ),
    foreignKey({
      name: "customer_wallets_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("restrict"),
    check("customer_wallets_balance_check", sql`${table.balanceMinor} >= 0`),
  ]
)

export const deliveryZones = pgTable(
  "delivery_zones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    nameKm: text("name_km").notNull().default(""),
    currency: currencyEnum("currency"),
    feeMinor: bigint("fee_minor", { mode: "number" }).notNull().default(0),
    freeShippingThresholdMinor: bigint("free_shipping_threshold_minor", {
      mode: "number",
    }),
    coverageJson: jsonb("coverage_json").$type<DeliveryZoneCoverageDto | null>(),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("delivery_zones_store_id_id_uq").on(table.storeId, table.id),
    index("delivery_zones_store_active_sort_idx").on(
      table.storeId,
      table.active,
      table.sortOrder
    ),
    index("delivery_zones_store_archived_idx").on(
      table.storeId,
      table.archivedAt
    ),
    index("delivery_zones_coverage_gin_idx")
      .using("gin", table.coverageJson)
      .where(
        sql`${table.archivedAt} IS NULL AND ${table.coverageJson} IS NOT NULL`
      ),
    check("delivery_zones_fee_check", sql`${table.feeMinor} >= 0`),
    check(
      "delivery_zones_threshold_check",
      sql`${table.freeShippingThresholdMinor} IS NULL OR ${table.freeShippingThresholdMinor} >= 0`
    ),
  ]
)

export const deliveryProviders = pgTable(
  "delivery_providers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    nameKm: text("name_km").notNull().default(""),
    description: text("description").notNull().default(""),
    supportsCod: boolean("supports_cod").notNull().default(true),
    trackingUrlTemplate: text("tracking_url_template"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("delivery_providers_store_id_id_uq").on(table.storeId, table.id),
    uniqueIndex("delivery_providers_store_preset_active_uidx")
      .on(table.storeId, table.code)
      .where(sql`${table.code} <> 'custom' AND ${table.archivedAt} IS NULL`),
    index("delivery_providers_store_active_sort_idx").on(
      table.storeId,
      table.active,
      table.sortOrder
    ),
    index("delivery_providers_store_archived_idx").on(
      table.storeId,
      table.archivedAt
    ),
    check("delivery_providers_sort_order_check", sql`${table.sortOrder} >= 0`),
  ]
)

export const deliveryRates = pgTable(
  "delivery_rates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    providerId: uuid("provider_id").notNull(),
    zoneId: uuid("zone_id"),
    name: text("name").notNull(),
    nameKm: text("name_km").notNull().default(""),
    currency: currencyEnum("currency").notNull(),
    feeMinor: bigint("fee_minor", { mode: "number" }).notNull().default(0),
    freeShippingThresholdMinor: bigint("free_shipping_threshold_minor", {
      mode: "number",
    }),
    feeCollectionMode: deliveryFeeCollectionModeEnum("fee_collection_mode")
      .notNull()
      .default("included_in_order"),
    estimatedEta: text("estimated_eta").notNull().default(""),
    version: integer("version").notNull().default(1),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("delivery_rates_store_id_id_uq").on(table.storeId, table.id),
    foreignKey({
      name: "delivery_rates_provider_store_fk",
      columns: [table.storeId, table.providerId],
      foreignColumns: [deliveryProviders.storeId, deliveryProviders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "delivery_rates_zone_store_fk",
      columns: [table.storeId, table.zoneId],
      foreignColumns: [deliveryZones.storeId, deliveryZones.id],
    }).onDelete("restrict"),
    index("delivery_rates_store_provider_sort_idx").on(
      table.storeId,
      table.providerId,
      table.active,
      table.sortOrder
    ),
    index("delivery_rates_store_zone_idx").on(table.storeId, table.zoneId),
    index("delivery_rates_store_archived_idx").on(
      table.storeId,
      table.archivedAt
    ),
    check("delivery_rates_fee_check", sql`${table.feeMinor} >= 0`),
    check(
      "delivery_rates_threshold_check",
      sql`${table.freeShippingThresholdMinor} IS NULL OR ${table.freeShippingThresholdMinor} >= 0`
    ),
    check("delivery_rates_version_check", sql`${table.version} >= 1`),
  ]
)

export const storeDeliverySettings = pgTable(
  "store_delivery_settings",
  {
    storeId: uuid("store_id")
      .primaryKey()
      .references(() => stores.id, { onDelete: "restrict" }),
    pickupEnabled: boolean("pickup_enabled").notNull().default(true),
    pickupInstructions: text("pickup_instructions").notNull().default(""),
    allowStaffManualOverride: boolean("allow_staff_manual_override")
      .notNull()
      .default(false),
    fallbackFlatFeeMinor: bigint("fallback_flat_fee_minor", { mode: "number" })
      .notNull()
      .default(0),
    fallbackCurrency: currencyEnum("fallback_currency")
      .notNull()
      .default("USD"),
    defaultProviderId: uuid("default_provider_id"),
    defaultRateId: uuid("default_rate_id"),
    quoteVersion: integer("quote_version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    foreignKey({
      name: "store_delivery_settings_def_prov_fk",
      columns: [table.storeId, table.defaultProviderId],
      foreignColumns: [deliveryProviders.storeId, deliveryProviders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "store_delivery_settings_def_rate_fk",
      columns: [table.storeId, table.defaultRateId],
      foreignColumns: [deliveryRates.storeId, deliveryRates.id],
    }).onDelete("restrict"),
    check(
      "store_delivery_settings_fallback_fee_check",
      sql`${table.fallbackFlatFeeMinor} >= 0`
    ),
    check(
      "store_delivery_settings_quote_version_check",
      sql`${table.quoteVersion} >= 1`
    ),
    check(
      "store_delivery_settings_default_pair_check",
      sql`${table.defaultRateId} IS NULL OR ${table.defaultProviderId} IS NOT NULL`
    ),
  ]
)

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id").notNull(),
    orderNumber: text("order_number").notNull(),
    paymentStatus: orderPaymentStatusEnum("payment_status")
      .notNull()
      .default("unpaid"),
    fulfillmentStatus: orderFulfillmentStatusEnum("fulfillment_status")
      .notNull()
      .default("pending"),
    origin: orderOriginEnum("origin").notNull().default("storefront"),
    /** The channel post that led to the order. Null when none is known. */
    channelPostId: uuid("channel_post_id").references(() => channelPosts.id, {
      onDelete: "set null",
    }),
    plannedPostId: uuid("planned_post_id").references(() => plannedPosts.id, {
      onDelete: "set null",
    }),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    currency: currencyEnum("currency").notNull(),
    subtotalMinor: bigint("subtotal_minor", { mode: "number" }).notNull(),
    deliveryFeeMinor: bigint("delivery_fee_minor", { mode: "number" })
      .notNull()
      .default(0),
    discountMinor: bigint("discount_minor", { mode: "number" })
      .notNull()
      .default(0),
    totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
    deliveryZoneId: uuid("delivery_zone_id"),
    fulfillmentMode: orderFulfillmentModeEnum("fulfillment_mode")
      .$type<OrderFulfillmentMode>()
      .notNull()
      .default("delivery"),
    deliveryProviderId: uuid("delivery_provider_id"),
    deliveryRateId: uuid("delivery_rate_id"),
    deliveryProviderCode: text("delivery_provider_code"),
    deliveryProviderName: text("delivery_provider_name"),
    deliveryProviderNameKm: text("delivery_provider_name_km"),
    deliveryRateName: text("delivery_rate_name"),
    deliveryRateNameKm: text("delivery_rate_name_km"),
    deliveryZoneName: text("delivery_zone_name"),
    deliveryRateVersion: integer("delivery_rate_version"),
    deliveryQuoteVersion: integer("delivery_quote_version"),
    deliveryRateCurrency: currencyEnum("delivery_rate_currency"),
    deliveryRateAmountMinor: bigint("delivery_rate_amount_minor", {
      mode: "number",
    }),
    deliveryFreeShippingThresholdMinor: bigint(
      "delivery_free_shipping_threshold_minor",
      { mode: "number" }
    ),
    deliveryFeeCollectionMode: deliveryFeeCollectionModeEnum(
      "delivery_fee_collection_mode"
    )
      .$type<DeliveryFeeCollectionMode>()
      .notNull()
      .default("included_in_order"),
    deliveryFeeSource: text("delivery_fee_source")
      .$type<DeliveryFeeSource>()
      .notNull()
      .default("store_fallback"),
    courierPayableFeeMinor: bigint("courier_payable_fee_minor", {
      mode: "number",
    })
      .notNull()
      .default(0),
    trackingNumber: text("tracking_number"),
    trackingUrl: text("tracking_url"),
    trackingToken: text("tracking_token")
      .notNull()
      .default(sql`replace(gen_random_uuid()::text, '-', '')`),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    qrAccountId: uuid("qr_account_id"),
    qrBankName: text("qr_bank_name"),
    qrAccountName: text("qr_account_name"),
    qrCurrency: currencyEnum("qr_currency"),
    qrInstructions: text("qr_instructions"),
    qrImageUrl: text("qr_image_url"),
    paymentReference: text("payment_reference"),
    exchangeRateKhr: integer("exchange_rate_khr").notNull().default(4100),
    paidMinor: bigint("paid_minor", { mode: "number" }).notNull().default(0),
    refundedMinor: bigint("refunded_minor", { mode: "number" })
      .notNull()
      .default(0),
    codStatus: codStatusEnum("cod_status"),
    codCollectedByUserId: uuid("cod_collected_by_user_id").references(
      () => users.id,
      { onDelete: "set null" }
    ),
    codCollectedAt: timestamp("cod_collected_at", { withTimezone: true }),
    checkoutPhone: text("checkout_phone"),
    checkoutAddress: text("checkout_address"),
    deliveryLocationJson: jsonb("delivery_location_json").$type<StructuredLocationSnapshotDto | null>(),
    checkoutNote: text("checkout_note"),
    rejectionReason: text("rejection_reason"),
    printCount: integer("print_count").notNull().default(0),
    printedAt: timestamp("printed_at", { withTimezone: true }),
    parcelLabelPrintCount: integer("parcel_label_print_count")
      .notNull()
      .default(0),
    parcelLabelPrintedAt: timestamp("parcel_label_printed_at", {
      withTimezone: true,
    }),
    receiptPrintCount: integer("receipt_print_count").notNull().default(0),
    receiptPrintedAt: timestamp("receipt_printed_at", { withTimezone: true }),
    lastPrintedByUserId: uuid("last_printed_by_user_id").references(
      () => users.id,
      { onDelete: "set null" }
    ),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("orders_store_id_id_uq").on(table.storeId, table.id),
    uniqueIndex("orders_store_number_uidx").on(
      table.storeId,
      table.orderNumber
    ),
    index("orders_store_pay_fulfill_created_idx").on(
      table.storeId,
      table.paymentStatus,
      table.fulfillmentStatus,
      table.createdAt
    ),
    index("orders_store_customer_created_idx").on(
      table.storeId,
      table.customerId,
      table.createdAt
    ),
    index("orders_store_created_id_idx").on(
      table.storeId,
      table.createdAt.desc(),
      table.id.desc()
    ),
    index("orders_store_updated_id_idx").on(
      table.storeId,
      table.updatedAt.asc(),
      table.id.asc()
    ),
    index("orders_channel_post_idx")
      .on(table.channelPostId)
      .where(sql`${table.channelPostId} IS NOT NULL`),
    index("orders_store_planned_post_idx")
      .on(table.storeId, table.plannedPostId)
      .where(sql`${table.plannedPostId} IS NOT NULL`),
    index("orders_store_parcel_printed_idx").on(
      table.storeId,
      table.parcelLabelPrintedAt,
      table.createdAt.desc()
    ),
    index("orders_store_location_province_idx")
      .on(
        table.storeId,
        sql`((${table.deliveryLocationJson}->>'provinceCode'))`
      )
      .where(sql`${table.deliveryLocationJson} IS NOT NULL`),
    foreignKey({
      name: "orders_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "orders_zone_store_fk",
      columns: [table.storeId, table.deliveryZoneId],
      foreignColumns: [deliveryZones.storeId, deliveryZones.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "orders_provider_store_fk",
      columns: [table.storeId, table.deliveryProviderId],
      foreignColumns: [deliveryProviders.storeId, deliveryProviders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "orders_rate_store_fk",
      columns: [table.storeId, table.deliveryRateId],
      foreignColumns: [deliveryRates.storeId, deliveryRates.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "orders_qr_account_store_fk",
      columns: [table.storeId, table.qrAccountId],
      foreignColumns: [storeQrAccounts.storeId, storeQrAccounts.id],
    }).onDelete("restrict"),
    check(
      "orders_totals_check",
      sql`${table.subtotalMinor} >= 0 AND ${table.deliveryFeeMinor} >= 0 AND ${table.discountMinor} >= 0 AND ${table.totalMinor} >= 0 AND ${table.courierPayableFeeMinor} >= 0 AND (${table.deliveryRateAmountMinor} IS NULL OR ${table.deliveryRateAmountMinor} >= 0)`
    ),
    check("orders_exchange_rate_check", sql`${table.exchangeRateKhr} > 0`),
    check(
      "orders_paid_refunded_check",
      sql`${table.paidMinor} >= 0 AND ${table.refundedMinor} >= 0 AND ${table.refundedMinor} <= ${table.paidMinor}`
    ),
    check(
      "orders_print_counts_check",
      sql`${table.printCount} >= 0 AND ${table.parcelLabelPrintCount} >= 0 AND ${table.receiptPrintCount} >= 0`
    ),
  ]
)

export const orderStatusEvents = pgTable(
  "order_status_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    orderId: uuid("order_id").notNull(),
    fromPaymentStatus: orderPaymentStatusEnum("from_payment_status"),
    toPaymentStatus: orderPaymentStatusEnum("to_payment_status").notNull(),
    fromFulfillmentStatus: orderFulfillmentStatusEnum("from_fulfillment_status"),
    toFulfillmentStatus: orderFulfillmentStatusEnum(
      "to_fulfillment_status"
    ).notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reason: text("reason"),
    metadataJson: jsonb("metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: createdAt(),
  },
  (table) => [
    index("order_status_events_store_order_idx").on(
      table.storeId,
      table.orderId,
      table.createdAt.desc()
    ),
    foreignKey({
      name: "order_status_events_order_store_fk",
      columns: [table.storeId, table.orderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
  ]
)

export const orderNotificationDeliveries = pgTable(
  "order_notification_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    orderId: uuid("order_id").notNull(),
    statusKey: text("status_key").notNull(),
    channel: text("channel").notNull().default("telegram"),
    recipient: text("recipient").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("order_notification_deliveries_dedupe_uidx").on(
      table.orderId,
      table.statusKey,
      table.channel
    ),
    index("order_notification_deliveries_store_created_idx").on(
      table.storeId,
      table.createdAt.desc()
    ),
    foreignKey({
      name: "order_notification_deliveries_order_store_fk",
      columns: [table.storeId, table.orderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("cascade"),
  ]
)

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    orderId: uuid("order_id").notNull(),
    productId: uuid("product_id"),
    variantId: uuid("variant_id"),
    name: text("name").notNull(),
    variantTitle: text("variant_title").notNull(),
    fulfillmentType: fulfillmentTypeEnum("fulfillment_type").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceMinor: bigint("unit_price_minor", { mode: "number" }).notNull(),
    lineTotalMinor: bigint("line_total_minor", { mode: "number" }).notNull(),
    itemNote: text("item_note"),
    createdAt: createdAt(),
  },
  (table) => [
    index("order_items_store_order_idx").on(table.storeId, table.orderId),
    index("order_items_order_idx").on(table.orderId),
    foreignKey({
      name: "order_items_order_store_fk",
      columns: [table.storeId, table.orderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_items_variant_store_fk",
      columns: [table.storeId, table.productId, table.variantId],
      foreignColumns: [
        productVariants.storeId,
        productVariants.productId,
        productVariants.id,
      ],
    }).onDelete("restrict"),
    check(
      "order_items_variant_pair_check",
      sql`(${table.productId} IS NULL) = (${table.variantId} IS NULL)`
    ),
    check(
      "order_items_qty_check",
      sql`${table.quantity} > 0 AND ${table.unitPriceMinor} >= 0 AND ${table.lineTotalMinor} >= 0`
    ),
  ]
)

export const digitalStockItems = pgTable(
  "digital_stock_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    variantId: uuid("variant_id").notNull(),
    payloadEncrypted: text("payload_encrypted").notNull(),
    status: digitalStockStatusEnum("status").notNull().default("available"),
    reservedOrderId: uuid("reserved_order_id"),
    deliveredOrderId: uuid("delivered_order_id"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    unique("digital_stock_items_store_var_id_uq").on(
      table.storeId,
      table.variantId,
      table.id
    ),
    index("digital_stock_items_store_variant_status_idx").on(
      table.storeId,
      table.variantId,
      table.status
    ),
    index("digital_stock_items_delivered_order_idx")
      .on(table.deliveredOrderId)
      .where(sql`${table.deliveredOrderId} IS NOT NULL`),
    foreignKey({
      name: "digital_stock_variant_store_fk",
      columns: [table.storeId, table.variantId],
      foreignColumns: [productVariants.storeId, productVariants.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "digital_stock_res_order_fk",
      columns: [table.storeId, table.reservedOrderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "digital_stock_deliv_order_fk",
      columns: [table.storeId, table.deliveredOrderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
  ]
)

export const stockReservations = pgTable(
  "stock_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    orderId: uuid("order_id"),
    orderDraftId: uuid("order_draft_id"),
    variantId: uuid("variant_id").notNull(),
    digitalStockItemId: uuid("digital_stock_item_id"),
    qty: integer("qty").notNull(),
    status: reservationStatusEnum("status").notNull().default("active"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("stock_reservations_active_expires_idx")
      .on(table.expiresAt)
      .where(sql`${table.status} = 'active'`),
    index("stock_reservations_store_order_idx").on(
      table.storeId,
      table.orderId
    ),
    index("stock_reservations_store_draft_idx")
      .on(table.storeId, table.orderDraftId)
      .where(sql`${table.orderDraftId} IS NOT NULL`),
    uniqueIndex("stock_res_active_digital_uidx")
      .on(table.digitalStockItemId)
      .where(
        sql`${table.status} = 'active' AND ${table.digitalStockItemId} IS NOT NULL`
      ),
    foreignKey({
      name: "stock_res_order_store_fk",
      columns: [table.storeId, table.orderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "stock_res_order_draft_store_fk",
      columns: [table.storeId, table.orderDraftId],
      foreignColumns: [orderDrafts.storeId, orderDrafts.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "stock_res_variant_store_fk",
      columns: [table.storeId, table.variantId],
      foreignColumns: [productVariants.storeId, productVariants.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "stock_res_digital_store_fk",
      columns: [table.storeId, table.variantId, table.digitalStockItemId],
      foreignColumns: [
        digitalStockItems.storeId,
        digitalStockItems.variantId,
        digitalStockItems.id,
      ],
    }).onDelete("restrict"),
    check("stock_reservations_qty_check", sql`${table.qty} > 0`),
    check(
      "stock_reservations_target_check",
      sql`${table.orderId} IS NOT NULL OR ${table.orderDraftId} IS NOT NULL`
    ),
  ]
)

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id").notNull(),
    channel: channelProviderEnum("channel").notNull(),
    connectionId: uuid("connection_id").notNull(),
    contactId: uuid("contact_id").notNull(),
    externalThreadId: text("external_thread_id").notNull(),
    lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }),
    policyWindowExpiresAt: timestamp("policy_window_expires_at", {
      withTimezone: true,
    }),
    status: conversationStatusEnum("status").notNull().default("open"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    automationPausedAt: timestamp("automation_paused_at", {
      withTimezone: true,
    }),
    automationPauseExpiresAt: timestamp("automation_pause_expires_at", {
      withTimezone: true,
    }),
    automationPausedBy: uuid("automation_paused_by").references(
      () => users.id,
      { onDelete: "set null" }
    ),
    lastMessageSeq: bigint("last_message_seq", { mode: "number" })
      .notNull()
      .default(0),
    lastMessagePreview: text("last_message_preview"),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("conversations_store_id_id_uq").on(table.storeId, table.id),
    uniqueIndex("conversations_conn_thread_uidx").on(
      table.connectionId,
      table.externalThreadId
    ),
    index("conversations_store_conn_status_idx").on(
      table.storeId,
      table.channel,
      table.connectionId,
      table.status,
      table.lastMessageAt.desc(),
      table.id.desc()
    ),
    index("conversations_store_status_last_msg_idx").on(
      table.storeId,
      table.status,
      table.lastMessageAt.desc(),
      table.id.desc()
    ),
    index("conversations_store_archived_status_last_msg_idx").on(
      table.storeId,
      table.archivedAt,
      table.status,
      table.lastMessageAt.desc(),
      table.id.desc()
    ),
    index("conversations_store_customer_idx").on(
      table.storeId,
      table.customerId
    ),
    foreignKey({
      name: "conversations_conn_store_fk",
      columns: [table.storeId, table.connectionId],
      foreignColumns: [channelConnections.storeId, channelConnections.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "conversations_contact_store_fk",
      columns: [
        table.storeId,
        table.connectionId,
        table.customerId,
        table.contactId,
      ],
      foreignColumns: [
        channelContacts.storeId,
        channelContacts.connectionId,
        channelContacts.customerId,
        channelContacts.id,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "conversations_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("restrict"),
  ]
)

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    conversationId: uuid("conversation_id").notNull(),
    connectionId: uuid("connection_id").notNull(),
    direction: messageDirectionEnum("direction").notNull(),
    type: messageTypeEnum("type").notNull().default("text"),
    body: text("body"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    senderUserId: uuid("sender_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    providerMessageId: text("provider_message_id"),
    clientIdempotencyKey: text("client_idempotency_key"),
    deliveryStatus: messageDeliveryStatusEnum("delivery_status")
      .notNull()
      .default("sent"),
    deliveryError: text("delivery_error"),
    normalizedErrorCode: text("normalized_error_code"),
    providerSentAt: timestamp("provider_sent_at", { withTimezone: true }),
    providerDeliveredAt: timestamp("provider_delivered_at", {
      withTimezone: true,
    }),
    providerReadAt: timestamp("provider_read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    unique("messages_store_id_id_uq").on(table.storeId, table.id),
    unique("messages_store_conv_id_uq").on(
      table.storeId,
      table.conversationId,
      table.id
    ),
    uniqueIndex("messages_seq_uidx").on(table.seq),
    index("messages_conversation_seq_idx").on(
      table.conversationId,
      table.seq.desc()
    ),
    index("messages_store_seq_idx").on(table.storeId, table.seq.desc()),
    index("messages_store_created_at_idx").on(table.storeId, table.createdAt),
    uniqueIndex("messages_conv_dir_provider_uidx")
      .on(table.conversationId, table.direction, table.providerMessageId)
      .where(sql`${table.providerMessageId} IS NOT NULL`),
    uniqueIndex("messages_conv_outbound_client_key_uidx")
      .on(table.conversationId, table.clientIdempotencyKey)
      .where(
        sql`${table.direction} = 'outbound' AND ${table.clientIdempotencyKey} IS NOT NULL`
      ),
    foreignKey({
      name: "messages_conv_store_fk",
      columns: [table.storeId, table.conversationId],
      foreignColumns: [conversations.storeId, conversations.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "messages_conn_store_fk",
      columns: [table.storeId, table.connectionId],
      foreignColumns: [channelConnections.storeId, channelConnections.id],
    }).onDelete("restrict"),
  ]
)

export const messageOutbox = pgTable(
  "message_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    connectionId: uuid("connection_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    messageId: uuid("message_id").notNull(),
    provider: channelProviderEnum("provider").notNull(),
    state: messageOutboxStateEnum("state").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(8),
    claimGeneration: bigint("claim_generation", { mode: "number" })
      .notNull()
      .default(0),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    lockedBy: text("locked_by"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastErrorCode: text("last_error_code"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("message_outbox_message_uidx").on(table.messageId),
    index("message_outbox_claim_idx")
      .on(table.provider, table.state, table.nextAttemptAt, table.leaseUntil)
      .where(sql`${table.state} IN ('pending', 'failed', 'processing')`),
    index("message_outbox_store_conv_idx").on(
      table.storeId,
      table.conversationId,
      table.createdAt
    ),
    foreignKey({
      name: "message_outbox_conn_store_fk",
      columns: [table.storeId, table.connectionId],
      foreignColumns: [channelConnections.storeId, channelConnections.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "message_outbox_msg_store_fk",
      columns: [table.storeId, table.conversationId, table.messageId],
      foreignColumns: [messages.storeId, messages.conversationId, messages.id],
    }).onDelete("restrict"),
  ]
)

export const messageAttachments = pgTable(
  "message_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    messageId: uuid("message_id"),
    objectKey: text("object_key").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    telegramFileId: text("telegram_file_id"),
    providerMediaId: text("provider_media_id"),
    processingState: text("processing_state").notNull().default("ready"),
    createdAt: createdAt(),
  },
  (table) => [
    unique("message_attachments_store_id_id_uq").on(table.storeId, table.id),
    index("message_attachments_message_idx").on(table.messageId),
    index("message_attachments_store_id_idx").on(table.storeId, table.id),
    foreignKey({
      name: "message_att_msg_store_fk",
      columns: [table.storeId, table.messageId],
      foreignColumns: [messages.storeId, messages.id],
    }).onDelete("restrict"),
  ]
)

export const conversationReads = pgTable(
  "conversation_reads",
  {
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    conversationId: uuid("conversation_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadSeq: bigint("last_read_seq", { mode: "number" })
      .notNull()
      .default(0),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.storeId, table.conversationId, table.userId] }),
    index("conversation_reads_conv_user_idx").on(
      table.conversationId,
      table.userId
    ),
    foreignKey({
      name: "conv_reads_conv_store_fk",
      columns: [table.storeId, table.conversationId],
      foreignColumns: [conversations.storeId, conversations.id],
    }).onDelete("restrict"),
  ]
)

export const quickReplies = pgTable(
  "quick_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    shortcut: text("shortcut").notNull(),
    title: text("title").notNull(),
    bodyEn: text("body_en").notNull(),
    bodyKm: text("body_km").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("quick_replies_store_shortcut_uidx").on(
      table.storeId,
      table.shortcut
    ),
  ]
)

export const liveSessions = pgTable(
  "live_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    platform: text("platform").$type<LiveSessionPlatform>().notNull(),
    externalVideoId: text("external_video_id"),
    status: text("status")
      .$type<LiveSessionStatus>()
      .notNull()
      .default("active"),
    reservationTtlMinutes: integer("reservation_ttl_minutes")
      .notNull()
      .default(15),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("live_sessions_store_status_started_idx").on(
      table.storeId,
      table.status,
      table.startedAt.desc()
    ),
    index("live_sessions_store_video_idx")
      .on(table.storeId, table.externalVideoId)
      .where(sql`${table.externalVideoId} IS NOT NULL`),
  ]
)

export const orderDrafts = pgTable(
  "order_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    conversationId: uuid("conversation_id"),
    customerId: uuid("customer_id").notNull(),
    plannedPostId: uuid("planned_post_id").references(() => plannedPosts.id, {
      onDelete: "set null",
    }),
    liveSessionId: uuid("live_session_id").references(() => liveSessions.id, {
      onDelete: "set null",
    }),
    externalUserId: text("external_user_id"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: orderDraftStatusEnum("status").notNull().default("draft"),
    currency: currencyEnum("currency").notNull(),
    itemsJson: jsonb("items_json")
      .$type<OrderDraftItem[]>()
      .notNull()
      .default([]),
    subtotalMinor: bigint("subtotal_minor", { mode: "number" }).notNull(),
    deliveryFeeMinor: bigint("delivery_fee_minor", { mode: "number" })
      .notNull()
      .default(0),
    courierPayableFeeMinor: bigint("courier_payable_fee_minor", {
      mode: "number",
    })
      .notNull()
      .default(0),
    fulfillmentMode: orderFulfillmentModeEnum("fulfillment_mode")
      .$type<OrderFulfillmentMode>()
      .notNull()
      .default("delivery"),
    deliveryProviderId: uuid("delivery_provider_id"),
    deliveryRateId: uuid("delivery_rate_id"),
    deliveryZoneId: uuid("delivery_zone_id"),
    deliveryRateVersion: integer("delivery_rate_version"),
    deliveryQuoteVersion: integer("delivery_quote_version"),
    deliveryFeeCollectionMode: deliveryFeeCollectionModeEnum(
      "delivery_fee_collection_mode"
    )
      .$type<DeliveryFeeCollectionMode>()
      .notNull()
      .default("included_in_order"),
    deliveryFeeSource: text("delivery_fee_source")
      .$type<DeliveryFeeSource>()
      .notNull()
      .default("store_fallback"),
    freeShippingOverride: boolean("free_shipping_override")
      .notNull()
      .default(false),
    manualDeliveryFeeMinor: bigint("manual_delivery_fee_minor", {
      mode: "number",
    }),
    totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
    note: text("note"),
    confirmedOrderId: uuid("confirmed_order_id"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    confirmedByUserId: uuid("confirmed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("order_drafts_store_id_id_uq").on(table.storeId, table.id),
    index("order_drafts_store_conv_created_idx").on(
      table.storeId,
      table.conversationId,
      table.createdAt.desc()
    ),
    index("order_drafts_store_status_created_idx").on(
      table.storeId,
      table.status,
      table.createdAt.desc()
    ),
    index("order_drafts_store_planned_post_idx")
      .on(table.storeId, table.plannedPostId)
      .where(sql`${table.plannedPostId} IS NOT NULL`),
    index("order_drafts_store_live_buyer_idx")
      .on(table.storeId, table.liveSessionId, table.externalUserId)
      .where(
        sql`${table.liveSessionId} IS NOT NULL AND ${table.status} = 'draft'`
      ),
    uniqueIndex("order_drafts_confirmed_order_uidx")
      .on(table.confirmedOrderId)
      .where(sql`${table.confirmedOrderId} IS NOT NULL`),
    foreignKey({
      name: "order_drafts_conv_store_fk",
      columns: [table.storeId, table.conversationId],
      foreignColumns: [conversations.storeId, conversations.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_drafts_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_drafts_order_store_fk",
      columns: [table.storeId, table.confirmedOrderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_drafts_provider_store_fk",
      columns: [table.storeId, table.deliveryProviderId],
      foreignColumns: [deliveryProviders.storeId, deliveryProviders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_drafts_rate_store_fk",
      columns: [table.storeId, table.deliveryRateId],
      foreignColumns: [deliveryRates.storeId, deliveryRates.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_drafts_zone_store_fk",
      columns: [table.storeId, table.deliveryZoneId],
      foreignColumns: [deliveryZones.storeId, deliveryZones.id],
    }).onDelete("restrict"),
    check(
      "order_drafts_totals_check",
      sql`${table.subtotalMinor} >= 0 AND ${table.deliveryFeeMinor} >= 0 AND ${table.courierPayableFeeMinor} >= 0 AND (${table.manualDeliveryFeeMinor} IS NULL OR ${table.manualDeliveryFeeMinor} >= 0) AND ${table.totalMinor} >= 0`
    ),
  ]
)

export const liveCommentCaptures = pgTable(
  "live_comment_captures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    liveSessionId: uuid("live_session_id").references(() => liveSessions.id, {
      onDelete: "set null",
    }),
    provider: text("provider").$type<LiveCommentProvider>().notNull(),
    externalPostId: text("external_post_id"),
    externalCommentId: text("external_comment_id").notNull(),
    externalUserId: text("external_user_id").notNull(),
    buyerName: text("buyer_name").notNull(),
    commentText: text("comment_text").notNull(),
    status: text("status").$type<LiveCaptureStatus>().notNull(),
    matchedItemsJson: jsonb("matched_items_json")
      .$type<LiveMatchedItem[]>()
      .notNull()
      .default([]),
    orderDraftId: uuid("order_draft_id").references(() => orderDrafts.id, {
      onDelete: "set null",
    }),
    phoneHidden: boolean("phone_hidden").notNull().default(false),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    replyText: text("reply_text"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("live_comment_captures_store_provider_comment_uidx").on(
      table.storeId,
      table.provider,
      table.externalCommentId
    ),
    index("live_comment_captures_store_session_created_idx").on(
      table.storeId,
      table.liveSessionId,
      table.createdAt.desc()
    ),
    index("live_comment_captures_store_status_created_idx").on(
      table.storeId,
      table.status,
      table.createdAt.desc()
    ),
  ]
)

export const paymentRequests = pgTable(
  "payment_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    conversationId: uuid("conversation_id"),
    customerId: uuid("customer_id"),
    orderId: uuid("order_id"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    publicToken: text("public_token").notNull(),
    status: paymentRequestStatusEnum("status").notNull().default("pending"),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: currencyEnum("currency").notNull(),
    settlementAmountMinor: bigint("settlement_amount_minor", { mode: "number" }),
    settlementCurrency: currencyEnum("settlement_currency"),
    exchangeRateKhr: integer("exchange_rate_khr"),
    title: text("title").notNull(),
    note: text("note"),
    khqrTier: khqrTierEnum("khqr_tier").notNull(),
    recipientBakongAccountId: text("recipient_bakong_account_id").notNull(),
    recipientMerchantName: text("recipient_merchant_name").notNull(),
    recipientMerchantCity: text("recipient_merchant_city").notNull(),
    khqrString: text("khqr_string"),
    khqrMd5: text("khqr_md5"),
    khqrImageUrl: text("khqr_image_url"),
    qrAccountId: uuid("qr_account_id"),
    qrBankName: text("qr_bank_name"),
    qrAccountName: text("qr_account_name"),
    qrAccountNumberMasked: text("qr_account_number_masked"),
    qrInstructions: text("qr_instructions"),
    submittedTxRef: text("submitted_tx_ref"),
    slipObjectKey: text("slip_object_key"),
    rejectionReason: text("rejection_reason"),
    verificationSource: paymentVerificationSourceEnum("verification_source"),
    providerTxRef: text("provider_tx_ref"),
    providerRaw: jsonb("provider_raw").$type<Record<string, unknown>>(),
    slipAttachmentId: uuid("slip_attachment_id"),
    verifiedByUserId: uuid("verified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    auditNote: text("audit_note"),
    receiptMessageId: uuid("receipt_message_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("payment_requests_store_id_id_uq").on(table.storeId, table.id),
    uniqueIndex("payment_requests_public_token_uidx").on(table.publicToken),
    uniqueIndex("payment_requests_store_provider_tx_uidx")
      .on(table.storeId, table.providerTxRef)
      .where(sql`${table.providerTxRef} IS NOT NULL`),
    index("payment_requests_store_status_created_id_idx").on(
      table.storeId,
      table.status,
      table.createdAt.desc(),
      table.id.desc()
    ),
    index("payment_requests_store_conv_created_idx").on(
      table.storeId,
      table.conversationId,
      table.createdAt.desc()
    ),
    index("payment_requests_pending_tier2_idx")
      .on(table.status, table.khqrTier, table.expiresAt)
      .where(sql`${table.status} = 'pending' AND ${table.khqrMd5} IS NOT NULL`),
    foreignKey({
      name: "pay_req_conv_store_fk",
      columns: [table.storeId, table.conversationId],
      foreignColumns: [conversations.storeId, conversations.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "pay_req_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "pay_req_order_store_fk",
      columns: [table.storeId, table.orderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "pay_req_att_store_fk",
      columns: [table.storeId, table.slipAttachmentId],
      foreignColumns: [messageAttachments.storeId, messageAttachments.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "pay_req_msg_store_fk",
      columns: [table.storeId, table.receiptMessageId],
      foreignColumns: [messages.storeId, messages.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "pay_req_qr_store_fk",
      columns: [table.storeId, table.qrAccountId],
      foreignColumns: [storeQrAccounts.storeId, storeQrAccounts.id],
    }).onDelete("restrict"),
    check("payment_requests_amount_check", sql`${table.amountMinor} > 0`),
    check(
      "pay_req_settlement_amount_check",
      sql`${table.settlementAmountMinor} IS NULL OR ${table.settlementAmountMinor} > 0`
    ),
    check(
      "pay_req_fx_rate_check",
      sql`${table.exchangeRateKhr} IS NULL OR ${table.exchangeRateKhr} > 0`
    ),
  ]
)

export const orderPaymentProofs = pgTable(
  "order_payment_proofs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    orderId: uuid("order_id"),
    paymentRequestId: uuid("payment_request_id"),
    qrAccountId: uuid("qr_account_id"),
    submittedByType: orderPaymentProofSubmitterEnum("submitted_by_type")
      .notNull()
      .default("customer"),
    submittedByUserId: uuid("submitted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    senderBankName: text("sender_bank_name"),
    transactionRef: text("transaction_ref"),
    normalizedTxRef: text("normalized_tx_ref"),
    claimedAmountMinor: bigint("claimed_amount_minor", { mode: "number" }),
    currency: currencyEnum("currency").notNull(),
    transferredAt: timestamp("transferred_at", { withTimezone: true }),
    slipObjectKey: text("slip_object_key"),
    slipHashSha256: text("slip_hash_sha256"),
    status: orderPaymentProofStatusEnum("status").notNull().default("pending"),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("order_payment_proofs_store_tx_ref_active_uidx")
      .on(table.storeId, table.normalizedTxRef)
      .where(
        sql`${table.normalizedTxRef} IS NOT NULL AND ${table.status} IN ('pending', 'approved')`
      ),
    index("order_payment_proofs_store_order_created_idx").on(
      table.storeId,
      table.orderId,
      table.createdAt.desc()
    ),
    index("order_payment_proofs_store_req_created_idx").on(
      table.storeId,
      table.paymentRequestId,
      table.createdAt.desc()
    ),
    index("order_payment_proofs_store_slip_hash_idx")
      .on(table.storeId, table.slipHashSha256)
      .where(sql`${table.slipHashSha256} IS NOT NULL`),
    foreignKey({
      name: "order_proofs_order_store_fk",
      columns: [table.storeId, table.orderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_proofs_req_store_fk",
      columns: [table.storeId, table.paymentRequestId],
      foreignColumns: [paymentRequests.storeId, paymentRequests.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_proofs_qr_store_fk",
      columns: [table.storeId, table.qrAccountId],
      foreignColumns: [storeQrAccounts.storeId, storeQrAccounts.id],
    }).onDelete("restrict"),
    check(
      "order_payment_proofs_target_check",
      sql`${table.orderId} IS NOT NULL OR ${table.paymentRequestId} IS NOT NULL`
    ),
    check(
      "order_payment_proofs_amount_check",
      sql`${table.claimedAmountMinor} IS NULL OR ${table.claimedAmountMinor} >= 0`
    ),
  ]
)

export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    orderId: uuid("order_id"),
    paymentRequestId: uuid("payment_request_id"),
    customerId: uuid("customer_id"),
    walletId: uuid("wallet_id"),
    purpose: paymentPurposeEnum("purpose").notNull(),
    method: paymentMethodEnum("method").notNull(),
    provider: paymentProviderEnum("provider").notNull(),
    environment: paywayEnvironmentEnum("environment")
      .notNull()
      .default("production"),
    merchantAccountRef: text("merchant_account_ref"),
    tranId: text("tran_id"),
    txType: paymentTxTypeEnum("tx_type").notNull().default("full"),
    parentTransactionId: uuid("parent_transaction_id"),
    paymentOption: text("payment_option"),
    exchangeRateKhr: integer("exchange_rate_khr"),
    callbackPayloadJson: jsonb("callback_payload_json").$type<
      Record<string, unknown>
    >(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    checkoutUrl: text("checkout_url"),
    abapayDeeplink: text("abapay_deeplink"),
    tier: khqrTierEnum("tier"),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: currencyEnum("currency").notNull(),
    settlementAmountMinor: bigint("settlement_amount_minor", { mode: "number" }),
    settlementCurrency: currencyEnum("settlement_currency"),
    status: paymentStatusEnum("status").notNull().default("pending"),
    externalRef: text("external_ref"),
    khqrMd5: text("khqr_md5"),
    khqrString: text("khqr_string"),
    khqrImageUrl: text("khqr_image_url"),
    slipImageUrl: text("slip_image_url"),
    slipJson: jsonb("slip_json").$type<Record<string, unknown>>(),
    rawJson: jsonb("raw_json").$type<Record<string, unknown>>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("payment_transactions_store_id_id_uq").on(table.storeId, table.id),
    index("payment_transactions_store_order_idx").on(
      table.storeId,
      table.orderId
    ),
    index("payment_transactions_store_req_idx")
      .on(table.storeId, table.paymentRequestId)
      .where(sql`${table.paymentRequestId} IS NOT NULL`),
    index("payment_transactions_store_status_idx").on(
      table.storeId,
      table.status,
      table.createdAt
    ),
    index("payment_transactions_tier2_pending_idx")
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending' AND ${table.tier} = 'tier2'`),
    uniqueIndex("payment_tx_store_prov_env_tran_uidx")
      .on(table.storeId, table.provider, table.environment, table.tranId)
      .where(sql`${table.tranId} IS NOT NULL`),
    index("payment_transactions_store_settled_idx").on(
      table.storeId,
      table.settledAt.desc()
    ),
    foreignKey({
      name: "payment_tx_order_store_fk",
      columns: [table.storeId, table.orderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "payment_tx_req_store_fk",
      columns: [table.storeId, table.paymentRequestId],
      foreignColumns: [paymentRequests.storeId, paymentRequests.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "payment_tx_cust_store_fk",
      columns: [table.storeId, table.customerId],
      foreignColumns: [customers.storeId, customers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "payment_tx_wallet_store_fk",
      columns: [table.storeId, table.walletId],
      foreignColumns: [customerWallets.storeId, customerWallets.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "payment_tx_parent_store_fk",
      columns: [table.storeId, table.parentTransactionId],
      foreignColumns: [table.storeId, table.id],
    }).onDelete("set null"),
    check(
      "payment_tx_amount_check",
      sql`${table.amountMinor} >= 0 AND (${table.settlementAmountMinor} IS NULL OR ${table.settlementAmountMinor} >= 0)`
    ),
    check(
      "payment_tx_fx_rate_check",
      sql`${table.exchangeRateKhr} IS NULL OR ${table.exchangeRateKhr} > 0`
    ),
  ]
)

export const walletTransactions = pgTable(
  "wallet_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    walletId: uuid("wallet_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    type: walletTxTypeEnum("type").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    balanceAfterMinor: bigint("balance_after_minor", {
      mode: "number",
    }).notNull(),
    currency: currencyEnum("currency").notNull(),
    orderId: uuid("order_id"),
    paymentTransactionId: uuid("payment_transaction_id"),
    dedupeKey: text("dedupe_key"),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (table) => [
    index("wallet_transactions_store_customer_created_idx").on(
      table.storeId,
      table.customerId,
      table.createdAt
    ),
    uniqueIndex("wallet_tx_store_dedupe_uidx")
      .on(table.storeId, table.dedupeKey)
      .where(sql`${table.dedupeKey} IS NOT NULL`),
    foreignKey({
      name: "wallet_tx_wallet_store_fk",
      columns: [table.storeId, table.customerId, table.currency, table.walletId],
      foreignColumns: [
        customerWallets.storeId,
        customerWallets.customerId,
        customerWallets.currency,
        customerWallets.id,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "wallet_tx_order_store_fk",
      columns: [table.storeId, table.orderId],
      foreignColumns: [orders.storeId, orders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "wallet_tx_payment_store_fk",
      columns: [table.storeId, table.paymentTransactionId],
      foreignColumns: [paymentTransactions.storeId, paymentTransactions.id],
    }).onDelete("restrict"),
    check(
      "wallet_tx_balance_after_check",
      sql`${table.balanceAfterMinor} >= 0`
    ),
  ]
)

export const settlementLogs = pgTable(
  "settlement_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    settlementDate: date("settlement_date", { mode: "string" }).notNull(),
    currency: currencyEnum("currency").notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    grossMinor: bigint("gross_minor", { mode: "number" }).notNull().default(0),
    refundMinor: bigint("refund_minor", { mode: "number" }).notNull().default(0),
    netMinor: bigint("net_minor", { mode: "number" }).notNull().default(0),
    txCount: integer("tx_count").notNull().default(0),
    generatedAt: timestamp("generated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("settlement_logs_store_date_cur_method_uidx").on(
      table.storeId,
      table.settlementDate,
      table.currency,
      table.paymentMethod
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
      .references(() => stores.id, { onDelete: "restrict" }),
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

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    storeId: uuid("store_id").references(() => stores.id, {
      onDelete: "restrict",
    }),
    type: text("type").notNull(),
    severity: notificationSeverityEnum("severity").notNull().default("info"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    href: text("href"),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("notifications_seq_uidx").on(table.seq),
    index("notifications_user_seq_idx").on(table.userId, table.seq.desc()),
    index("notifications_user_unread_idx")
      .on(table.userId, table.seq.desc())
      .where(sql`${table.readAt} IS NULL`),
    index("notifications_user_store_seq_idx")
      .on(table.userId, table.storeId, table.seq.desc())
      .where(sql`${table.storeId} IS NOT NULL`),
    uniqueIndex("notifications_user_dedupe_uidx")
      .on(table.userId, table.dedupeKey)
      .where(sql`${table.dedupeKey} IS NOT NULL`),
    index("notifications_retention_idx").on(table.readAt, table.createdAt),
  ]
)

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    eventType: text("event_type").notNull(),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: uuid("aggregate_id").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    status: outboxEventStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(8),
    claimGeneration: bigint("claim_generation", { mode: "number" })
      .notNull()
      .default(0),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    lockedBy: text("locked_by"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastError: text("last_error"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("outbox_events_store_dedupe_uidx").on(
      table.storeId,
      table.dedupeKey
    ),
    index("outbox_events_pending_idx")
      .on(table.processedAt, table.createdAt)
      .where(sql`${table.processedAt} IS NULL`),
    index("outbox_events_claim_idx")
      .on(table.status, table.nextAttemptAt, table.leaseUntil, table.createdAt)
      .where(sql`${table.status} IN ('pending', 'processing')`),
  ]
)

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scopeKey: text("scope_key").notNull(),
    storeId: uuid("store_id").references(() => stores.id, {
      onDelete: "restrict",
    }),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    status: idempotencyStatusEnum("status").notNull().default("in_progress"),
    statusCode: integer("status_code"),
    contentType: text("content_type"),
    responseBody: text("response_body"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("idempotency_keys_scope_key_uidx").on(
      table.scopeKey,
      table.idempotencyKey
    ),
    index("idempotency_keys_expires_idx").on(table.expiresAt),
  ]
)

export type User = typeof users.$inferSelect
export type OAuthAccount = typeof oauthAccounts.$inferSelect
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect
export type Organization = typeof organizations.$inferSelect
export type OrganizationMember = typeof organizationMembers.$inferSelect
export type Store = typeof stores.$inferSelect
export type StoreMember = typeof storeMembers.$inferSelect
export type StoreEntitlement = typeof storeEntitlements.$inferSelect
export type StorePaymentConfig = typeof storePaymentConfigs.$inferSelect
export type StoreQrAccount = typeof storeQrAccounts.$inferSelect
export type OrderPaymentProof = typeof orderPaymentProofs.$inferSelect
export type PlatformQrAccount = typeof platformQrAccounts.$inferSelect
export type SubscriptionPlan = typeof subscriptionPlans.$inferSelect
export type StoreSubscription = typeof storeSubscriptions.$inferSelect
export type SubscriptionInvoice = typeof subscriptionInvoices.$inferSelect
export type SubscriptionPaymentSubmission =
  typeof subscriptionPaymentSubmissions.$inferSelect
export type SubscriptionAlertDelivery =
  typeof subscriptionAlertDeliveries.$inferSelect
export type NewSubscriptionAlertDelivery =
  typeof subscriptionAlertDeliveries.$inferInsert
export type DeliveryZone = typeof deliveryZones.$inferSelect
export type DeliveryProvider = typeof deliveryProviders.$inferSelect
export type DeliveryRate = typeof deliveryRates.$inferSelect
export type StoreDeliverySettings = typeof storeDeliverySettings.$inferSelect
export type SettlementLog = typeof settlementLogs.$inferSelect
export type Category = typeof categories.$inferSelect
export type Product = typeof products.$inferSelect
export type ProductVariant = typeof productVariants.$inferSelect
export type Customer = typeof customers.$inferSelect
export type ChannelConnection = typeof channelConnections.$inferSelect
export type ChannelCredential = typeof channelCredentials.$inferSelect
export type ChannelContact = typeof channelContacts.$inferSelect
export type InboundEvent = typeof inboundEvents.$inferSelect
export type MessageOutbox = typeof messageOutbox.$inferSelect
export type CustomerWallet = typeof customerWallets.$inferSelect
export type WalletTransaction = typeof walletTransactions.$inferSelect
export type Order = typeof orders.$inferSelect
export type OrderStatusEvent = typeof orderStatusEvents.$inferSelect
export type OrderItem = typeof orderItems.$inferSelect
export type StockReservation = typeof stockReservations.$inferSelect
export type PaymentTransaction = typeof paymentTransactions.$inferSelect
export type DigitalStockItem = typeof digitalStockItems.$inferSelect
export type PlatformAuditLog = typeof platformAuditLogs.$inferSelect
export type AdminImpersonationSession =
  typeof adminImpersonationSessions.$inferSelect
export type KycSubmission = typeof kycSubmissions.$inferSelect
export type Notification = typeof notifications.$inferSelect
export type Conversation = typeof conversations.$inferSelect
export type Message = typeof messages.$inferSelect
export type MessageAttachment = typeof messageAttachments.$inferSelect
export type ConversationRead = typeof conversationReads.$inferSelect
export type QuickReply = typeof quickReplies.$inferSelect
export type OrderDraft = typeof orderDrafts.$inferSelect
export type PaymentRequest = typeof paymentRequests.$inferSelect
export type OutboxEvent = typeof outboxEvents.$inferSelect
export const storeWebhooks = pgTable(
  "store_webhooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    eventsJson: jsonb("events_json").$type<string[]>().notNull().default([]),
    signingSecretEncrypted: text("signing_secret_encrypted").notNull(),
    secretHint: text("secret_hint").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    lastDeliveredAt: timestamp("last_delivered_at", { withTimezone: true }),
    lastStatusCode: integer("last_status_code"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("store_webhooks_store_enabled_idx").on(table.storeId, table.enabled),
  ]
)

export const storeWebhookDeliveries = pgTable(
  "store_webhook_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    webhookId: uuid("webhook_id")
      .notNull()
      .references(() => storeWebhooks.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    responseStatus: integer("response_status"),
    errorMessage: text("error_message"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("store_webhook_deliveries_webhook_created_idx").on(
      table.webhookId,
      table.createdAt.desc()
    ),
  ]
)

export const storeSyncActions = pgTable(
  "store_sync_actions",
  {
    seq: bigserial("seq", { mode: "number" }).primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    op: text("op").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("store_sync_actions_store_seq_idx").on(
      table.storeId,
      table.seq.asc()
    ),
    index("store_sync_actions_occurred_at_idx").on(table.occurredAt.asc()),
  ]
)

export type StoreMediaAsset = typeof storeMediaAssets.$inferSelect
export type StoreSyncAction = typeof storeSyncActions.$inferSelect
export type StoreWebhook = typeof storeWebhooks.$inferSelect
export type StoreWebhookDelivery = typeof storeWebhookDeliveries.$inferSelect
export type IdempotencyKey = typeof idempotencyKeys.$inferSelect
export type PlannedPostVisit = typeof plannedPostVisits.$inferSelect
export type LiveSession = typeof liveSessions.$inferSelect
export type LiveCommentCapture = typeof liveCommentCaptures.$inferSelect
