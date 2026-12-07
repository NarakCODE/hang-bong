"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  BarChart3Icon,
  LandmarkIcon,
  MegaphoneIcon,
  PackageIcon,
  PercentIcon,
  ReceiptTextIcon,
  StoreIcon,
  TagsIcon,
  UserRoundIcon,
  WalletCardsIcon,
} from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Kbd } from "@workspace/ui/components/ui/kbd"
import { SearchField } from "@workspace/ui/components/ui/search-field"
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
import { StoreSwitcher } from "@/components/store-switcher"
import {
  hasStorePermission,
  NAV_LABELS,
  type StorePermission,
} from "@/lib/hangbong-types"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRightIcon, CreditCardIcon, InboxIcon, DashboardSquare01Icon, Message01Icon, SidebarLeftIcon, SettingsIcon, UserGroupIcon } from "@hugeicons/core-free-icons";

type SidebarSectionId = "desk" | "catalog" | "telegram" | "insights" | "store"

interface NavItemConfig {
  key: keyof typeof NAV_LABELS.en
  href: string
  icon: React.ReactNode
  permission?: StorePermission
  anyOfPermissions?: readonly StorePermission[]
  badgeCount?: number
  section: SidebarSectionId
  keywords?: string
}

const SECTION_ORDER: readonly SidebarSectionId[] = [
  "desk",
  "catalog",
  "telegram",
  "insights",
  "store",
]

const SECTION_TITLES: Record<SidebarSectionId, { en: string; km: string }> = {
  desk: { en: "Daily desk", km: "ការងារប្រចាំថ្ងៃ" },
  catalog: { en: "Catalog", km: "កាតាឡុក" },
  telegram: { en: "Telegram", km: "តេឡេក្រាម" },
  insights: { en: "Insights", km: "របាយការណ៍" },
  store: { en: "Store & team", km: "ហាង និងក្រុម" },
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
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
  const { isMobile, open, setOpen, setOpenMobile } = useSidebar()
  const searchInputRef = React.useRef<HTMLInputElement | null>(null)

  const [navQuery, setNavQuery] = React.useState("")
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
      icon: <HugeiconsIcon icon={InboxIcon} strokeWidth={2} aria-hidden="true" />,
      permission: "inbox:view",
      badgeCount: inboxUnreadCount,
      section: "desk",
      keywords: "chat dm telegram messages khqr",
    },
    {
      key: "overview",
      href: "/dashboard?view=overview",
      icon: <HugeiconsIcon icon={DashboardSquare01Icon} strokeWidth={2} aria-hidden="true" />,
      permission: "analytics:view",
      section: "desk",
      keywords: "home dashboard summary",
    },
    {
      key: "orders",
      href: "/dashboard/orders",
      icon: <ReceiptTextIcon aria-hidden="true" />,
      permission: "orders:view",
      badgeCount: hasStorePermission(role, "orders:verify_payment")
        ? awaitingVerificationCount
        : 0,
      section: "desk",
      keywords: "sales slips receipts fulfillment",
    },
    {
      key: "pos",
      href: "/dashboard/pos",
      icon: <WalletCardsIcon aria-hidden="true" />,
      permission: "orders:view",
      section: "desk",
      keywords: "register walkin counter cashier",
    },
    {
      key: "customers",
      href: "/dashboard/customers",
      icon: <UserRoundIcon aria-hidden="true" />,
      permission: "orders:view",
      section: "desk",
      keywords: "buyers crm contacts",
    },
    {
      key: "products",
      href: "/dashboard/products",
      icon: <PackageIcon aria-hidden="true" />,
      permission: "catalog:view",
      section: "catalog",
      keywords: "inventory stock sku variants",
    },
    {
      key: "categories",
      href: "/dashboard/categories",
      icon: <TagsIcon aria-hidden="true" />,
      permission: "catalog:view",
      section: "catalog",
      keywords: "collections menu groups",
    },
    {
      key: "promotions",
      href: "/dashboard/promotions",
      icon: <PercentIcon aria-hidden="true" />,
      permission: "catalog:view",
      section: "catalog",
      keywords: "discounts coupons codes",
    },
    {
      key: "builder",
      href: "/dashboard/builder",
      icon: <HugeiconsIcon icon={Message01Icon} strokeWidth={2} aria-hidden="true" />,
      permission: "builder:edit",
      section: "telegram",
      keywords: "bot auto reply mini app flow",
    },
    {
      key: "broadcasts",
      href: "/dashboard/marketing/broadcasts",
      icon: <MegaphoneIcon aria-hidden="true" />,
      permission: "inbox:reply",
      section: "telegram",
      keywords: "campaigns announcements",
    },
    {
      key: "finance",
      href: "/dashboard/finance",
      icon: <LandmarkIcon aria-hidden="true" />,
      permission: "finance:view",
      section: "insights",
      keywords: "payway settlements payouts delivery zones",
    },
    {
      key: "analytics",
      href: "/dashboard/analytics",
      icon: <BarChart3Icon aria-hidden="true" />,
      permission: "analytics:view",
      section: "insights",
      keywords: "revenue conversion metrics",
    },
    {
      key: "stores",
      href: "/dashboard/stores",
      icon: <StoreIcon aria-hidden="true" />,
      permission: "analytics:view",
      section: "store",
      keywords: "branches outlets",
    },
    {
      key: "team",
      href: "/dashboard/team",
      icon: <HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} aria-hidden="true" />,
      permission: "team:view",
      section: "store",
      keywords: "staff roles invites permissions",
    },
    {
      key: "billing",
      href: "/dashboard/billing",
      icon: <HugeiconsIcon icon={CreditCardIcon} strokeWidth={2} aria-hidden="true" />,
      permission: "settings:billing",
      section: "store",
      keywords: "plan subscription usage",
    },
    {
      key: "settings",
      href: "/dashboard/settings",
      icon: <HugeiconsIcon icon={SettingsIcon} strokeWidth={2} aria-hidden="true" />,
      anyOfPermissions: [
        "settings:payment",
        "settings:delivery",
        "settings:channels",
        "settings:bot",
      ],
      section: "store",
      keywords: "bakong khqr telegram bot payment delivery carriers shipping",
    },
  ]

  const visibleItems = navItems.filter((item) => {
    if (item.anyOfPermissions) {
      return item.anyOfPermissions.some((perm) => hasStorePermission(role, perm))
    }
    return !item.permission || hasStorePermission(role, item.permission)
  })

  const canOpenSettings =
    hasStorePermission(role, "settings:payment") ||
    hasStorePermission(role, "settings:delivery") ||
    hasStorePermission(role, "settings:channels") ||
    hasStorePermission(role, "settings:bot")
  const canInvite = hasStorePermission(role, "team:invite_below_manager")

  const matchedRouteHref = matchRouteHref(pathname, visibleItems)
  const activeHref =
    pendingNav && pendingNav.from === pathname ? pendingNav.to : matchedRouteHref

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (!isMobile && !open) return
        if (isEditableTarget(event.target) && document.activeElement !== searchInputRef.current) {
          return
        }
        event.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isMobile, open])

  const normalizedQuery = navQuery.trim().toLowerCase()
  const filteredItems = React.useMemo(() => {
    if (!normalizedQuery) return []
    return visibleItems.filter((item) => {
      const en = NAV_LABELS.en[item.key].toLowerCase()
      const km = NAV_LABELS.km[item.key].toLowerCase()
      const kw = (item.keywords ?? "").toLowerCase()
      return (
        en.includes(normalizedQuery) ||
        km.includes(normalizedQuery) ||
        item.href.toLowerCase().includes(normalizedQuery) ||
        kw.includes(normalizedQuery)
      )
    })
  }, [normalizedQuery, visibleItems])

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
      if (!catalogScope.enabled) return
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
      catalogScope.enabled,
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
                onValueChange={setActiveStoreId}
                settingsHref={canOpenSettings ? "/dashboard/settings" : undefined}
                inviteHref={canInvite ? "/dashboard/team?invite=1" : undefined}
                onSettingsClick={
                  canOpenSettings
                    ? undefined
                    : () =>
                        toast.warning({
                          heading:
                            "Store settings require the owner role in HangBong",
                        })
                }
                onInviteClick={
                  canInvite
                    ? undefined
                    : () =>
                        toast.warning({
                          heading: "Staff invitations require owner or manager role",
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

        <div className="relative px-0.5">
          <SearchField
            ref={searchInputRef}
            size="small"
            value={navQuery}
            onChange={(event) => setNavQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setNavQuery("")
                searchInputRef.current?.blur()
              } else if (event.key === "Enter" && filteredItems[0]) {
                event.preventDefault()
                const targetHref = filteredItems[0].href
                setNavQuery("")
                router.push(targetHref)
                if (isMobile) setOpenMobile(false)
              }
            }}
            placeholder={locale === "km" ? "ស្វែងរកម៉ឺនុយ..." : "Search pages"}
            aria-label={
              locale === "km" ? "ស្វែងរកម៉ឺនុយ" : "Search dashboard pages"
            }
            clearLabel={locale === "km" ? "សម្អាតការស្វែងរក" : "Clear page search"}
            inputClassName={cn(!navQuery && "pr-11")}
          />
          {!navQuery ? (
            <Kbd
              keys={["mod", "K"]}
              className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2"
            />
          ) : null}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {normalizedQuery ? (
          <SidebarGroup>
            <SidebarGroupLabel>
              {locale === "km" ? "លទ្ធផលស្វែងរក" : "Matches"}
            </SidebarGroupLabel>
            {filteredItems.length > 0 ? (
              <SidebarMenu>
                {filteredItems.map(renderNavLink)}
              </SidebarMenu>
            ) : (
              <div className="flex flex-col items-start gap-1.5 px-2.5 py-3 text-body-mini-regular text-text-tertiary">
                <span>
                  {locale === "km"
                    ? "រកមិនឃើញម៉ឺនុយទេ"
                    : "No pages match that search"}
                </span>
                <Button
                  type="button"
                  mode="ghost"
                  size="micro"
                  onClick={() => setNavQuery("")}
                >
                  {locale === "km" ? "សម្អាត" : "Reset filter"}
                </Button>
              </div>
            )}
          </SidebarGroup>
        ) : (
          SECTION_ORDER.map((sectionId) => {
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
          })
        )}
        <div className="px-2 pb-2">
          <StoreSetupCard />
        </div>
      </SidebarContent>

      <SidebarFooter>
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
