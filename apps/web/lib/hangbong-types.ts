import type { AppLocale } from "@/src/i18n/config"

export type Locale = AppLocale
export type Currency = "USD" | "KHR"

import {
  convertMinorWithRate,
  hasConfiguredKhqr,
  hasStorePermission,
  type AiAutoReplyConfig,
  type BusinessType,
  type OnboardingMeta,
  type OrderPaymentProofDto,
  type StorePermission,
  type StoreRole,
  type StructuredLocationSnapshotDto,
} from "@hangbong/contracts"
import { toSafeMediaUrl } from "@/lib/media-url"

export { hasStorePermission, type StorePermission, type StoreRole }

export const STORE_ROLE_META: Record<
  StoreRole,
  { label: string; summary: string }
> = {
  owner: {
    label: "Owner",
    summary:
      "Full access to orders, catalog, team, bot token, KHQR payment settings, and billing.",
  },
  manager: {
    label: "Manager",
    summary:
      "Manages orders, catalog, stock, builder, and staff below manager. Cannot edit bot or KHQR settings.",
  },
  cashier: {
    label: "Cashier",
    summary:
      "Can view orders and approve KHQR slips. Cannot change bank QR or edit products.",
  },
  fulfillment: {
    label: "Fulfillment",
    summary:
      "Views paid orders to pack and deliver, and can adjust stock quantities.",
  },
  catalog_editor: {
    label: "Catalog editor",
    summary:
      "Can edit products, categories, and the storefront builder. Cannot view orders or payments.",
  },
}

export type OrderStatus =
  | "awaiting_verification"
  | "pending_payment"
  | "partially_paid"
  | "paid"
  | "preparing"
  | "shipped"
  | "ready_for_pickup"
  | "completed"
  | "partially_refunded"
  | "refunded"
  | "rejected"
  | "expired"

export type CodStatus = "unpaid" | "collected" | "failed"

interface OrderItem {
  id: string
  productId: string | null
  variantId: string | null
  sku?: string | null
  name: string
  variantTitle: string
  quantity: number
  unitPriceMinor: number
  itemNote?: string | null
}

interface OrderPaymentSlip {
  bankName: string
  reference: string
  transferredAt: string
  transferredMinor: number
  senderAccount: string
  verifiedBy?: string
  verifiedAt?: string
  rejectionReason?: string
  proofId?: string
  duplicateSlipCount?: number
  status?: OrderPaymentProofDto["status"]
}

export interface OrderRecord {
  id: string
  orderNumber: string
  createdAt: string
  status: OrderStatus
  paymentStatus?: string
  fulfillmentStatus?: string
  origin?: string
  currency: Currency
  customerName: string
  telegramHandle: string
  telegramUserId?: number | null
  customerAvatarUrl?: string | null
  customerLanguage?: string
  phone: string
  address: string
  deliveryLocation?: StructuredLocationSnapshotDto | null
  note?: string
  items: OrderItem[]
  subtotalMinor: number
  discountMinor?: number
  deliveryFeeMinor: number
  totalMinor: number
  paidMinor?: number
  refundedMinor?: number
  exchangeRateKhr?: number
  codStatus?: CodStatus | null
  deliveryZoneId?: string | null
  deliveryZoneName?: string | null
  fulfillmentMode?: "delivery" | "pickup"
  deliveryProviderId?: string | null
  deliveryProviderCode?: string | null
  deliveryProviderName?: string | null
  deliveryProviderNameKm?: string | null
  deliveryRateId?: string | null
  deliveryRateName?: string | null
  deliveryRateNameKm?: string | null
  deliveryFeeCollectionMode?: "included_in_order" | "pay_to_courier"
  deliveryFeeSource?: string
  courierPayableFeeMinor?: number
  trackingNumber?: string | null
  trackingUrl?: string | null
  trackingToken?: string | null
  sourcePost?: {
    plannedPostId: string | null
    channelPostId: string | null
    network: "telegram" | "facebook" | "instagram" | "tiktok"
    productName: string
    productNameKm: string
    externalPostId: string | null
  } | null
  paymentMethod: "khqr_slip" | "khqr_dynamic" | "aba_payway" | "cod" | "wallet"
  paidAt?: string
  printCount?: number
  printedAt?: string | null
  parcelLabelPrintCount?: number
  parcelLabelPrintedAt?: string | null
  receiptPrintCount?: number
  receiptPrintedAt?: string | null
  khqrString?: string | null
  khqrImageUrl?: string | null
  slipImageUrl?: string | null
  qrAccountId?: string | null
  qrBankName?: string | null
  qrAccountName?: string | null
  qrCurrency?: Currency | null
  qrInstructions?: string | null
  paymentReference?: string | null
  latestProof?: OrderPaymentProofDto | null
  slip?: OrderPaymentSlip
}

export interface ProductVariant {
  id: string
  title: string
  sku: string
  priceMinor: number
  onHand: number
  reserved: number
  lowStockThreshold: number
  barcode?: string | null
  liveCode?: string | null
}

export interface ProductRecord {
  id: string
  name: string
  nameKm: string
  categoryId: string
  description: string
  active: boolean
  imageLabel: string
  imageUrl?: string | null
  galleryUrls?: string[]
  telegramChannelMessageId?: number | null
  telegramChannelPostedAt?: string | null
  variants: ProductVariant[]
}

export interface CategoryRecord {
  id: string
  parentId?: string | null
  name: string
  nameKm: string
  active: boolean
  order: number
}

export type StockAdjustmentReason =
  "Restock" | "Damaged" | "Recount" | "Return" | "Order deduction"

export interface StockHistoryEntry {
  id: string
  productId: string
  variantId: string
  productName: string
  variantTitle: string
  delta: number
  resultingAvailable: number
  reason: StockAdjustmentReason
  note?: string
  actor: string
  createdAt: string
}

type ProductLayoutMode = "grid_2col" | "list_compact" | "featured_cards"
export type RadiusStyle = "sharp" | "rounded" | "pill"
export type AccentPreset = "cobalt" | "green" | "orange" | "amber" | "purple"

export interface StorefrontUiConfig {
  displayName: string
  tagline: string
  announcement: string
  showAnnouncement: boolean
  coverImageUrl?: string | null
  accentPreset: AccentPreset
  productLayout: ProductLayoutMode
  radius: RadiusStyle
  outOfStockBehavior: "show_badge" | "hide"
  checkoutFields: {
    phone: boolean
    address: boolean
    note: boolean
  }
}

export interface StaffMember {
  id: string
  name: string
  email: string
  avatarUrl?: string | null
  role: StoreRole
  telegramHandle?: string
  telegramLinked: boolean
  receiveOrderAlerts: boolean
}

export type PaymentMode = "static_qr" | "emvco_khqr" | "dynamic_khqr_pro"

/**
 * True when checkout can show a KHQR. Shops upload their own QR image; a store
 * set up before that keeps the codes made from its Bakong account until then.
 */
export function hasPaymentQr(store: {
  paymentMode: string
  staticQrImageUrl?: string | null
  bakongAccountId: string
}): boolean {
  return hasConfiguredKhqr({
    mode: store.paymentMode,
    staticQrImageUrl: store.staticQrImageUrl,
    bakongAccountId: store.bakongAccountId,
  })
}

export type OnboardingStepId = "password" | "store" | "business_type" | "bot"

export interface OwnerProfile {
  name: string
  contact: string
  avatarUrl?: string | null
  telegramLinked: boolean
  telegramHandle?: string
  receiveOrderAlerts: boolean
}

export interface StoreWorkspace {
  id: string
  name: string
  slug: string
  location: string
  locationDetail?: StructuredLocationSnapshotDto | null
  logoUrl: string
  currency: Currency
  businessType?: BusinessType
  onboardingMeta?: OnboardingMeta
  plan: "Free" | "Starter" | "Growth" | "Pro"
  maxProducts: number
  walletEnabled?: boolean
  botUsername: string
  botConnected: boolean
  webhookHealthy: boolean
  supportHandle: string
  telegramChannelId?: string
  paymentMode: PaymentMode
  bakongAccountId: string
  accountInformation?: string
  acquiringBank?: string
  staticQrImageUrl?: string
  kycStatus: "verified" | "pending" | "unsubmitted"
  onboarding: {
    basicsDone: boolean
    botDone: boolean
    khqrDone: boolean
    dismissed: boolean
  }
  uiConfig: StorefrontUiConfig
  aiAutoReplyConfig: AiAutoReplyConfig
}

export function getStoreLogoUrl(seed: string): string {
  const normalized = seed.trim() || "Felix"
  return `https://api.dicebear.com/11.x/glass/svg?seed=${encodeURIComponent(normalized)}`
}

export function getUserAvatarUrl(seed: string | number): string {
  const normalized = String(seed).trim() || "user"
  return `https://api.dicebear.com/11.x/jonna/svg?seed=${encodeURIComponent(normalized)}`
}

export function resolveUserAvatarUrl(
  url: string | null | undefined,
  seed: string | number
): string {
  return toSafeMediaUrl(url) ?? getUserAvatarUrl(seed)
}

/** Rate for the dashboard's display-currency toggle (4,000 KHR = $1.00). */
const USD_TO_KHR_RATE = 4000

/** Converts minor units between USD cents and riels at the display rate. */
export function convertDisplayMinor(
  amountMinor: number,
  to: Currency,
  from: Currency
): number {
  return from === to
    ? amountMinor
    : convertMinorWithRate(amountMinor, from, USD_TO_KHR_RATE).amountMinor
}

/**
 * Formats minor units (USD cents or whole riels). Amounts are taken to be in
 * `currency` already; pass `sourceCurrency` when `currency` is only the
 * dashboard's display currency, so the amount is converted first.
 */
export function formatMoney(
  amountMinor: number,
  currency: Currency,
  sourceCurrency: Currency = currency
): string {
  const safe = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0
  const minor = convertDisplayMinor(safe, currency, sourceCurrency)
  if (currency === "KHR") {
    return `${minor.toLocaleString("en-US")}\u2009៛`
  }
  return `$${(minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export const NAV_LABELS: Record<
  Locale,
  {
    inbox: string
    live: string
    overview: string
    orders: string
    customers: string
    quickReplies: string
    finance: string
    products: string
    categories: string
    marketing: string
    posts: string
    builder: string
    automation: string
    autoReplies: string
    broadcasts: string
    stores: string
    team: string
    billing: string
    settings: string
    more: string
  }
> = {
  en: {
    inbox: "Inbox",
    live: "Live",
    overview: "Overview",
    orders: "Orders",
    customers: "Customers",
    quickReplies: "Quick replies",
    finance: "Finance",
    products: "Products",
    categories: "Categories",
    marketing: "Marketing",
    posts: "Posts",
    builder: "Chat bot",
    automation: "Automation",
    autoReplies: "Auto-replies",
    broadcasts: "Broadcasts",
    stores: "Stores",
    team: "Team",
    billing: "Billing",
    settings: "Settings",
    more: "More",
  },
  km: {
    inbox: "ប្រអប់សារ",
    live: "លក់ផ្ទាល់",
    overview: "ទិដ្ឋភាពទូទៅ",
    orders: "ការបញ្ជាទិញ",
    customers: "អតិថិជន",
    quickReplies: "ចម្លើយរហ័ស",
    finance: "ហិរញ្ញវត្ថុ",
    products: "ផលិតផល",
    categories: "ប្រភេទទំនិញ",
    marketing: "ទីផ្សារ",
    posts: "ការផុស",
    builder: "ឆាតបូត",
    automation: "ស្វ័យប្រវត្តិកម្ម",
    autoReplies: "ឆ្លើយតបស្វ័យប្រវត្តិ",
    broadcasts: "ផ្ញើសារជាក្រុម",
    stores: "ហាងទាំងអស់",
    team: "ក្រុមការងារ",
    billing: "គម្រោងសេវា",
    settings: "ការកំណត់",
    more: "បន្ថែម",
  },
}
