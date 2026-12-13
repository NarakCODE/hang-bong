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
    message: "Confirmed for BKK1 pickup before 2pm, thank you.",
    orderRef: "#1048",
    amount: "$24.50",
    status: "Confirmed",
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

export type HeroWorkflowStepId = "catalog" | "order" | "dispatch"

export interface HeroWorkflowStep {
  id: HeroWorkflowStepId
  label: string
  mobileLabel: string
  orderStatus: string
  badgeType: "blue" | "green" | "amber"
  stepIndex: number
  botEvent: string
  botDetail: string
  courierLine: string
}

export const HERO_WORKFLOW_STEPS: readonly HeroWorkflowStep[] = [
  {
    id: "catalog",
    label: "Mini App order",
    mobileLabel: "Order",
    orderStatus: "Held · 15m",
    badgeType: "amber",
    stepIndex: 0,
    botEvent: "Opened bilingual Mini App cart",
    botDetail: "Reserved 2 items at BKK1 branch for 15 minutes",
    courierLine: "Pickup or BKK1 courier selected",
  },
  {
    id: "order",
    label: "Stock & ticket",
    mobileLabel: "Ticket",
    orderStatus: "Confirmed",
    badgeType: "green",
    stepIndex: 1,
    botEvent: "Confirmed ticket #1048 at BKK1",
    botDetail: "Deducted branch SKU quantities and updated customer CRM",
    courierLine: "Order summary pushed to @roastbkk1_bot",
  },
  {
    id: "dispatch",
    label: "Courier dispatch",
    mobileLabel: "Dispatch",
    orderStatus: "In transit",
    badgeType: "blue",
    stepIndex: 2,
    botEvent: "Assigned GrabExpress & live link",
    botDetail: "BKK1 parcel dispatched and tracking URL shared in chat",
    courierLine: "Public tracking link active in Telegram",
  },
] as const

export const BENTO_REVENUE_SERIES = [
  { day: "Mon", usd: 380, orders: 16 },
  { day: "Tue", usd: 465, orders: 19 },
  { day: "Wed", usd: 420, orders: 17 },
  { day: "Thu", usd: 590, orders: 24 },
  { day: "Fri", usd: 740, orders: 31 },
  { day: "Sat", usd: 890, orders: 36 },
  { day: "Sun", usd: 675, orders: 28 },
] as const

export interface CapabilityEntry {
  name: string
  detail: string
}

export const CAPABILITY_DIRECTORY: readonly CapabilityEntry[] = [
  { name: "Abandoned cart recovery", detail: "Automated" },
  { name: "Audit log trail", detail: "Immutable" },
  { name: "Branch inventory ledger", detail: "Multi-store" },
  { name: "Branch stock transfers", detail: "Synced" },
  { name: "Broadcast scheduler", detail: "Targeted" },
  { name: "Cart stock holds", detail: "15 min TTL" },
  { name: "Category storefront tabs", detail: "Bilingual" },
  { name: "Courier rate presets", detail: "6 carriers" },
  { name: "Customer CRM segments", detail: "Auto-capture" },
  { name: "Daily sales summaries", detail: "Real-time" },
  { name: "Dual currency totals", detail: "USD & KHR" },
  { name: "Instagram DM sync", detail: "Omnichannel" },
  { name: "Khmer & English switcher", detail: "EN / KM" },
  { name: "Loyalty points & coupons", detail: "Per order" },
  { name: "Messenger order drafts", detail: "Omnichannel" },
  { name: "Mini App catalog", detail: "Telegram" },
  { name: "Order receipt printing", detail: "POS ready" },
  { name: "Product variant matrix", detail: "SKU level" },
  { name: "Public tracking pages", detail: "Tokenized" },
  { name: "Quick reply slash menu", detail: "/shortcuts" },
  { name: "Role-scoped permissions", detail: "Staff RBAC" },
  { name: "SSE live inbox updates", detail: "Sub-second" },
  { name: "Telegram /start capture", detail: "Zero forms" },
  { name: "WhatsApp thread routing", detail: "Omnichannel" },
] as const

export type ChannelConnectId = "telegram" | "messenger" | "instagram" | "whatsapp"

export interface ChannelWorkflowStage {
  id: "entry" | "order" | "dispatch"
  title: string
  subtitle: string
  statusLabel: string
  statusType: "blue" | "green" | "amber"
  customerName: string
  customerHandle: string
  customerMessage: string
  botReply: string
  branchLabel: string
  itemSummary: string
  totalLabel: string
  secondaryTotalLabel: string
  courierLabel: string
  outcomeSummary: string
}

export interface ChannelConnectSpec {
  id: ChannelConnectId
  name: string
  shortSummary: string
  storeLabel: string
  stages: readonly ChannelWorkflowStage[]
}

export const CHANNEL_CONNECT_SPECS: readonly ChannelConnectSpec[] = [
  {
    id: "telegram",
    name: "Telegram",
    shortSummary:
      "Launch a bilingual Khmer and English Mini App directly from your bot menu and sync orders to branch counters.",
    storeLabel: "@roastbkk1_bot",
    stages: [
      {
        id: "entry",
        title: "Customer opens shop",
        subtitle: "Mini App launch",
        statusLabel: "Bilingual EN · KM",
        statusType: "blue",
        customerName: "Sophea Chan",
        customerHandle: "@sopheac · Telegram",
        customerMessage:
          "Opened the Mini App menu and selected 2x Mondulkiri roast and 1x Iced latte box.",
        botReply:
          "Welcome back, Sophea. Your cart items are held for 15 minutes at our BKK1 branch.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
        totalLabel: "$24.50",
        secondaryTotalLabel: "100,450 ៛",
        courierLabel: "BKK1 pickup or local courier",
        outcomeSummary:
          "Customer profile and Telegram handle save automatically the moment they tap Start.",
      },
      {
        id: "order",
        title: "Order & stock check",
        subtitle: "15m stock hold",
        statusLabel: "Order #1048",
        statusType: "amber",
        customerName: "Sophea Chan",
        customerHandle: "@sopheac · Telegram",
        customerMessage:
          "Confirmed BKK1 branch pickup before 2pm with Khmer receipt.",
        botReply:
          "Order #1048 is confirmed. BKK1 counter stock has been updated automatically.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
        totalLabel: "$24.50",
        secondaryTotalLabel: "100,450 ៛",
        courierLabel: "15 min inventory lock active",
        outcomeSummary:
          "Branch inventory updates live across counters so popular items never oversell.",
      },
      {
        id: "dispatch",
        title: "Courier dispatch",
        subtitle: "Tracking shared",
        statusLabel: "In transit",
        statusType: "green",
        customerName: "Sophea Chan",
        customerHandle: "@sopheac · Telegram",
        customerMessage: "Can you share the rider update when it leaves?",
        botReply:
          "Your GrabExpress parcel #1048 is on the way. Track live delivery progress anytime.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
        totalLabel: "$24.50",
        secondaryTotalLabel: "100,450 ៛",
        courierLabel: "GrabExpress · Tracking link sent",
        outcomeSummary:
          "Bilingual receipt and public delivery tracking link post straight back into Telegram.",
      },
    ],
  },
  {
    id: "messenger",
    name: "Messenger",
    shortSummary:
      "Reply to Facebook Page messages alongside Telegram threads and build live order drafts inside chat.",
    storeLabel: "Roast & Co. BKK1 Page",
    stages: [
      {
        id: "entry",
        title: "Facebook Page message",
        subtitle: "Unified inbox",
        statusLabel: "Live thread",
        statusType: "blue",
        customerName: "Dara Sok",
        customerHandle: "Dara Sok · Messenger",
        customerMessage:
          "Hi! Can I switch my order to the 500g whole bean roast instead?",
        botReply:
          "Of course, Dara. We updated your draft order #1047 to 500g whole bean.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Whole bean roast · 500g",
        totalLabel: "$18.00",
        secondaryTotalLabel: "73,800 ៛",
        courierLabel: "Quick reply inserted via /",
        outcomeSummary:
          "Page messages appear beside Telegram chats with full customer purchase history.",
      },
      {
        id: "order",
        title: "Order & stock check",
        subtitle: "Chat order draft",
        statusLabel: "Order #1047",
        statusType: "amber",
        customerName: "Dara Sok",
        customerHandle: "Dara Sok · Messenger",
        customerMessage: "Looks right—please send it to Toul Kork today.",
        botReply:
          "Order #1047 is locked for Toul Kork delivery. Packing starts now.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Whole bean roast · 500g",
        totalLabel: "$18.00",
        secondaryTotalLabel: "73,800 ៛",
        courierLabel: "J&T Express preset applied",
        outcomeSummary:
          "Staff build itemized orders directly inside the inbox without switching tabs.",
      },
      {
        id: "dispatch",
        title: "Courier dispatch",
        subtitle: "Tracking shared",
        statusLabel: "Packed",
        statusType: "green",
        customerName: "Dara Sok",
        customerHandle: "Dara Sok · Messenger",
        customerMessage: "Got it, thank you!",
        botReply:
          "Parcel #1047 is packed for J&T Express pickup. Tracking link attached below.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Whole bean roast · 500g",
        totalLabel: "$18.00",
        secondaryTotalLabel: "73,800 ៛",
        courierLabel: "J&T Express · Public link ready",
        outcomeSummary:
          "Every courier update stays synced between Messenger chat and your order board.",
      },
    ],
  },
  {
    id: "instagram",
    name: "Instagram",
    shortSummary:
      "Turn Instagram story replies and product DMs into tracked branch orders with instant stock updates.",
    storeLabel: "@roastbkk1 · IG",
    stages: [
      {
        id: "entry",
        title: "Story reply & DM",
        subtitle: "Catalog linked",
        statusLabel: "Story DM",
        statusType: "blue",
        customerName: "Sreymom Keo",
        customerHandle: "@sreymom.k · Instagram",
        customerMessage:
          "Replied to your gift box story: Do you ship two sets to Siem Reap?",
        botReply:
          "Yes! We have 8 gift sets in stock at our Siem Reap branch for same-day dispatch.",
        branchLabel: "Siem Reap · Pub St",
        itemSummary: "Artisan gift set × 2",
        totalLabel: "$42.00",
        secondaryTotalLabel: "172,200 ៛",
        courierLabel: "Linked straight from catalog",
        outcomeSummary:
          "Story mentions and product DMs connect directly to live branch catalog items.",
      },
      {
        id: "order",
        title: "Order & stock check",
        subtitle: "Branch stock sync",
        statusLabel: "Order #1045",
        statusType: "amber",
        customerName: "Sreymom Keo",
        customerHandle: "@sreymom.k · Instagram",
        customerMessage: "Great, please reserve two sets for Pub Street delivery.",
        botReply:
          "Reserved 2 gift sets for order #1045 from Siem Reap inventory.",
        branchLabel: "Siem Reap · Pub St",
        itemSummary: "Artisan gift set × 2",
        totalLabel: "$42.00",
        secondaryTotalLabel: "172,200 ៛",
        courierLabel: "Vireak Buntham provincial rate",
        outcomeSummary:
          "Orders deduct from the exact local branch fulfilling the delivery.",
      },
      {
        id: "dispatch",
        title: "Courier dispatch",
        subtitle: "Provincial courier",
        statusLabel: "Dispatched",
        statusType: "green",
        customerName: "Sreymom Keo",
        customerHandle: "@sreymom.k · Instagram",
        customerMessage: "Received the link, see you soon!",
        botReply:
          "Sent with Vireak Buntham. Here is your live order #1045 tracking page.",
        branchLabel: "Siem Reap · Pub St",
        itemSummary: "Artisan gift set × 2",
        totalLabel: "$42.00",
        secondaryTotalLabel: "172,200 ៛",
        courierLabel: "Vireak Buntham · Waybill printed",
        outcomeSummary:
          "Bilingual Khmer and English dispatch slips print cleanly for any provincial carrier.",
      },
    ],
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    shortSummary:
      "Keep wholesale and VIP buyer conversations connected to the same stock, CRM segments, and branch ledger.",
    storeLabel: "VIP & Wholesale Line",
    stages: [
      {
        id: "entry",
        title: "VIP buyer inquiry",
        subtitle: "CRM recognized",
        statusLabel: "VIP segment",
        statusType: "blue",
        customerName: "Vanna Lim",
        customerHandle: "@vannalim · WhatsApp",
        customerMessage:
          "Need 12 boxes of cold brew concentrate for our office pantry this Friday.",
        botReply:
          "Hi Vanna, VIP10 pricing is ready. BKK1 warehouse has 24 boxes available.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Cold brew concentrate × 12 boxes",
        totalLabel: "$129.60",
        secondaryTotalLabel: "531,360 ៛",
        courierLabel: "VIP10 loyalty discount applied",
        outcomeSummary:
          "Repeat shoppers are matched automatically to their CRM tier, points, and past orders.",
      },
      {
        id: "order",
        title: "Order & stock check",
        subtitle: "Dual currency",
        statusLabel: "Order #1049",
        statusType: "amber",
        customerName: "Vanna Lim",
        customerHandle: "@vannalim · WhatsApp",
        customerMessage: "Confirmed, please send the invoice in USD and KHR.",
        botReply:
          "Order #1049 confirmed with dual USD and KHR totals and +120 loyalty points.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Cold brew concentrate × 12 boxes",
        totalLabel: "$129.60",
        secondaryTotalLabel: "531,360 ៛",
        courierLabel: "Role-scoped cashier approval",
        outcomeSummary:
          "Dual-currency totals and loyalty points calculate automatically on every order.",
      },
      {
        id: "dispatch",
        title: "Courier dispatch",
        subtitle: "Ledger synced",
        statusLabel: "Delivered",
        statusType: "green",
        customerName: "Vanna Lim",
        customerHandle: "@vannalim · WhatsApp",
        customerMessage: "Boxes arrived on time, thank you!",
        botReply:
          "Delivered via CE Express. Your VIP loyalty balance now shows 960 points.",
        branchLabel: "Phnom Penh · BKK1",
        itemSummary: "Cold brew concentrate × 12 boxes",
        totalLabel: "$129.60",
        secondaryTotalLabel: "531,360 ៛",
        courierLabel: "CE Express · Zero commission fee",
        outcomeSummary:
          "Completed orders update revenue, branch stock, and audit logs in real time.",
      },
    ],
  },
] as const

export interface LandingFaqItem {
  id: string
  question: string
  answer: string
  codeHint?: string
}

export const LANDING_FAQS: readonly LandingFaqItem[] = [
  {
    id: "commission",
    question: "Does HangBong charge a fee per order?",
    answer:
      "No. Every tier charges zero per-order commission on your store sales. You pay only your flat monthly or yearly plan.",
  },
  {
    id: "currencies",
    question: "Can my storefront display both USD and KHR pricing?",
    answer:
      "Yes. Set prices in USD or KHR and show dual-currency totals across your Mini App catalog, chat order drafts, and printed counter receipts.",
  },
  {
    id: "bilingual",
    question: "Can customers browse in both Khmer and English?",
    answer:
      "Yes. Product titles, category filters, checkout labels, and quick replies support Khmer and English side by side so shoppers switch languages cleanly inside the Mini App.",
  },
  {
    id: "channels",
    question: "How do Telegram, Messenger, Instagram, and WhatsApp connect?",
    answer:
      "All four messaging channels route into one unified inbox. Staff can inspect customer order history, apply saved slash replies, and share order tracking links without leaving the thread.",
    codeHint: "/track",
  },
  {
    id: "holds",
    question: "How does cart inventory hold prevent overselling?",
    answer:
      "When a buyer starts checkout, HangBong places a timed 15-minute reservation on branch SKU quantities. If an order is cancelled or expires, held stock releases automatically.",
  },
  {
    id: "rbac",
    question: "Can different store branches have separate staff permissions?",
    answer:
      "Yes. Assign role-scoped permissions across owners, branch managers, and cashiers so each team member sees only their assigned branch inventory, orders, and reports.",
  },
  {
    id: "couriers",
    question: "Which local delivery couriers are built in?",
    answer:
      "HangBong includes pre-configured presets for J&T Express, Vireak Buntham, GrabExpress, CE Express, Kerry Express, and Cambodia Post, along with shareable public tracking links.",
  },
  {
    id: "free-tier",
    question: "Can I start free before upgrading?",
    answer:
      "Yes. Launch on the Free plan with 1 store branch, up to 20 active products, 2 staff seats, and your bilingual Telegram Mini App storefront.",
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
    summary: "Launch your first Telegram storefront with bilingual catalog and tracking.",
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
    summary: "Daily single-branch operations with automated order workflows.",
    monthlyUsd: 15,
    yearlyUsd: 12,
    yearlyTotalUsd: 144,
    ctaLabel: "Choose Starter",
    features: [
      "1 store branch",
      "Up to 100 active products",
      "5 staff seats & 5 broadcasts/mo",
      "Automated order & stock alerts",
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
      "Multi-branch counters route Telegram tickets straight to kitchen queues with live branch stock sync.",
    merchants: "Roast & Co. BKK1 · Mekong Bakehouse",
    settlement: "Live branch order sync",
  },
  {
    id: "siem-reap",
    name: "Siem Reap",
    coordinates: "13.36°N · 103.86°E",
    specialty: "Boutique craft and hospitality",
    summary:
      "Bilingual Khmer and English Mini App menus let visitors browse catalogs and order directly inside Telegram.",
    merchants: "Pub Street Roastery · Krama Atelier",
    settlement: "USD & KHR dual pricing",
  },
  {
    id: "battambang",
    name: "Battambang",
    coordinates: "13.10°N · 103.20°E",
    specialty: "Provincial branches and stock sync",
    summary:
      "Local cashiers confirm counter slips while headquarters keeps SKU pricing and reporting centralized.",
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
      "Real-time order confirmation routes pickup and ferry-port delivery tickets in seconds.",
    merchants: "Coastal Telegram storefronts",
    settlement: "Instant order confirmation",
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
