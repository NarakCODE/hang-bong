"use client"

import { usePathname } from "next/navigation"
import { ShieldCheckIcon } from "lucide-react"

import { Breadcrumb, BreadcrumbItem } from "@workspace/ui/components/ui/breadcrumb"
import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import { SidebarTrigger } from "@workspace/ui/components/ui/sidebar"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ModeToggle } from "@/components/mode-toggle"
import { NAV_LABELS, STORE_ROLE_META } from "@/lib/hangbong-types"

function resolveRouteTitle(
  pathname: string,
  labels: (typeof NAV_LABELS)["en"]
): string {
  if (pathname.startsWith("/dashboard/orders")) return labels.orders
  if (pathname.startsWith("/dashboard/products")) return labels.products
  if (pathname.startsWith("/dashboard/categories")) return labels.categories
  if (pathname.startsWith("/dashboard/builder")) return labels.builder
  if (pathname.startsWith("/dashboard/team")) return labels.team
  if (pathname.startsWith("/dashboard/settings")) return labels.settings
  return labels.overview
}

export function DashboardHeader() {
  const pathname = usePathname()
  const { activeStore, role, locale, setLocale, currency, setCurrency } =
    useHangBong()

  const title = resolveRouteTitle(pathname, NAV_LABELS[locale])

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border-gray bg-bg-primary/95 px-4 backdrop-blur-xs md:rounded-t-xl">
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          decorative
          className="mr-1 h-4 self-center"
        />
        <Breadcrumb className="[&_ol>li:first-child]:hidden [&_ol>li:nth-child(2)>svg]:hidden md:[&_ol>li:first-child]:flex md:[&_ol>li:nth-child(2)>svg]:block">
          <BreadcrumbItem label={activeStore.name} href="/dashboard" />
          <BreadcrumbItem label={title} isActive />
        </Breadcrumb>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 px-2 text-body-small-medium text-text-secondary">
          <ShieldCheckIcon aria-hidden="true" className="size-3.5" />
          <span className="hidden sm:inline">{STORE_ROLE_META[role].label}</span>
        </span>

        <Button
          mode="ghost"
          size="small"
          aria-label="Toggle display currency"
          className="tabular-nums"
          onClick={() => setCurrency(currency === "USD" ? "KHR" : "USD")}
        >
          {currency === "USD" ? "USD" : "KHR ៛"}
        </Button>

        <Button
          mode="ghost"
          size="small"
          aria-label="Switch language"
          onClick={() => setLocale(locale === "en" ? "km" : "en")}
        >
          <span className={locale === "km" ? "leading-relaxed" : undefined}>
            {locale === "en" ? "EN" : "ខ្មែរ"}
          </span>
        </Button>

        <ModeToggle />
      </div>
    </header>
  )
}
