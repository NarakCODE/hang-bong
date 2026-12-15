import { getBusinessPreset, type StoreRole } from "@hangbong/contracts"

import type { StoreRecord as ApiStoreRecord } from "@/lib/api/schemas"
import { hasStorePermission } from "@/lib/hangbong-types"
import type { StoreMembership } from "@/lib/models/workspace"

export type StoreStatusFilter = "all" | "needs_setup" | "active" | "draft"

export interface StoresSummary {
  total: number
  ownedCount: number
  botConnected: number
  paymentReady: number
  needsSetupCount: number
  activeCount: number
  draftCount: number
}

export function isStorePaymentConfigured(
  store: Pick<
    StoreMembership,
    "paymentMode" | "staticQrImageUrl" | "bakongAccountId"
  >
): boolean {
  if (store.paymentMode === "static_qr") {
    return Boolean(store.staticQrImageUrl?.trim())
  }
  return store.bakongAccountId.trim().length > 0
}

export function isStoreNeedsSetup(
  store: Pick<
    StoreMembership,
    "botConnected" | "paymentMode" | "staticQrImageUrl" | "bakongAccountId"
  >
): boolean {
  return !store.botConnected || !isStorePaymentConfigured(store)
}

export function computeStoresSummary(
  stores: readonly StoreMembership[]
): StoresSummary {
  let ownedCount = 0
  let botConnected = 0
  let paymentReady = 0
  let needsSetupCount = 0
  let activeCount = 0
  let draftCount = 0

  for (const store of stores) {
    if (store.role === "owner") ownedCount += 1
    if (store.botConnected) botConnected += 1
    if (isStorePaymentConfigured(store)) paymentReady += 1
    if (isStoreNeedsSetup(store)) needsSetupCount += 1
    if (store.status === "active") activeCount += 1
    if (store.status === "draft") draftCount += 1
  }

  return {
    total: stores.length,
    ownedCount,
    botConnected,
    paymentReady,
    needsSetupCount,
    activeCount,
    draftCount,
  }
}

export function filterManagedStores(
  stores: readonly StoreMembership[],
  filters: {
    query: string
    status: StoreStatusFilter
    role: StoreRole | "all"
  }
): StoreMembership[] {
  const needle = filters.query.trim().toLowerCase()
  return stores.filter((store) => {
    if (filters.status === "needs_setup" && !isStoreNeedsSetup(store)) {
      return false
    }
    if (filters.status === "active" && store.status !== "active") {
      return false
    }
    if (filters.status === "draft" && store.status !== "draft") {
      return false
    }
    if (filters.role !== "all" && store.role !== filters.role) {
      return false
    }
    if (!needle) return true
    const presetLabel = getBusinessPreset(store.businessType).label.toLowerCase()
    const haystacks = [
      store.name.toLowerCase(),
      store.slug.toLowerCase(),
      (store.location ?? "").toLowerCase(),
      (store.botUsername ?? "").toLowerCase(),
      presetLabel,
    ]
    return haystacks.some((value) => value.includes(needle))
  })
}

export function slugifyStoreName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
}

export function canEditStoreBasics(
  role: StoreRole,
  isImpersonating: boolean
): boolean {
  return !isImpersonating && hasStorePermission(role, "settings:payment")
}

export function storeRecordToMembership(
  record: ApiStoreRecord,
  role: StoreRole
): StoreMembership {
  return {
    id: record.id,
    name: record.name,
    slug: record.slug,
    location: record.location,
    locationDetail: record.locationDetail ?? null,
    currency: record.currency,
    status: record.status,
    businessType: record.businessType,
    onboardingMeta: record.onboardingMeta,
    logoUrl: record.logoUrl,
    supportHandle: record.supportHandle,
    botUsername: record.botUsername,
    botConnected: record.botConnected,
    webhookConfigured: record.webhookConfigured,
    uiConfig: record.uiConfig,
    aiAutoReplyConfig: record.aiAutoReplyConfig,
    bakongAccountId: record.paymentConfig.bakongAccountId,
    paymentMode: record.paymentConfig.mode,
    staticQrImageUrl: record.paymentConfig.staticQrImageUrl ?? null,
    plan: record.entitlement.plan,
    maxProducts: record.entitlement.maxProducts,
    role,
  }
}
