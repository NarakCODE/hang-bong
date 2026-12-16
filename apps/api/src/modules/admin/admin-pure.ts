import {
  ERROR_CODES,
  hasPlatformPermission,
  type AdminOverviewDto,
  type PlatformRole,
} from "@hangbong/contracts"

import { AppError } from "../../lib/errors.js"

export function resolveAdminOverviewScope(role: PlatformRole): {
  canManageUsers: boolean
  canReadBilling: boolean
  canReadAudit: boolean
} {
  return {
    canManageUsers: hasPlatformPermission(role, "users:manage"),
    canReadBilling: hasPlatformPermission(role, "billing:read"),
    canReadAudit: hasPlatformPermission(role, "audit:read"),
  }
}

export function convertOrderMinorToUsdMinor(
  currency: string,
  totalMinor: number
): number {
  return currency === "KHR" ? Math.round(totalMinor / 40) : totalMinor
}

export function aggregateAdminActivity24h(
  rows: ReadonlyArray<{
    currency: string
    orderCount: number
    totalMinorSum: string | number | null
  }>
): AdminOverviewDto["activity24h"] {
  let orders24h = 0
  let gmv24hMinorUsd = 0
  for (const row of rows) {
    const sumMinor = Number(row.totalMinorSum ?? 0)
    orders24h += row.orderCount
    gmv24hMinorUsd += convertOrderMinorToUsdMinor(row.currency, sumMinor)
  }
  return {
    orders24h: Math.max(0, orders24h),
    gmv24hMinorUsd: Math.max(0, gmv24hMinorUsd),
  }
}

export function aggregateAdminRevenue30d(
  rows: ReadonlyArray<{
    currency: string
    collectedMinor: string | number | null
    approvedCount: number
  }>
): NonNullable<AdminOverviewDto["revenue30d"]> {
  let usdMinor = 0
  let khrMinor = 0
  let approvedCount = 0
  for (const row of rows) {
    const collected = Number(row.collectedMinor ?? 0)
    if (row.currency === "USD") {
      usdMinor += collected
    } else if (row.currency === "KHR") {
      khrMinor += collected
    }
    approvedCount += row.approvedCount
  }
  return {
    usdMinor: Math.max(0, usdMinor),
    khrMinor: Math.max(0, khrMinor),
    approvedCount: Math.max(0, approvedCount),
  }
}

export function canRevokeImpersonationSession(input: {
  sessionAdminUserId: string
  actorUserId: string
  actorPlatformRole: PlatformRole
}): boolean {
  return (
    input.sessionAdminUserId === input.actorUserId ||
    input.actorPlatformRole === "super_admin"
  )
}

export function canRevokeUserSessions(input: {
  targetPlatformRole: PlatformRole
  actorPlatformRole: PlatformRole
}): boolean {
  return (
    input.targetPlatformRole !== "super_admin" ||
    input.actorPlatformRole === "super_admin"
  )
}

export function parseOptionalJsonBody(body: string): unknown {
  const raw = body.trim()
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, "Invalid JSON body")
  }
}

export function isEmptyHeaderlessBody(
  body: unknown,
  contentType: string | string[] | undefined
): boolean {
  return (body === null || body === undefined) && !contentType
}
