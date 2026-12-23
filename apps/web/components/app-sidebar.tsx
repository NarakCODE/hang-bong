"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  RiArchiveLine,
  RiBankCardLine,
  RiBankLine,
  RiCloseLine,
  RiDashboardLine,
  RiFileList3Line,
  RiGroupLine,
  RiInbox2Line,
  RiMegaphoneLine,
  RiPriceTag3Line,
  RiRobot2Line,
  RiSideBarFill,
  RiStore2Line,
  RiUserLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Counter } from "@workspace/ui/components/base/badges/counter"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { Drawer } from "@workspace/ui/components/base/drawer/drawer"
import { cx } from "@workspace/ui/utils/cx"
import { useAppFrame } from "@/components/app-frame"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { StoreSetupCard } from "@/components/dashboard/store-setup-card"
import { NavUser } from "@/components/nav-user"
import { PageSearchTrigger } from "@/components/search/page-search"
import { StoreSwitcher } from "@/components/store-switcher"
import { useShortcutLabel } from "@/components/ui/shortcut"
import {
  hasStorePermission,
  NAV_LABELS,
  type StorePermission,
} from "@/lib/hangbong-types"
import { getBrowserQueryClient } from "@/lib/query/client"
import { prefetchDashboardRoute } from "@/lib/query/prefetch"
import { createMerchantScope } from "@/lib/query/scope"
import { toast } from "@/lib/toast"

type SidebarSectionId = "desk" | "catalog" | "telegram" | "store"

interface NavItemConfig {
  key: keyof typeof NAV_LABELS.en
  href: string
  icon: RemixiconComponentType
  permission?: StorePermission
  badgeCount?: number
  section?: SidebarSectionId
}

const SECTION_ORDER: readonly SidebarSectionId[] = [
  "desk",
  "catalog",
  "telegram",
  "store",
]

const SECTION_TITLES: Record<SidebarSectionId, { en: string; km: string }> = {
  desk: { en: "Daily desk", km: "ការងារប្រចាំថ្ងៃ" },
  catalog: { en: "Catalog", km: "កាតាឡុក" },
  telegram: { en: "Telegram", km: "តេឡេក្រាម" },
  store: { en: "Store & team", km: "ហាង និងក្រុម" },
}

function matchRouteHref(
  pathname: string,
  items: readonly NavItemConfig[]
): string | null {
  return (
    items.find((item) => {
      const itemPath = item.href.split("?")[0] ?? item.href
      return itemPath === "/dashboard"
        ? pathname === "/dashboard"
        : pathname.startsWith(itemPath)
    })?.href ?? null
  )
}

/** The dashboard's navigation: a floating panel that folds to an icon rail, and a drawer on phones. */
export function AppSidebar() {
  const pathname = usePathname()
  const { locale } = useHangBong()
  const { collapsed, drawerOpen, setDrawerOpen } = useAppFrame()

  React.useEffect(() => {
    setDrawerOpen(false)
  }, [pathname, setDrawerOpen])

  return (
    <>
      <div className="sticky top-0 hidden h-dvh shrink-0 py-3 ps-3 md:block">
        <aside
          className={cx(
            "flex h-full flex-col overflow-hidden rounded-3xl border border-border-button-white bg-background-secondary-default shadow-sidebar transition-[width] duration-300 ease-in-out motion-reduce:transition-none",
            collapsed ? "w-15" : "w-65"
          )}
        >
          <SidebarContents />
        </aside>
      </div>
      <Drawer
        isOpen={drawerOpen}
        onOpenChange={setDrawerOpen}
        placement="start"
        size="sm"
        aria-label={locale === "km" ? "ម៉ឺនុយ" : "Navigation"}
        className="gap-0 bg-background-secondary-default py-0"
      >
        <SidebarContents mobile />
      </Drawer>
    </>
  )
}

/** Text beside an icon. It fades and folds away as the sidebar becomes a rail. */
function Foldable({
  folded,
  className,
  children,
}: {
  folded: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cx(
        "flex min-w-0 items-center overflow-hidden transition-[max-width,opacity,filter] duration-300 ease-in-out motion-reduce:transition-none",
        folded ? "max-w-0 opacity-0 blur-[3px]" : "max-w-full opacity-100",
        className
      )}
    >
      {children}
    </span>
  )
}

function SidebarContents({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname()
  const router = useRouter()
  const { collapsed, setCollapsed, setDrawerOpen } = useAppFrame()
  const folded = !mobile && collapsed
  const toggleShortcut = useShortcutLabel("B")

  const [pendingNav, setPendingNav] = React.useState<{
    from: string
    to: string
  } | null>(null)
  const {
    ownerProfile,
    stores,
    activeStore,
    setActiveStoreId,
    role,
    locale,
    awaitingVerificationCount,
    inboxUnreadCount,
    staff,
    catalogScope,
  } = useHangBong()

  React.useEffect(() => {
    if (!pendingNav) return
    const timer = window.setTimeout(() => setPendingNav(null), 1500)
    return () => window.clearTimeout(timer)
  }, [pendingNav])

  const labels = NAV_LABELS[locale]

  const storeOptions = React.useMemo(
    () =>
      stores.map((store) => ({
        id: store.id,
        name: store.name,
        location: store.location,
        logoUrl: store.logoUrl,
        memberCount: staff.length > 0 ? staff.length : undefined,
      })),
    [stores, staff.length]
  )

  const navItems: NavItemConfig[] = [
    {
      key: "inbox",
      href: "/dashboard/inbox",
      icon: RiInbox2Line,
      permission: "inbox:view",
      badgeCount: inboxUnreadCount,
      section: "desk",
    },
    {
      key: "overview",
      href: "/dashboard?view=overview",
      icon: RiDashboardLine,
      permission: "analytics:view",
      section: "desk",
    },
    ...(hasStorePermission(role, "analytics:view")
      ? []
      : ([
          {
            key: "finance",
            href: "/dashboard?tab=finance",
            icon: RiBankLine,
            permission: "finance:view",
            section: "desk",
          },
        ] as NavItemConfig[])),
    {
      key: "orders",
      href: "/dashboard/orders",
      icon: RiFileList3Line,
      permission: "orders:view",
      badgeCount: hasStorePermission(role, "orders:verify_payment")
        ? awaitingVerificationCount
        : 0,
      section: "desk",
    },
    {
      key: "customers",
      href: "/dashboard/customers",
      icon: RiUserLine,
      permission: "customers:view",
      section: "desk",
    },
    {
      key: "products",
      href: "/dashboard/products",
      icon: RiArchiveLine,
      permission: "catalog:view",
      section: "catalog",
    },
    {
      key: "categories",
      href: "/dashboard/categories",
      icon: RiPriceTag3Line,
      permission: "catalog:view",
      section: "catalog",
    },
    {
      key: "builder",
      href: "/dashboard/builder",
      icon: RiRobot2Line,
      permission: "builder:edit",
      section: "telegram",
    },
    {
      key: "broadcasts",
      href: "/dashboard/broadcasts",
      icon: RiMegaphoneLine,
      permission: "broadcasts:view",
      section: "telegram",
    },
    {
      key: "stores",
      href: "/dashboard/stores",
      icon: RiStore2Line,
      section: "store",
    },
    {
      key: "team",
      href: "/dashboard/team",
      icon: RiGroupLine,
      permission: "team:view",
      section: "store",
    },
    {
      key: "billing",
      href: "/dashboard/billing",
      icon: RiBankCardLine,
      permission: "settings:billing",
      section: "store",
    },
  ]

  const isNavItemVisible = (item: NavItemConfig) =>
    !item.permission || hasStorePermission(role, item.permission)

  const visibleItems = navItems.filter(isNavItemVisible)
  const canOpenSettings = (
    [
      "settings:payment",
      "settings:delivery",
      "settings:channels",
      "settings:bot",
    ] as const
  ).some((perm) => hasStorePermission(role, perm))
  const defaultSettingsHref = hasStorePermission(role, "settings:payment")
    ? "/settings/store"
    : "/settings/profile"
  const canInvite = hasStorePermission(role, "team:invite_below_manager")

  const matchedRouteHref = matchRouteHref(pathname, visibleItems)
  const activeHref =
    pendingNav && pendingNav.from === pathname
      ? pendingNav.to
      : matchedRouteHref

  const handlePrefetch = React.useCallback(
    (href: string) => {
      router.prefetch(href)
      if (!catalogScope.storeId || !catalogScope.principalId) return
      prefetchDashboardRoute({
        href,
        queryClient: getBrowserQueryClient(),
        scope: createMerchantScope({
          principalId: catalogScope.principalId,
          storeId: catalogScope.storeId,
          impersonationSessionId: catalogScope.impersonationSessionId,
        }),
        role,
        hasImpersonation: Boolean(catalogScope.impersonationSessionId),
      })
    },
    [
      catalogScope.impersonationSessionId,
      catalogScope.principalId,
      catalogScope.storeId,
      role,
      router,
    ]
  )

  const isKm = locale === "km"

  const renderNavLink = (item: NavItemConfig) => {
    const isActive = item.href === activeHref
    const label = labels[item.key]
    const hasBadge = Boolean(item.badgeCount && item.badgeCount > 0)
    const Icon = item.icon
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={isActive ? "page" : undefined}
        title={folded ? label : undefined}
        onMouseEnter={() => {
          if (!isActive) handlePrefetch(item.href)
        }}
        onFocus={() => {
          if (!isActive) handlePrefetch(item.href)
        }}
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
          if (mobile) setDrawerOpen(false)
        }}
        className={cx(
          "relative flex h-9 items-center justify-between overflow-hidden rounded-2lg px-2 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset",
          isActive
            ? "bg-linear-to-b from-accent-500 to-accent-600 text-white shadow-nav-selected focus-visible:ring-white"
            : "text-text-secondary hover:bg-background-secondary-hover"
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Icon
            aria-hidden="true"
            className={cx(
              "size-5 shrink-0",
              isActive ? "text-white" : "text-foreground-icon-secondary"
            )}
          />
          <Foldable folded={folded}>
            <span
              className={cx(
                "truncate text-body-medium",
                isKm && "leading-relaxed"
              )}
            >
              {label}
            </span>
          </Foldable>
        </span>
        {hasBadge ? (
          <>
            <Foldable folded={folded} className="shrink-0">
              <Counter
                color={isActive ? "primary" : "neutral"}
                className="min-w-5 tabular-nums"
              >
                {item.badgeCount}
              </Counter>
            </Foldable>
            {folded ? (
              <span
                aria-hidden="true"
                className={cx(
                  "absolute end-1 top-1 size-2 rounded-full",
                  isActive ? "bg-white" : "bg-accent-500"
                )}
              />
            ) : null}
          </>
        ) : null}
      </Link>
    )
  }

  const collapseLabel = collapsed
    ? isKm
      ? "បង្ហាញរបារចំហៀង"
      : "Show sidebar"
    : isKm
      ? "លាក់របារចំហៀង"
      : "Hide sidebar"

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3 px-2.75 pt-2.75">
        <div
          className={cx(
            "flex gap-1",
            folded ? "flex-col-reverse items-center gap-2" : "items-center"
          )}
        >
          <StoreSwitcher
            stores={storeOptions}
            value={activeStore.id}
            locale={locale}
            folded={folded}
            onValueChange={setActiveStoreId}
            settingsHref={canOpenSettings ? defaultSettingsHref : undefined}
            inviteHref={canInvite ? "/dashboard/team?invite=1" : undefined}
            onSettingsClick={
              canOpenSettings
                ? undefined
                : () =>
                    toast.warning(
                      isKm
                        ? "ការកំណត់ហាងត្រូវការសិទ្ធិជាម្ចាស់ហាង"
                        : "Store settings require the owner role in HangBong"
                    )
            }
            onInviteClick={
              canInvite
                ? undefined
                : () =>
                    toast.warning(
                      isKm
                        ? "ការអញ្ជើញបុគ្គលិកត្រូវការសិទ្ធិម្ចាស់ហាង ឬអ្នកគ្រប់គ្រង"
                        : "Staff invitations require owner or manager role"
                    )
            }
            createStoreHref="/onboarding?mode=new-store"
          />
          {mobile ? (
            <IconButton
              icon={RiCloseLine}
              aria-label={isKm ? "បិទម៉ឺនុយ" : "Close navigation"}
              onClick={() => setDrawerOpen(false)}
            />
          ) : (
            <IconButton
              icon={RiSideBarFill}
              aria-label={collapseLabel}
              aria-expanded={!collapsed}
              title={`${collapseLabel} (${toggleShortcut})`}
              onClick={() => setCollapsed((current) => !current)}
              className="text-foreground-icon-tertiary aria-expanded:bg-transparent aria-expanded:hover:bg-background-tertiary-default"
            />
          )}
        </div>
        <PageSearchTrigger
          variant={folded ? "rail" : "sidebar"}
          onOpen={mobile ? () => setDrawerOpen(false) : undefined}
        />
      </div>

      <nav
        aria-label={isKm ? "ម៉ឺនុយផ្ទាំងគ្រប់គ្រង" : "Dashboard"}
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto overscroll-contain px-2.75 py-3 [scrollbar-width:none]"
      >
        {SECTION_ORDER.map((sectionId) => {
          const sectionItems = visibleItems.filter(
            (item) => item.section === sectionId
          )
          if (sectionItems.length === 0) return null
          const title = SECTION_TITLES[sectionId][isKm ? "km" : "en"]

          return (
            <div
              key={sectionId}
              role="group"
              aria-label={title}
              className="flex flex-col gap-1"
            >
              {folded ? null : (
                <span
                  aria-hidden="true"
                  className={cx(
                    "truncate px-2 pb-0.5 text-body-2-medium text-text-tertiary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {title}
                </span>
              )}
              {sectionItems.map(renderNavLink)}
            </div>
          )
        })}
      </nav>

      <div className="flex shrink-0 flex-col gap-3 px-2.75 pb-2.75">
        {folded ? null : <StoreSetupCard />}
        <NavUser
          folded={folded}
          mobile={mobile}
          user={{
            name: ownerProfile.name,
            email: ownerProfile.contact,
            avatar: ownerProfile.avatarUrl ?? undefined,
          }}
        />
      </div>
    </>
  )
}
