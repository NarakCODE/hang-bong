import {
  defaultAiAutoReplyConfig,
  defaultPaymentConfig,
  tierForMode,
  type PaymentConfig,
  type PaymentMode as ApiPaymentMode,
} from "@hangbong/contracts"

import type {
  AdminStoreApiRecord,
  AuditLogRecord as ApiAuditLogRecord,
  CategoryRecord as ApiCategoryRecord,
  KycSubmissionApiRecord,
  MemberRecord as ApiMemberRecord,
  OrderRecord as ApiOrderRecord,
  OrderStatus as ApiOrderStatus,
  ProductRecord as ApiProductRecord,
  StockAdjustmentLogApiRecord,
  StoreRecord as ApiStoreRecord,
} from "@/lib/api/schemas"
import type {
  AdminStoreRecord,
  KycSubmissionRecord,
  PlatformAuditLogRecord,
  PlatformRole,
} from "@/lib/admin-types"
import {
  getStoreLogoUrl,
  type CategoryRecord,
  type OrderRecord,
  type OrderStatus,
  type PaymentMode,
  type ProductRecord,
  type StaffMember,
  type StockAdjustmentReason,
  type StockHistoryEntry,
  type StoreWorkspace,
  hasPaymentQr,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

const PLAN_LABEL = {
  free: "Free",
  starter: "Starter",
  growth: "Growth",
  pro: "Pro",
} as const

function formatShortTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function normalizeHandle(handle?: string | null): string {
  if (!handle) return ""
  const trimmed = handle.trim()
  if (!trimmed) return ""
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`
}

function apiToUiPaymentMode(mode: ApiPaymentMode): PaymentMode {
  if (mode === "dynamic_qr_api") return "dynamic_khqr_pro"
  return mode
}

function uiToApiPaymentMode(mode: PaymentMode): ApiPaymentMode {
  if (mode === "dynamic_khqr_pro") return "dynamic_qr_api"
  return mode
}

export function buildPaymentConfigPatch(
  current: PaymentConfig | undefined,
  patch: {
    merchantName?: string
    currency?: "USD" | "KHR"
    paymentMode?: PaymentMode
    bakongAccountId?: string
    accountInformation?: string
    acquiringBank?: string
    staticQrImageUrl?: string
  }
): PaymentConfig {
  const base =
    current ??
    defaultPaymentConfig({
      merchantName: patch.merchantName ?? "HangBong Store",
      currency: patch.currency ?? "USD",
    })
  const mode = patch.paymentMode
    ? uiToApiPaymentMode(patch.paymentMode)
    : base.mode
  const merchantName = (patch.merchantName ?? base.merchantName)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 25)
  const nextAccountInfo =
    patch.accountInformation !== undefined
      ? patch.accountInformation.trim().slice(0, 32)
      : (base.accountInformation ?? "")
  const nextAcquiringBank =
    patch.acquiringBank !== undefined
      ? patch.acquiringBank.trim().slice(0, 32)
      : (base.acquiringBank ?? "")
  const nextStaticQrUrl =
    patch.staticQrImageUrl !== undefined
      ? patch.staticQrImageUrl.trim().slice(0, 2000)
      : (base.staticQrImageUrl ?? "")
  return {
    ...base,
    mode,
    tier: tierForMode(mode),
    bakongAccountId:
      patch.bakongAccountId !== undefined
        ? patch.bakongAccountId.trim().slice(0, 32)
        : base.bakongAccountId,
    accountInformation: nextAccountInfo || undefined,
    acquiringBank: nextAcquiringBank || undefined,
    staticQrImageUrl: nextStaticQrUrl || undefined,
    merchantName: merchantName.length > 0 ? merchantName : "HangBong Store",
    currency: patch.currency ?? base.currency,
  }
}

export function mapStoreRecordToWorkspace(
  store: ApiStoreRecord,
  dismissed = false
): StoreWorkspace {
  return {
    id: store.id,
    name: store.name,
    slug: store.slug,
    location: store.location ?? "",
    locationDetail: store.locationDetail ?? null,
    logoUrl: toSafeMediaUrl(store.logoUrl) || getStoreLogoUrl(store.slug),
    currency: store.currency,
    businessType: store.businessType,
    onboardingMeta: store.onboardingMeta,
    plan: PLAN_LABEL[store.entitlement.plan],
    maxProducts: store.entitlement.maxProducts,
    walletEnabled: store.entitlement.walletEnabled,
    botUsername: normalizeHandle(store.botUsername),
    botConnected: store.botConnected,
    webhookHealthy: store.webhookConfigured,
    supportHandle: store.supportHandle ?? "",
    telegramChannelId: store.telegramChannelId ?? "",
    paymentMode: apiToUiPaymentMode(store.paymentConfig.mode),
    bakongAccountId: store.paymentConfig.bakongAccountId,
    accountInformation: store.paymentConfig.accountInformation ?? "",
    acquiringBank: store.paymentConfig.acquiringBank ?? "",
    staticQrImageUrl: store.paymentConfig.staticQrImageUrl ?? "",
    kycStatus:
      store.entitlement.khqrTier === "tier2"
        ? "verified"
        : store.paymentConfig.bakongAccountId.trim()
          ? "pending"
          : "unsubmitted",
    onboarding: {
      basicsDone: true,
      botDone: store.botConnected,
      khqrDone: hasPaymentQr({
        paymentMode: store.paymentConfig.mode,
        staticQrImageUrl: store.paymentConfig.staticQrImageUrl,
        bakongAccountId: store.paymentConfig.bakongAccountId,
      }),
      dismissed: dismissed || Boolean(store.onboardingMeta?.dismissedAt),
    },
    uiConfig: store.uiConfig,
    aiAutoReplyConfig: store.aiAutoReplyConfig ?? defaultAiAutoReplyConfig(),
  }
}

function mapOrderStatus(status: ApiOrderStatus): OrderStatus {
  if (status === "cancelled") return "expired"
  return status
}

export function mapApiOrderToUi(order: ApiOrderRecord): OrderRecord {
  const status = mapOrderStatus(order.status)
  const hasSlip = Boolean(
    order.slipImageUrl ||
      (order.paymentMethod === "khqr_direct" &&
        (order.rejectionReason ||
          order.paidAt ||
          status === "awaiting_verification"))
  )
  const telegramFullName = [
    order.customer?.firstName?.trim(),
    order.customer?.lastName?.trim(),
  ]
    .filter(Boolean)
    .join(" ")
  const telegramHandle = normalizeHandle(order.customer?.telegramUsername)
  const phone = order.checkoutPhone || order.customer?.phone || ""
  const customerName =
    telegramFullName ||
    telegramHandle ||
    phone ||
    (order.customer?.telegramUserId
      ? `Telegram #${order.customer.telegramUserId}`
      : "Telegram shopper")
  const senderLabel =
    telegramHandle ||
    telegramFullName ||
    phone ||
    (order.customer?.telegramUserId
      ? `Telegram #${order.customer.telegramUserId}`
      : "Telegram customer")
  const latestProof = order.latestProof ?? null
  const rawSlipUrl = latestProof?.slipImageUrl ?? order.slipImageUrl
  const proxiedSlipUrl =
    rawSlipUrl && rawSlipUrl.startsWith("/api/v1/stores/")
      ? rawSlipUrl.replace(/^\/api\/v1\/stores\//, "/api/stores/")
      : toSafeMediaUrl(rawSlipUrl)
  const hasRealProof = Boolean(latestProof || proxiedSlipUrl || order.paymentReference)
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    createdAt: formatShortTimestamp(order.createdAt),
    status,
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    origin: order.origin,
    currency: order.currency,
    customerName,
    telegramHandle,
    telegramUserId: order.customer?.telegramUserId ?? undefined,
    customerAvatarUrl: toSafeMediaUrl(order.customer?.avatarUrl),
    customerLanguage: order.customer?.languageCode ?? undefined,
    phone,
    address: order.checkoutAddress ?? "",
    deliveryLocation: order.deliveryLocation ?? null,
    note: order.checkoutNote ?? undefined,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      variantId: item.variantId,
      sku: item.sku ?? null,
      name: item.name,
      variantTitle: item.variantTitle,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor,
      itemNote: item.itemNote ?? null,
    })),
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    deliveryFeeMinor: order.deliveryFeeMinor,
    totalMinor: order.totalMinor,
    paidMinor: order.paidMinor,
    refundedMinor: order.refundedMinor,
    exchangeRateKhr: order.exchangeRateKhr,
    codStatus: order.codStatus ?? null,
    deliveryZoneId: order.deliveryZoneId ?? null,
    deliveryZoneName: order.deliveryZoneName ?? null,
    fulfillmentMode: order.fulfillmentMode,
    deliveryProviderId: order.deliveryProviderId ?? null,
    deliveryProviderCode: order.deliveryProviderCode ?? null,
    deliveryProviderName: order.deliveryProviderName ?? null,
    deliveryProviderNameKm: order.deliveryProviderNameKm ?? null,
    deliveryRateId: order.deliveryRateId ?? null,
    deliveryRateName: order.deliveryRateName ?? null,
    deliveryRateNameKm: order.deliveryRateNameKm ?? null,
    deliveryFeeCollectionMode: order.deliveryFeeCollectionMode,
    deliveryFeeSource: order.deliveryFeeSource,
    courierPayableFeeMinor: order.courierPayableFeeMinor ?? 0,
    trackingNumber: order.trackingNumber ?? null,
    trackingUrl: order.trackingUrl ?? null,
    trackingToken: order.trackingToken ?? null,
    sourcePost: order.sourcePost ?? null,
    paymentMethod:
      order.paymentMethod === "wallet"
        ? "wallet"
        : order.paymentMethod === "aba_payway"
          ? "aba_payway"
          : order.paymentMethod === "cod"
            ? "cod"
            : order.khqrTier === "tier2"
              ? "khqr_dynamic"
              : "khqr_slip",
    paidAt: order.paidAt ? formatShortTimestamp(order.paidAt) : undefined,
    printCount: order.printCount ?? 0,
    printedAt: order.printedAt ?? null,
    parcelLabelPrintCount: order.parcelLabelPrintCount ?? 0,
    parcelLabelPrintedAt: order.parcelLabelPrintedAt ?? null,
    receiptPrintCount: order.receiptPrintCount ?? 0,
    receiptPrintedAt: order.receiptPrintedAt ?? null,
    khqrString: order.khqrString ?? null,
    khqrImageUrl: toSafeMediaUrl(order.khqrImageUrl),
    slipImageUrl: proxiedSlipUrl,
    qrAccountId: order.qrAccountId ?? null,
    qrBankName: order.qrBankName ?? null,
    qrAccountName: order.qrAccountName ?? null,
    qrCurrency: order.qrCurrency ?? null,
    qrInstructions: order.qrInstructions ?? null,
    paymentReference: order.paymentReference ?? latestProof?.transactionRef ?? null,
    latestProof,
    slip:
      order.paymentMethod === "wallet" ||
      order.paymentMethod === "cod" ||
      order.paymentMethod === "aba_payway"
        ? undefined
        : hasSlip || hasRealProof
          ? {
              bankName:
                latestProof?.senderBankName ||
                order.qrBankName ||
                "Manual bank QR",
              reference:
                latestProof?.transactionRef ||
                order.paymentReference ||
                order.orderNumber,
              transferredAt: formatShortTimestamp(
                latestProof?.transferredAt ??
                  latestProof?.createdAt ??
                  order.paidAt ??
                  order.createdAt
              ),
              transferredMinor:
                latestProof?.claimedAmountMinor ?? order.totalMinor,
              senderAccount: senderLabel,
              verifiedAt:
                latestProof?.reviewedAt || order.paidAt
                  ? formatShortTimestamp(
                      (latestProof?.reviewedAt ?? order.paidAt) as string
                    )
                  : undefined,
              rejectionReason:
                latestProof?.reviewNote ?? order.rejectionReason ?? undefined,
              proofId: latestProof?.id,
              duplicateSlipCount: latestProof?.duplicateSlipCount ?? 0,
              status: latestProof?.status,
            }
          : undefined,
  }
}

export function mapApiProductToUi(product: ApiProductRecord): ProductRecord {
  return {
    id: product.id,
    name: product.name,
    nameKm: product.nameKm,
    categoryId: product.categoryId ?? "",
    description: product.description,
    active: product.active,
    imageLabel: product.imageLabel || product.name.slice(0, 2).toUpperCase(),
    imageUrl: product.imageUrl,
    galleryUrls: product.galleryUrls ?? [],
    telegramChannelMessageId: product.telegramChannelMessageId ?? null,
    telegramChannelPostedAt: product.telegramChannelPostedAt ?? null,
    variants: product.variants.map((variant) => ({
      id: variant.id,
      title: variant.title,
      sku: variant.sku,
      priceMinor: variant.priceMinor,
      onHand: variant.stockQty,
      reserved: variant.reservedQty,
      lowStockThreshold: variant.lowStockThreshold,
      barcode: variant.barcode ?? null,
      liveCode: variant.liveCode ?? null,
    })),
  }
}

export function mapApiCategoryToUi(
  category: ApiCategoryRecord
): CategoryRecord {
  return {
    id: category.id,
    parentId: category.parentId ?? null,
    name: category.name,
    nameKm: category.nameKm,
    active: category.active,
    order: category.sortOrder,
  }
}

export function mapApiMemberToStaff(member: ApiMemberRecord): StaffMember {
  return {
    id: member.id,
    name: member.displayName,
    email: member.email,
    avatarUrl: toSafeMediaUrl(member.avatarUrl),
    role: member.role,
    telegramHandle: member.telegramUsername
      ? normalizeHandle(member.telegramUsername)
      : undefined,
    telegramLinked: member.telegramLinked,
    receiveOrderAlerts: member.receiveOrderAlerts,
  }
}

export function mapStockReasonToApi(
  reason: StockAdjustmentReason
): "restock" | "damaged" | "recount" | "return" | "order_deduction" {
  switch (reason) {
    case "Restock":
      return "restock"
    case "Damaged":
      return "damaged"
    case "Recount":
      return "recount"
    case "Return":
      return "return"
    case "Order deduction":
      return "order_deduction"
  }
}

function mapApiStockReasonToUi(reason: string): StockAdjustmentReason {
  switch (reason) {
    case "restock":
      return "Restock"
    case "damaged":
      return "Damaged"
    case "recount":
      return "Recount"
    case "return":
      return "Return"
    case "order_deduction":
      return "Order deduction"
    default:
      return "Recount"
  }
}

export function mapStockAdjustmentLogToUi(
  entry: StockAdjustmentLogApiRecord
): StockHistoryEntry {
  return {
    id: entry.id,
    productId: entry.productId,
    variantId: entry.variantId,
    productName: entry.productName,
    variantTitle: entry.variantTitle,
    delta: entry.delta,
    resultingAvailable: entry.resultingAvailable,
    reason: mapApiStockReasonToUi(entry.reason),
    note: entry.note ?? undefined,
    actor: entry.actorName,
    createdAt: formatShortTimestamp(entry.createdAt),
  }
}

export function mapStoreRecordToAdmin(
  store: AdminStoreApiRecord
): AdminStoreRecord {
  return {
    id: store.id,
    name: store.name,
    slug: store.slug,
    logoUrl: toSafeMediaUrl(store.logoUrl),
    coverImageUrl: toSafeMediaUrl(store.uiConfig?.coverImageUrl),
    location: store.location ?? "",
    ownerName: store.ownerName || store.paymentConfig.merchantName || store.name,
    ownerEmail:
      store.ownerEmail ||
      (store.supportHandle ? normalizeHandle(store.supportHandle) : store.slug),
    botUsername: normalizeHandle(store.botUsername) || "Not connected",
    botConnected: store.botConnected,
    webhookHealthy: store.webhookConfigured,
    status: store.status,
    suspendedReason: store.suspendedReason ?? undefined,
    suspendedAt: store.suspendedAt
      ? formatShortTimestamp(store.suspendedAt)
      : undefined,
    plan: store.entitlement.plan,
    maxProducts: store.entitlement.maxProducts,
    productCount: store.productCount ?? 0,
    staffCount: store.staffCount ?? 1,
    khqrTier: store.entitlement.khqrTier,
    walletEnabled: store.entitlement.walletEnabled,
    maskedBakongId: store.paymentConfig.bakongAccountId || "Not configured",
    kycStatus:
      store.entitlement.khqrTier === "tier2"
        ? "verified"
        : store.paymentConfig.bakongAccountId.trim()
          ? "pending"
          : "unsubmitted",
    gmv24hMinorUsd: store.gmv24hMinorUsd ?? 0,
    orders24h: store.orders24h ?? 0,
    subscription: store.subscription ?? null,
    createdAt: formatShortTimestamp(store.createdAt),
    recentWebhooks: [],
  }
}

export function mapApiKycToAdmin(
  item: KycSubmissionApiRecord
): KycSubmissionRecord {
  return {
    id: item.id,
    storeId: item.storeId,
    storeName: item.storeName,
    slug: item.slug,
    ownerName: item.ownerName,
    ownerEmail: item.ownerEmail,
    businessType: item.businessType,
    registrationNo: item.registrationNo,
    bakongAccountId: item.bakongAccountId,
    bankName: item.bankName,
    submittedAt: formatShortTimestamp(item.submittedAt),
    status: item.status,
    reviewedBy: item.reviewedBy ?? undefined,
    reviewNote: item.reviewNote ?? undefined,
    documents: item.documents,
  }
}

const KNOWN_AUDIT_ACTIONS = new Set<string>([
  "store.suspend",
  "store.reactivate",
  "store.entitlement",
  "store.plan_activated",
  "store.impersonate",
  "store.impersonate_revoked",
  "store.webhook_resync",
  "store.logo_sync",
  "store.cover_updated",
  "store.cover_removed",
  "kyc.approved",
  "kyc.rejected",
  "platform_qr.create",
  "platform_qr.update",
  "platform_qr.archive",
  "subscription_plan.update",
  "subscription.payment_approved",
  "subscription.payment_rejected",
  "subscription.reminder_sent",
  "user.approval_approved",
  "user.approval_rejected",
  "user.approval_pending",
  "user.approval_email_super_admin",
  "user.plan_assigned",
  "user.sessions_revoked",
  "outbox.dead_letter.requeue",
  "country_access.policy_updated",
  "country_access.policy_reset",
  "country_access.verification_token_issued",
])

export function mapApiAuditLogToAdmin(
  log: ApiAuditLogRecord,
  storeNames: Map<string, string>,
  fallbackRole: PlatformRole
): PlatformAuditLogRecord {
  const normalizedAction = log.action.trim()
  const action: PlatformAuditLogRecord["action"] = KNOWN_AUDIT_ACTIONS.has(
    normalizedAction
  )
    ? (normalizedAction as PlatformAuditLogRecord["action"])
    : normalizedAction || "unknown"
  const storeId = log.storeId ?? log.targetId
  const fallbackTargetLabel =
    log.targetType === "country_access_policy"
      ? "Country access policy"
      : log.targetType === "outbox_event"
        ? "Outbox queue"
        : storeId
  return {
    id: log.id,
    action,
    actorEmail: log.actorUserId,
    actorRole: fallbackRole,
    storeId,
    storeName: storeNames.get(storeId) ?? fallbackTargetLabel,
    requestId: log.requestId ?? log.id.slice(0, 8),
    createdAt: formatShortTimestamp(log.createdAt),
    metadata: log.metadata,
  }
}
