"use client"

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

import { BottomNav } from "@/components/app-frame-nav"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission, NAV_LABELS } from "@/lib/hangbong-types"

export function MobileBottomNav() {
  const pathname = usePathname()
  const router = useRouter()
  const { role, locale, awaitingVerificationCount, inboxUnreadCount } =
    useHangBong()
  const labels = NAV_LABELS[locale]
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

  const matchedHref =
    items.find((item) => {
      const itemPath = item.href.split("?")[0] ?? item.href
      if (itemPath === "/dashboard") return pathname === "/dashboard"
      if (itemPath.startsWith("/settings")) {
        return pathname.startsWith("/settings")
      }
      return pathname.startsWith(itemPath)
    })?.href ?? null

  return (
    <BottomNav
      aria-label={
        locale === "km" ? "របាររុករកទូរសព្ទ" : "Mobile dashboard navigation"
      }
      items={items}
      matchedHref={matchedHref}
      isKm={locale === "km"}
      onPrefetch={(href) => router.prefetch(href)}
    />
  )
}
