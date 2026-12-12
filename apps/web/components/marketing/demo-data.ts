import { formatMoney, type Currency, type Locale } from "@/lib/hangbong-types"

export const COURIER_PARTNERS = [
  { name: "J&T Express", logoSrc: "/couriers/jnt_express.png" },
  { name: "Vireak Buntham", logoSrc: "/couriers/vireak_buntham.png" },
  { name: "GrabExpress", logoSrc: "/couriers/grab_express.png" },
  { name: "CE Express", logoSrc: "/couriers/ce_express.png" },
  { name: "Kerry Express", logoSrc: "/couriers/kerry_express.png" },
  { name: "Cambodia Post", logoSrc: "/couriers/cambodia_post.png" },
] as const

export interface HeroInboxThread {
  id: string
  customer: string
  channel: "telegram" | "messenger" | "instagram" | "whatsapp"
  message: string
  orderRef: string
  amount: string
  status: string
  time: string
}

export const HERO_INBOX_THREADS: readonly HeroInboxThread[] = [
  {
    id: "thread-1",
    customer: "Sophea Chan",
    channel: "telegram",
    message: "Paid via ABA KHQR, please deliver to BKK1 before 2pm.",
    orderRef: "#1048",
    amount: "$24.50",
    status: "Paid",
    time: "1m",
  },
  {
    id: "thread-2",
    customer: "Dara Sok",
    channel: "messenger",
    message: "Can I swap to 500g whole bean roast?",
    orderRef: "#1047",
    amount: "$18.00",
    status: "Draft",
    time: "4m",
  },
  {
    id: "thread-3",
    customer: "Sreymom Keo",
    channel: "instagram",
    message: "Sending parcel tracking for Siem Reap branch now.",
    orderRef: "#1045",
    amount: "$42.00",
    status: "Packed",
    time: "11m",
  },
] as const

export interface HeroCustomerRow {
  id: string
  name: string
  handle: string
  segment: string
  orders: number
  points: string
  spent: string
}

export const HERO_CUSTOMER_ROWS: readonly HeroCustomerRow[] = [
  {
    id: "cust-1",
    name: "Sophea Chan",
    handle: "@sopheac",
    segment: "VIP",
    orders: 14,
    points: "840 pts",
    spent: "$312.50",
  },
  {
    id: "cust-2",
    name: "Dara Sok",
    handle: "@darasok_kh",
    segment: "Repeat",
    orders: 6,
    points: "320 pts",
    spent: "$118.00",
  },
  {
    id: "cust-3",
    name: "Vanna Lim",
    handle: "@vannalim",
    segment: "Bot started",
    orders: 1,
    points: "50 pts",
    spent: "$16.50",
  },
] as const

export interface PricingTier {
  id: "free" | "starter" | "growth" | "pro"
  name: string
  summary: string
  monthlyUsd: number
  yearlyUsd: number
  yearlyTotalUsd: number
  recommended?: boolean
  ctaLabel: string
  features: readonly string[]
}

export const PRICING_TIERS: readonly PricingTier[] = [
  {
    id: "free",
    name: "Free",
    summary: "Launch your first Telegram storefront and collect static KHQR.",
    monthlyUsd: 0,
    yearlyUsd: 0,
    yearlyTotalUsd: 0,
    ctaLabel: "Start free",
    features: [
      "1 store branch",
      "Up to 20 active products",
      "2 staff seats",
      "Bilingual Khmer & English Mini App",
    ],
  },
  {
    id: "starter",
    name: "Starter",
    summary: "Daily single-branch operations with dynamic KHQR checks.",
    monthlyUsd: 15,
    yearlyUsd: 12,
    yearlyTotalUsd: 144,
    ctaLabel: "Choose Starter",
    features: [
      "1 store branch",
      "Up to 100 active products",
      "5 staff seats & 5 broadcasts/mo",
      "Automated Bakong KHQR verification",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    summary: "Omnichannel inbox, CRM segments, and multi-branch inventory.",
    monthlyUsd: 39,
    yearlyUsd: 31,
    yearlyTotalUsd: 374,
    recommended: true,
    ctaLabel: "Start with Growth",
    features: [
      "Up to 3 store branches",
      "500 products & 15 staff seats",
      "25 broadcasts/mo & cart recovery",
      "Customer loyalty, coupons & courier sync",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    summary: "High-volume store groups with extended audit and team scale.",
    monthlyUsd: 89,
    yearlyUsd: 71,
    yearlyTotalUsd: 854,
    ctaLabel: "Choose Pro",
    features: [
      "Up to 15 store branches",
      "5,000 products & 50 staff seats",
      "100 broadcasts/mo & priority webhooks",
      "Full immutable RBAC & finance audit logs",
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
