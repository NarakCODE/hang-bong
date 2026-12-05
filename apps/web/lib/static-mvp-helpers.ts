import {
  DEFAULT_USD_TO_KHR_RATE,
  type Currency,
  type StorePermission,
} from "@hangbong/contracts"

export type PromotionType = "percent" | "fixed" | "bundle" | "flash_sale"

export interface PromotionRule {
  id: string
  code: string | null
  name: string
  type: PromotionType
  discountValue: number
  minSpendMinor: number
  maxDiscountMinor: number | null
  usageLimit: number | null
  usageCount: number
  perCustomerLimit: number | null
  bundleMinQty?: number
  targetCategoryIds: string[]
  targetProductIds: string[]
  startsAt: string
  endsAt: string | null
  active: boolean
  createdAt: string
}

export interface ModifierOption {
  id: string
  name: string
  nameKm: string
  priceDeltaMinor: number
  active: boolean
}

export interface ModifierGroup {
  id: string
  name: string
  nameKm: string
  required: boolean
  minSelect: number
  maxSelect: number
  options: ModifierOption[]
}

export interface PriceTier {
  id: string
  minQty: number
  unitPriceMinor: number
}

export interface ProductCatalogExtras {
  productId: string
  isPreorder: boolean
  preorderEta: string
  publishAt: string | null
  modifierGroups: ModifierGroup[]
  costByVariantId: Record<string, number>
  priceTiersByVariantId: Record<string, PriceTier[]>
}

export type StockMovementType =
  | "sale"
  | "restock"
  | "adjustment"
  | "transfer_out"
  | "transfer_in"
  | "pos_sale"
  | "edit_delta"
  | "refund_restock"

export interface StockMovementRecord {
  id: string
  storeId: string
  productId: string
  variantId: string
  productName: string
  variantTitle: string
  sku: string
  movementType: StockMovementType
  qtyDelta: number
  resultingStockQty: number
  unitCostMinor: number
  refLabel: string
  note: string
  actorName: string
  createdAt: string
}

export interface OrderRevisionRecord {
  id: string
  orderId: string
  revisionNo: number
  actorName: string
  reason: string
  previousTotalMinor: number
  nextTotalMinor: number
  totalDeltaMinor: number
  summary: string
  createdAt: string
}

export interface OrderEditOverride {
  orderId: string
  items: Array<{
    id: string
    productId: string | null
    variantId: string | null
    name: string
    variantTitle: string
    quantity: number
    unitPriceMinor: number
    unitCostMinor: number
    modifierSummary?: string
  }>
  discountMinor: number
  deliveryFeeMinor: number
  subtotalMinor: number
  totalMinor: number
  revisions: OrderRevisionRecord[]
}

export interface PosOrderRecord {
  id: string
  orderNumber: string
  storeId: string
  source: "pos"
  createdAt: string
  status: "paid" | "pending_payment"
  customerId: string | null
  customerName: string
  paymentMethod: "cash" | "aba_payway"
  subtotalMinor: number
  discountMinor: number
  deliveryFeeMinor: number
  totalMinor: number
  tenderedMinor: number
  changeMinor: number
  promoCode: string | null
  cashierName: string
  items: Array<{
    id: string
    productId: string
    variantId: string
    name: string
    variantTitle: string
    sku: string
    quantity: number
    unitPriceMinor: number
    unitCostMinor: number
    modifierSummary?: string
  }>
}

export interface CustomerSavedAddress {
  id: string
  label: string
  address: string
  deliveryNote: string
  lat: number | null
  lng: number | null
}

export interface LoyaltyLedgerEntry {
  id: string
  pointsDelta: number
  balanceAfter: number
  reason: string
  actorName: string
  createdAt: string
}

export interface WalletCreditEntry {
  id: string
  amountMinorDelta: number
  balanceAfterMinor: number
  reason: string
  actorName: string
  createdAt: string
}

export interface CrmCustomerRecord {
  id: string
  telegramUserId: number
  telegramUsername: string
  firstName: string
  lastName: string
  phone: string
  languageCode: "en" | "km"
  tags: string[]
  isVip: boolean
  isBlacklisted: boolean
  blacklistReason: string
  savedAddresses: CustomerSavedAddress[]
  loyaltyPoints: number
  walletBalanceMinor: number
  lifetimeSpendMinor: number
  orderCount: number
  lastOrderAt: string | null
  purchasedCategories: string[]
  loyaltyLedger: LoyaltyLedgerEntry[]
  walletLedger: WalletCreditEntry[]
  recentOrders: Array<{
    id: string
    orderNumber: string
    status: string
    totalMinor: number
    createdAt: string
  }>
}

export interface StoreLoyaltyConfig {
  enabled: boolean
  earnPointsPerUsd: number
  redeemMinorPerPoint: number
  vipSpendThresholdMinor: number
  cashbackPercent: number
}

export interface BroadcastSegmentFilter {
  vipOnly: boolean
  tags: string[]
  minSpendMinor: number
  inactiveDays: number | null
  category: string | null
}

export type BroadcastStatus =
  | "draft"
  | "scheduled"
  | "sending"
  | "paused"
  | "completed"
  | "cancelled"

export interface BroadcastCampaignRecord {
  id: string
  name: string
  segment: BroadcastSegmentFilter
  messageEn: string
  messageKm: string
  buttonLabel: string
  buttonUrl: string
  status: BroadcastStatus
  totalRecipients: number
  sentCount: number
  failedCount: number
  blockedCount: number
  scheduledAt: string | null
  createdAt: string
}

export type FaqMatchMode = "contains" | "exact" | "starts_with"

export interface FaqRuleRecord {
  id: string
  title: string
  keywords: string[]
  matchMode: FaqMatchMode
  replyTextEn: string
  replyTextKm: string
  priority: number
  enabled: boolean
  updatedAt: string
}

export interface InternalNoteRecord {
  id: string
  entityType: "order" | "conversation"
  entityId: string
  authorName: string
  body: string
  createdAt: string
}

export interface CustomStoreRoleRecord {
  id: string
  name: string
  slug: string
  description: string
  permissions: StorePermission[]
  isSystem: boolean
  updatedAt: string
}

export interface CashierShiftRecord {
  id: string
  storeId: string
  cashierName: string
  status: "open" | "closed"
  openedAt: string
  closedAt: string | null
  openingCashMinor: number
  cashSalesMinor: number
  paywayTotalMinor: number
  codCollectedMinor: number
  refundTotalMinor: number
  expectedCashMinor: number
  countedCashMinor: number | null
  cashVarianceMinor: number | null
  note: string
}

export type ActivityCategory =
  | "orders"
  | "inventory"
  | "team"
  | "shifts"
  | "stores"
  | "promotions"
  | "customers"
  | "billing"

export interface StoreActivityLogRecord {
  id: string
  category: ActivityCategory
  actorName: string
  action: string
  targetLabel: string
  detail: string
  createdAt: string
}

export interface BranchSummaryRecord {
  id: string
  name: string
  slug: string
  location: string
  currency: Currency
  status: "active" | "archived" | "draft"
  openOrdersCount: number
  pendingPaywayCount: number
  unpaidCodCount: number
  customerWalletLiabilityMinor: number
  inTransitTransfersCount: number
  productCount: number
  staffCount: number
  monthlyRevenueMinor: number
  monthlyCogsMinor: number
  createdAt: string
}

export type TransferStatus = "draft" | "in_transit" | "received" | "cancelled"

export interface InventoryTransferItem {
  sku: string
  productName: string
  variantTitle: string
  qty: number
  unitCostMinor: number
}

export interface InventoryTransferRecord {
  id: string
  transferNumber: string
  fromStoreId: string
  fromStoreName: string
  toStoreId: string
  toStoreName: string
  status: TransferStatus
  items: InventoryTransferItem[]
  note: string
  createdBy: string
  receivedBy: string | null
  shippedAt: string | null
  receivedAt: string | null
  createdAt: string
}

export type SubscriptionPlanId = "starter" | "pro" | "multi_branch"
export type BillingCycle = "monthly" | "yearly"

export interface PlanQuotaDefinition {
  id: SubscriptionPlanId
  name: string
  tagline: string
  monthlyPriceMinor: number
  yearlyPriceMinor: number
  maxStores: number
  maxStaffPerStore: number
  maxProductsPerStore: number
  maxBroadcastsPerMonth: number
  inboxRetentionDays: number
  features: string[]
}

export interface SubscriptionInvoiceRecord {
  id: string
  invoiceNumber: string
  plan: SubscriptionPlanId
  billingCycle: BillingCycle
  amountMinor: number
  status: "paid" | "pending"
  paymentMethod: string
  tranId: string
  issuedAt: string
}

export interface SubscriptionState {
  plan: SubscriptionPlanId
  billingCycle: BillingCycle
  status: "active" | "trialing" | "past_due"
  currentPeriodStart: string
  currentPeriodEnd: string
  broadcastsUsedThisMonth: number
  invoices: SubscriptionInvoiceRecord[]
}

export const PLAN_CATALOG: readonly PlanQuotaDefinition[] = [
  {
    id: "starter",
    name: "Starter",
    tagline: "Single Telegram store with ABA PayWay & shared inbox",
    monthlyPriceMinor: 1500,
    yearlyPriceMinor: 14400,
    maxStores: 1,
    maxStaffPerStore: 3,
    maxProductsPerStore: 100,
    maxBroadcastsPerMonth: 2,
    inboxRetentionDays: 30,
    features: [
      "1 store & Telegram bot",
      "Up to 100 products & 3 staff seats",
      "ABA PayWay KHQR, deeplink & cards",
      "Counter POS & thermal receipts",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Growing merchant with promotions, CRM & profit analytics",
    monthlyPriceMinor: 3900,
    yearlyPriceMinor: 37400,
    maxStores: 3,
    maxStaffPerStore: 12,
    maxProductsPerStore: 1000,
    maxBroadcastsPerMonth: 20,
    inboxRetentionDays: 90,
    features: [
      "Up to 3 stores & 12 staff per store",
      "Promotions, bundles, modifiers & wholesale tiers",
      "Customer CRM, loyalty points & segmented broadcasts",
      "COGS ledger, profit margins & custom roles",
    ],
  },
  {
    id: "multi_branch",
    name: "Multi-branch",
    tagline: "Multi-location retail with inter-branch transfers & rollups",
    monthlyPriceMinor: 8900,
    yearlyPriceMinor: 85400,
    maxStores: 15,
    maxStaffPerStore: 50,
    maxProductsPerStore: 10000,
    maxBroadcastsPerMonth: 100,
    inboxRetentionDays: 365,
    features: [
      "Up to 15 branches & 50 staff per branch",
      "Inter-branch inventory transfers & stock routing",
      "Consolidated multi-branch P&L analytics",
      "Priority broadcast throughput & 1-year audit trail",
    ],
  },
] as const

export interface PricingLineInput {
  variantId: string
  productId: string
  quantity: number
  baseUnitPriceMinor: number
  priceTiers?: readonly PriceTier[]
  selectedModifierDeltaMinor?: number
}

export interface PricingLineResult {
  variantId: string
  quantity: number
  tierUnitPriceMinor: number
  modifierDeltaMinor: number
  effectiveUnitPriceMinor: number
  lineTotalMinor: number
  appliedTierMinQty: number | null
}

export function resolveTieredUnitPrice(
  baseUnitPriceMinor: number,
  quantity: number,
  tiers: readonly PriceTier[] | undefined
): { unitPriceMinor: number; appliedTierMinQty: number | null } {
  if (!tiers || tiers.length === 0 || quantity <= 0) {
    return { unitPriceMinor: baseUnitPriceMinor, appliedTierMinQty: null }
  }
  const eligible = tiers
    .filter((tier) => quantity >= tier.minQty && tier.unitPriceMinor >= 0)
    .sort((a, b) => b.minQty - a.minQty)
  const best = eligible[0]
  if (!best) {
    return { unitPriceMinor: baseUnitPriceMinor, appliedTierMinQty: null }
  }
  return {
    unitPriceMinor: best.unitPriceMinor,
    appliedTierMinQty: best.minQty,
  }
}

export function calculateLinePricing(input: PricingLineInput): PricingLineResult {
  const qty = Math.max(0, Math.floor(input.quantity))
  const tier = resolveTieredUnitPrice(
    input.baseUnitPriceMinor,
    qty,
    input.priceTiers
  )
  const modifierDeltaMinor = Math.max(0, input.selectedModifierDeltaMinor ?? 0)
  const effectiveUnitPriceMinor = tier.unitPriceMinor + modifierDeltaMinor
  return {
    variantId: input.variantId,
    quantity: qty,
    tierUnitPriceMinor: tier.unitPriceMinor,
    modifierDeltaMinor,
    effectiveUnitPriceMinor,
    lineTotalMinor: effectiveUnitPriceMinor * qty,
    appliedTierMinQty: tier.appliedTierMinQty,
  }
}

export function evaluatePromotionDiscount(input: {
  subtotalMinor: number
  totalQty: number
  promo: PromotionRule
  nowMs?: number
}): { eligible: boolean; discountMinor: number; reason?: string } {
  const nowMs = input.nowMs ?? Date.now()
  if (!input.promo.active) {
    return { eligible: false, discountMinor: 0, reason: "Promotion is inactive" }
  }
  if (Date.parse(input.promo.startsAt) > nowMs) {
    return {
      eligible: false,
      discountMinor: 0,
      reason: "Promotion has not started yet",
    }
  }
  if (input.promo.endsAt && Date.parse(input.promo.endsAt) < nowMs) {
    return { eligible: false, discountMinor: 0, reason: "Promotion has expired" }
  }
  if (
    input.promo.usageLimit !== null &&
    input.promo.usageCount >= input.promo.usageLimit
  ) {
    return {
      eligible: false,
      discountMinor: 0,
      reason: "Promotion usage limit reached",
    }
  }
  if (input.subtotalMinor < input.promo.minSpendMinor) {
    return {
      eligible: false,
      discountMinor: 0,
      reason: "Minimum spend not reached",
    }
  }
  if (
    input.promo.type === "bundle" &&
    input.promo.bundleMinQty &&
    input.totalQty < input.promo.bundleMinQty
  ) {
    return {
      eligible: false,
      discountMinor: 0,
      reason: `Requires at least ${input.promo.bundleMinQty} items`,
    }
  }

  let rawDiscount: number
  if (input.promo.type === "percent" || input.promo.type === "flash_sale") {
    rawDiscount = Math.round(
      (input.subtotalMinor * input.promo.discountValue) / 10_000
    )
  } else {
    rawDiscount = input.promo.discountValue
  }
  if (input.promo.maxDiscountMinor !== null) {
    rawDiscount = Math.min(rawDiscount, input.promo.maxDiscountMinor)
  }
  const discountMinor = Math.max(0, Math.min(input.subtotalMinor, rawDiscount))
  return { eligible: discountMinor > 0, discountMinor }
}

export function calculateOrderPricing(input: {
  lines: readonly PricingLineInput[]
  promotions: readonly PromotionRule[]
  promoCode?: string | null
  deliveryZone?: {
    feeMinor: number
    freeShippingThresholdMinor: number | null
  } | null
  fallbackDeliveryFeeMinor?: number
  usdToKhrRate?: number
  nowMs?: number
}) {
  const lineResults = input.lines.map(calculateLinePricing)
  const subtotalMinor = lineResults.reduce(
    (sum, item) => sum + item.lineTotalMinor,
    0
  )
  const totalQty = lineResults.reduce((sum, item) => sum + item.quantity, 0)
  const normalizedCode = input.promoCode?.trim().toUpperCase() || null

  let appliedPromotion: PromotionRule | null = null
  let discountMinor = 0
  let promoError: string | null = null

  if (normalizedCode) {
    const matched = input.promotions.find(
      (promo) => promo.code?.toUpperCase() === normalizedCode
    )
    if (!matched) {
      promoError = `Promo code "${normalizedCode}" was not found`
    } else {
      const check = evaluatePromotionDiscount({
        subtotalMinor,
        totalQty,
        promo: matched,
        nowMs: input.nowMs,
      })
      if (!check.eligible) {
        promoError = check.reason ?? "Promo code is not eligible"
      } else {
        appliedPromotion = matched
        discountMinor = check.discountMinor
      }
    }
  } else {
    const autoPromos = input.promotions.filter(
      (promo) =>
        promo.code === null &&
        (promo.type === "flash_sale" || promo.type === "bundle")
    )
    for (const promo of autoPromos) {
      const check = evaluatePromotionDiscount({
        subtotalMinor,
        totalQty,
        promo,
        nowMs: input.nowMs,
      })
      if (check.eligible && check.discountMinor > discountMinor) {
        discountMinor = check.discountMinor
        appliedPromotion = promo
      }
    }
  }

  const discountedSubtotalMinor = Math.max(0, subtotalMinor - discountMinor)
  let deliveryFeeMinor = input.fallbackDeliveryFeeMinor ?? 0
  let freeShippingRemainingMinor: number | null = null
  if (input.deliveryZone) {
    const threshold = input.deliveryZone.freeShippingThresholdMinor
    if (threshold !== null && discountedSubtotalMinor >= threshold) {
      deliveryFeeMinor = 0
      freeShippingRemainingMinor = 0
    } else {
      deliveryFeeMinor = input.deliveryZone.feeMinor
      freeShippingRemainingMinor =
        threshold !== null
          ? Math.max(0, threshold - discountedSubtotalMinor)
          : null
    }
  }

  const totalMinor = discountedSubtotalMinor + deliveryFeeMinor
  const rate = input.usdToKhrRate ?? DEFAULT_USD_TO_KHR_RATE
  const khrEquivalentMinor = Math.round((totalMinor / 100) * rate)

  return {
    lines: lineResults,
    subtotalMinor,
    discountMinor,
    appliedPromotion,
    promoError,
    deliveryFeeMinor,
    freeShippingRemainingMinor,
    totalMinor,
    exchangeRateKhr: rate,
    khrEquivalentMinor,
  }
}

export interface CsvImportRowPreview {
  rowNumber: number
  sku: string
  name: string
  nameKm: string
  variantTitle: string
  priceMinor: number
  costMinor: number
  stockQty: number
  lowStockThreshold: number
  error: string | null
}

export function parseCatalogCsvImport(
  csvText: string,
  currency: Currency
): CsvImportRowPreview[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return []
  const firstLower = lines[0]!.toLowerCase()
  const hasHeader =
    firstLower.includes("sku") &&
    (firstLower.includes("name") || firstLower.includes("price"))
  const dataLines = hasHeader ? lines.slice(1) : lines
  const seenSkus = new Set<string>()

  return dataLines.map((line, idx) => {
    const cols = line.split(",").map((part) => part.trim().replace(/^"|"$/g, ""))
    const [
      sku = "",
      name = "",
      nameKm = "",
      variantTitle = "Standard",
      priceRaw = "",
      costRaw = "0",
      stockRaw = "0",
      thresholdRaw = "5",
    ] = cols
    const rowNumber = hasHeader ? idx + 2 : idx + 1
    const parsedPrice = Number.parseFloat(priceRaw)
    const parsedCost = Number.parseFloat(costRaw || "0")
    const parsedStock = Number.parseInt(stockRaw || "0", 10)
    const parsedThreshold = Number.parseInt(thresholdRaw || "5", 10)

    let error: string | null = null
    if (!sku || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(sku)) {
      error = "Invalid SKU format"
    } else if (seenSkus.has(sku.toUpperCase())) {
      error = "Duplicate SKU in CSV"
    } else if (!name) {
      error = "Product name is required"
    } else if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      error = "Price must be a non-negative number"
    } else if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      error = "COGS must be a non-negative number"
    } else if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      error = "Stock quantity must be a non-negative integer"
    }
    seenSkus.add(sku.toUpperCase())

    const toMinor = (val: number) =>
      currency === "KHR" ? Math.round(val) : Math.round(val * 100)

    return {
      rowNumber,
      sku,
      name,
      nameKm,
      variantTitle: variantTitle || "Standard",
      priceMinor: Number.isFinite(parsedPrice) ? toMinor(parsedPrice) : 0,
      costMinor: Number.isFinite(parsedCost) ? toMinor(parsedCost) : 0,
      stockQty: Number.isInteger(parsedStock) ? parsedStock : 0,
      lowStockThreshold:
        Number.isInteger(parsedThreshold) && parsedThreshold >= 0
          ? parsedThreshold
          : 5,
      error,
    }
  })
}

export function serializeCatalogToCsv(
  rows: ReadonlyArray<{
    sku: string
    name: string
    nameKm: string
    variantTitle: string
    priceMinor: number
    costMinor: number
    stockQty: number
    lowStockThreshold: number
  }>,
  currency: Currency
): string {
  const escapeCsv = (val: string) =>
    /[,"\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val
  const fromMinor = (minor: number) =>
    currency === "KHR" ? String(minor) : (minor / 100).toFixed(2)
  const header =
    "sku,name,name_km,variant_title,price,cost_cogs,stock_qty,low_stock_threshold"
  const body = rows.map((row) =>
    [
      escapeCsv(row.sku),
      escapeCsv(row.name),
      escapeCsv(row.nameKm),
      escapeCsv(row.variantTitle),
      fromMinor(row.priceMinor),
      fromMinor(row.costMinor),
      String(row.stockQty),
      String(row.lowStockThreshold),
    ].join(",")
  )
  return [header, ...body].join("\n")
}

export function matchCustomersToSegment(
  customers: readonly CrmCustomerRecord[],
  segment: BroadcastSegmentFilter,
  nowMs: number = Date.now()
): CrmCustomerRecord[] {
  return customers.filter((customer) => {
    if (customer.isBlacklisted) return false
    if (segment.vipOnly && !customer.isVip) return false
    if (customer.lifetimeSpendMinor < segment.minSpendMinor) return false
    if (
      segment.tags.length > 0 &&
      !segment.tags.some((tag) => customer.tags.includes(tag))
    ) {
      return false
    }
    if (
      segment.category &&
      !customer.purchasedCategories.includes(segment.category)
    ) {
      return false
    }
    if (segment.inactiveDays !== null && segment.inactiveDays > 0) {
      if (!customer.lastOrderAt) return true
      const ageDays =
        (nowMs - Date.parse(customer.lastOrderAt)) / (24 * 60 * 60 * 1000)
      if (ageDays < segment.inactiveDays) return false
    }
    return true
  })
}

export function matchFaqRule(
  message: string,
  rules: readonly FaqRuleRecord[]
): FaqRuleRecord | null {
  const normalized = message.trim().toLowerCase()
  if (!normalized || normalized.startsWith("/")) return null
  const ordered = rules
    .filter((rule) => rule.enabled && rule.keywords.length > 0)
    .sort((a, b) => b.priority - a.priority)

  for (const rule of ordered) {
    const matched = rule.keywords.some((rawKeyword) => {
      const kw = rawKeyword.trim().toLowerCase()
      if (!kw) return false
      if (rule.matchMode === "exact") return normalized === kw
      if (rule.matchMode === "starts_with") return normalized.startsWith(kw)
      return normalized.includes(kw)
    })
    if (matched) return rule
  }
  return null
}

export interface StoreDeletionBlocker {
  code:
    | "open_orders"
    | "pending_payway"
    | "unpaid_cod"
    | "wallet_liability"
    | "in_transit_transfers"
  label: string
  countOrAmount: string
  href: string
}

export function evaluateStoreDeletionObligations(
  branch: BranchSummaryRecord
): { canDelete: boolean; blockers: StoreDeletionBlocker[] } {
  const blockers: StoreDeletionBlocker[] = []
  if (branch.openOrdersCount > 0) {
    blockers.push({
      code: "open_orders",
      label: "Unfulfilled or open orders",
      countOrAmount: `${branch.openOrdersCount} open`,
      href: "/dashboard/orders",
    })
  }
  if (branch.pendingPaywayCount > 0) {
    blockers.push({
      code: "pending_payway",
      label: "Pending ABA PayWay settlements",
      countOrAmount: `${branch.pendingPaywayCount} pending`,
      href: "/dashboard/finance",
    })
  }
  if (branch.unpaidCodCount > 0) {
    blockers.push({
      code: "unpaid_cod",
      label: "Uncollected COD orders",
      countOrAmount: `${branch.unpaidCodCount} unpaid`,
      href: "/dashboard/orders",
    })
  }
  if (branch.customerWalletLiabilityMinor > 0) {
    blockers.push({
      code: "wallet_liability",
      label: "Non-zero customer wallet balances",
      countOrAmount: `$${(branch.customerWalletLiabilityMinor / 100).toFixed(2)}`,
      href: "/dashboard/customers",
    })
  }
  if (branch.inTransitTransfersCount > 0) {
    blockers.push({
      code: "in_transit_transfers",
      label: "In-transit inter-branch stock transfers",
      countOrAmount: `${branch.inTransitTransfersCount} in transit`,
      href: "/dashboard/stores",
    })
  }
  return { canDelete: blockers.length === 0, blockers }
}

export function computeCashierShiftExpectedCash(shift: {
  openingCashMinor: number
  cashSalesMinor: number
  codCollectedMinor: number
  refundTotalMinor: number
}): number {
  return Math.max(
    0,
    shift.openingCashMinor +
      shift.cashSalesMinor +
      shift.codCollectedMinor -
      shift.refundTotalMinor
  )
}

export interface SkuMarginRow {
  sku: string
  productName: string
  variantTitle: string
  unitsSold: number
  revenueMinor: number
  cogsMinor: number
  grossProfitMinor: number
  marginPercent: number
}

export function computeSkuMargins(
  lines: ReadonlyArray<{
    sku: string
    productName: string
    variantTitle: string
    quantity: number
    unitPriceMinor: number
    unitCostMinor: number
  }>
): SkuMarginRow[] {
  const bySku = new Map<
    string,
    {
      sku: string
      productName: string
      variantTitle: string
      unitsSold: number
      revenueMinor: number
      cogsMinor: number
    }
  >()
  for (const line of lines) {
    const key = line.sku
    const prev = bySku.get(key) ?? {
      sku: line.sku,
      productName: line.productName,
      variantTitle: line.variantTitle,
      unitsSold: 0,
      revenueMinor: 0,
      cogsMinor: 0,
    }
    prev.unitsSold += line.quantity
    prev.revenueMinor += line.unitPriceMinor * line.quantity
    prev.cogsMinor += line.unitCostMinor * line.quantity
    bySku.set(key, prev)
  }

  return [...bySku.values()]
    .map((item) => {
      const grossProfitMinor = item.revenueMinor - item.cogsMinor
      const marginPercent =
        item.revenueMinor > 0
          ? Math.round((grossProfitMinor / item.revenueMinor) * 1000) / 10
          : 0
      return {
        ...item,
        grossProfitMinor,
        marginPercent,
      }
    })
    .sort((a, b) => b.revenueMinor - a.revenueMinor)
}
