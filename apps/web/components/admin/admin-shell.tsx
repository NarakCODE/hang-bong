"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  ActivityIcon,
  CreditCardIcon,
  FileCheck2Icon,
  ScrollTextIcon,
  ShieldCheckIcon,
  StoreIcon,
  UserCheckIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Separator } from "@workspace/ui/components/ui/separator"
import { useHorizontalScrollCue } from "@workspace/ui/components/ui/tabs"
import { useAdmin } from "@/components/admin/admin-provider"
import { HangBongMark, HangBongWordmark } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { PageSearchTrigger } from "@/components/search/page-search"
import { logoutAction } from "@/lib/auth/actions"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { prefetchAdminRoute } from "@/lib/query/prefetch"
import { createAdminScope } from "@/lib/query/scope"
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
  const router = useRouter()
  const {
    principalId,
    adminRole,
    adminEmail,
    impersonation,
    pendingApprovalsCount,
    pendingKycCount,
    pendingBillingCount,
  } = useAdmin()

  const handlePrefetch = React.useCallback(
    (href: string) => {
      router.prefetch(href)
      if (!principalId) return
      prefetchAdminRoute({
        href,
        queryClient: getBrowserQueryClient(),
        scope: createAdminScope({
          principalId,
          impersonationSessionId: impersonation?.id,
        }),
        role: adminRole,
      })
    },
    [adminRole, impersonation?.id, principalId, router]
  )
  const [pendingNav, setPendingNav] = React.useState<{
    from: string
    to: string
  } | null>(null)
  const [prevPathname, setPrevPathname] = React.useState(pathname)
  if (pathname !== prevPathname) {
    setPrevPathname(pathname)
    setPendingNav(null)
  }
  React.useEffect(() => {
    if (!pendingNav) return
    const timer = window.setTimeout(() => setPendingNav(null), 1500)
    return () => window.clearTimeout(timer)
  }, [pendingNav])
  const [loggingOut, setLoggingOut] = React.useState(false)
  const loggingOutRef = React.useRef(false)
  const { setRef: setNavRef, scrollMaskClass: navScrollMaskClass } =
    useHorizontalScrollCue<HTMLElement>()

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
      href: "/admin/approvals",
      label: "Approvals",
      icon: UserCheckIcon,
      badge: pendingApprovalsCount,
      reserveBadgeSlot: true,
      permission: "users:manage",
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
    <div className="flex min-h-dvh flex-col bg-bg-base text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-70 focus:rounded-md focus:border focus:border-border-gray focus:bg-bg-primary focus:px-3 focus:py-2 focus:text-body-small-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Skip to main content
      </a>
      <header
        data-admin-header=""
        className="sticky top-0 z-30 border-b border-border-gray bg-bg-secondary"
      >
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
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

          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2">
              <PageSearchTrigger variant="header" />
              <NotificationBell />
              <ModeToggle />
            </div>

            <Dropdown.Root>
              <Dropdown.Trigger
                mode="secondary"
                size="small"
                buttonWithChevron
                aria-label="Admin account menu"
                className="max-w-44 min-w-0"
              >
                <ShieldCheckIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-text-secondary"
                />
                <span className="truncate">
                  {PLATFORM_ROLE_META[adminRole].label}
                </span>
              </Dropdown.Trigger>
              <Dropdown.Content align="end" className="w-60">
                <Dropdown.Label>
                  <span className="block truncate text-text-secondary">
                    {adminEmail}
                  </span>
                </Dropdown.Label>
                <Dropdown.Separator />
                <Dropdown.Item
                  href="/dashboard"
                  start={
                    <HugeiconsIcon
                      icon={ArrowUpRightIcon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  }
                >
                  Merchant app
                </Dropdown.Item>
                <Dropdown.Separator />
                <Dropdown.Item
                  destructive
                  disabled={loggingOut}
                  start={
                    <HugeiconsIcon
                      icon={Logout01Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  }
                  onSelect={() => void handleLogout()}
                >
                  {loggingOut ? "Logging out..." : "Log out"}
                </Dropdown.Item>
              </Dropdown.Content>
            </Dropdown.Root>

            <Button
              mode="secondary"
              secondarySurface="page"
              size="small"
              href="/dashboard"
              iconEnd={
                <HugeiconsIcon
                  icon={ArrowUpRightIcon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              className="hidden shrink-0 md:inline-flex"
            >
              Merchant app
            </Button>
          </div>
        </div>

        <nav
          ref={setNavRef}
          aria-label="Platform admin navigation"
          className={cn(
            "mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto overflow-y-hidden scroll-px-4 border-t border-border-gray bg-bg-primary px-4 py-1.5 [scrollbar-width:none] md:px-6 [&::-webkit-scrollbar]:hidden",
            navScrollMaskClass
          )}
        >
          {visibleNav.map((item) => {
            const Icon = item.icon
            const matchedActive =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href)
            const isActive =
              pendingNav && pendingNav.from === pathname
                ? pendingNav.to === item.href
                : matchedActive
            return (
              <Link
                key={item.href}
                href={item.href}
                onMouseEnter={() => handlePrefetch(item.href)}
                onFocus={() => handlePrefetch(item.href)}
                onClick={(event) => {
                  if (
                    !isActive &&
                    event.button === 0 &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey
                  ) {
                    setPendingNav({ from: pathname, to: item.href })
                  }
                }}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-start text-body-small-medium transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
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

      <main id="main-content" tabIndex={-1} className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 outline-none md:p-6">
        {children}
      </main>
    </div>
  )
}
