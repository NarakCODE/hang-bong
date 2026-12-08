import { formatMoney, type Currency, type Locale } from "@/lib/hangbong-types"

export const TRUSTED_MERCHANTS = [
  "Roast & Co. BKK1",
  "Toul Kork Goods",
  "Pub Street Roastery",
  "Kampot Spice Co.",
  "Mekong Bakehouse",
  "Krama Atelier",
] as const

export type SteeringStageId = "telegram" | "khqr" | "kitchen"

export const STEERING_STAGES: Record<
  SteeringStageId,
  {
    label: string
    hopBefore: string
    hopAfter: string
    caption: string
  }
> = {
  telegram: {
    label: "Telegram",
    hopBefore: "0.2s",
    hopAfter: "1.4s",
    caption: "Shoppers browse bilingual menus and lock stock inside Telegram.",
  },
  khqr: {
    label: "Bakong KHQR",
    hopBefore: "0.2s",
    hopAfter: "1.4s",
    caption:
      "Order-locked KHQR polls ABA, ACLEDA, Wing, and Bakong automatically.",
  },
  kitchen: {
    label: "Fulfillment",
    hopBefore: "0.2s",
    hopAfter: "0.6s",
    caption:
      "Verified tickets route straight to the bar and send a Telegram receipt.",
  },
}

export type PlatformTabId = "khqr" | "catalog" | "roles" | "bot"

export interface PlatformTabSpec {
  id: PlatformTabId
  label: string
  heading: string
  body: string
  primaryMetric: string
  primaryLabel: string
  secondaryMetric: string
  secondaryLabel: string
  highlights: readonly { title: string; detail: string }[]
}

export const PLATFORM_TABS: readonly PlatformTabSpec[] = [
  {
    id: "khqr",
    label: "KHQR",
    heading: "Built for shops that settle every order directly.",
    body: "Generate exact-amount KHQR payloads in USD or KHR and verify Bakong settlement automatically without chasing chat screenshots.",
    primaryMetric: "0%",
    primaryLabel: "Per-order commission",
    secondaryMetric: "1.4s",
    secondaryLabel: "Median Bakong poll",
    highlights: [
      {
        title: "All KHQR banks",
        detail: "Works with ABA, ACLEDA, Wing, and Bakong apps.",
      },
      {
        title: "Automatic fallback",
        detail: "Switches cleanly to static EMVCo QR if an API lags.",
      },
      {
        title: "Dark-on-light QR",
        detail: "Always renders scannable contrast in every theme.",
      },
      {
        title: "Store wallet",
        detail: "Instant top-ups for repeat daily coffee regulars.",
      },
    ],
  },
  {
    id: "catalog",
    label: "Catalog",
    heading: "Bilingual Khmer and English menus with live stock.",
    body: "Publish every SKU in both languages with variant options, low-stock alerts, and automatic checkout reservation timers.",
    primaryMetric: "USD + KHR",
    primaryLabel: "Dual currency parity",
    secondaryMetric: "15 min",
    secondaryLabel: "Reservation hold",
    highlights: [
      {
        title: "Native Khmer script",
        detail: "Relaxed line spacing keeps stacked diacritics clear.",
      },
      {
        title: "Live stock holds",
        detail: "Prevents two shoppers buying the last roast bag.",
      },
      {
        title: "Three layout modes",
        detail: "Switch between grid, compact list, and featured cards.",
      },
      {
        title: "Variant pricing",
        detail: "Manage cup sizes, roast levels, and pastry boxes.",
      },
    ],
  },
  {
    id: "roles",
    label: "Roles",
    heading: "Multi-branch permissions with immutable audit logs.",
    body: "Keep cashiers focused on order verification and riders on packing while Bakong payout accounts stay locked to owners.",
    primaryMetric: "5 roles",
    primaryLabel: "Scoped branch RBAC",
    secondaryMetric: "100%",
    secondaryLabel: "Audited payout edits",
    highlights: [
      {
        title: "Cashier view",
        detail: "Approve KHQR slips without touching catalog prices.",
      },
      {
        title: "Fulfillment queue",
        detail: "Pack paid orders and update stock on hand.",
      },
      {
        title: "Catalog editors",
        detail: "Update photos and Khmer copy with zero payout access.",
      },
      {
        title: "Branch switcher",
        detail: "Operate Phnom Penh and Siem Reap from one login.",
      },
    ],
  },
  {
    id: "bot",
    label: "Bot UI",
    heading: "Customize your Telegram bot without writing code.",
    body: "Edit welcome greetings, persistent reply keyboard buttons, and Mini App launch triggers with live preview.",
    primaryMetric: "10 min",
    primaryLabel: "First store launch",
    secondaryMetric: "Zero",
    secondaryLabel: "App installs for buyers",
    highlights: [
      {
        title: "Persistent menu",
        detail: "Pin Catalog, Orders, Wallet, and Support in chat.",
      },
      {
        title: "Instant receipts",
        detail: "Send order numbers and rider updates automatically.",
      },
      {
        title: "Webhook health",
        detail: "Monitor bot connectivity across every store branch.",
      },
      {
        title: "Direct handoff",
        detail: "Route customer questions straight to your staff handle.",
      },
    ],
  },
] as const

export type TelemetryRegionId = "all" | "bkk1" | "toul-kork" | "siem-reap"

export interface TelemetryRegionData {
  id: TelemetryRegionId
  label: string
  settledVolume: string
  paidOrders: string
  savingsDelta: string
  footerNote: string
  series: readonly number[]
}

export const TELEMETRY_REGIONS: Record<TelemetryRegionId, TelemetryRegionData> =
  {
    all: {
      id: "all",
      label: "All branches",
      settledVolume: "$24,840",
      paidOrders: "2,184",
      savingsDelta: "$6,181",
      footerNote:
        "Live Bakong KHQR settlement across 3 branches · 0% commission",
      series: [24, 31, 29, 44, 42, 58, 63, 74, 86],
    },
    bkk1: {
      id: "bkk1",
      label: "BKK1",
      settledVolume: "$12,460",
      paidOrders: "1,120",
      savingsDelta: "$3,086",
      footerNote: "Roast & Co. BKK1 · ACLEDA KHQR settlement active",
      series: [28, 34, 39, 47, 52, 61, 68, 79, 89],
    },
    "toul-kork": {
      id: "toul-kork",
      label: "Toul Kork",
      settledVolume: "$7,920",
      paidOrders: "692",
      savingsDelta: "$1,951",
      footerNote: "HangBong Toul Kork · ABA Dynamic KHQR Pro active",
      series: [18, 25, 23, 35, 41, 48, 56, 65, 76],
    },
    "siem-reap": {
      id: "siem-reap",
      label: "Siem Reap",
      settledVolume: "$4,460",
      paidOrders: "372",
      savingsDelta: "$1,115",
      footerNote: "HangBong Siem Reap · Wing KHR & USD settlement active",
      series: [14, 19, 22, 26, 33, 40, 49, 58, 71],
    },
  }

export interface PricingTier {
  id: "starter" | "pro" | "multi-branch"
  name: string
  summary: string
  monthlyUsd: number
  annualUsd: number
  recommended?: boolean
  ctaLabel: string
  ctaHref: string
  features: readonly string[]
}

export const PRICING_TIERS: readonly PricingTier[] = [
  {
    id: "starter",
    name: "Starter",
    summary:
      "For independent Phnom Penh and provincial shops launching on Telegram.",
    monthlyUsd: 0,
    annualUsd: 0,
    ctaLabel: "Start free",
    ctaHref: "/onboarding",
    features: [
      "Up to 50 active products and variants",
      "1 Telegram bot and Mini App storefront",
      "Static and EMVCo KHQR checkout in USD and KHR",
      "Bilingual English and Khmer storefront copy",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    summary:
      "For busy cafes and retail stores automating Bakong verification.",
    monthlyUsd: 29,
    annualUsd: 24,
    recommended: true,
    ctaLabel: "Start 14-day Pro trial",
    ctaHref: "/onboarding",
    features: [
      "Up to 250 active products with low-stock alerts",
      "Dynamic KHQR Pro automatic Bakong polling",
      "Customer store wallet with instant top-ups",
      "Bot Chat UI builder and 5 staff seats",
    ],
  },
  {
    id: "multi-branch",
    name: "Multi-branch",
    summary:
      "For store groups managing branches, cashiers, and finance audits.",
    monthlyUsd: 79,
    annualUsd: 65,
    ctaLabel: "Create branch account",
    ctaHref: "/signup?next=/onboarding",
    features: [
      "Unlimited SKUs across Phnom Penh and regional branches",
      "Scoped RBAC for owners, managers, cashiers, and riders",
      "Immutable payout and catalog change audit logs",
      "Dedicated branch onboarding and KYC setup",
    ],
  },
] as const

export interface CambodiaHubSpec {
  id: "phnom-penh" | "siem-reap" | "battambang" | "kampot" | "sihanoukville"
  name: string
  coordinates: string
  specialty: string
  summary: string
  merchants: string
  settlement: string
}

export const CAMBODIA_HUBS: readonly CambodiaHubSpec[] = [
  {
    id: "phnom-penh",
    name: "Phnom Penh",
    coordinates: "11.56°N · 104.93°E",
    specialty: "Specialty coffee and daily retail",
    summary:
      "Multi-branch counters route paid Telegram tickets straight to kitchen queues without checking bank screenshots.",
    merchants: "Roast & Co. BKK1 · Mekong Bakehouse",
    settlement: "ABA, ACLEDA & Wing KHQR",
  },
  {
    id: "siem-reap",
    name: "Siem Reap",
    coordinates: "13.36°N · 103.86°E",
    specialty: "Boutique craft and hospitality",
    summary:
      "Bilingual Khmer and English Mini App menus let visitors browse catalogs and pay directly inside Telegram.",
    merchants: "Pub Street Roastery · Krama Atelier",
    settlement: "USD & KHR dual pricing",
  },
  {
    id: "battambang",
    name: "Battambang",
    coordinates: "13.10°N · 103.20°E",
    specialty: "Provincial branches and stock sync",
    summary:
      "Local cashiers confirm counter slips while headquarters keeps SKU pricing and payouts centralized.",
    merchants: "Toul Kork Goods regional branch",
    settlement: "Role-scoped branch RBAC",
  },
  {
    id: "kampot",
    name: "Kampot",
    coordinates: "10.61°N · 104.18°E",
    specialty: "Artisan goods and harvest pre-orders",
    summary:
      "Timed checkout holds protect small-batch inventory before orders dispatch along the southern corridor.",
    merchants: "Kampot Spice Co.",
    settlement: "15 min live stock holds",
  },
  {
    id: "sihanoukville",
    name: "Sihanoukville",
    coordinates: "10.63°N · 103.52°E",
    specialty: "Coastal pickup and courier handoff",
    summary:
      "Order-locked KHQR verification settles pickup and ferry-port delivery orders in seconds.",
    merchants: "Coastal Telegram storefronts",
    settlement: "Instant Bakong confirmation",
  },
] as const

export function formatDemoMoney(
  minorUsd: number,
  currency: Currency,
  _locale: Locale = "en"
): string {
  void _locale
  return formatMoney(minorUsd, currency)
}
