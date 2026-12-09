"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ActivityIcon,
  CreditCardIcon,
  FileCheck2Icon,
  ScrollTextIcon,
  ShieldCheckIcon,
  StoreIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import { useAdmin } from "@/components/admin/admin-provider"
import { HangBongMark, HangBongWordmark } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { PageSearchTrigger } from "@/components/search/page-search"
import { logoutAction } from "@/lib/auth/actions"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import {
  formatBrowserTabTitle,
  isLocalRuntime,
  resolveAdminRouteTitle,
} from "@/lib/browser-tab"
import {
  hasPlatformPermission,
  PLATFORM_ROLE_META,
  type PlatformPermission,
} from "@/lib/admin-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRightIcon, Logout01Icon } from "@hugeicons/core-free-icons";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { adminRole, adminEmail, pendingKycCount, pendingBillingCount } =
    useAdmin()
  const [loggingOut, setLoggingOut] = React.useState(false)
  const loggingOutRef = React.useRef(false)

  React.useEffect(() => {
    const isLocal = isLocalRuntime({ hostname: window.location.hostname })
    document.title = formatBrowserTabTitle(resolveAdminRouteTitle(pathname), {
      isLocal,
    })
  }, [pathname])

  const handleLogout = async () => {
    if (loggingOutRef.current) return
    loggingOutRef.current = true
    setLoggingOut(true)
    try {
      resetPrivateQueries(getBrowserQueryClient())
      await logoutAction()
    } finally {
      loggingOutRef.current = false
      setLoggingOut(false)
    }
  }

  const navItems: {
    href: string
    label: string
    icon: typeof ActivityIcon
    badge: number
    reserveBadgeSlot?: boolean
    permission: PlatformPermission
  }[] = [
    {
      href: "/admin",
      label: "Overview",
      icon: ActivityIcon,
      badge: 0,
      permission: "stores:read",
    },
    {
      href: "/admin/stores",
      label: "Stores",
      icon: StoreIcon,
      badge: 0,
      permission: "stores:read",
    },
    {
      href: "/admin/kyc",
      label: "KYC queue",
      icon: FileCheck2Icon,
      badge: pendingKycCount,
      reserveBadgeSlot: true,
      permission: "stores:read",
    },
    {
      href: "/admin/billing",
      label: "Billing",
      icon: CreditCardIcon,
      badge: pendingBillingCount,
      reserveBadgeSlot: true,
      permission: "billing:read",
    },
    {
      href: "/admin/audit-logs",
      label: "Audit logs",
      icon: ScrollTextIcon,
      badge: 0,
      permission: "audit:read",
    },
  ]
  const visibleNav = navItems.filter((item) =>
    hasPlatformPermission(adminRole, item.permission)
  )

  return (
    <div className="flex min-h-screen flex-col bg-bg-base text-text-primary">
      <header className="sticky top-0 z-30 border-b border-border-gray bg-bg-secondary">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <Link
              href="/"
              aria-label="HangBong home"
              className="inline-flex shrink-0 items-center gap-2 rounded-md py-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <HangBongMark className="size-5 shrink-0" />
              <HangBongWordmark className="hidden text-body-regular-medium text-text-primary sm:inline" />
            </Link>
            <Separator
              orientation="vertical"
              decorative
              className="hidden h-4 self-center sm:block"
            />
            <Badge
              title="Platform admin"
              type="purple"
              size="small"
              className="hidden sm:inline-flex"
            />
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <span className="hidden min-w-0 items-center gap-1.5 px-2 text-body-small-medium text-text-secondary sm:inline-flex">
              <ShieldCheckIcon
                aria-hidden="true"
                className="size-3.5 shrink-0"
              />
              <span className="truncate">
                {PLATFORM_ROLE_META[adminRole].label}
              </span>
              <span className="truncate text-text-tertiary">{adminEmail}</span>
            </span>

            <Button
              mode="ghost"
              size="small"
              aria-label="Log out"
              iconStart={<HugeiconsIcon icon={Logout01Icon} strokeWidth={2} aria-hidden="true" />}
              loading={{ isLoading: loggingOut }}
              onClick={() => void handleLogout()}
            >
              <span className="hidden sm:inline">Log out</span>
            </Button>

            <PageSearchTrigger variant="header" />

            <NotificationBell />

            <ModeToggle />

            <Button
              mode="secondary"
              secondarySurface="page"
              size="small"
              href="/dashboard"
              iconEnd={<HugeiconsIcon icon={ArrowUpRightIcon} strokeWidth={2} aria-hidden="true" />}
            >
              <span className="hidden sm:inline">Merchant app</span>
              <span className="sm:hidden">App</span>
            </Button>
          </div>
        </div>

        <nav
          aria-label="Platform admin navigation"
          className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto border-t border-border-gray bg-bg-primary px-4 py-1.5 md:px-6"
        >
          {visibleNav.map((item) => {
            const Icon = item.icon
            const isActive =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-body-small-medium transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isActive
                    ? "bg-control-selected text-text-primary"
                    : "text-text-secondary hover:bg-control-hover hover:text-text-primary"
                )}
              >
                <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{item.label}</span>
                {item.reserveBadgeSlot || item.badge > 0 ? (
                  <span
                    aria-hidden={item.badge === 0 ? true : undefined}
                    className={cn(
                      "inline-flex min-w-5 items-center justify-center",
                      item.badge === 0 && "invisible"
                    )}
                  >
                    <Badge
                      title={item.badge > 0 ? item.badge : 0}
                      type="amber"
                      size="micro"
                      className="min-w-5 justify-center tabular-nums"
                    />
                  </span>
                ) : null}
              </Link>
            )
          })}
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        {children}
      </main>
    </div>
  )
}
