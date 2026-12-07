import {
  defaultAiAutoReplyConfig,
  type AiAutoReplyConfig,
  type BusinessType,
  type OnboardingMeta,
  type PaymentMode as ApiPaymentMode,
  type StoreRole,
  type StructuredLocationSnapshotDto,
  type UiConfig,
} from "@hangbong/contracts"

import {
  getStoreLogoUrl,
  type PaymentMode,
  type StoreWorkspace,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

export type StoreMembership = {
  id: string
  name: string
  slug: string
  location: string | null
  locationDetail?: StructuredLocationSnapshotDto | null
  currency: "USD" | "KHR"
  status: "draft" | "active" | "suspended"
  businessType?: BusinessType
  onboardingMeta?: OnboardingMeta
  logoUrl: string | null
  supportHandle: string | null
  botUsername: string | null
  botConnected: boolean
  webhookConfigured: boolean
  uiConfig: UiConfig
  aiAutoReplyConfig?: AiAutoReplyConfig
  bakongAccountId: string
  paymentMode: ApiPaymentMode
  staticQrImageUrl?: string | null
  plan: "free" | "starter" | "growth" | "pro"
  maxProducts: number
  role: StoreRole
}

const PLAN_LABEL = {
  free: "Free",
  starter: "Starter",
  growth: "Growth",
  pro: "Pro",
} as const

function uiPaymentMode(mode: ApiPaymentMode): PaymentMode {
  if (mode === "dynamic_qr_api") return "dynamic_khqr_pro"
  return mode
}

export function membershipToWorkspace(
  membership: StoreMembership,
  dismissed: boolean
): StoreWorkspace {
  return {
    id: membership.id,
    name: membership.name,
    slug: membership.slug,
    location: membership.location ?? "",
    locationDetail: membership.locationDetail ?? null,
    logoUrl: toSafeMediaUrl(membership.logoUrl) || getStoreLogoUrl(membership.slug),
    currency: membership.currency,
    businessType: membership.businessType ?? "general_retail",
    onboardingMeta: membership.onboardingMeta,
    plan: PLAN_LABEL[membership.plan],
    maxProducts: membership.maxProducts,
    botUsername: membership.botUsername ?? "",
    botConnected: membership.botConnected,
    webhookHealthy: membership.webhookConfigured,
    supportHandle: membership.supportHandle ?? "",
    paymentMode: uiPaymentMode(membership.paymentMode),
    bakongAccountId: membership.bakongAccountId,
    staticQrImageUrl: membership.staticQrImageUrl ?? "",
    kycStatus: membership.bakongAccountId.trim() ? "pending" : "unsubmitted",
    onboarding: {
      basicsDone: true,
      botDone: membership.botConnected,
      khqrDone:
        membership.paymentMode === "static_qr"
          ? Boolean(membership.staticQrImageUrl?.trim())
          : membership.bakongAccountId.trim().length > 0,
      dismissed:
        dismissed || Boolean(membership.onboardingMeta?.dismissedAt),
    },
    uiConfig: membership.uiConfig,
    aiAutoReplyConfig:
      membership.aiAutoReplyConfig ?? defaultAiAutoReplyConfig(),
  }
}
