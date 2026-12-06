import type { Locale, NAV_LABELS, ProductRecord } from "@/lib/hangbong-types"

const LOCAL_PREFIX = "[Local] "
const BRAND_NAME = "HangBong"

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"])

export function isLocalHostname(hostname: string | null | undefined): boolean {
  if (!hostname) return false
  const normalized = hostname.trim().toLowerCase()
  if (!normalized) return false
  return (
    LOCAL_HOSTNAMES.has(normalized) ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local")
  )
}

export function isLocalRuntime(input?: {
  nodeEnv?: string
  hostname?: string | null
}): boolean {
  const nodeEnv = input?.nodeEnv ?? process.env.NODE_ENV
  if (nodeEnv === "development") return true
  if (input?.hostname !== undefined) return isLocalHostname(input.hostname)
  if (typeof window !== "undefined") {
    return isLocalHostname(window.location.hostname)
  }
  return false
}

export function resolveBrowserTabIcons(options: { isLocal: boolean }): {
  light: string
  dark: string
  fallback: string
} {
  if (options.isLocal) {
    return {
      light: "/icons/hangbong-local.svg",
      dark: "/icons/hangbong-local-dark.svg",
      fallback: "/icons/hangbong-local.svg",
    }
  }
  return {
    light: "/icons/hangbong-cobalt.svg",
    dark: "/icons/hangbong-cobalt-dark.svg",
    fallback: "/icon.svg",
  }
}

export function formatBrowserTabTitle(
  pageTitle: string | null | undefined,
  options: { isLocal: boolean; storeName?: string | null }
): string {
  const raw = (pageTitle ?? "").trim()
  const withoutLocal = raw.startsWith(LOCAL_PREFIX)
    ? raw.slice(LOCAL_PREFIX.length).trim()
    : raw
  const brandSuffix = ` | ${BRAND_NAME}`
  const coreTitle = withoutLocal.endsWith(brandSuffix)
    ? withoutLocal.slice(0, -brandSuffix.length).trim()
    : withoutLocal === BRAND_NAME
      ? ""
      : withoutLocal

  const storeName = options.storeName?.trim()
  const titledSegment =
    coreTitle && storeName && !coreTitle.includes(storeName)
      ? `${coreTitle} · ${storeName}`
      : coreTitle || storeName || ""

  const baseTitle = titledSegment
    ? `${titledSegment}${brandSuffix}`
    : BRAND_NAME

  return options.isLocal ? `${LOCAL_PREFIX}${baseTitle}` : baseTitle
}

export function resolveDashboardRouteTitle(
  pathname: string,
  labels: (typeof NAV_LABELS)["en"],
  products: Pick<ProductRecord, "id" | "name" | "nameKm">[] = [],
  locale: Locale = "en"
): string {
  if (
    pathname === "/dashboard/products/new" ||
    pathname.startsWith("/dashboard/products/new/")
  ) {
    return locale === "km" ? "ទំនិញថ្មី" : "New product"
  }
  if (pathname.startsWith("/dashboard/products/")) {
    const rawSegment =
      pathname.slice("/dashboard/products/".length).split("/")[0] ?? ""
    if (rawSegment) {
      let productId = rawSegment
      try {
        productId = decodeURIComponent(rawSegment)
      } catch {
        productId = rawSegment
      }
      const matched = products.find((item) => item.id === productId)
      if (matched) {
        return locale === "km" && matched.nameKm.trim()
          ? matched.nameKm
          : matched.name
      }
      return locale === "km" ? "កែប្រែទំនិញ" : "Edit product"
    }
  }
  if (pathname.startsWith("/dashboard/inbox")) return labels.inbox
  if (pathname.startsWith("/dashboard/pos")) return labels.pos
  if (pathname.startsWith("/dashboard/orders")) return labels.orders
  if (pathname.startsWith("/dashboard/finance")) return labels.finance
  if (pathname.startsWith("/dashboard/analytics")) return labels.analytics
  if (pathname.startsWith("/dashboard/products")) return labels.products
  if (pathname.startsWith("/dashboard/categories")) return labels.categories
  if (pathname.startsWith("/dashboard/promotions")) return labels.promotions
  if (pathname.startsWith("/dashboard/customers")) return labels.customers
  if (pathname.startsWith("/dashboard/marketing/broadcasts"))
    return labels.broadcasts
  if (pathname.startsWith("/dashboard/builder")) return labels.builder
  if (pathname.startsWith("/dashboard/stores")) return labels.stores
  if (pathname.startsWith("/dashboard/team")) return labels.team
  if (pathname.startsWith("/dashboard/billing")) return labels.billing
  if (pathname.startsWith("/dashboard/settings")) return labels.settings
  return labels.overview
}

export function resolveAdminRouteTitle(pathname: string): string {
  if (pathname.startsWith("/admin/stores")) return "Stores · Platform admin"
  if (pathname.startsWith("/admin/kyc")) return "KYC queue · Platform admin"
  if (pathname.startsWith("/admin/billing")) return "Billing · Platform admin"
  if (pathname.startsWith("/admin/audit-logs"))
    return "Audit logs · Platform admin"
  return "Platform admin"
}
