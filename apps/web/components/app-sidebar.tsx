"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowUpRightIcon,
  BarChart3Icon,
  ChevronDownIcon,
  CreditCardIcon,
  InboxIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  PackageIcon,
  PanelLeftIcon,
  PercentIcon,
  ReceiptTextIcon,
  SettingsIcon,
  StoreIcon,
  TagsIcon,
  UserRoundIcon,
  UsersIcon,
  WalletCardsIcon,
} from "lucide-react"

import { ActiveBar } from "@workspace/ui/components/ui/active-bar"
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
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { logoutAction } from "@/lib/auth/actions"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { StoreSetupCard } from "@/components/dashboard/store-setup-card"
import { NavUser } from "@/components/nav-user"
import { StoreSwitcher } from "@/components/store-switcher"
import {
  hasStorePermission,
  NAV_LABELS,
  type StorePermission,
} from "@/lib/hangbong-types"

const SIDEBAR_ITEM_HEIGHT = 32

type SidebarTab = "workspace" | "reports"
type SidebarSectionId = "desk" | "catalog" | "telegram" | "insights" | "store"

interface NavItemConfig {
  key: keyof typeof NAV_LABELS.en
  href: string
  icon: React.ReactNode
  permission?: StorePermission
  badgeCount?: number
  tab: SidebarTab
  section: SidebarSectionId
  keywords?: string
}

const SECTION_TITLES: Record<
  SidebarSectionId,
  { en: string; km: string; collapsible?: boolean }
> = {
  desk: { en: "Daily desk", km: "ការងារប្រចាំថ្ងៃ" },
  catalog: { en: "Catalog", km: "កាតាឡុក", collapsible: true },
  telegram: { en: "Telegram", km: "តេឡេក្រាម", collapsible: true },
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

  const [animateBar, setAnimateBar] = React.useState(true)
  const [navQuery, setNavQuery] = React.useState("")
  const [manualTab, setManualTab] = React.useState<{
    routeKey: string
    tab: SidebarTab
  } | null>(null)
  const [collapsedSections, setCollapsedSections] = React.useState<
    Record<string, boolean>
  >({})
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
      icon: <InboxIcon aria-hidden="true" />,
      permission: "inbox:view",
      badgeCount: inboxUnreadCount,
      tab: "workspace",
      section: "desk",
      keywords: "chat dm telegram messages khqr",
    },
    {
      key: "overview",
      href: "/dashboard?view=overview",
      icon: <LayoutDashboardIcon aria-hidden="true" />,
      permission: "analytics:view",
      tab: "workspace",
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
      tab: "workspace",
      section: "desk",
      keywords: "sales slips receipts fulfillment",
    },
    {
      key: "pos",
      href: "/dashboard/pos",
      icon: <WalletCardsIcon aria-hidden="true" />,
      permission: "orders:view",
      tab: "workspace",
      section: "desk",
      keywords: "register walkin counter cashier",
    },
    {
      key: "customers",
      href: "/dashboard/customers",
      icon: <UserRoundIcon aria-hidden="true" />,
      permission: "orders:view",
      tab: "workspace",
      section: "desk",
      keywords: "buyers crm contacts",
    },
    {
      key: "products",
      href: "/dashboard/products",
      icon: <PackageIcon aria-hidden="true" />,
      permission: "catalog:view",
      tab: "workspace",
      section: "catalog",
      keywords: "inventory stock sku variants",
    },
    {
      key: "categories",
      href: "/dashboard/categories",
      icon: <TagsIcon aria-hidden="true" />,
      permission: "catalog:view",
      tab: "workspace",
      section: "catalog",
      keywords: "collections menu groups",
    },
    {
      key: "promotions",
      href: "/dashboard/promotions",
      icon: <PercentIcon aria-hidden="true" />,
      permission: "catalog:view",
      tab: "workspace",
      section: "catalog",
      keywords: "discounts coupons codes",
    },
    {
      key: "builder",
      href: "/dashboard/builder",
      icon: <MessageSquareIcon aria-hidden="true" />,
      permission: "builder:edit",
      tab: "workspace",
      section: "telegram",
      keywords: "bot auto reply mini app flow",
    },
    {
      key: "broadcasts",
      href: "/dashboard/marketing/broadcasts",
      icon: <MegaphoneIcon aria-hidden="true" />,
      permission: "inbox:reply",
      tab: "workspace",
      section: "telegram",
      keywords: "campaigns announcements",
    },
    {
      key: "finance",
      href: "/dashboard/finance",
      icon: <LandmarkIcon aria-hidden="true" />,
      permission: "finance:view",
      tab: "reports",
      section: "insights",
      keywords: "payway settlements payouts delivery zones",
    },
    {
      key: "analytics",
      href: "/dashboard/analytics",
      icon: <BarChart3Icon aria-hidden="true" />,
      permission: "analytics:view",
      tab: "reports",
      section: "insights",
      keywords: "revenue conversion metrics",
    },
    {
      key: "stores",
      href: "/dashboard/stores",
      icon: <StoreIcon aria-hidden="true" />,
      permission: "analytics:view",
      tab: "reports",
      section: "store",
      keywords: "branches outlets",
    },
    {
      key: "team",
      href: "/dashboard/team",
      icon: <UsersIcon aria-hidden="true" />,
      permission: "team:view",
      tab: "reports",
      section: "store",
      keywords: "staff roles invites permissions",
    },
    {
      key: "billing",
      href: "/dashboard/billing",
      icon: <CreditCardIcon aria-hidden="true" />,
      permission: "settings:payment",
      tab: "reports",
      section: "store",
      keywords: "plan subscription usage",
    },
    {
      key: "settings",
      href: "/dashboard/settings",
      icon: <SettingsIcon aria-hidden="true" />,
      permission: "settings:payment",
      tab: "reports",
      section: "store",
      keywords: "bakong khqr telegram bot payment",
    },
  ]

  const visibleItems = navItems.filter(
    (item) => !item.permission || hasStorePermission(role, item.permission)
  )

  const canOpenSettings = hasStorePermission(role, "settings:payment")
  const canInvite = hasStorePermission(role, "team:invite_below_manager")

  const matchedRouteHref = matchRouteHref(pathname, visibleItems)
  const activeHref =
    pendingNav && pendingNav.from === pathname ? pendingNav.to : matchedRouteHref
  const activeRouteItem = visibleItems.find((item) => item.href === activeHref)
  const activeTab: SidebarTab =
    manualTab && manualTab.routeKey === pathname
      ? manualTab.tab
      : (activeRouteItem?.tab ?? "workspace")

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

  const workspaceHasItems = visibleItems.some((item) => item.tab === "workspace")
  const reportsHasItems = visibleItems.some((item) => item.tab === "reports")
  const showTabs = workspaceHasItems && reportsHasItems && !navQuery.trim()
  const effectiveTab: SidebarTab = !reportsHasItems
    ? "workspace"
    : !workspaceHasItems
      ? "reports"
      : activeTab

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

  const tabSections: SidebarSectionId[] =
    effectiveTab === "workspace"
      ? ["desk", "catalog", "telegram"]
      : ["insights", "store"]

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

  const renderNavLink = (item: NavItemConfig) => {
    const isActive = item.href === activeHref
    return (
      <SidebarMenuItem key={item.href} className="z-10">
        <SidebarMenuButton
          asChild
          isActive={isActive}
          tooltip={labels[item.key]}
          className="h-(--item-height) min-h-0 bg-transparent py-0 text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:bg-transparent hover:text-text-primary active:bg-transparent data-active:bg-transparent data-active:text-text-primary data-[active=true]:bg-transparent data-[active=true]:font-medium data-[active=true]:text-text-primary motion-reduce:transition-none"
        >
          <Link
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            onPointerDown={() => setAnimateBar(true)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                setAnimateBar(false)
              }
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
              "z-10 min-w-6 justify-center tabular-nums",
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
    <Sidebar variant="inset" {...props}>
      <SidebarHeader className="gap-2">
        <div className="flex items-center gap-1">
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
                void logoutAction()
              }}
            />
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
              <PanelLeftIcon aria-hidden="true" className="size-4" />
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

        {showTabs ? (
          <div className="px-0.5">
            <Tabs.Root
              value={effectiveTab}
              onValueChange={(next) => {
                setAnimateBar(false)
                setManualTab({ routeKey: pathname, tab: next as SidebarTab })
              }}
            >
              <Tabs.List
                variant="default"
                aria-label={
                  locale === "km" ? "ផ្នែកនាំផ្លូវ" : "Sidebar workspace views"
                }
                className="grid w-full grid-cols-2"
              >
                <Tabs.Trigger
                  value="workspace"
                  className={cn(
                    "justify-center transition-none",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km" ? "ការងារ" : "Workspace"}
                </Tabs.Trigger>
                <Tabs.Trigger
                  value="reports"
                  className={cn(
                    "justify-center transition-none",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km" ? "របាយការណ៍" : "Reports"}
                </Tabs.Trigger>
              </Tabs.List>
            </Tabs.Root>
          </div>
        ) : null}
      </SidebarHeader>

      <SidebarContent>
        {normalizedQuery ? (
          <SidebarGroup>
            <SidebarGroupLabel>
              {locale === "km" ? "លទ្ធផលស្វែងរក" : "Matches"}
            </SidebarGroupLabel>
            {filteredItems.length > 0 ? (
              <SidebarMenu className="relative gap-0 [--item-height:32px]">
                {filteredItems.map(renderNavLink)}
                {(() => {
                  const idx = filteredItems.findIndex(
                    (item) => item.href === activeHref
                  )
                  return idx >= 0 ? (
                    <li
                      aria-hidden="true"
                      className="pointer-events-none static m-0 h-0 list-none p-0"
                    >
                      <ActiveBar
                        top={idx * SIDEBAR_ITEM_HEIGHT}
                        className="transition-none"
                      />
                    </li>
                  ) : null
                })()}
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
          tabSections.map((sectionId) => {
            const sectionItems = visibleItems.filter(
              (item) => item.section === sectionId
            )
            if (sectionItems.length === 0) return null
            const meta = SECTION_TITLES[sectionId]
            const isCollapsible = Boolean(meta.collapsible)
            const isCollapsed =
              isCollapsible && activeRouteItem?.section !== sectionId
                ? Boolean(collapsedSections[sectionId])
                : false
            const activeIndex = sectionItems.findIndex(
              (item) => item.href === activeHref
            )

            return (
              <SidebarGroup key={sectionId} className="py-1.5">
                {isCollapsible ? (
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() =>
                      setCollapsedSections((prev) => ({
                        ...prev,
                        [sectionId]: !isCollapsed,
                      }))
                    }
                    className="flex h-7 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-body-mini-medium text-text-tertiary transition-none hover:bg-control-hover hover:text-text-secondary"
                  >
                    <span
                      className={locale === "km" ? "leading-relaxed" : undefined}
                    >
                      {locale === "km" ? meta.km : meta.en}
                    </span>
                    <ChevronDownIcon
                      aria-hidden="true"
                      className={cn(
                        "size-3.5 shrink-0 transition-transform duration-150 ease-out",
                        isCollapsed && "-rotate-90"
                      )}
                    />
                  </button>
                ) : (
                  <SidebarGroupLabel>
                    {locale === "km" ? meta.km : meta.en}
                  </SidebarGroupLabel>
                )}

                {!isCollapsed ? (
                  <SidebarMenu
                    className={cn(
                      "relative gap-0 [--item-height:32px]",
                      isCollapsible &&
                        "ml-2.5 border-l border-border-gray pl-2"
                    )}
                  >
                    {sectionItems.map(renderNavLink)}
                    {activeIndex >= 0 ? (
                      <li
                        aria-hidden="true"
                        className="pointer-events-none static m-0 h-0 list-none p-0"
                      >
                        <ActiveBar
                          top={activeIndex * SIDEBAR_ITEM_HEIGHT}
                          className={cn(!animateBar && "transition-none")}
                        />
                      </li>
                    ) : null}
                  </SidebarMenu>
                ) : null}
              </SidebarGroup>
            )
          })
        )}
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
              <ArrowUpRightIcon
                aria-hidden="true"
                className="size-3.5 shrink-0 text-text-tertiary"
              />
            </Link>
          </div>
        ) : null}
        <StoreSetupCard />
        <NavUser
          user={{
            name: ownerProfile.name,
            email: ownerProfile.contact,
          }}
        />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
