"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@workspace/ui/components/ui/button"
import { Kbd } from "@workspace/ui/components/ui/kbd"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@workspace/ui/components/ui/sidebar"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { logoutAction } from "@/lib/auth/actions"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { prefetchDashboardRoute } from "@/lib/query/prefetch"
import { createMerchantScope } from "@/lib/query/scope"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { StoreSetupCard } from "@/components/dashboard/store-setup-card"
import { WorkspaceSyncIndicator } from "@/components/dashboard/workspace-sync-indicator"
import { NavUser } from "@/components/nav-user"
import { PageSearchTrigger } from "@/components/search/page-search"
import { StoreSwitcher } from "@/components/store-switcher"
import {
  hasStorePermission,
  NAV_LABELS,
  type StorePermission,
} from "@/lib/hangbong-types"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRightIcon, BankIcon, CreditCardIcon, InboxIcon, Invoice01Icon, DashboardSquare01Icon, Megaphone01Icon, Message01Icon, PackageIcon, SidebarLeftIcon, Store01Icon, Tag01Icon, User02Icon, UserGroupIcon } from "@hugeicons/core-free-icons";

type SidebarSectionId = "desk" | "catalog" | "telegram" | "store"

interface NavItemConfig {
  key: keyof typeof NAV_LABELS.en
  href: string
  icon: React.ReactNode
  permission?: StorePermission
  badgeCount?: number
  section?: SidebarSectionId
  keywords?: string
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

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname()
  const router = useRouter()
  const { isMobile, setOpen, setOpenMobile } = useSidebar()
  const prevPathRef = React.useRef(pathname)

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
      icon: <HugeiconsIcon icon={InboxIcon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "inbox:view",
      badgeCount: inboxUnreadCount,
      section: "desk",
      keywords: "chat dm telegram messages khqr",
    },
    {
      key: "overview",
      href: "/dashboard?view=overview",
      icon: <HugeiconsIcon icon={DashboardSquare01Icon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "analytics:view",
      section: "desk",
      keywords: "home dashboard summary finance settlements payouts reconciliation",
    },
    ...(hasStorePermission(role, "analytics:view")
      ? []
      : ([
          {
            key: "finance",
            href: "/dashboard?tab=finance",
            icon: <HugeiconsIcon icon={BankIcon} strokeWidth={1.75} aria-hidden="true" />,
            permission: "finance:view",
            section: "desk",
            keywords: "finance settlements payouts reconciliation",
          },
        ] as NavItemConfig[])),
    {
      key: "orders",
      href: "/dashboard/orders",
      icon: <HugeiconsIcon icon={Invoice01Icon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "orders:view",
      badgeCount: hasStorePermission(role, "orders:verify_payment")
        ? awaitingVerificationCount
        : 0,
      section: "desk",
      keywords: "sales slips receipts fulfillment",
    },
    {
      key: "customers",
      href: "/dashboard/customers",
      icon: <HugeiconsIcon icon={User02Icon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "customers:view",
      section: "desk",
      keywords: "crm buyers telegram contacts users phone",
    },
    {
      key: "products",
      href: "/dashboard/products",
      icon: <HugeiconsIcon icon={PackageIcon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "catalog:view",
      section: "catalog",
      keywords: "inventory stock sku variants",
    },
    {
      key: "categories",
      href: "/dashboard/categories",
      icon: <HugeiconsIcon icon={Tag01Icon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "catalog:view",
      section: "catalog",
      keywords: "collections menu groups",
    },
    {
      key: "builder",
      href: "/dashboard/builder",
      icon: <HugeiconsIcon icon={Message01Icon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "builder:edit",
      section: "telegram",
      keywords: "bot auto reply mini app flow",
    },
    {
      key: "broadcasts",
      href: "/dashboard/broadcasts",
      icon: <HugeiconsIcon icon={Megaphone01Icon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "broadcasts:view",
      section: "telegram",
      keywords: "broadcast campaigns telegram promo labels audience",
    },
    {
      key: "stores",
      href: "/dashboard/stores",
      icon: <HugeiconsIcon icon={Store01Icon} strokeWidth={1.75} aria-hidden="true" />,
      section: "store",
      keywords: "stores shops branches workspaces create switch manage",
    },
    {
      key: "team",
      href: "/dashboard/team",
      icon: <HugeiconsIcon icon={UserGroupIcon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "team:view",
      section: "store",
      keywords: "staff roles invites permissions",
    },
    {
      key: "billing",
      href: "/dashboard/billing",
      icon: <HugeiconsIcon icon={CreditCardIcon} strokeWidth={1.75} aria-hidden="true" />,
      permission: "settings:billing",
      section: "store",
      keywords: "plan subscription usage",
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
    pendingNav && pendingNav.from === pathname ? pendingNav.to : matchedRouteHref

  React.useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname
      if (isMobile) setOpenMobile(false)
    }
  }, [isMobile, pathname, setOpenMobile])

  const handleCollapse = () => {
    if (isMobile) {
      setOpenMobile(false)
      return
    }
    setOpen(false)
    window.requestAnimationFrame(() => {
      const expandButton = document.querySelector<HTMLButtonElement>(
        '[data-sidebar="trigger"]'
      )
      expandButton?.focus()
    })
  }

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

  const renderNavLink = (item: NavItemConfig) => {
    const isActive = item.href === activeHref
    return (
      <SidebarMenuItem key={item.href}>
        <SidebarMenuButton
          asChild
          isActive={isActive}
          tooltip={labels[item.key]}
          className="transition-none"
        >
          <Link
            href={item.href}
            aria-current={isActive ? "page" : undefined}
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
              if (isMobile) {
                setOpenMobile(false)
              }
            }}
          >
            {item.icon}
            <span className={locale === "km" ? "leading-relaxed" : undefined}>
              {labels[item.key]}
            </span>
          </Link>
        </SidebarMenuButton>
        {item.badgeCount && item.badgeCount > 0 ? (
          <SidebarMenuBadge
            className={cn(
              "min-w-6 justify-center tabular-nums",
              item.key === "inbox"
                ? "bg-blue-muted-fill text-blue-emphasis"
                : "bg-amber-muted-fill text-amber-emphasis"
            )}
          >
            {item.badgeCount}
          </SidebarMenuBadge>
        ) : null}
      </SidebarMenuItem>
    )
  }

  return (
    <Sidebar variant="sidebar" {...props}>
      <SidebarHeader className="gap-2">
        <div className="flex items-center gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <div className="min-w-0 flex-1">
              <StoreSwitcher
                stores={storeOptions}
                value={activeStore.id}
                locale={locale}
                onValueChange={setActiveStoreId}
                settingsHref={canOpenSettings ? defaultSettingsHref : undefined}
                inviteHref={canInvite ? "/dashboard/team?invite=1" : undefined}
                onSettingsClick={
                  canOpenSettings
                    ? undefined
                    : () =>
                        toast.warning({
                          heading:
                            locale === "km"
                              ? "ការកំណត់ហាងត្រូវការសិទ្ធិជាម្ចាស់ហាង"
                              : "Store settings require the owner role in HangBong",
                        })
                }
                onInviteClick={
                  canInvite
                    ? undefined
                    : () =>
                        toast.warning({
                          heading:
                            locale === "km"
                              ? "ការអញ្ជើញបុគ្គលិកត្រូវការសិទ្ធិម្ចាស់ហាង ឬអ្នកគ្រប់គ្រង"
                              : "Staff invitations require owner or manager role",
                        })
                }
                createStoreHref="/onboarding?mode=new-store"
                onLogout={() => {
                  resetPrivateQueries(getBrowserQueryClient())
                  void logoutAction()
                }}
              />
            </div>
            <WorkspaceSyncIndicator compact className="group-data-[collapsible=icon]:hidden" />
          </div>
          <Tooltip
            content={
              <span className="inline-flex items-center gap-1.5">
                <span>
                  {locale === "km" ? "លាក់របារចំហៀង" : "Hide sidebar"}
                </span>
                <Kbd keys={["mod", "B"]} />
              </span>
            }
          >
            <Button
              type="button"
              mode="ghost"
              size="icon-sm"
              aria-label={locale === "km" ? "លាក់របារចំហៀង" : "Hide sidebar"}
              onClick={handleCollapse}
              className="shrink-0 text-text-secondary hover:text-text-primary"
            >
              <HugeiconsIcon icon={SidebarLeftIcon} strokeWidth={2} aria-hidden="true" className="size-4" />
            </Button>
          </Tooltip>
        </div>

        <div className="px-0.5 group-data-[collapsible=icon]:hidden">
          <PageSearchTrigger variant="sidebar" />
        </div>
        <div className="hidden justify-center group-data-[collapsible=icon]:flex">
          <PageSearchTrigger variant="icon" />
        </div>
      </SidebarHeader>

      <SidebarContent>
        {SECTION_ORDER.map((sectionId) => {
          const sectionItems = visibleItems.filter(
            (item) => item.section === sectionId
          )
          if (sectionItems.length === 0) return null
          const meta = SECTION_TITLES[sectionId]

          return (
            <SidebarGroup key={sectionId}>
              <SidebarGroupLabel
                className={locale === "km" ? "leading-relaxed" : undefined}
              >
                {locale === "km" ? meta.km : meta.en}
              </SidebarGroupLabel>
              <SidebarMenu>
                {sectionItems.map(renderNavLink)}
              </SidebarMenu>
            </SidebarGroup>
          )
        })}
      </SidebarContent>

      <SidebarFooter>
        <StoreSetupCard />
        {activeStore.slug ? (
          <div className="px-1">
            <Link
              href={`/s/${activeStore.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary"
            >
              <span className={locale === "km" ? "leading-relaxed" : undefined}>
                {locale === "km" ? "បើកហាងអនឡាញ" : "Open storefront"}
              </span>
              <HugeiconsIcon icon={ArrowUpRightIcon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0 text-text-tertiary" />
            </Link>
          </div>
        ) : null}
        <NavUser
          user={{
            name: ownerProfile.name,
            email: ownerProfile.contact,
            avatar: ownerProfile.avatarUrl ?? undefined,
          }}
        />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
