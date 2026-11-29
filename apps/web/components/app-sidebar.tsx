"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboardIcon,
  MessageSquareIcon,
  PackageIcon,
  ReceiptTextIcon,
  SettingsIcon,
  TagsIcon,
  UsersIcon,
} from "lucide-react"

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
import { logoutAction } from "@/lib/auth/actions"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { NavUser } from "@/components/nav-user"
import { StoreSwitcher } from "@/components/store-switcher"
import {
  hasStorePermission,
  NAV_LABELS,
  type StorePermission,
} from "@/lib/hangbong-types"

interface NavItemConfig {
  key: keyof typeof NAV_LABELS.en
  href: string
  icon: React.ReactNode
  permission?: StorePermission
  badgeCount?: number
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname()
  const {
    ownerProfile,
    stores,
    activeStore,
    setActiveStoreId,
    role,
    locale,
    awaitingVerificationCount,
    staff,
  } = useHangBong()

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
      key: "overview",
      href: "/dashboard",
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
          <SidebarMenu>
            {visibleItems.map((item) => {
              const isActive =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname.startsWith(item.href)
              return (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    tooltip={labels[item.key]}
                    className="transition-none"
                  >
                    <Link href={item.href}>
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
                    <SidebarMenuBadge className="bg-amber-muted-fill text-amber-emphasis tabular-nums">
                      {item.badgeCount}
                    </SidebarMenuBadge>
                  ) : null}
                </SidebarMenuItem>
              )
            })}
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
