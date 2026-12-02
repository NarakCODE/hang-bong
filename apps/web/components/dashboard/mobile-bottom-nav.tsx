"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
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
  const { role, locale, awaitingVerificationCount } = useHangBong()
  const labels = NAV_LABELS[locale]

  const items = [
    {
      href: "/dashboard/orders",
      label: labels.orders,
      icon: ReceiptTextIcon,
      visible: hasStorePermission(role, "orders:view"),
      badge: hasStorePermission(role, "orders:verify_payment")
        ? awaitingVerificationCount
        : 0,
    },
    {
      href: "/dashboard/products",
      label: labels.products,
      icon: PackageIcon,
      visible: hasStorePermission(role, "catalog:view"),
      badge: 0,
    },
    {
      href: "/dashboard/builder",
      label: locale === "km" ? "ជជែក" : "Bot",
      icon: MessageSquareIcon,
      visible: hasStorePermission(role, "builder:edit"),
      badge: 0,
    },
    {
      href: "/dashboard",
      label: labels.overview,
      icon: LayoutDashboardIcon,
      visible: hasStorePermission(role, "analytics:view"),
      badge: 0,
    },
    {
      href: "/dashboard/settings",
      label: labels.settings,
      icon: SettingsIcon,
      visible: hasStorePermission(role, "settings:payment"),
      badge: 0,
    },
  ].filter((item) => item.visible)

  if (items.length === 0) return null

  return (
    <nav
      aria-label="Mobile dashboard navigation"
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-border-gray bg-bg-primary px-1 py-1 md:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon
        const isActive =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "relative flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1 text-body-micro-medium transition-none",
              isActive ? "text-blue-emphasis" : "text-text-secondary"
            )}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span
              className={cn("truncate", locale === "km" && "leading-relaxed")}
            >
              {item.label}
            </span>
            {item.badge > 0 ? (
              <span className="absolute top-1 left-[calc(50%+6px)] inline-flex min-w-4 items-center justify-center rounded-full border border-amber-border bg-amber-muted-fill px-1 text-body-micro-medium text-amber-emphasis tabular-nums">
                {item.badge}
              </span>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}
