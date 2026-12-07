"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { ShieldCheckIcon } from "lucide-react"

import { Breadcrumb, BreadcrumbItem } from "@workspace/ui/components/ui/breadcrumb"
import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import { SidebarTrigger, useSidebar } from "@workspace/ui/components/ui/sidebar"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { WorkspaceSyncIndicator } from "@/components/dashboard/workspace-sync-indicator"
import { ModeToggle } from "@/components/mode-toggle"
import { NotificationBell } from "@/components/notifications/notification-bell"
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
  STORE_ROLE_META,
  type Locale,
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
  locale: Locale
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
    locale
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
  if (
    pathname.startsWith("/dashboard/inbox") ||
    pathname.startsWith("/dashboard/orders") ||
    pathname.startsWith("/dashboard/pos") ||
    pathname.startsWith("/dashboard/customers")
  ) {
    return [
      { label: opsLabel, href: "/dashboard/inbox" },
      { label: routeTitle },
    ]
  }
  if (
    pathname.startsWith("/dashboard/products") ||
    pathname.startsWith("/dashboard/categories") ||
    pathname.startsWith("/dashboard/promotions")
  ) {
    return [
      { label: catalogLabel, href: "/dashboard/products" },
      { label: routeTitle },
    ]
  }
  if (
    pathname.startsWith("/dashboard/builder") ||
    pathname.startsWith("/dashboard/marketing/broadcasts")
  ) {
    return [
      { label: telegramLabel, href: "/dashboard/builder" },
      { label: routeTitle },
    ]
  }
  if (
    pathname.startsWith("/dashboard/finance") ||
    pathname.startsWith("/dashboard/analytics")
  ) {
    return [
      { label: reportsLabel, href: "/dashboard/finance" },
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
  if (
    pathname.startsWith("/dashboard/stores") ||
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
  const {
    activeStore,
    role,
    locale,
    setLocale,
    currency,
    setCurrency,
    products,
  } = useHangBong()

  const crumbs = resolveBreadcrumbItems(
    pathname,
    NAV_LABELS[locale],
    products,
    locale
  )

  React.useEffect(() => {
    const pageTitle = resolveDashboardRouteTitle(
      pathname,
      NAV_LABELS[locale],
      products,
      locale
    )
    const isLocal = isLocalRuntime({ hostname: window.location.hostname })
    document.title = formatBrowserTabTitle(pageTitle, {
      isLocal,
      storeName: activeStore.name,
    })
  }, [pathname, locale, products, activeStore.name])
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

  return (
    <header className="sticky top-0 z-20 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-gray bg-bg-primary/95 px-4 backdrop-blur-xs">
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

      <div className="flex shrink-0 items-center gap-1.5">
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
