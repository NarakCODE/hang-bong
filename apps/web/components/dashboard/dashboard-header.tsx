"use client"

import type * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { ShieldCheckIcon } from "lucide-react"

import { Breadcrumb, BreadcrumbItem } from "@workspace/ui/components/ui/breadcrumb"
import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import { SidebarTrigger, useSidebar } from "@workspace/ui/components/ui/sidebar"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ModeToggle } from "@/components/mode-toggle"
import { NotificationBell } from "@/components/notifications/notification-bell"
import {
  NAV_LABELS,
  STORE_ROLE_META,
  type Locale,
  type ProductRecord,
} from "@/lib/hangbong-types"

type CrumbEntry = {
  label: string
  href?: string
}

function resolveRouteTitle(
  pathname: string,
  labels: (typeof NAV_LABELS)["en"]
): string {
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

function resolveBreadcrumbItems(
  pathname: string,
  labels: (typeof NAV_LABELS)["en"],
  products: ProductRecord[],
  locale: Locale
): CrumbEntry[] {
  const opsLabel = locale === "km" ? "ប្រតិបត្តិការ" : "Workspace"
  const catalogLabel = locale === "km" ? "កាតាឡុក" : "Catalog"
  const telegramLabel = locale === "km" ? "តេឡេក្រាម" : "Telegram"
  const reportsLabel = locale === "km" ? "របាយការណ៍" : "Reports"
  const storeLabel = locale === "km" ? "ការកំណត់ហាង" : "Store"

  if (
    pathname === "/dashboard/products/new" ||
    pathname.startsWith("/dashboard/products/new/")
  ) {
    return [
      { label: catalogLabel, href: "/dashboard/products" },
      { label: labels.products, href: "/dashboard/products" },
      { label: locale === "km" ? "ទំនិញថ្មី" : "New product" },
    ]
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
      const leafLabel = matched
        ? locale === "km" && matched.nameKm.trim()
          ? matched.nameKm
          : matched.name
        : locale === "km"
          ? "កែប្រែទំនិញ"
          : "Edit product"
      return [
        { label: catalogLabel, href: "/dashboard/products" },
        { label: labels.products, href: "/dashboard/products" },
        { label: leafLabel },
      ]
    }
  }
  if (
    pathname.startsWith("/dashboard/inbox") ||
    pathname.startsWith("/dashboard/orders") ||
    pathname.startsWith("/dashboard/pos") ||
    pathname.startsWith("/dashboard/customers")
  ) {
    return [
      { label: opsLabel, href: "/dashboard/inbox" },
      { label: resolveRouteTitle(pathname, labels) },
    ]
  }
  if (
    pathname.startsWith("/dashboard/products") ||
    pathname.startsWith("/dashboard/categories") ||
    pathname.startsWith("/dashboard/promotions")
  ) {
    return [
      { label: catalogLabel, href: "/dashboard/products" },
      { label: resolveRouteTitle(pathname, labels) },
    ]
  }
  if (
    pathname.startsWith("/dashboard/builder") ||
    pathname.startsWith("/dashboard/marketing/broadcasts")
  ) {
    return [
      { label: telegramLabel, href: "/dashboard/builder" },
      { label: resolveRouteTitle(pathname, labels) },
    ]
  }
  if (
    pathname.startsWith("/dashboard/finance") ||
    pathname.startsWith("/dashboard/analytics")
  ) {
    return [
      { label: reportsLabel, href: "/dashboard/finance" },
      { label: resolveRouteTitle(pathname, labels) },
    ]
  }
  if (
    pathname.startsWith("/dashboard/stores") ||
    pathname.startsWith("/dashboard/team") ||
    pathname.startsWith("/dashboard/billing") ||
    pathname.startsWith("/dashboard/settings")
  ) {
    return [
      { label: storeLabel, href: "/dashboard/settings" },
      { label: resolveRouteTitle(pathname, labels) },
    ]
  }
  return [{ label: resolveRouteTitle(pathname, labels) }]
}

export function DashboardHeader() {
  const pathname = usePathname()
  const router = useRouter()
  const { state, isMobile } = useSidebar()
  const showSidebarExpand = isMobile || state === "collapsed"
  const {
    activeStore,
    role,
    locale,
    setLocale,
    currency,
    setCurrency,
    products,
    isRefreshingData,
    lastSyncedAt,
    refreshWorkspace,
  } = useHangBong()

  const crumbs = resolveBreadcrumbItems(
    pathname,
    NAV_LABELS[locale],
    products,
    locale
  )
  const handleCrumbClick =
    (href: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (
        event.button === 0 &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        !event.altKey
      ) {
        event.preventDefault()
        router.push(href)
      }
    }
  const syncedLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null

  return (
    <header className="sticky top-0 z-20 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-gray bg-bg-primary/95 px-4 backdrop-blur-xs md:rounded-t-xl">
      <div className="flex min-w-0 items-center gap-2">
        {showSidebarExpand ? (
          <>
            <SidebarTrigger className="-ml-1" />
            <Separator
              orientation="vertical"
              decorative
              className="mr-1 h-4 self-center"
            />
          </>
        ) : null}
        <Breadcrumb className="[&_ol>li:first-child]:hidden [&_ol>li:nth-child(2)>svg]:hidden md:[&_ol>li:first-child]:flex md:[&_ol>li:nth-child(2)>svg]:block">
          <BreadcrumbItem
            label={activeStore.name}
            href="/dashboard?view=overview"
            onLinkClick={handleCrumbClick("/dashboard?view=overview")}
          />
          {crumbs.map((crumb, idx) => (
            <BreadcrumbItem
              key={`${crumb.href ?? "active"}-${idx}`}
              label={crumb.label}
              href={crumb.href}
              isActive={idx === crumbs.length - 1}
              onLinkClick={crumb.href ? handleCrumbClick(crumb.href) : undefined}
            />
          ))}
        </Breadcrumb>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          mode="ghost"
          size="small"
          iconStart="refresh"
          loading={{ isLoading: isRefreshingData }}
          aria-label="Refresh workspace cache"
          title={syncedLabel ? `Cached at ${syncedLabel}` : "Refresh workspace data"}
          onClick={() => void refreshWorkspace()}
          className="tabular-nums text-text-secondary"
        >
          <span className="hidden w-16 truncate text-left tabular-nums sm:inline-block">
            {isRefreshingData ? "Syncing" : syncedLabel ?? "Refresh"}
          </span>
        </Button>

        <span className="inline-flex items-center gap-1.5 px-2 text-body-small-medium text-text-secondary">
          <ShieldCheckIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="hidden sm:inline">{STORE_ROLE_META[role].label}</span>
        </span>

        <Button
          mode="ghost"
          size="small"
          aria-label="Toggle display currency"
          className="w-16 justify-center tabular-nums"
          onClick={() => setCurrency(currency === "USD" ? "KHR" : "USD")}
        >
          {currency === "USD" ? "USD" : "KHR ៛"}
        </Button>

        <Button
          mode="ghost"
          size="small"
          aria-label="Switch language"
          className="w-12 justify-center"
          onClick={() => setLocale(locale === "en" ? "km" : "en")}
        >
          <span className={locale === "km" ? "leading-relaxed" : undefined}>
            {locale === "en" ? "EN" : "ខ្មែរ"}
          </span>
        </Button>

        <NotificationBell />

        <ModeToggle />
      </div>
    </header>
  )
}
