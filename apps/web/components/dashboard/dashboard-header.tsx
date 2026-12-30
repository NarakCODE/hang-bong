"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { RiMenuLine, RiStore2Line } from "@remixicon/react"

import {
  Breadcrumb,
  BreadcrumbItem,
} from "@workspace/ui/components/base/breadcrumb/breadcrumb"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { cx } from "@workspace/ui/utils/cx"
import { useAppFrame } from "@/components/app-frame"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { WorkspaceSyncIndicator } from "@/components/dashboard/workspace-sync-indicator"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { PageSearchTrigger } from "@/components/search/page-search"
import { ShareLanguageSelector } from "@/components/share-language-selector"
import {
  formatBrowserTabTitle,
  isLocalRuntime,
  resolveDashboardRouteTitle,
} from "@/lib/browser-tab"
import {
  resolveSettingsSectionByPathname,
  resolveSettingsSectionLabel,
} from "@/lib/settings-navigation"
import {
  NAV_LABELS,
  type Locale,
  type OrderRecord,
  type ProductRecord,
} from "@/lib/hangbong-types"

type CrumbEntry = {
  label: string
  href?: string
}

function resolveBreadcrumbItems(
  pathname: string,
  labels: (typeof NAV_LABELS)["en"],
  products: ProductRecord[],
  stores: readonly { id: string; name: string }[],
  locale: Locale,
  orders: readonly Pick<OrderRecord, "id" | "orderNumber">[] = []
): CrumbEntry[] {
  const opsLabel = locale === "km" ? "ប្រតិបត្តិការ" : "Workspace"
  const catalogLabel = locale === "km" ? "កាតាឡុក" : "Catalog"
  const telegramLabel = locale === "km" ? "តេឡេក្រាម" : "Telegram"
  const reportsLabel = locale === "km" ? "របាយការណ៍" : "Reports"
  const storeLabel = locale === "km" ? "ការកំណត់ហាង" : "Store"
  const routeTitle = resolveDashboardRouteTitle(
    pathname,
    labels,
    products,
    locale,
    [...orders]
  )

  if (
    pathname === "/dashboard/products/new" ||
    pathname.startsWith("/dashboard/products/new/")
  ) {
    return [
      { label: catalogLabel, href: "/dashboard/products" },
      { label: labels.products, href: "/dashboard/products" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/products/")) {
    const rawSegment =
      pathname.slice("/dashboard/products/".length).split("/")[0] ?? ""
    if (rawSegment) {
      return [
        { label: catalogLabel, href: "/dashboard/products" },
        { label: labels.products, href: "/dashboard/products" },
        { label: routeTitle },
      ]
    }
  }
  if (pathname.startsWith("/dashboard/orders/")) {
    const rawSegment =
      pathname.slice("/dashboard/orders/".length).split("/")[0] ?? ""
    if (rawSegment) {
      return [
        { label: opsLabel, href: "/dashboard/inbox" },
        { label: labels.orders, href: "/dashboard/orders" },
        { label: routeTitle },
      ]
    }
  }
  if (
    pathname.startsWith("/dashboard/inbox") ||
    pathname.startsWith("/dashboard/live") ||
    pathname.startsWith("/dashboard/orders") ||
    pathname.startsWith("/dashboard/quick-replies")
  ) {
    return [
      { label: opsLabel, href: "/dashboard/inbox" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/customers/labels")) {
    return [
      { label: labels.customers, href: "/dashboard/customers" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/posts/")) {
    return [
      { label: labels.marketing, href: "/dashboard/marketing" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/broadcasts/")) {
    return [
      { label: labels.marketing, href: "/dashboard/marketing?tab=broadcasts" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/marketing")) {
    return [{ label: routeTitle }]
  }
  if (
    pathname.startsWith("/dashboard/products") ||
    pathname.startsWith("/dashboard/categories") ||
    pathname.startsWith("/dashboard/posts")
  ) {
    return [
      { label: catalogLabel, href: "/dashboard/products" },
      { label: routeTitle },
    ]
  }
  if (
    pathname.startsWith("/dashboard/builder") ||
    pathname.startsWith("/dashboard/automation") ||
    pathname.startsWith("/dashboard/auto-replies")
  ) {
    return [
      { label: telegramLabel, href: "/dashboard/builder" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/finance")) {
    return [
      { label: reportsLabel, href: "/dashboard?tab=finance" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/settings")) {
    const section = resolveSettingsSectionByPathname(pathname)
    if (section) {
      return [
        { label: storeLabel, href: "/settings" },
        { label: labels.settings, href: "/settings" },
        { label: resolveSettingsSectionLabel(section, locale) },
      ]
    }
    return [
      { label: storeLabel, href: "/settings" },
      { label: labels.settings },
    ]
  }
  if (pathname.startsWith("/dashboard/stores/")) {
    const rawSegment =
      pathname.slice("/dashboard/stores/".length).split("/")[0] ?? ""
    if (rawSegment) {
      let storeId = rawSegment
      try {
        storeId = decodeURIComponent(rawSegment)
      } catch {
        storeId = rawSegment
      }
      const matched = stores.find((item) => item.id === storeId)
      return [
        { label: storeLabel, href: "/dashboard/stores" },
        { label: labels.stores, href: "/dashboard/stores" },
        { label: matched?.name || routeTitle },
      ]
    }
  }
  if (pathname.startsWith("/dashboard/stores")) {
    return [
      { label: storeLabel, href: "/dashboard/stores" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/team")) {
    return [{ label: storeLabel, href: "/settings" }, { label: routeTitle }]
  }
  return [{ label: routeTitle }]
}

export function DashboardHeader() {
  const pathname = usePathname()
  const { setDrawerOpen } = useAppFrame()
  const access = useAccess()
  const {
    activeStore,
    locale,
    setLocale,
    currency,
    setCurrency,
    products,
    orders,
  } = useHangBong()

  const crumbs = resolveBreadcrumbItems(
    pathname,
    NAV_LABELS[locale],
    products,
    access?.memberships ?? [],
    locale,
    orders
  )

  React.useEffect(() => {
    const pageTitle = resolveDashboardRouteTitle(
      pathname,
      NAV_LABELS[locale],
      products,
      locale,
      orders
    )
    const isLocal = isLocalRuntime({ hostname: window.location.hostname })
    document.title = formatBrowserTabTitle(pageTitle, {
      isLocal,
      storeName: activeStore.name,
    })
  }, [pathname, locale, products, orders, activeStore.name])
  const isKm = locale === "km"

  return (
    <header className="sticky top-0 z-20 flex min-h-[calc(3.25rem+env(safe-area-inset-top,0px))] shrink-0 items-center justify-between gap-2 border-b border-separator-border bg-background-full px-3 pt-[env(safe-area-inset-top,0px)] sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <IconButton
          icon={RiMenuLine}
          aria-label={isKm ? "បើកម៉ឺនុយ" : "Open navigation"}
          onClick={() => setDrawerOpen(true)}
          className="-ms-1 md:hidden"
        />
        {/* Phones show only the current page. */}
        <Breadcrumb
          aria-label={isKm ? "ទីតាំងទំព័រ" : "Breadcrumb"}
          className="min-w-0 max-md:[&_li:not(:last-child)]:hidden max-md:[&_ol>svg]:hidden"
        >
          <BreadcrumbItem href="/dashboard?view=overview">
            {activeStore.name}
          </BreadcrumbItem>
          {crumbs.map((crumb, index) => {
            const current = index === crumbs.length - 1
            return (
              <BreadcrumbItem
                key={`${crumb.label}-${index}`}
                href={current ? undefined : crumb.href}
                current={current}
                className={cx(isKm && "leading-relaxed")}
              >
                {crumb.label}
              </BreadcrumbItem>
            )
          })}
        </Breadcrumb>
        <WorkspaceSyncIndicator compact />
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <Button
          type="button"
          variant="secondary"
          size="small"
          aria-label={
            isKm
              ? currency === "USD"
                ? "USD — ប្តូររូបិយប័ណ្ណបង្ហាញ"
                : "KHR ៛ — ប្តូររូបិយប័ណ្ណបង្ហាញ"
              : currency === "USD"
                ? "USD — Toggle display currency"
                : "KHR ៛ — Toggle display currency"
          }
          className="hidden w-16 sm:inline-flex"
          onClick={() => setCurrency(currency === "USD" ? "KHR" : "USD")}
        >
          {currency === "USD" ? "USD" : "KHR ៛"}
        </Button>
        <ShareLanguageSelector
          value={locale}
          onValueChange={setLocale}
          className="hidden sm:flex"
        />
        <PageSearchTrigger variant="icon" className="md:hidden" />
        <NotificationBell viewAllHref="/dashboard/notifications" />
        {activeStore.slug ? (
          <Link
            href={`/s/${encodeURIComponent(activeStore.slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            title={isKm ? "បើកហាងអនឡាញ" : "Open storefront"}
            aria-label={isKm ? "បើកហាងអនឡាញ" : "Open storefront"}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-2lg text-foreground-icon-secondary transition-colors duration-150 ease-out outline-none hover:bg-background-tertiary-default hover:text-text-primary active:bg-background-tertiary-default focus-visible:ring-2 focus-visible:ring-border-focus-ring motion-reduce:transition-none"
          >
            <RiStore2Line aria-hidden="true" className="size-4.5" />
          </Link>
        ) : null}
      </div>
    </header>
  )
}
