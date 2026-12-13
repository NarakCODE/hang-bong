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

export type HeroWorkflowStepId = "checkout" | "khqr" | "dispatch"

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
    id: "checkout",
    label: "Mini App checkout",
    mobileLabel: "Checkout",
    orderStatus: "Held · 15m",
    badgeType: "amber",
    stepIndex: 0,
    botEvent: "Opened bilingual Mini App cart",
    botDetail: "Reserved 2 items at BKK1 branch for 15 minutes",
    courierLine: "Pickup or BKK1 courier selected",
  },
  {
    id: "khqr",
    label: "KHQR settled",
    mobileLabel: "KHQR",
    orderStatus: "Paid · 1.4s",
    badgeType: "green",
    stepIndex: 1,
    botEvent: "Bakong KHQR verified via ABA",
    botDetail: "Matched $24.50 (100,450 ៛) automatically without screenshots",
    courierLine: "Receipt pushed to @roastbkk1_bot",
  },
  {
    id: "dispatch",
    label: "Order & dispatch",
    mobileLabel: "Dispatch",
    orderStatus: "In transit",
    badgeType: "blue",
    stepIndex: 2,
    botEvent: "Queued ticket #1048 & courier tracking",
    botDetail: "BKK1 stock deducted and GrabExpress link shared in chat",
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
  { name: "Bakong KHQR dynamic QR", detail: "USD & KHR" },
  { name: "Branch inventory ledger", detail: "Multi-store" },
  { name: "Broadcast scheduler", detail: "Targeted" },
  { name: "Cart stock holds", detail: "15 min TTL" },
  { name: "Category storefront tabs", detail: "Bilingual" },
  { name: "Courier rate presets", detail: "6 carriers" },
  { name: "Customer CRM segments", detail: "Auto-capture" },
  { name: "Daily finance summaries", detail: "Real-time" },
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
  { name: "Unified payment links", detail: "ABA · Wing" },
  { name: "WhatsApp thread routing", detail: "Omnichannel" },
] as const

export type ChannelConnectId = "telegram" | "messenger" | "instagram" | "whatsapp"

export interface ChannelConnectFile {
  id: "trigger" | "order" | "settlement"
  filename: string
  subtitle: string
  format: string
  snippet: string
  checkLabel: string
  checkCommand: string
}

export interface ChannelConnectSpec {
  id: ChannelConnectId
  name: string
  shortSummary: string
  endpointLabel: string
  files: readonly ChannelConnectFile[]
}

export const CHANNEL_CONNECT_SPECS: readonly ChannelConnectSpec[] = [
  {
    id: "telegram",
    name: "Telegram",
    shortSummary:
      "Launch a bilingual Khmer and English Mini App directly from your bot menu and settle orders with Bakong KHQR.",
    endpointLabel: "t.me/roastbkk1_bot/shop",
    files: [
      {
        id: "trigger",
        filename: "bot-menu.json",
        subtitle: "Mini App entry",
        format: "JSON",
        snippet: `{
  "bot": "@roastbkk1_bot",
  "miniApp": "https://hangbong.com/s/roast-bkk1",
  "locales": ["km", "en"],
  "captureOnStart": true
}`,
        checkLabel: "Customer entry",
        checkCommand: "/start -> Opens Mini App catalog with auto-captured Telegram ID",
      },
      {
        id: "order",
        filename: "order-draft.json",
        subtitle: "15m stock hold",
        format: "JSON",
        snippet: `{
  "orderRef": "#1048",
  "branch": "phnom-penh-bkk1",
  "items": [
    { "sku": "ROAST-250", "qty": 2, "amountUsd": 18.00 },
    { "sku": "LATTE-BOX", "qty": 1, "amountUsd": 6.50 }
  ],
  "holdExpiresIn": "15m"
}`,
        checkLabel: "Stock guard",
        checkCommand: "Reserve SKU stock at checkout before payment completes",
      },
      {
        id: "settlement",
        filename: "khqr-verify.json",
        subtitle: "Bakong poller",
        format: "JSON",
        snippet: `{
  "provider": "bakong-khqr",
  "currencies": ["USD", "KHR"],
  "amountUsd": 24.50,
  "amountKhr": 100450,
  "status": "PAID",
  "courier": "grab-express"
}`,
        checkLabel: "Verification",
        checkCommand: "Auto-confirmed across ABA, ACLEDA, and Wing in seconds",
      },
    ],
  },
  {
    id: "messenger",
    name: "Messenger",
    shortSummary:
      "Reply to Facebook Page messages alongside Telegram threads and send one-tap KHQR payment links inside chat.",
    endpointLabel: "Page inbox -> Order #1047",
    files: [
      {
        id: "trigger",
        filename: "page-webhook.json",
        subtitle: "Page routing",
        format: "JSON",
        snippet: `{
  "channel": "messenger",
  "page": "Roast & Co. BKK1",
  "quickReplyPrefix": "/",
  "autoLinkCustomer": true
}`,
        checkLabel: "Inbox route",
        checkCommand: "Incoming Page DMs arrive in the unified SSE inbox queue",
      },
      {
        id: "order",
        filename: "chat-cart.json",
        subtitle: "Inline draft",
        format: "JSON",
        snippet: `{
  "customer": "Dara Sok",
  "channel": "messenger",
  "orderRef": "#1047",
  "draftTotalUsd": 18.00,
  "paymentLink": "https://hangbong.com/pay/tok_1047"
}`,
        checkLabel: "Order draft",
        checkCommand: "Build itemized cart from sidebar and send KHQR link in chat",
      },
      {
        id: "settlement",
        filename: "dispatch-link.json",
        subtitle: "Courier tracking",
        format: "JSON",
        snippet: `{
  "orderRef": "#1047",
  "khqrStatus": "PAID",
  "courierPreset": "jnt-express",
  "trackingUrl": "https://hangbong.com/track/tok_1047"
}`,
        checkLabel: "Fulfillment",
        checkCommand: "Public tracking URL posted automatically after dispatch",
      },
    ],
  },
  {
    id: "instagram",
    name: "Instagram",
    shortSummary:
      "Turn Instagram story replies and product DMs into tracked branch orders with instant payment confirmation.",
    endpointLabel: "IG Business -> Order #1045",
    files: [
      {
        id: "trigger",
        filename: "ig-dm-sync.json",
        subtitle: "Story & DM",
        format: "JSON",
        snippet: `{
  "channel": "instagram",
  "account": "@roastbkk1",
  "syncStoryMentions": true,
  "assignBranch": "siem-reap"
}`,
        checkLabel: "Thread sync",
        checkCommand: "Story replies link straight to catalog SKUs in sidebar",
      },
      {
        id: "order",
        filename: "variant-pick.json",
        subtitle: "Catalog picker",
        format: "JSON",
        snippet: `{
  "customer": "Sreymom Keo",
  "branch": "siem-reap",
  "currency": "USD",
  "totalUsd": 42.00,
  "courierFeeUsd": 1.50
}`,
        checkLabel: "Branch stock",
        checkCommand: "Deducted from Siem Reap inventory without overselling",
      },
      {
        id: "settlement",
        filename: "waybill-ready.json",
        subtitle: "Provincial courier",
        format: "JSON",
        snippet: `{
  "orderRef": "#1045",
  "courier": "vireak-buntham",
  "status": "PACKED",
  "receiptLocale": "km"
}`,
        checkLabel: "Dispatch",
        checkCommand: "Bilingual dispatch ticket ready for provincial courier handoff",
      },
    ],
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    shortSummary:
      "Keep wholesale and VIP buyer conversations connected to the same stock, CRM segments, and KHQR settlement ledger.",
    endpointLabel: "WhatsApp -> VIP CRM",
    files: [
      {
        id: "trigger",
        filename: "wa-routing.json",
        subtitle: "VIP thread",
        format: "JSON",
        snippet: `{
  "channel": "whatsapp",
  "segment": "VIP",
  "sharedCustomerProfile": true,
  "slashReplies": ["/khqr", "/hours", "/track"]
}`,
        checkLabel: "Slash reply",
        checkCommand: "Type / in composer to insert saved Khmer or English replies",
      },
      {
        id: "order",
        filename: "wholesale-draft.json",
        subtitle: "Dual currency",
        format: "JSON",
        snippet: `{
  "orderRef": "#1049",
  "currencyDisplay": "USD_AND_KHR",
  "loyaltyPointsEarned": 120,
  "couponApplied": "VIP10"
}`,
        checkLabel: "Loyalty",
        checkCommand: "CRM points and coupon balances update on paid settlement",
      },
      {
        id: "settlement",
        filename: "audit-ledger.json",
        subtitle: "Finance sync",
        format: "JSON",
        snippet: `{
  "orderRef": "#1049",
  "commissionFeeUsd": 0,
  "settledVia": "Bakong KHQR",
  "auditRole": "cashier"
}`,
        checkLabel: "Ledger",
        checkCommand: "Zero per-order commission recorded in immutable audit trail",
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
      "No. Every tier charges zero per-order commission on Bakong KHQR or cash-on-delivery sales. You pay only your flat monthly or yearly plan.",
  },
  {
    id: "banks",
    question: "Which Cambodian banks work with Bakong KHQR?",
    answer:
      "Customers can scan dynamic USD or KHR QR codes from ABA, ACLEDA, Wing, and any Bakong-participating bank app. Settlement status updates automatically without checking bank screenshots.",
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
      "All four messaging channels route into one unified inbox. Staff can inspect customer order history, apply saved slash replies, and attach KHQR payment links without leaving the thread.",
    codeHint: "/khqr",
  },
  {
    id: "holds",
    question: "How does cart inventory hold prevent overselling?",
    answer:
      "When a buyer starts checkout, HangBong places a timed 15-minute reservation on branch SKU quantities. If payment expires, held stock releases automatically.",
  },
  {
    id: "rbac",
    question: "Can different store branches have separate staff permissions?",
    answer:
      "Yes. Assign role-scoped permissions across owners, branch managers, and cashiers so each team member sees only their assigned branch inventory, orders, and payouts.",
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
