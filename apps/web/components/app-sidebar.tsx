"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  InboxIcon,
  LayoutDashboardIcon,
  MessageSquareIcon,
  PackageIcon,
  ReceiptTextIcon,
  SettingsIcon,
  TagsIcon,
  UsersIcon,
} from "lucide-react"

import { ActiveBar } from "@workspace/ui/components/ui/active-bar"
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
} from "@workspace/ui/components/ui/sidebar"
import { toast } from "@workspace/ui/components/ui/toast"
import { cn } from "@/lib/utils"
import { logoutAction } from "@/lib/auth/actions"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { NavUser } from "@/components/nav-user"
import { StoreSwitcher } from "@/components/store-switcher"
import {
  hasStorePermission,
  NAV_LABELS,
  type StorePermission,
} from "@/lib/hangbong-types"

const SIDEBAR_ITEM_HEIGHT = 32

interface NavItemConfig {
  key: keyof typeof NAV_LABELS.en
  href: string
  icon: React.ReactNode
  permission?: StorePermission
  badgeCount?: number
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname()
  const [animateBar, setAnimateBar] = React.useState(true)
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
    },
    {
      key: "overview",
      href: "/dashboard?view=overview",
      icon: <LayoutDashboardIcon aria-hidden="true" />,
      permission: "analytics:view",
    },
    {
      key: "orders",
      href: "/dashboard/orders",
      icon: <ReceiptTextIcon aria-hidden="true" />,
      permission: "orders:view",
      badgeCount: hasStorePermission(role, "orders:verify_payment")
        ? awaitingVerificationCount
        : 0,
    },
    {
      key: "products",
      href: "/dashboard/products",
      icon: <PackageIcon aria-hidden="true" />,
      permission: "catalog:view",
    },
    {
      key: "categories",
      href: "/dashboard/categories",
      icon: <TagsIcon aria-hidden="true" />,
      permission: "catalog:view",
    },
    {
      key: "builder",
      href: "/dashboard/builder",
      icon: <MessageSquareIcon aria-hidden="true" />,
      permission: "builder:edit",
    },
    {
      key: "team",
      href: "/dashboard/team",
      icon: <UsersIcon aria-hidden="true" />,
      permission: "team:view",
    },
    {
      key: "settings",
      href: "/dashboard/settings",
      icon: <SettingsIcon aria-hidden="true" />,
      permission: "settings:payment",
    },
  ]

  const visibleItems = navItems.filter(
    (item) => !item.permission || hasStorePermission(role, item.permission)
  )

  const canOpenSettings = hasStorePermission(role, "settings:payment")
  const canInvite = hasStorePermission(role, "team:invite_below_manager")

  const matchedRouteHref =
    visibleItems.find((item) => {
      const itemPath = item.href.split("?")[0] ?? item.href
      return itemPath === "/dashboard"
        ? pathname === "/dashboard"
        : pathname.startsWith(itemPath)
    })?.href ?? null
  const activeHref =
    pendingNav && pendingNav.from === pathname ? pendingNav.to : matchedRouteHref
  const activeIndex = visibleItems.findIndex((item) => item.href === activeHref)

  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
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
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>
            {locale === "km" ? "គ្រប់គ្រងហាង" : "Store"}
          </SidebarGroupLabel>
          <SidebarMenu className="relative gap-0 [--item-height:32px]">
            {visibleItems.map((item) => {
              const isActive = item.href === activeHref
              return (
                <SidebarMenuItem key={item.href} className="z-10">
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    tooltip={labels[item.key]}
                    className="h-(--item-height) min-h-0 bg-transparent py-0 text-body-small-regular text-text-secondary transition-[color,transform] duration-150 ease-out hover:bg-transparent hover:text-text-primary active:scale-[0.98] active:bg-transparent data-active:bg-transparent data-active:text-text-primary data-[active=true]:bg-transparent data-[active=true]:font-medium data-[active=true]:text-text-primary motion-reduce:transition-none"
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
                      }}
                    >
                      {item.icon}
                      <span
                        className={
                          locale === "km" ? "leading-relaxed" : undefined
                        }
                      >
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
            })}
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
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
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
