import {
  hasPlatformPermission,
  hasStorePermission,
  type PlatformPermission,
  type PlatformRole,
  type StorePermission,
  type StoreRole,
} from "@hangbong/contracts"

type MerchantRule = {
  prefix: string
  exact?: boolean
  anyOf: readonly StorePermission[]
}

/** Longer prefixes are listed before `/dashboard` so overview stays exact. */
export const MERCHANT_ROUTE_RULES: readonly MerchantRule[] = [
  { prefix: "/dashboard/orders", anyOf: ["orders:view"] },
  { prefix: "/dashboard/products", anyOf: ["catalog:view"] },
  { prefix: "/dashboard/categories", anyOf: ["catalog:view"] },
  { prefix: "/dashboard/builder", anyOf: ["builder:edit"] },
  { prefix: "/dashboard/team", anyOf: ["team:view"] },
  {
    prefix: "/dashboard/settings",
    anyOf: ["settings:bot", "settings:payment", "settings:billing"],
  },
  { prefix: "/dashboard", exact: true, anyOf: ["analytics:view"] },
]

const MERCHANT_FALLBACKS = [
  "/dashboard/orders",
  "/dashboard/products",
  "/dashboard/categories",
  "/dashboard",
  "/dashboard/builder",
  "/dashboard/team",
  "/dashboard/settings",
] as const

type AdminRule = {
  prefix: string
  exact?: boolean
  permission: PlatformPermission
}

export const ADMIN_ROUTE_RULES: readonly AdminRule[] = [
  { prefix: "/admin/audit-logs", permission: "audit:read" },
  { prefix: "/admin/stores", permission: "stores:read" },
  { prefix: "/admin/kyc", permission: "stores:read" },
  { prefix: "/admin", exact: true, permission: "stores:read" },
]

function matches(pathname: string, prefix: string, exact?: boolean): boolean {
  if (exact) return pathname === prefix
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function merchantRouteAllowed(
  role: StoreRole,
  pathname: string
): boolean {
  const rule = MERCHANT_ROUTE_RULES.find((item) =>
    matches(pathname, item.prefix, item.exact)
  )
  if (!rule) return true
  return rule.anyOf.some((permission) => hasStorePermission(role, permission))
}

export function firstMerchantHref(role: StoreRole): string | null {
  return (
    MERCHANT_FALLBACKS.find((href) => merchantRouteAllowed(role, href)) ?? null
  )
}

export function adminRouteAllowed(
  role: PlatformRole,
  pathname: string
): boolean {
  const rule = ADMIN_ROUTE_RULES.find((item) =>
    matches(pathname, item.prefix, item.exact)
  )
  if (!rule) return hasPlatformPermission(role, "stores:read")
  return hasPlatformPermission(role, rule.permission)
}

export function landingPath(
  role: PlatformRole,
  amr: readonly string[]
): string {
  if (hasPlatformPermission(role, "stores:read") && amr.includes("otp")) {
    return "/admin"
  }
  return "/dashboard"
}

export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null
  if (!value.startsWith("/") || value.startsWith("//")) return null
  if (value.includes("://") || value.includes("\\")) return null
  if (
    value === "/" ||
    value === "/login" ||
    value.startsWith("/login/") ||
    value.startsWith("/login?") ||
    value === "/session/end" ||
    value.startsWith("/session/end/")
  ) {
    return null
  }
  return value
}
