import {
  formatMinor,
  type Currency,
  type PaidSubscriptionPlanCode,
  type StoreSubscriptionDto,
  type SubscriptionBillingCycle,
  type SubscriptionInvoiceDto,
  type SubscriptionPlanCode,
  type SubscriptionPlanDto,
} from "@hangbong/contracts"

export type PlanMatrixCategoryId =
  | "store_management"
  | "sales_channels"
  | "inbox_automation"
  | "orders_inventory"
  | "payments_delivery"
  | "analytics_reporting"
  | "team_permissions"

export type PlanFeatureCellValue =
  | { kind: "boolean"; included: boolean }
  | { kind: "text"; label: string }

export interface PlanFeatureRowSpec {
  id: string
  label: string
  description: string
  indented?: boolean
  resolve: (plan: SubscriptionPlanDto) => PlanFeatureCellValue
}

export interface PlanFeatureCategorySpec {
  id: PlanMatrixCategoryId
  title: string
  description: string
  rows: readonly PlanFeatureRowSpec[]
}

export type PlanActionKind =
  | "current"
  | "renew"
  | "upgrade"
  | "downgrade"
  | "downgrade_free"
  | "pending_payment"
  | "pending_review"
  | "readonly"

export interface PlanColumnModel {
  plan: SubscriptionPlanDto
  priceMinor: number
  formattedPrice: string
  periodSuffix: string | null
  isCurrent: boolean
  isRecommended: boolean
  pendingInvoice: SubscriptionInvoiceDto | null
  actionKind: PlanActionKind
  ctaLabel: string
  ctaAriaLabel: string
  ctaMode: "primary" | "secondary"
  ctaDisabled: boolean
  badgeTitle: string | null
  badgeType: "blue" | "green" | "amber" | "red" | null
  helperNote: string | null
}

function planMatchesFeature(plan: SubscriptionPlanDto, pattern: RegExp): boolean {
  return plan.features.some((feature) => pattern.test(feature))
}

function isPaidPlanCode(
  code: SubscriptionPlanCode
): code is PaidSubscriptionPlanCode {
  return code !== "free"
}

export function computePlanPriceMinor(
  plan: SubscriptionPlanDto,
  cycle: SubscriptionBillingCycle,
  currency: Currency,
  usdToKhrRate: number
): number {
  const usdMinor =
    cycle === "yearly" ? plan.yearlyPriceUsdMinor : plan.monthlyPriceUsdMinor
  if (currency === "USD") return usdMinor
  return Math.round((usdMinor / 100) * usdToKhrRate)
}

export function computeYearlySavingsPercent(
  plans: readonly SubscriptionPlanDto[]
): number {
  let maxSavings = 0
  for (const plan of plans) {
    if (plan.monthlyPriceUsdMinor <= 0 || plan.yearlyPriceUsdMinor <= 0) {
      continue
    }
    const annualized = plan.monthlyPriceUsdMinor * 12
    if (plan.yearlyPriceUsdMinor >= annualized) continue
    const pct = Math.round(
      ((annualized - plan.yearlyPriceUsdMinor) / annualized) * 100
    )
    if (pct > maxSavings) maxSavings = pct
  }
  return maxSavings
}

export function findPendingInvoiceForPlan(
  invoices: readonly SubscriptionInvoiceDto[],
  planCode: SubscriptionPlanCode
): SubscriptionInvoiceDto | null {
  return (
    invoices.find(
      (inv) =>
        inv.planCode === planCode &&
        (inv.status === "open" ||
          inv.status === "awaiting_verification" ||
          inv.status === "rejected")
    ) ?? null
  )
}

export const SUBSCRIPTION_PLAN_MATRIX_CATEGORIES: readonly PlanFeatureCategorySpec[] =
  [
    {
      id: "store_management",
      title: "Store management",
      description: "Stores, catalog limits, and bilingual storefront controls.",
      rows: [
        {
          id: "active_stores",
          label: "Active stores",
          description:
            "Number of independent stores or branches managed inside one merchant workspace.",
          resolve: (plan) => ({
            kind: "text",
            label:
              plan.maxStores === 1
                ? "1 store"
                : `Up to ${plan.maxStores.toLocaleString("en-US")}`,
          }),
        },
        {
          id: "multi_branch_switching",
          label: "Multi-branch workspace switching",
          description:
            "Switch between multiple branch catalogs, order queues, and bank QR payouts from one account.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included: plan.maxStores > 1,
          }),
        },
        {
          id: "catalog_products",
          label: "Catalog product limit",
          description:
            "Maximum active products allowed per store, including multi-variant SKUs and pricing.",
          resolve: (plan) => ({
            kind: "text",
            label: `Up to ${plan.maxProducts.toLocaleString("en-US")}`,
          }),
        },
        {
          id: "bilingual_storefront",
          label: "Khmer & English storefront",
          description:
            "Serve product names, categories, and customer checkout prompts in both Khmer and English.",
          indented: true,
          resolve: () => ({ kind: "boolean", included: true }),
        },
      ],
    },
    {
      id: "sales_channels",
      title: "Sales channels",
      description:
        "Telegram bot commerce, Mini App storefront, and connected selling surfaces.",
      rows: [
        {
          id: "telegram_mini_app",
          label: "Telegram bot & Mini App",
          description:
            "Sell directly inside Telegram with an interactive Mini App storefront and live stock checks.",
          resolve: () => ({ kind: "boolean", included: true }),
        },
        {
          id: "messenger_channel",
          label: "Messenger channel inbox",
          description:
            "Connect Facebook Messenger alongside Telegram to receive buyer messages and convert orders.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included:
              plan.monthlyPriceUsdMinor > 0 ||
              planMatchesFeature(plan, /messenger/i),
          }),
        },
        {
          id: "counter_pos",
          label: "Counter POS checkout",
          description:
            "Walk-in counter checkout synchronized with online inventory, receipts, and daily order logs.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included:
              plan.monthlyPriceUsdMinor > 0 ||
              planMatchesFeature(plan, /\bpos\b/i),
          }),
        },
      ],
    },
    {
      id: "inbox_automation",
      title: "Inbox & automation",
      description:
        "Shared buyer inbox, in-chat order drafting, and broadcast messaging.",
      rows: [
        {
          id: "shared_inbox",
          label: "Shared customer inbox",
          description:
            "Unified real-time conversation queue for staff replies, customer order history, and slip intake.",
          resolve: () => ({ kind: "boolean", included: true }),
        },
        {
          id: "in_chat_orders",
          label: "In-chat order builder & payment links",
          description:
            "Draft orders from active chats and send exact-amount QR payment links without leaving the thread.",
          indented: true,
          resolve: () => ({ kind: "boolean", included: true }),
        },
        {
          id: "monthly_broadcasts",
          label: "Monthly broadcast campaigns",
          description:
            "Monthly quota for sending announcements and restock alerts to opted-in Telegram customers.",
          resolve: (plan) =>
            plan.maxBroadcastsPerMonth > 0
              ? {
                  kind: "text",
                  label: `${plan.maxBroadcastsPerMonth.toLocaleString("en-US")} / mo`,
                }
              : { kind: "boolean", included: false },
        },
      ],
    },
    {
      id: "orders_inventory",
      title: "Orders & inventory",
      description:
        "Stock reservation holds, variant tracking, and fulfillment workflows.",
      rows: [
        {
          id: "stock_reservations",
          label: "Live stock reservations",
          description:
            "Automatically reserves inventory while customers complete payment so items cannot be oversold.",
          resolve: () => ({ kind: "boolean", included: true }),
        },
        {
          id: "fulfillment_workflow",
          label: "Fulfillment & status notifications",
          description:
            "Track orders across payment verification, preparation, delivery dispatch, and completion.",
          indented: true,
          resolve: () => ({ kind: "boolean", included: true }),
        },
        {
          id: "variant_inventory",
          label: "Variant & SKU inventory controls",
          description:
            "Manage per-variant prices, stock adjustments, and low-stock thresholds across your catalog.",
          indented: true,
          resolve: () => ({ kind: "boolean", included: true }),
        },
      ],
    },
    {
      id: "payments_delivery",
      title: "Payments & delivery",
      description:
        "KHQR settlement, reusable manual bank QRs, wallet, and courier rate presets.",
      rows: [
        {
          id: "manual_qr_slips",
          label: "Manual bank QR & slip verification",
          description:
            "Upload reusable bank QR accounts, collect customer transfer slips, and verify payments manually.",
          resolve: () => ({ kind: "boolean", included: true }),
        },
        {
          id: "khqr_settlement",
          label: "KHQR payment settlement",
          description:
            "Tier 1 generates static KHQR codes; Tier 2 adds dynamic exact-amount KHQR with automatic Bakong polling.",
          resolve: (plan) => ({
            kind: "text",
            label:
              plan.khqrTier === "tier2" ? "Dynamic Tier 2" : "Static Tier 1",
          }),
        },
        {
          id: "aba_payway",
          label: "ABA PayWay checkout",
          description:
            "Accept ABA PayWay online checkout links in addition to KHQR and manual bank transfers.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included:
              plan.khqrTier === "tier2" ||
              plan.monthlyPriceUsdMinor > 0 ||
              planMatchesFeature(plan, /payway/i),
          }),
        },
        {
          id: "store_wallet",
          label: "Customer store wallet",
          description:
            "Let regular buyers hold prepaid store credit for faster repeat checkouts.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included: plan.walletEnabled,
          }),
        },
        {
          id: "delivery_providers",
          label: "Delivery providers & rate presets",
          description:
            "Configure Cambodian courier presets, delivery zones, and automatic order delivery fee quotes.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included:
              plan.monthlyPriceUsdMinor > 0 ||
              planMatchesFeature(plan, /delivery/i),
          }),
        },
      ],
    },
    {
      id: "analytics_reporting",
      title: "Analytics & reporting",
      description:
        "Sales performance tracking, reconciliation exports, and operational records.",
      rows: [
        {
          id: "sales_overview",
          label: "Store sales & order overview",
          description:
            "Monitor daily revenue, paid order totals, and fulfillment velocity in USD or KHR.",
          resolve: () => ({ kind: "boolean", included: true }),
        },
        {
          id: "finance_exports",
          label: "Finance & payout exports",
          description:
            "Export settled order ledgers, payment reconciliation tables, and payout reports.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included:
              plan.khqrTier === "tier2" ||
              planMatchesFeature(plan, /export|finance/i),
          }),
        },
        {
          id: "audit_history",
          label: "Full audit history",
          description:
            "Extended immutable activity history covering staff actions, payment approvals, and settings changes.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included:
              planMatchesFeature(plan, /audit/i) ||
              (plan.khqrTier === "tier2" && plan.maxStores >= 10),
          }),
        },
      ],
    },
    {
      id: "team_permissions",
      title: "Team & permissions",
      description:
        "Staff seats, role-based access control, and multi-store delegation.",
      rows: [
        {
          id: "staff_seats",
          label: "Staff seats per store",
          description:
            "Maximum team members invited to operate each store simultaneously.",
          resolve: (plan) => ({
            kind: "text",
            label:
              plan.maxStaff === 1
                ? "1 seat"
                : `Up to ${plan.maxStaff.toLocaleString("en-US")}`,
          }),
        },
        {
          id: "rbac_roles",
          label: "Role-based access control (RBAC)",
          description:
            "Assign scoped permissions across owners, managers, cashiers, and fulfillment staff.",
          indented: true,
          resolve: () => ({ kind: "boolean", included: true }),
        },
        {
          id: "multi_store_team",
          label: "Cross-branch team management",
          description:
            "Grant role-scoped access across multiple store branches from a single merchant roster.",
          indented: true,
          resolve: (plan) => ({
            kind: "boolean",
            included: plan.maxStores > 1,
          }),
        },
      ],
    },
  ]

export function buildPlanColumns({
  plans,
  subscription,
  invoices,
  billingCycle,
  currency,
  usdToKhrRate,
  canManageBilling,
  creatingPlan,
}: {
  plans: readonly SubscriptionPlanDto[]
  subscription: StoreSubscriptionDto
  invoices: readonly SubscriptionInvoiceDto[]
  billingCycle: SubscriptionBillingCycle
  currency: Currency
  usdToKhrRate: number
  canManageBilling: boolean
  creatingPlan: PaidSubscriptionPlanCode | null
}): PlanColumnModel[] {
  const orderedPlans = [...plans]
    .filter((plan) => plan.active || plan.code === subscription.planCode)
    .sort((a, b) => a.sortOrder - b.sortOrder)

  const currentPlan =
    orderedPlans.find((plan) => plan.code === subscription.planCode) ??
    orderedPlans[0] ??
    null
  const currentSort = currentPlan?.sortOrder ?? 0

  const paidHigherPlans = orderedPlans.filter(
    (plan) => isPaidPlanCode(plan.code) && plan.sortOrder > currentSort
  )
  const recommendedPlanCode: SubscriptionPlanCode | null =
    paidHigherPlans.find((plan) => plan.code === "growth")?.code ??
    paidHigherPlans[0]?.code ??
    null

  const anyPendingInvoice = orderedPlans.some((plan) =>
    Boolean(findPendingInvoiceForPlan(invoices, plan.code))
  )
  let primaryAssigned = false

  return orderedPlans.map((plan) => {
    const priceMinor = computePlanPriceMinor(
      plan,
      billingCycle,
      currency,
      usdToKhrRate
    )
    const formattedPrice =
      priceMinor === 0 ? "Free" : formatMinor(priceMinor, currency)
    const periodSuffix =
      priceMinor > 0 ? `/ ${billingCycle === "yearly" ? "year" : "month"}` : null

    const isCurrent = plan.code === subscription.planCode
    const isRecommended = plan.code === recommendedPlanCode
    const pendingInvoice = findPendingInvoiceForPlan(invoices, plan.code)
    const busyElsewhere = Boolean(creatingPlan) && creatingPlan !== plan.code

    let actionKind: PlanActionKind
    let ctaLabel: string
    let ctaAriaLabel: string
    let ctaMode: "primary" | "secondary" = "secondary"
    let ctaDisabled = false
    let badgeTitle: string | null = null
    let badgeType: PlanColumnModel["badgeType"] = null
    let helperNote: string | null = null

    if (pendingInvoice) {
      if (pendingInvoice.status === "awaiting_verification") {
        actionKind = "pending_review"
        ctaLabel = "View submission"
        ctaAriaLabel = `View pending submission for ${plan.name}`
        badgeTitle = "Under review"
        badgeType = "blue"
        helperNote = `Invoice ${pendingInvoice.invoiceNumber}`
      } else {
        actionKind = "pending_payment"
        ctaLabel =
          pendingInvoice.status === "rejected"
            ? "Resubmit proof"
            : "Complete payment"
        ctaAriaLabel = `${ctaLabel} for ${plan.name}`
        if (canManageBilling && !primaryAssigned) {
          ctaMode = "primary"
          primaryAssigned = true
        }
        badgeTitle =
          pendingInvoice.status === "rejected" ? "Proof rejected" : "Pending"
        badgeType = pendingInvoice.status === "rejected" ? "red" : "amber"
        helperNote = `Invoice ${pendingInvoice.invoiceNumber}`
      }
      ctaDisabled = busyElsewhere
    } else if (isCurrent) {
      badgeTitle = "Current"
      badgeType = "blue"
      if (isPaidPlanCode(plan.code) && canManageBilling) {
        actionKind = "renew"
        ctaLabel = "Renew plan"
        ctaAriaLabel = `Renew ${plan.name} plan`
        ctaDisabled = busyElsewhere
      } else {
        actionKind = "current"
        ctaLabel = "Current plan"
        ctaAriaLabel = `${plan.name} is your current plan`
        ctaDisabled = true
      }
    } else if (!canManageBilling) {
      actionKind = "readonly"
      ctaLabel = "Owner only"
      ctaAriaLabel = `Billing permission required to switch to ${plan.name}`
      ctaDisabled = true
    } else if (plan.sortOrder > currentSort && isPaidPlanCode(plan.code)) {
      actionKind = "upgrade"
      ctaLabel = "Upgrade"
      ctaAriaLabel = `Upgrade to ${plan.name}`
      if (isRecommended && !anyPendingInvoice && !primaryAssigned) {
        ctaMode = "primary"
        primaryAssigned = true
      }
      ctaDisabled = busyElsewhere
      if (isRecommended) {
        badgeTitle = "Popular"
        badgeType = "green"
      }
    } else if (!isPaidPlanCode(plan.code)) {
      actionKind = "downgrade_free"
      ctaLabel = "Downgrade"
      ctaAriaLabel = "Free plan activates automatically if paid period expires"
      ctaDisabled = true
      helperNote = "Reverts at expiry"
    } else {
      actionKind = "downgrade"
      ctaLabel = "Downgrade"
      ctaAriaLabel = `Downgrade to ${plan.name}`
      ctaDisabled = busyElsewhere
    }

    return {
      plan,
      priceMinor,
      formattedPrice,
      periodSuffix,
      isCurrent,
      isRecommended,
      pendingInvoice,
      actionKind,
      ctaLabel,
      ctaAriaLabel,
      ctaMode,
      ctaDisabled,
      badgeTitle,
      badgeType,
      helperNote,
    }
  })
}

export function getWideTableColumnWidths(planCount: number): {
  featurePercent: number
  planPercent: number
} {
  if (planCount <= 1) {
    return { featurePercent: 55, planPercent: 45 }
  }
  const featurePercent = planCount === 2 ? 42 : planCount === 3 ? 34 : 30
  const planPercent = (100 - featurePercent) / planCount
  return { featurePercent, planPercent }
}
