"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  ActivityIcon,
  CreditCardIcon,
  FileCheck2Icon,
  GlobeIcon,
  ScrollTextIcon,
  ServerIcon,
  SettingsIcon,
  StoreIcon,
  UserCheckIcon,
} from "lucide-react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  ArrowDown01Icon,
  ArrowUpRightIcon,
  Logout01Icon,
  Settings01Icon,
  Shield01Icon,
  SidebarLeft01Icon,
} from "@hugeicons/core-free-icons"

import { ActiveBar } from "@workspace/ui/components/ui/active-bar"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Breadcrumb, BreadcrumbItem } from "@workspace/ui/components/ui/breadcrumb"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { useAdmin } from "@/components/admin/admin-provider"
import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { HangBongMark, HangBongWordmark } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { PageSearchTrigger } from "@/components/search/page-search"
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
import { cn } from "@/lib/utils"

type AdminNavGroupId = "platform" | "billing" | "operations"

interface AdminNavItem {
  id: string
  href: string
  label: string
  mobileLabel: string
  icon: typeof ActivityIcon
  group: AdminNavGroupId
  permission: PlatformPermission
  badge: number
  reserveBadgeSlot?: boolean
}

const ITEM_HEIGHT = 36
const ITEM_GAP = 4
const GROUP_LABEL_HEIGHT = 28
const GROUP_GAP = 16

const GROUP_ORDER: readonly AdminNavGroupId[] = [
  "platform",
  "billing",
  "operations",
]

const GROUP_LABELS: Record<AdminNavGroupId, string> = {
  platform: "Platform",
  billing: "Billing",
  operations: "Operations",
}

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
  const router = useRouter()
  const {
    principalId,
    adminRole,
    adminEmail,
    impersonation,
    pendingApprovalsCount,
    pendingKycCount,
    pendingBillingCount,
    deadLetterCount,
  } = useAdmin()

  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false)
  const [navInputMode, setNavInputMode] = React.useState<"pointer" | "keyboard">(
    "pointer"
  )
  const [pendingNav, setPendingNav] = React.useState<{
    from: string
    to: string
  } | null>(null)
  const [prevPathname, setPrevPathname] = React.useState(pathname)
  if (pathname !== prevPathname) {
    setPrevPathname(pathname)
    setPendingNav(null)
    setMobileMenuOpen(false)
  }

  React.useEffect(() => {
    if (!pendingNav) return
    const timer = window.setTimeout(() => setPendingNav(null), 1500)
    return () => window.clearTimeout(timer)
  }, [pendingNav])

  React.useEffect(() => {
    const isLocal = isLocalRuntime({ hostname: window.location.hostname })
    document.title = formatBrowserTabTitle(resolveAdminRouteTitle(pathname), {
      isLocal,
    })
  }, [pathname])

  const [loggingOut, setLoggingOut] = React.useState(false)
  const loggingOutRef = React.useRef(false)
  const navLinkRefs = React.useRef<Array<HTMLAnchorElement | null>>([])

  const handlePrefetch = React.useCallback(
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

  const allNavItems: AdminNavItem[] = React.useMemo(
    () => [
      {
        id: "overview",
        href: "/admin",
        label: "Overview",
        mobileLabel: "Overview",
        icon: ActivityIcon,
        group: "platform",
        permission: "stores:read",
        badge: 0,
      },
      {
        id: "approvals",
        href: "/admin/approvals",
        label: "Approvals",
        mobileLabel: "Approvals",
        icon: UserCheckIcon,
        group: "platform",
        permission: "users:manage",
        badge: pendingApprovalsCount,
        reserveBadgeSlot: true,
      },
      {
        id: "stores",
        href: "/admin/stores",
        label: "Stores",
        mobileLabel: "Stores",
        icon: StoreIcon,
        group: "platform",
        permission: "stores:read",
        badge: 0,
      },
      {
        id: "billing",
        href: "/admin/billing",
        label: "Billing",
        mobileLabel: "Billing",
        icon: CreditCardIcon,
        group: "billing",
        permission: "billing:read",
        badge: pendingBillingCount,
        reserveBadgeSlot: true,
      },
      {
        id: "kyc",
        href: "/admin/kyc",
        label: "KYC queue",
        mobileLabel: "KYC",
        icon: FileCheck2Icon,
        group: "billing",
        permission: "stores:read",
        badge: pendingKycCount,
        reserveBadgeSlot: true,
      },
      {
        id: "system",
        href: "/admin/system",
        label: "System & outbox",
        mobileLabel: "System",
        icon: ServerIcon,
        group: "operations",
        permission: "stores:read",
        badge: deadLetterCount,
        reserveBadgeSlot: true,
      },
      {
        id: "country-access",
        href: "/admin/country-access",
        label: "Country access",
        mobileLabel: "Geo",
        icon: GlobeIcon,
        group: "operations",
        permission: "audit:read",
        badge: 0,
      },
      {
        id: "audit-logs",
        href: "/admin/audit-logs",
        label: "Audit logs",
        mobileLabel: "Audit",
        icon: ScrollTextIcon,
        group: "operations",
        permission: "audit:read",
        badge: 0,
      },
    ],
    [
      deadLetterCount,
      pendingApprovalsCount,
      pendingBillingCount,
      pendingKycCount,
    ]
  )

  const visibleItems = React.useMemo(
    () =>
      allNavItems.filter((item) =>
        hasPlatformPermission(adminRole, item.permission)
      ),
    [adminRole, allNavItems]
  )

  const groupedSections = React.useMemo(
    () =>
      GROUP_ORDER.map((group) => ({
        group,
        items: visibleItems.filter((item) => item.group === group),
      })).filter((entry) => entry.items.length > 0),
    [visibleItems]
  )

  const orderedItems = React.useMemo(
    () => groupedSections.flatMap((section) => section.items),
    [groupedSections]
  )

  const desktopIndexByHref = React.useMemo(() => {
    const map = new Map<string, number>()
    orderedItems.forEach((item, index) => {
      map.set(item.href, index)
    })
    return map
  }, [orderedItems])

  const matchedHref =
    orderedItems.find((item) => matchAdminHref(pathname, item.href))?.href ??
    null
  const activeHref =
    pendingNav && pendingNav.from === pathname ? pendingNav.to : matchedHref

  const activeTop = React.useMemo(() => {
    let y = 0
    for (let groupIdx = 0; groupIdx < groupedSections.length; groupIdx += 1) {
      const section = groupedSections[groupIdx]
      if (!section) continue
      if (groupIdx > 0) y += GROUP_GAP
      y += GROUP_LABEL_HEIGHT
      for (let itemIdx = 0; itemIdx < section.items.length; itemIdx += 1) {
        const item = section.items[itemIdx]
        if (!item) continue
        if (itemIdx > 0) y += ITEM_GAP
        if (item.href === activeHref) return y
        y += ITEM_HEIGHT
      }
    }
    return null
  }, [activeHref, groupedSections])

  const mobileBottomItems = React.useMemo(() => {
    const preferredOrder = [
      "/admin",
      "/admin/approvals",
      "/admin/stores",
      "/admin/billing",
      "/admin/system",
      "/admin/audit-logs",
    ]
    const byHref = new Map(visibleItems.map((item) => [item.href, item]))
    const picked: AdminNavItem[] = []
    for (const href of preferredOrder) {
      const found = byHref.get(href)
      if (found) picked.push(found)
      if (picked.length === 4) break
    }
    return picked
  }, [visibleItems])

  const handleDesktopNavKeyDown = (
    event: React.KeyboardEvent<HTMLAnchorElement>,
    index: number
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      setNavInputMode("keyboard")
      return
    }
    let targetIndex: number | null = null
    if (event.key === "ArrowDown") {
      targetIndex = (index + 1) % orderedItems.length
    } else if (event.key === "ArrowUp") {
      targetIndex = (index - 1 + orderedItems.length) % orderedItems.length
    } else if (event.key === "Home") {
      targetIndex = 0
    } else if (event.key === "End") {
      targetIndex = orderedItems.length - 1
    }
    if (targetIndex !== null) {
      event.preventDefault()
      setNavInputMode("keyboard")
      navLinkRefs.current[targetIndex]?.focus()
    }
  }

  const handleNavClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    isActive: boolean,
    closeSheet = false
  ) => {
    if (
      !isActive &&
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey
    ) {
      setPendingNav({ from: pathname, to: href })
    }
    if (closeSheet) {
      setMobileMenuOpen(false)
    }
  }

  const renderSidebarHeader = () => (
    <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-gray px-3.5">
      <Link
        href="/admin"
        aria-label="HangBong platform admin"
        className="inline-flex min-w-0 items-center gap-2 rounded-md py-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <HangBongMark className="size-5 shrink-0" />
        <HangBongWordmark className="truncate text-body-regular-medium text-text-primary" />
      </Link>
      <Badge
        title="Platform admin"
        type="purple"
        size="micro"
        className="shrink-0"
      />
    </div>
  )

  const renderSidebarFooter = (closeSheet = false) => (
    <div className="flex shrink-0 flex-col gap-0.5 border-t border-border-gray p-2">
      <Link
        href="/settings/profile"
        onClick={() => {
          if (closeSheet) setMobileMenuOpen(false)
        }}
        className="flex h-8 items-center gap-2 rounded-md px-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
      >
        <SettingsIcon
          aria-hidden="true"
          strokeWidth={1.75}
          className="size-4 shrink-0 text-text-tertiary"
        />
        <span className="truncate">Personal settings</span>
      </Link>
      <Link
        href="/dashboard"
        onClick={() => {
          if (closeSheet) setMobileMenuOpen(false)
        }}
        className="flex h-8 items-center justify-between gap-2 rounded-md px-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          <StoreIcon
            aria-hidden="true"
            strokeWidth={1.75}
            className="size-4 shrink-0 text-text-tertiary"
          />
          <span className="truncate">Merchant app</span>
        </span>
        <HugeiconsIcon
          icon={ArrowUpRightIcon}
          strokeWidth={2}
          aria-hidden="true"
          className="size-3.5 shrink-0 text-text-tertiary"
        />
      </Link>
    </div>
  )

  const crumbs = resolveAdminBreadcrumbs(
    pathname,
    hasPlatformPermission(adminRole, "billing:read")
  )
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
        notifyNavigationStart(href)
        router.push(href)
      }
    }

  return (
    <div className="flex min-h-dvh w-full bg-bg-base text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-70 focus:rounded-md focus:border focus:border-border-gray focus:bg-bg-primary focus:px-3 focus:py-2 focus:text-body-small-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Skip to main content
      </a>

      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-e border-border-gray bg-bg-sidebar lg:flex">
        {renderSidebarHeader()}

        <div className="shrink-0 px-2 pt-2.5 pb-1">
          <PageSearchTrigger variant="sidebar" />
        </div>

        <ScrollArea
          className="min-h-0 flex-1"
          viewportClassName="overscroll-contain px-2 py-2"
        >
          <nav
            aria-label="Platform admin navigation"
            style={{ "--item-height": `${ITEM_HEIGHT}px` } as React.CSSProperties}
            className="relative flex flex-col"
          >
            {activeTop !== null ? (
              <ActiveBar
                top={activeTop}
                className={
                  navInputMode === "keyboard" ? "transition-none" : undefined
                }
              />
            ) : null}

            {groupedSections.map((section, groupIdx) => (
              <div
                key={section.group}
                className={cn("flex flex-col", groupIdx > 0 && "mt-4")}
              >
                <div className="flex h-7 items-center px-2">
                  <span className="truncate text-body-mini-medium text-text-tertiary">
                    {GROUP_LABELS[section.group]}
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  {section.items.map((item) => {
                    const idx = desktopIndexByHref.get(item.href) ?? 0
                    const Icon = item.icon
                    const isActive = item.href === activeHref
                    return (
                      <Link
                        key={item.href}
                        ref={(el) => {
                          navLinkRefs.current[idx] = el
                        }}
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        onMouseEnter={() => {
                          if (!isActive) handlePrefetch(item.href)
                        }}
                        onFocus={() => {
                          if (!isActive) handlePrefetch(item.href)
                        }}
                        onPointerDown={() => setNavInputMode("pointer")}
                        onClick={(event) =>
                          handleNavClick(event, item.href, isActive)
                        }
                        onKeyDown={(event) =>
                          handleDesktopNavKeyDown(event, idx)
                        }
                        className={cn(
                          "relative z-10 flex h-9 items-center gap-2 rounded-md px-2 text-body-small-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isActive
                            ? "text-text-primary"
                            : cn(
                                "text-text-secondary hover:bg-control-hover hover:text-text-primary",
                                navInputMode === "keyboard"
                                  ? "transition-none"
                                  : "transition-colors duration-150 ease-out motion-reduce:transition-none"
                              )
                        )}
                      >
                        <Icon
                          aria-hidden="true"
                          strokeWidth={1.75}
                          className={cn(
                            "size-4 shrink-0",
                            isActive ? "text-text-primary" : "text-text-tertiary"
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {item.label}
                        </span>
                        {item.reserveBadgeSlot || item.badge > 0 ? (
                          <span
                            aria-hidden={item.badge === 0 ? true : undefined}
                            className={cn(
                              "inline-flex min-w-5 shrink-0 items-center justify-center",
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
                </div>
              </div>
            ))}
          </nav>
        </ScrollArea>

        {renderSidebarFooter()}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <ImpersonationBanner />

        <header
          data-admin-header=""
          className="sticky top-0 z-20 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-gray bg-bg-primary/95 px-3 backdrop-blur-xs sm:px-4 md:px-6"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              mode="ghost"
              size="icon-sm"
              aria-label="Open admin navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="-ms-1 shrink-0 text-text-secondary hover:text-text-primary lg:hidden"
            >
              <HugeiconsIcon
                icon={SidebarLeft01Icon}
                strokeWidth={1.85}
                aria-hidden="true"
                className="size-4"
              />
            </Button>
            <Separator
              orientation="vertical"
              decorative
              className="me-1 h-4 self-center lg:hidden"
            />
            <span className="truncate text-body-small-medium text-text-primary md:hidden">
              {crumbs.at(-1)?.label ?? "Overview"}
            </span>
            <Breadcrumb className="hidden md:flex">
              <BreadcrumbItem
                label="Platform admin"
                href="/admin"
                onLinkClick={handleCrumbClick("/admin")}
              />
              {crumbs.map((crumb, idx) => (
                <BreadcrumbItem
                  key={`${crumb.href ?? "active"}-${idx}`}
                  label={crumb.label}
                  href={crumb.href}
                  isActive={idx === crumbs.length - 1}
                  onLinkClick={
                    crumb.href ? handleCrumbClick(crumb.href) : undefined
                  }
                />
              ))}
            </Breadcrumb>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <PageSearchTrigger variant="icon" />
            <NotificationBell />
            <ModeToggle />

            <Separator
              orientation="vertical"
              decorative
              className="mx-1 h-4 self-center"
            />

            <Dropdown.Root>
              <Dropdown.Trigger asChild>
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  aria-label="Admin account menu"
                  className="group max-w-44 min-w-0 gap-1.5 ps-2 pe-1.5 text-text-primary hover:bg-control-hover"
                >
                  <HugeiconsIcon
                    icon={Shield01Icon}
                    strokeWidth={1.85}
                    aria-hidden="true"
                    className="size-4 shrink-0 text-text-secondary transition-colors duration-150 ease-out group-hover:text-text-primary motion-reduce:transition-none"
                  />
                  <span className="hidden min-w-0 truncate sm:inline">
                    {PLATFORM_ROLE_META[adminRole].label}
                  </span>
                  <HugeiconsIcon
                    icon={ArrowDown01Icon}
                    strokeWidth={1.85}
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-text-tertiary transition-transform duration-150 ease-out group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                  />
                </Button>
              </Dropdown.Trigger>
              <Dropdown.Content
                align="end"
                sideOffset={8}
                size={240}
                restoreTriggerFocus
                className="border-border-gray"
              >
                <Dropdown.Label>
                  <div className="flex flex-col items-start gap-1.5 py-0.5">
                    <span className="block max-w-full truncate text-body-small-medium text-text-primary">
                      {adminEmail}
                    </span>
                    <Badge
                      title={PLATFORM_ROLE_META[adminRole].label}
                      type="purple"
                      size="micro"
                    />
                  </div>
                </Dropdown.Label>
                <Dropdown.Separator />
                <Dropdown.Item
                  href="/settings/profile"
                  start={
                    <HugeiconsIcon
                      icon={Settings01Icon}
                      strokeWidth={1.85}
                      aria-hidden="true"
                      className="size-4"
                    />
                  }
                >
                  Personal settings
                </Dropdown.Item>
                <Dropdown.Item
                  href="/dashboard"
                  start={
                    <HugeiconsIcon
                      icon={ArrowUpRightIcon}
                      strokeWidth={1.85}
                      aria-hidden="true"
                      className="size-4"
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
                      strokeWidth={1.85}
                      aria-hidden="true"
                      className="size-4"
                    />
                  }
                  onSelect={() => void handleLogout()}
                >
                  {loggingOut ? "Logging out..." : "Log out"}
                </Dropdown.Item>
              </Dropdown.Content>
            </Dropdown.Root>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-5 pb-20 outline-none md:px-6 lg:pb-8"
        >
          {children}
        </main>
      </div>

      <Sheet
        mobileBottomSheet={false}
        open={mobileMenuOpen}
        onOpenChange={setMobileMenuOpen}
      >
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-64 gap-0 border-border-gray bg-bg-sidebar p-0 text-text-primary shadow-high duration-200 ease-out data-closed:duration-150 sm:max-w-64"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Platform admin navigation</SheetTitle>
            <SheetDescription>
              Switch between HangBong platform administration sections.
            </SheetDescription>
          </SheetHeader>
          {renderSidebarHeader()}
          <div className="shrink-0 px-2 pt-2.5 pb-1">
            <PageSearchTrigger variant="sidebar" />
          </div>
          <ScrollArea
            className="min-h-0 flex-1"
            viewportClassName="overscroll-contain px-2 py-2"
          >
            <nav
              aria-label="Mobile platform admin menu"
              className="flex flex-col"
            >
              {groupedSections.map((section, groupIdx) => (
                <div
                  key={section.group}
                  className={cn("flex flex-col", groupIdx > 0 && "mt-4")}
                >
                  <div className="flex h-7 items-center px-2">
                    <span className="truncate text-body-mini-medium text-text-tertiary">
                      {GROUP_LABELS[section.group]}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {section.items.map((item) => {
                      const Icon = item.icon
                      const isActive = item.href === activeHref
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          aria-current={isActive ? "page" : undefined}
                          onMouseEnter={() => {
                            if (!isActive) handlePrefetch(item.href)
                          }}
                          onFocus={() => {
                            if (!isActive) handlePrefetch(item.href)
                          }}
                          onClick={(event) =>
                            handleNavClick(event, item.href, isActive, true)
                          }
                          className={cn(
                            "flex h-9 items-center gap-2 rounded-md px-2 text-body-small-medium transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                            isActive
                              ? "bg-fill-quinary text-text-primary"
                              : "text-text-secondary hover:bg-control-hover hover:text-text-primary"
                          )}
                        >
                          <Icon
                            aria-hidden="true"
                            strokeWidth={1.75}
                            className={cn(
                              "size-4 shrink-0",
                              isActive
                                ? "text-text-primary"
                                : "text-text-tertiary"
                            )}
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {item.label}
                          </span>
                          {item.reserveBadgeSlot || item.badge > 0 ? (
                            <span
                              aria-hidden={item.badge === 0 ? true : undefined}
                              className={cn(
                                "inline-flex min-w-5 shrink-0 items-center justify-center",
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
                  </div>
                </div>
              ))}
            </nav>
          </ScrollArea>
          {renderSidebarFooter(true)}
        </SheetContent>
      </Sheet>

      {mobileBottomItems.length > 0 ? (
        <nav
          aria-label="Mobile admin navigation"
          className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-border-gray bg-bg-primary px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden"
        >
          {mobileBottomItems.map((item) => {
            const Icon = item.icon
            const isActive = item.href === activeHref
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onMouseEnter={() => handlePrefetch(item.href)}
                onTouchStart={() => handlePrefetch(item.href)}
                onFocus={() => handlePrefetch(item.href)}
                onClick={(event) => handleNavClick(event, item.href, isActive)}
                className={cn(
                  "relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-body-micro-medium transition-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none",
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
                <span className="max-w-full truncate">{item.mobileLabel}</span>
                {item.badge > 0 ? (
                  <Badge
                    title={item.badge}
                    type="amber"
                    size="micro"
                    className="absolute top-1 left-[calc(50%+6px)] min-w-5 justify-center px-1 tabular-nums"
                  />
                ) : null}
              </Link>
            )
          })}
        </nav>
      ) : null}
    </div>
  )
}
