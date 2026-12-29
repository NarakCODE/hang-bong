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
  anyOf?: readonly StorePermission[]
  allowAllRoles?: boolean
}

/** Longer prefixes are listed before `/dashboard` so overview stays exact. */
export const MERCHANT_ROUTE_RULES: readonly MerchantRule[] = [
  { prefix: "/dashboard/inbox", anyOf: ["inbox:view"] },
  { prefix: "/dashboard/live", anyOf: ["orders:view", "catalog:edit"] },
  { prefix: "/dashboard/orders", anyOf: ["orders:view"] },
  { prefix: "/dashboard/customers", anyOf: ["customers:view"] },
  { prefix: "/dashboard/quick-replies", anyOf: ["inbox:view"] },
  { prefix: "/dashboard/notifications", allowAllRoles: true },
  { prefix: "/dashboard/finance", anyOf: ["finance:view"] },
  { prefix: "/dashboard/products", anyOf: ["catalog:view"] },
  { prefix: "/dashboard/categories", anyOf: ["catalog:view"] },
  { prefix: "/dashboard/builder", anyOf: ["builder:edit"] },
  {
    prefix: "/dashboard/automation",
    anyOf: ["builder:edit", "settings:bot", "inbox:view"],
  },
  {
    prefix: "/dashboard/auto-replies",
    anyOf: ["builder:edit", "settings:bot"],
  },
  {
    prefix: "/dashboard/marketing",
    anyOf: ["catalog:edit", "broadcasts:view"],
  },
  { prefix: "/dashboard/posts", anyOf: ["catalog:edit"] },
  { prefix: "/dashboard/broadcasts", anyOf: ["broadcasts:view"] },
  { prefix: "/dashboard/team", anyOf: ["team:view"] },
  { prefix: "/settings/appearance", allowAllRoles: true },
  { prefix: "/settings/profile", allowAllRoles: true },
  { prefix: "/settings/notifications", allowAllRoles: true },
  { prefix: "/settings/store", anyOf: ["settings:payment"] },
  { prefix: "/settings/billing", anyOf: ["settings:billing", "settings:payment"] },
  { prefix: "/settings/payments", anyOf: ["settings:payment"] },
  {
    prefix: "/settings/channels",
    anyOf: ["settings:channels", "settings:bot"],
  },
  { prefix: "/settings/delivery", anyOf: ["settings:delivery"] },
  {
    prefix: "/settings/printing",
    anyOf: ["settings:delivery", "settings:payment"],
  },
  { prefix: "/settings/developer", anyOf: ["webhooks:manage"] },
  // The old page; it forwards to Developer or Auto-replies.
  { prefix: "/settings/webhooks", anyOf: ["webhooks:manage", "builder:edit"] },
  {
    prefix: "/settings",
    anyOf: [
      "settings:bot",
      "settings:channels",
      "settings:delivery",
      "settings:payment",
      "settings:billing",
    ],
  },
  { prefix: "/dashboard/settings/appearance", allowAllRoles: true },
  { prefix: "/dashboard/settings/profile", allowAllRoles: true },
  { prefix: "/dashboard/settings/store", anyOf: ["settings:payment"] },
  { prefix: "/dashboard/settings/payments", anyOf: ["settings:payment"] },
  {
    prefix: "/dashboard/settings/channels",
    anyOf: ["settings:channels", "settings:bot"],
  },
  { prefix: "/dashboard/settings/delivery", anyOf: ["settings:delivery"] },
  {
    prefix: "/dashboard/settings/printing",
    anyOf: ["settings:delivery", "settings:payment"],
  },
  {
    prefix: "/dashboard/settings",
    anyOf: [
      "settings:bot",
      "settings:channels",
      "settings:delivery",
      "settings:payment",
      "settings:billing",
    ],
  },
  { prefix: "/dashboard", exact: true, anyOf: ["analytics:view", "finance:view"] },
]

const MERCHANT_FALLBACKS = [
  "/dashboard/inbox",
  "/dashboard/orders",
  "/dashboard/customers",
  "/dashboard/finance",
  "/dashboard/products",
  "/dashboard/categories",
  "/dashboard",
  "/dashboard/marketing",
  "/dashboard/builder",
  "/dashboard/broadcasts",
  "/dashboard/team",
  "/settings",
] as const

type AdminRule = {
  prefix: string
  exact?: boolean
  permission: PlatformPermission
}

export const ADMIN_ROUTE_RULES: readonly AdminRule[] = [
  { prefix: "/admin/approvals", permission: "users:manage" },
  { prefix: "/admin/audit-logs", permission: "audit:read" },
  { prefix: "/admin/country-access", permission: "audit:read" },
  { prefix: "/admin/billing", permission: "billing:read" },
  { prefix: "/admin/system", permission: "stores:read" },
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
  if (rule.allowAllRoles) return true
  return (rule.anyOf ?? []).some((permission) =>
    hasStorePermission(role, permission)
  )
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

export function isPlatformAdminSession(
  role: PlatformRole,
  mfaEnabled: boolean,
  amr: readonly string[]
): boolean {
  return (
    mfaEnabled &&
    amr.includes("otp") &&
    hasPlatformPermission(role, "stores:read")
  )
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

const INVITE_PATH = /^\/invite\/([A-Za-z0-9_-]{16,128})\/?$/

export function inviteTokenFromPath(
  path: string | null | undefined
): string | null {
  return path ? (INVITE_PATH.exec(path)?.[1] ?? null) : null
}

function isBareOnboardingPath(path: string): boolean {
  const pathname = path.split(/[?#]/, 1)[0] ?? path
  return pathname === "/onboarding" || pathname === "/onboarding/"
}

export function resolvePostAuthDestination(input: {
  platformRole: PlatformRole
  mfaEnabled: boolean
  amr: readonly string[]
  onboardingComplete: boolean
  nextPath?: string | null
}): string {
  if (isPlatformAdminSession(input.platformRole, input.mfaEnabled, input.amr)) {
    return input.nextPath ?? "/admin"
  }
  // Invited staff have no store yet, so the invitation comes before onboarding.
  if (inviteTokenFromPath(input.nextPath)) {
    return input.nextPath!
  }
  if (!input.onboardingComplete) {
    return "/onboarding"
  }
  if (input.nextPath) {
    const hasExplicitOnboardingQuery =
      isBareOnboardingPath(input.nextPath) && input.nextPath.includes("?")
    if (!isBareOnboardingPath(input.nextPath) || hasExplicitOnboardingQuery) {
      return input.nextPath
    }
  }
  return "/dashboard"
}

const SAFE_NEXT_SENTINEL_ORIGIN = "https://hangbong.invalid"

const EXCLUDED_NEXT_PREFIXES = [
  "/login",
  "/session/end",
  "/forgot-password",
  "/reset-password",
] as const

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

function isExcludedNextPathname(pathname: string): boolean {
  const normalized = pathname.toLowerCase()
  if (normalized === "/") return true
  return EXCLUDED_NEXT_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  )
}

export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null
  if (hasControlChars(value)) return null
  if (!value.startsWith("/") || value.startsWith("//")) return null
  if (value.includes("://") || value.includes("\\")) return null

  let url: URL
  try {
    url = new URL(value, SAFE_NEXT_SENTINEL_ORIGIN)
  } catch {
    return null
  }
  if (
    url.origin !== SAFE_NEXT_SENTINEL_ORIGIN ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname.startsWith("//")
  ) {
    return null
  }

  let decodedPathname: string
  try {
    decodedPathname = decodeURIComponent(url.pathname)
  } catch {
    return null
  }
  if (
    hasControlChars(decodedPathname) ||
    !decodedPathname.startsWith("/") ||
    decodedPathname.startsWith("//") ||
    decodedPathname.includes("://") ||
    decodedPathname.includes("\\")
  ) {
    return null
  }

  let decodedUrl: URL
  try {
    decodedUrl = new URL(decodedPathname, SAFE_NEXT_SENTINEL_ORIGIN)
  } catch {
    return null
  }
  if (
    decodedUrl.origin !== SAFE_NEXT_SENTINEL_ORIGIN ||
    decodedUrl.username !== "" ||
    decodedUrl.password !== "" ||
    decodedUrl.pathname.startsWith("//")
  ) {
    return null
  }

  const decodedPathOnly = decodedPathname.split(/[?#]/, 1)[0] ?? decodedPathname
  if (
    isExcludedNextPathname(url.pathname) ||
    isExcludedNextPathname(decodedPathOnly) ||
    isExcludedNextPathname(decodedUrl.pathname)
  ) {
    return null
  }

  return value
}
