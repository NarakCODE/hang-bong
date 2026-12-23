"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  RiArchiveLine,
  RiBankLine,
  RiDashboardLine,
  RiFileList3Line,
  RiInbox2Line,
  RiRobot2Line,
  RiSettings4Line,
} from "@remixicon/react"

import { Counter } from "@workspace/ui/components/base/badges/counter"
import { cx } from "@workspace/ui/utils/cx"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission, NAV_LABELS } from "@/lib/hangbong-types"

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
      icon: RiInbox2Line,
      visible: hasStorePermission(role, "inbox:view"),
      badge: inboxUnreadCount,
    },
    {
      href: "/dashboard/orders",
      label: labels.orders,
      icon: RiFileList3Line,
      visible: hasStorePermission(role, "orders:view"),
      badge: hasStorePermission(role, "orders:verify_payment")
        ? awaitingVerificationCount
        : 0,
    },
    {
      href: "/dashboard/products",
      label: labels.products,
      icon: RiArchiveLine,
      visible: hasStorePermission(role, "catalog:view"),
      badge: 0,
    },
    {
      href: "/dashboard/builder",
      label: locale === "km" ? "ជជែក" : "Bot",
      icon: RiRobot2Line,
      visible: hasStorePermission(role, "builder:edit"),
      badge: 0,
    },
    {
      href: "/dashboard?view=overview",
      label: locale === "km" ? "សង្ខេប" : labels.overview,
      icon: RiDashboardLine,
      visible: hasStorePermission(role, "analytics:view"),
      badge: 0,
    },
    {
      href: "/dashboard?tab=finance",
      label: labels.finance,
      icon: RiBankLine,
      visible:
        !hasStorePermission(role, "analytics:view") &&
        hasStorePermission(role, "finance:view"),
      badge: 0,
    },
    {
      href: defaultSettingsHref,
      label: labels.settings,
      icon: RiSettings4Line,
      visible:
        hasStorePermission(role, "settings:payment") ||
        hasStorePermission(role, "settings:delivery") ||
        hasStorePermission(role, "settings:channels") ||
        hasStorePermission(role, "settings:bot"),
      badge: 0,
    },
  ].filter((item) => item.visible)

  if (items.length === 0) return null

  return (
    <nav
      aria-label={
        locale === "km" ? "របាររុករកទូរសព្ទ" : "Mobile dashboard navigation"
      }
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-separator-border bg-background-full px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden"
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
            className={cx(
              "relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2lg px-0.5 py-1 text-[11px] leading-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset",
              isActive
                ? "bg-button-ghost-background text-button-ghost-foreground"
                : "text-text-secondary"
            )}
          >
            <Icon aria-hidden="true" className="size-5 shrink-0" />
            <span
              className={cx(
                "max-w-full truncate",
                locale === "km" && "leading-relaxed"
              )}
            >
              {item.label}
            </span>
            {item.badge > 0 ? (
              <Counter className="absolute start-[calc(50%+4px)] top-0.5 min-w-5 bg-accent-500 text-white tabular-nums">
                {item.badge}
              </Counter>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}
