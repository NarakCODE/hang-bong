"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  RiArrowRightUpLine,
  RiBankCardLine,
  RiFileCheckLine,
  RiGlobalLine,
  RiHistoryLine,
  RiLogoutBoxRLine,
  RiMenuLine,
  RiPulseLine,
  RiServerLine,
  RiSettings4Line,
  RiShieldUserLine,
  RiStore2Line,
  RiUserFollowLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Breadcrumb,
  BreadcrumbItem,
} from "@workspace/ui/components/base/breadcrumb/breadcrumb"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import {
  Dropdown,
  DropdownDivider,
  DropdownItem,
  DropdownPopover,
  DropdownTrigger,
} from "@workspace/ui/components/base/dropdown/dropdown"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { ChevronUpDownSmall } from "@workspace/ui/components/foundations/icons/chevrons"
import { cx } from "@workspace/ui/utils/cx"
import { useAdmin } from "@/components/admin/admin-provider"
import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AppFrame, useAppFrame } from "@/components/app-frame"
import {
  AppFrameLayout,
  BottomNav,
  SidebarNav,
  SidebarPanel,
  SidebarTop,
} from "@/components/app-frame-nav"
import {
  HangBongMark,
  HangBongWordmark,
} from "@/components/brand/hangbong-logo"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { PageSearchTrigger } from "@/components/search/page-search"
import { ThemeMenuRow } from "@/components/theme-switcher"
import { logoutAction } from "@/lib/auth/actions"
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
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { prefetchAdminRoute } from "@/lib/query/prefetch"
import { createAdminScope } from "@/lib/query/scope"

type AdminNavGroupId = "platform" | "billing" | "operations"

interface AdminNavItem {
  href: string
  label: string
  /** Shorter name for the bar at the bottom of a phone. */
  mobileLabel: string
  icon: RemixiconComponentType
  group: AdminNavGroupId
  permission: PlatformPermission
  badge: number
}

const GROUPS: readonly { id: AdminNavGroupId; title: string }[] = [
  { id: "platform", title: "Platform" },
  { id: "billing", title: "Billing" },
  { id: "operations", title: "Operations" },
]

const MOBILE_NAV_ORDER = [
  "/admin",
  "/admin/approvals",
  "/admin/stores",
  "/admin/billing",
  "/admin/system",
  "/admin/audit-logs",
]

function matchAdminHref(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin"
  return pathname === href || pathname.startsWith(`${href}/`)
}

type AdminCrumbEntry = {
  label: string
  href?: string
}

function resolveAdminBreadcrumbs(
  pathname: string,
  canReadBilling: boolean
): AdminCrumbEntry[] {
  if (pathname.startsWith("/admin/approvals")) {
    return [{ label: "Approvals" }]
  }
  if (pathname.startsWith("/admin/stores")) {
    return [{ label: "Stores" }]
  }
  if (pathname.startsWith("/admin/billing")) {
    return [{ label: "Billing" }]
  }
  if (pathname.startsWith("/admin/kyc")) {
    return [
      canReadBilling
        ? { label: "Billing", href: "/admin/billing" }
        : { label: "Billing" },
      { label: "KYC queue" },
    ]
  }
  if (pathname.startsWith("/admin/system")) {
    return [
      { label: "Operations", href: "/admin/system" },
      { label: "System & outbox" },
    ]
  }
  if (pathname.startsWith("/admin/country-access")) {
    return [
      { label: "Operations", href: "/admin/system" },
      { label: "Country access" },
    ]
  }
  if (pathname.startsWith("/admin/audit-logs")) {
    return [
      { label: "Operations", href: "/admin/system" },
      { label: "Audit logs" },
    ]
  }
  return [{ label: "Overview" }]
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()

  React.useEffect(() => {
    const isLocal = isLocalRuntime({ hostname: window.location.hostname })
    document.title = formatBrowserTabTitle(resolveAdminRouteTitle(pathname), {
      isLocal,
    })
  }, [pathname])

  return (
    <AppFrame>
      <AdminFrame>{children}</AdminFrame>
    </AppFrame>
  )
}

function AdminFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { setDrawerOpen } = useAppFrame()
  const { items, onPrefetch } = useAdminNav()
  const matchedHref =
    items.find((item) => matchAdminHref(pathname, item.href))?.href ?? null
  const byHref = new Map(items.map((item) => [item.href, item]))
  const mobileItems = MOBILE_NAV_ORDER.flatMap((href) => {
    const item = byHref.get(href)
    return item ? [{ ...item, label: item.mobileLabel }] : []
  }).slice(0, 4)

  return (
    <AppFrameLayout
      sidebar={
        <SidebarPanel aria-label="Platform admin navigation">
          {({ mobile, folded }) => (
            <>
              <div className="flex shrink-0 flex-col gap-3 px-2.75 pt-2.75">
                <SidebarTop mobile={mobile} folded={folded}>
                  <Link
                    href="/admin"
                    aria-label="HangBong platform admin"
                    className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                  >
                    <HangBongMark className="size-5 shrink-0" />
                    {folded ? null : (
                      <>
                        <HangBongWordmark className="truncate text-base leading-6" />
                        <Chip variant="caption" color="blue">
                          Admin
                        </Chip>
                      </>
                    )}
                  </Link>
                </SidebarTop>
                <PageSearchTrigger
                  variant={folded ? "rail" : "sidebar"}
                  onOpen={mobile ? () => setDrawerOpen(false) : undefined}
                />
              </div>
              <SidebarNav
                aria-label="Platform admin"
                folded={folded}
                matchedHref={matchedHref}
                onPrefetch={onPrefetch}
                groups={GROUPS.map((group) => ({
                  ...group,
                  items: items.filter((item) => item.group === group.id),
                }))}
              />
              <div className="flex shrink-0 flex-col px-2.75 pb-2.75">
                <AdminAccountMenu folded={folded} mobile={mobile} />
              </div>
            </>
          )}
        </SidebarPanel>
      }
      header={
        <>
          <ImpersonationBanner />
          <AdminHeader />
        </>
      }
      bottomNav={
        <BottomNav
          aria-label="Mobile admin navigation"
          items={mobileItems}
          matchedHref={matchedHref}
          onPrefetch={onPrefetch}
        />
      }
    >
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-5 md:px-6 md:pb-8">
        {children}
      </div>
    </AppFrameLayout>
  )
}

/** The pages this admin may open, with how much waits on each. */
function useAdminNav() {
  const router = useRouter()
  const {
    principalId,
    adminRole,
    impersonation,
    pendingApprovalsCount,
    pendingKycCount,
    pendingBillingCount,
    deadLetterCount,
  } = useAdmin()

  const onPrefetch = React.useCallback(
    (href: string) => {
      router.prefetch(href)
      if (!principalId || !href.startsWith("/admin")) return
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

  const items: AdminNavItem[] = [
    {
      href: "/admin",
      label: "Overview",
      mobileLabel: "Overview",
      icon: RiPulseLine,
      group: "platform",
      permission: "stores:read",
      badge: 0,
    },
    {
      href: "/admin/approvals",
      label: "Approvals",
      mobileLabel: "Approvals",
      icon: RiUserFollowLine,
      group: "platform",
      permission: "users:manage",
      badge: pendingApprovalsCount,
    },
    {
      href: "/admin/stores",
      label: "Stores",
      mobileLabel: "Stores",
      icon: RiStore2Line,
      group: "platform",
      permission: "stores:read",
      badge: 0,
    },
    {
      href: "/admin/billing",
      label: "Billing",
      mobileLabel: "Billing",
      icon: RiBankCardLine,
      group: "billing",
      permission: "billing:read",
      badge: pendingBillingCount,
    },
    {
      href: "/admin/kyc",
      label: "KYC queue",
      mobileLabel: "KYC",
      icon: RiFileCheckLine,
      group: "billing",
      permission: "stores:read",
      badge: pendingKycCount,
    },
    {
      href: "/admin/system",
      label: "System & outbox",
      mobileLabel: "System",
      icon: RiServerLine,
      group: "operations",
      permission: "stores:read",
      badge: deadLetterCount,
    },
    {
      href: "/admin/country-access",
      label: "Country access",
      mobileLabel: "Geo",
      icon: RiGlobalLine,
      group: "operations",
      permission: "audit:read",
      badge: 0,
    },
    {
      href: "/admin/audit-logs",
      label: "Audit logs",
      mobileLabel: "Audit",
      icon: RiHistoryLine,
      group: "operations",
      permission: "audit:read",
      badge: 0,
    },
  ]

  return {
    items: items.filter((item) =>
      hasPlatformPermission(adminRole, item.permission)
    ),
    onPrefetch,
  }
}

function AdminHeader() {
  const pathname = usePathname()
  const router = useRouter()
  const { adminRole } = useAdmin()
  const { setDrawerOpen } = useAppFrame()
  const crumbs = resolveAdminBreadcrumbs(
    pathname,
    hasPlatformPermission(adminRole, "billing:read")
  )

  return (
    <header
      data-admin-header=""
      className="sticky top-0 z-20 flex min-h-[calc(3.25rem+env(safe-area-inset-top,0px))] shrink-0 items-center justify-between gap-2 border-b border-separator-border bg-background-full px-3 pt-[env(safe-area-inset-top,0px)] sm:px-4"
    >
      <div className="flex min-w-0 items-center gap-2">
        <IconButton
          icon={RiMenuLine}
          aria-label="Open admin navigation"
          onClick={() => setDrawerOpen(true)}
          className="-ms-1 md:hidden"
        />
        {/* Phones show only the current page. */}
        <Breadcrumb
          aria-label="Breadcrumb"
          className="min-w-0 max-md:[&_li:not(:last-child)]:hidden max-md:[&_ol>svg]:hidden"
        >
          <BreadcrumbItem href="/admin">Platform admin</BreadcrumbItem>
          {crumbs.map((crumb, index) => {
            const current = index === crumbs.length - 1
            return (
              <BreadcrumbItem
                key={`${crumb.label}-${index}`}
                href={current ? undefined : crumb.href}
                current={current}
              >
                {crumb.label}
              </BreadcrumbItem>
            )
          })}
        </Breadcrumb>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <PageSearchTrigger variant="icon" className="md:hidden" />
        <NotificationBell />
      </div>
    </header>
  )
}

function AdminAccountMenu({
  folded,
  mobile,
}: {
  /** Only the icon, for the sidebar's icon rail. */
  folded: boolean
  mobile: boolean
}) {
  const router = useRouter()
  const { adminRole, adminEmail } = useAdmin()
  const [isOpen, setIsOpen] = React.useState(false)
  const [loggingOut, startLogout] = React.useTransition()
  const roleLabel = PLATFORM_ROLE_META[adminRole].label
  const iconClass = "size-5 shrink-0 text-foreground-icon-secondary"

  const go = (href: string) => {
    if (loggingOut) return
    setIsOpen(false)
    notifyNavigationStart(href)
    router.push(href)
  }
  const handleLogout = () => {
    if (loggingOut) return
    startLogout(async () => {
      resetPrivateQueries(getBrowserQueryClient())
      await logoutAction()
    })
  }

  const identity = (
    <span className="flex min-w-0 flex-1 flex-col text-start">
      <span className="truncate text-body-medium text-text-primary">
        {roleLabel}
      </span>
      <span className="truncate text-body-2-regular text-text-secondary">
        {adminEmail}
      </span>
    </span>
  )

  return (
    <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
      <DropdownTrigger
        aria-label="Admin account menu"
        className={cx(
          "flex items-center",
          folded
            ? "mx-auto rounded-2lg p-1.5"
            : "w-full gap-2 rounded-xl border-2 border-transparent bg-background-tertiary-default py-1.5 ps-2 pe-3 transition-colors duration-150 ease-out hover:border-border-button-hover"
        )}
      >
        <RiShieldUserLine aria-hidden="true" className={iconClass} />
        {folded ? null : (
          <>
            {identity}
            <ChevronUpDownSmall className="size-4 shrink-0 text-foreground-icon-tertiary" />
          </>
        )}
      </DropdownTrigger>
      <DropdownPopover
        aria-label="Admin account menu"
        variant="compact"
        placement={mobile ? "top start" : "right bottom"}
        offset={8}
      >
        <div className="flex items-center gap-2 px-2 py-1">{identity}</div>
        <DropdownDivider />
        <DropdownItem onSelect={() => go("/settings/profile")}>
          <RiSettings4Line aria-hidden="true" className={iconClass} />
          <span className="text-body-medium">Personal settings</span>
        </DropdownItem>
        <DropdownItem onSelect={() => go("/dashboard")}>
          <RiArrowRightUpLine aria-hidden="true" className={iconClass} />
          <span className="text-body-medium">Merchant app</span>
        </DropdownItem>
        <ThemeMenuRow />
        <DropdownDivider />
        <DropdownItem
          onSelect={handleLogout}
          className={loggingOut ? "opacity-60" : undefined}
        >
          {loggingOut ? (
            <span className="flex size-5 shrink-0 items-center justify-center">
              <Spinner size="sm" />
            </span>
          ) : (
            <RiLogoutBoxRLine aria-hidden="true" className={iconClass} />
          )}
          <span className="text-body-medium">Log out</span>
        </DropdownItem>
      </DropdownPopover>
    </Dropdown>
  )
}
