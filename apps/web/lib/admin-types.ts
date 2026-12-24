export type {
  AdminCountryAccessPolicyDto,
  AdminDeadLetterOutboxItemDto,
  AdminGeoVerificationTokenResultDto,
  AdminOverviewDto,
  CountryAccessMode,
  MarketCapability,
  StoreSubscriptionDto,
} from "@hangbong/contracts"

export type PlatformRole =
  | "platform_support"
  | "platform_admin"
  | "super_admin"

export {
  hasPlatformPermission,
  type PlatformPermission,
} from "@hangbong/contracts"

export const PLATFORM_ROLE_META: Record<
  PlatformRole,
  { label: string; summary: string }
> = {
  platform_support: {
    label: "Platform support",
    summary: "Read-only access to store directory and immutable audit logs.",
  },
  platform_admin: {
    label: "Platform admin",
    summary:
      "Manages store suspensions, plan entitlements, KYC approvals, and read-only impersonation.",
  },
  super_admin: {
    label: "Super admin",
    summary:
      "Full platform access including ownership transfers and internal admin user management.",
  },
}

export type AdminStoreStatus = "active" | "draft" | "suspended"
export type AdminPlanTier = "free" | "starter" | "growth" | "pro"
export type KhqrTier = "tier1" | "tier2"
type KycStatus = "verified" | "pending" | "rejected" | "unsubmitted"

interface WebhookDeliveryLog {
  id: string
  event: string
  statusCode: number
  latencyMs: number
  timestamp: string
}

export interface AdminStoreRecord {
  id: string
  name: string
  slug: string
  logoUrl?: string | null
  coverImageUrl?: string | null
  location: string
  ownerName: string
  ownerEmail: string
  botUsername: string
  botConnected: boolean
  webhookHealthy: boolean
  status: AdminStoreStatus
  suspendedReason?: string
  suspendedAt?: string
  plan: AdminPlanTier
  maxProducts: number
  productCount: number
  staffCount: number
  khqrTier: KhqrTier
  walletEnabled: boolean
  maskedBakongId: string
  kycStatus: KycStatus
  gmv24hMinorUsd: number
  orders24h: number
  subscription?: import("@hangbong/contracts").StoreSubscriptionDto | null
  createdAt: string
  recentWebhooks: WebhookDeliveryLog[]
}

export interface KycSubmissionRecord {
  id: string
  storeId: string
  storeName: string
  slug: string
  ownerName: string
  ownerEmail: string
  businessType: string
  registrationNo: string
  bakongAccountId: string
  bankName: string
  submittedAt: string
  status: "pending" | "approved" | "rejected"
  reviewedBy?: string
  reviewNote?: string
  documents: {
    label: string
    filename: string
    uploadedAt: string
  }[]
}

export type KnownPlatformAuditAction =
  | "store.suspend"
  | "store.reactivate"
  | "store.entitlement"
  | "store.plan_activated"
  | "store.impersonate"
  | "store.impersonate_revoked"
  | "store.webhook_resync"
  | "store.logo_sync"
  | "store.cover_updated"
  | "store.cover_removed"
  | "kyc.approved"
  | "kyc.rejected"
  | "platform_qr.create"
  | "platform_qr.update"
  | "platform_qr.archive"
  | "subscription_plan.update"
  | "subscription.payment_approved"
  | "subscription.payment_rejected"
  | "subscription.reminder_sent"
  | "subscription.upgrade_requested"
  | "user.approval_approved"
  | "user.approval_rejected"
  | "user.approval_pending"
  | "user.approval_email_super_admin"
  | "user.plan_assigned"
  | "user.sessions_revoked"
  | "outbox.dead_letter.requeue"
  | "country_access.policy_updated"
  | "country_access.policy_reset"
  | "country_access.verification_token_issued"

export type PlatformAuditAction = KnownPlatformAuditAction | (string & {})

export interface PlatformAuditLogRecord {
  id: string
  action: PlatformAuditAction
  actorEmail: string
  actorRole: PlatformRole
  storeId: string
  storeName: string
  requestId: string
  createdAt: string
  metadata: Record<string, unknown>
}

export interface ImpersonationSession {
  id: string
  storeId: string
  storeName: string
  storeLogoUrl?: string | null
  reason: string
  startedBy: string
  expiresAtMs: number
}
