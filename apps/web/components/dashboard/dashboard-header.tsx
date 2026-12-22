"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ArrowUpRightIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Breadcrumb, BreadcrumbItem } from "@workspace/ui/components/ui/breadcrumb"
import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import { SidebarTrigger, useSidebar } from "@workspace/ui/components/ui/sidebar"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { WorkspaceSyncIndicator } from "@/components/dashboard/workspace-sync-indicator"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { requestGuardedNavigation } from "@/lib/unsaved-navigation-guard"
import { ModeToggle } from "@/components/mode-toggle"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { PageSearchTrigger } from "@/components/search/page-search"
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
    pathname.startsWith("/dashboard/orders")
  ) {
    return [
      { label: opsLabel, href: "/dashboard/inbox" },
      { label: routeTitle },
    ]
  }
  if (
    pathname.startsWith("/dashboard/products") ||
    pathname.startsWith("/dashboard/categories")
  ) {
    return [
      { label: catalogLabel, href: "/dashboard/products" },
      { label: routeTitle },
    ]
  }
  if (pathname.startsWith("/dashboard/builder")) {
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
  if (
    pathname.startsWith("/dashboard/team") ||
    pathname.startsWith("/dashboard/billing")
  ) {
    return [
      { label: storeLabel, href: "/settings" },
      { label: routeTitle },
    ]
  }
  return [{ label: routeTitle }]
}

export function DashboardHeader() {
  const pathname = usePathname()
  const router = useRouter()
  const { state, isMobile } = useSidebar()
  const showSidebarExpand = isMobile || state === "collapsed"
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
        requestGuardedNavigation(href, () => {
          notifyNavigationStart(href)
          router.push(href)
        })
      }
    }

  return (
    <header className="sticky top-0 z-20 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-gray bg-bg-primary px-3 sm:px-4">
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
        <Breadcrumb className="[&_ol>li:not(:last-child)]:hidden [&_ol>li:last-child>svg]:hidden md:[&_ol>li:not(:last-child)]:flex md:[&_ol>li:last-child>svg]:block">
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
        {showSidebarExpand ? <WorkspaceSyncIndicator compact /> : null}
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <Button
          mode="ghost"
          aria-label={
            locale === "km"
              ? currency === "USD"
                ? "USD — ប្តូររូបិយប័ណ្ណបង្ហាញ"
                : "KHR ៛ — ប្តូររូបិយប័ណ្ណបង្ហាញ"
              : currency === "USD"
                ? "USD — Toggle display currency"
                : "KHR ៛ — Toggle display currency"
          }
          className="hidden w-16 justify-center tabular-nums sm:inline-flex"
          onClick={() => setCurrency(currency === "USD" ? "KHR" : "USD")}
        >
          {currency === "USD" ? "USD" : "KHR ៛"}
        </Button>

        <Button
          mode="ghost"
          aria-label={
            locale === "en" ? "EN — Switch language" : "ខ្មែរ — ប្តូរភាសា"
          }
          className="hidden w-12 justify-center sm:inline-flex"
          onClick={() => setLocale(locale === "en" ? "km" : "en")}
        >
          <span className={locale === "km" ? "leading-relaxed" : undefined}>
            {locale === "en" ? "EN" : "ខ្មែរ"}
          </span>
        </Button>

        <PageSearchTrigger variant="icon" />

        <NotificationBell />

        <ModeToggle />

        {activeStore.slug ? (
          <>
            <Separator
              orientation="vertical"
              decorative
              className="mx-0.5 h-4 self-center"
            />
            <Tooltip
              content={locale === "km" ? "បើកហាងអនឡាញ" : "Open storefront"}
            >
              <Button
                mode="secondary"
                size="icon-sm"
                asChild
                className="sm:hidden"
              >
                <Link
                  href={`/s/${encodeURIComponent(activeStore.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={
                    locale === "km" ? "បើកហាងអនឡាញ" : "Open storefront"
                  }
                >
                  <HugeiconsIcon
                    icon={ArrowUpRightIcon}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </Link>
              </Button>
            </Tooltip>
            <Button
              mode="secondary"
              size="small"
              asChild
              className="hidden sm:inline-flex"
            >
              <Link
                href={`/s/${encodeURIComponent(activeStore.slug)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className={locale === "km" ? "leading-relaxed" : undefined}>
                  {locale === "km" ? "បើកហាងអនឡាញ" : "Open storefront"}
                </span>
                <HugeiconsIcon
                  icon={ArrowUpRightIcon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </Link>
            </Button>
          </>
        ) : null}
      </div>
    </header>
  )
}
