import type { KnownPlatformAuditAction } from "@/lib/admin-types"
import type { ChipTone } from "@/lib/chip-color"

export interface AuditActionMeta {
  label: string
  shortLabel: string
  type: ChipTone
}

export const AUDIT_ACTION_META: Record<
  KnownPlatformAuditAction,
  AuditActionMeta
> = {
  "store.suspend": {
    label: "store.suspend",
    shortLabel: "Suspended",
    type: "red",
  },
  "store.reactivate": {
    label: "store.reactivate",
    shortLabel: "Reactivated",
    type: "green",
  },
  "store.entitlement": {
    label: "store.entitlement",
    shortLabel: "Entitlement",
    type: "blue",
  },
  "store.plan_activated": {
    label: "store.plan_activated",
    shortLabel: "Plan activated",
    type: "green",
  },
  "store.impersonate": {
    label: "store.impersonate",
    shortLabel: "Impersonation",
    type: "amber",
  },
  "store.impersonate_revoked": {
    label: "store.impersonate_revoked",
    shortLabel: "Impersonation ended",
    type: "gray",
  },
  "store.webhook_resync": {
    label: "store.webhook_resync",
    shortLabel: "Webhook sync",
    type: "cyan",
  },
  "store.logo_sync": {
    label: "store.logo_sync",
    shortLabel: "Logo sync",
    type: "cyan",
  },
  "store.cover_updated": {
    label: "store.cover_updated",
    shortLabel: "Cover updated",
    type: "cyan",
  },
  "store.cover_removed": {
    label: "store.cover_removed",
    shortLabel: "Cover removed",
    type: "gray",
  },
  "kyc.approved": {
    label: "kyc.approved",
    shortLabel: "KYC approved",
    type: "green",
  },
  "kyc.rejected": {
    label: "kyc.rejected",
    shortLabel: "KYC rejected",
    type: "red",
  },
  "platform_qr.create": {
    label: "platform_qr.create",
    shortLabel: "Platform QR added",
    type: "blue",
  },
  "platform_qr.update": {
    label: "platform_qr.update",
    shortLabel: "Platform QR updated",
    type: "blue",
  },
  "platform_qr.archive": {
    label: "platform_qr.archive",
    shortLabel: "Platform QR archived",
    type: "amber",
  },
  "subscription_plan.update": {
    label: "subscription_plan.update",
    shortLabel: "Plan updated",
    type: "blue",
  },
  "subscription.payment_approved": {
    label: "subscription.payment_approved",
    shortLabel: "Subscription approved",
    type: "green",
  },
  "subscription.payment_rejected": {
    label: "subscription.payment_rejected",
    shortLabel: "Subscription rejected",
    type: "red",
  },
  "subscription.reminder_sent": {
    label: "subscription.reminder_sent",
    shortLabel: "Subscription reminder sent",
    type: "blue",
  },
  "subscription.upgrade_requested": {
    label: "subscription.upgrade_requested",
    shortLabel: "Plan change requested",
    type: "amber",
  },
  "user.approval_approved": {
    label: "user.approval_approved",
    shortLabel: "Merchant authorized",
    type: "green",
  },
  "user.approval_rejected": {
    label: "user.approval_rejected",
    shortLabel: "Merchant rejected",
    type: "red",
  },
  "user.approval_pending": {
    label: "user.approval_pending",
    shortLabel: "Marked pending",
    type: "amber",
  },
  "user.approval_email_super_admin": {
    label: "user.approval_email_super_admin",
    shortLabel: "Super admin notified",
    type: "cyan",
  },
  "user.plan_assigned": {
    label: "user.plan_assigned",
    shortLabel: "Launch plan assigned",
    type: "blue",
  },
  "user.sessions_revoked": {
    label: "user.sessions_revoked",
    shortLabel: "Sessions revoked",
    type: "red",
  },
  "outbox.dead_letter.requeue": {
    label: "outbox.dead_letter.requeue",
    shortLabel: "Outbox requeued",
    type: "amber",
  },
  "country_access.policy_updated": {
    label: "country_access.policy_updated",
    shortLabel: "Geo policy updated",
    type: "purple",
  },
  "country_access.policy_reset": {
    label: "country_access.policy_reset",
    shortLabel: "Geo policy reset",
    type: "amber",
  },
  "country_access.verification_token_issued": {
    label: "country_access.verification_token_issued",
    shortLabel: "Geo bypass issued",
    type: "cyan",
  },
}

export const AUDIT_ACTION_OPTIONS: readonly KnownPlatformAuditAction[] =
  Object.keys(AUDIT_ACTION_META) as KnownPlatformAuditAction[]

export function getAuditActionMeta(action: string): AuditActionMeta {
  if (action in AUDIT_ACTION_META) {
    return AUDIT_ACTION_META[action as KnownPlatformAuditAction]
  }
  return {
    label: action || "unknown",
    shortLabel: action || "Unknown action",
    type: "gray",
  }
}
