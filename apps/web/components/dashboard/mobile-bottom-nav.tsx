"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  InboxIcon,
  LayoutDashboardIcon,
  MessageSquareIcon,
  PackageIcon,
  ReceiptTextIcon,
  SettingsIcon,
} from "lucide-react"

import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission, NAV_LABELS } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export function MobileBottomNav() {
  const pathname = usePathname()
  const router = useRouter()
  const { role, locale, awaitingVerificationCount, inboxUnreadCount } =
    useHangBong()
  const labels = NAV_LABELS[locale]
  const [pendingHref, setPendingHref] = React.useState<{
    from: string
    to: string
  } | null>(null)
  const [prevPathname, setPrevPathname] = React.useState(pathname)
  if (pathname !== prevPathname) {
    setPrevPathname(pathname)
    setPendingHref(null)
  }
  React.useEffect(() => {
    if (!pendingHref) return
    const timer = window.setTimeout(() => setPendingHref(null), 1500)
    return () => window.clearTimeout(timer)
  }, [pendingHref])
  const defaultSettingsHref = hasStorePermission(role, "settings:payment")
    ? "/settings/store"
    : "/settings/profile"

  const items = [
    {
      href: "/dashboard/inbox",
      label: labels.inbox,
      icon: InboxIcon,
      visible: hasStorePermission(role, "inbox:view"),
      badge: inboxUnreadCount,
      tone: "blue" as const,
    },
    {
      href: "/dashboard/orders",
      label: labels.orders,
      icon: ReceiptTextIcon,
      visible: hasStorePermission(role, "orders:view"),
      badge: hasStorePermission(role, "orders:verify_payment")
        ? awaitingVerificationCount
        : 0,
      tone: "amber" as const,
    },
    {
      href: "/dashboard/products",
      label: labels.products,
      icon: PackageIcon,
      visible: hasStorePermission(role, "catalog:view"),
      badge: 0,
      tone: "amber" as const,
    },
    {
      href: "/dashboard/builder",
      label: locale === "km" ? "ជជែក" : "Bot",
      icon: MessageSquareIcon,
      visible: hasStorePermission(role, "builder:edit"),
      badge: 0,
      tone: "amber" as const,
    },
    {
      href: "/dashboard?view=overview",
      label: locale === "km" ? "សង្ខេប" : labels.overview,
      icon: LayoutDashboardIcon,
      visible: hasStorePermission(role, "analytics:view"),
      badge: 0,
      tone: "amber" as const,
    },
    {
      href: "/dashboard?tab=finance",
      label: labels.finance,
      icon: LayoutDashboardIcon,
      visible:
        !hasStorePermission(role, "analytics:view") &&
        hasStorePermission(role, "finance:view"),
      badge: 0,
      tone: "amber" as const,
    },
    {
      href: defaultSettingsHref,
      label: labels.settings,
      icon: SettingsIcon,
      visible:
        hasStorePermission(role, "settings:payment") ||
        hasStorePermission(role, "settings:delivery") ||
        hasStorePermission(role, "settings:channels") ||
        hasStorePermission(role, "settings:bot"),
      badge: 0,
      tone: "amber" as const,
    },
  ].filter((item) => item.visible)

  if (items.length === 0) return null

  return (
    <nav
      aria-label={locale === "km" ? "របាររុករកទូរសព្ទ" : "Mobile dashboard navigation"}
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-border-gray bg-bg-primary px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon
        const itemPath = item.href.split("?")[0] ?? item.href
        const matchedActive =
          itemPath === "/dashboard"
            ? pathname === "/dashboard"
            : itemPath.startsWith("/settings")
              ? pathname.startsWith("/settings")
              : pathname.startsWith(itemPath)
        const isActive =
          pendingHref && pendingHref.from === pathname
            ? pendingHref.to === item.href
            : matchedActive
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            onMouseEnter={() => router.prefetch(item.href)}
            onTouchStart={() => router.prefetch(item.href)}
            onFocus={() => router.prefetch(item.href)}
            onClick={(event) => {
              if (
                !isActive &&
                event.button === 0 &&
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
              ) {
                setPendingHref({ from: pathname, to: item.href })
              }
            }}
            className={cn(
              "relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-body-micro-medium transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              isActive
                ? "bg-brand-tint-hover text-blue-emphasis"
                : "text-text-secondary"
            )}
          >
            {isActive ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-blue-emphasis"
              />
            ) : null}
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span
              className={cn(
                "max-w-full truncate",
                locale === "km" && "leading-relaxed"
              )}
            >
              {item.label}
            </span>
            {item.badge > 0 ? (
              <span
                className={cn(
                  "absolute top-1 left-[calc(50%+6px)] inline-flex min-w-6 items-center justify-center rounded-full border px-1 text-body-micro-medium tabular-nums",
                  item.tone === "blue"
                    ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                    : "border-amber-border bg-amber-muted-fill text-amber-emphasis"
                )}
              >
                {item.badge}
              </span>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}
