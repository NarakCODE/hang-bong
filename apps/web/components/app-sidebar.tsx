"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  RiArchiveLine,
  RiBankLine,
  RiDashboardLine,
  RiFileList3Line,
  RiGroupLine,
  RiInbox2Line,
  RiLiveLine,
  RiMegaphoneLine,
  RiPriceTag3Line,
  RiReplyLine,
  RiRobot2Line,
  RiStore2Line,
  RiUserLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { useAppFrame } from "@/components/app-frame"
import {
  SidebarNav,
  SidebarPanel,
  SidebarTop,
} from "@/components/app-frame-nav"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { InviteStaffDialog } from "@/components/dashboard/invite-staff-dialog"
import {
  KhqrHiddenNotice,
  useKhqrHidden,
} from "@/components/dashboard/khqr-hidden-notice"
import { StoreSetupCard } from "@/components/dashboard/store-setup-card"
import { NavUser } from "@/components/nav-user"
import { PageSearchTrigger } from "@/components/search/page-search"
import { StoreSwitcher } from "@/components/store-switcher"
import {
  hasStorePermission,
  NAV_LABELS,
  type StorePermission,
  type StoreRole,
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
  anyOfPermissions?: readonly StorePermission[]
  matchPrefixes?: readonly string[]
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
  telegram: { en: "Growth", km: "កំណើន" },
  store: { en: "Store & team", km: "ហាង និងក្រុម" },
}

function matchRouteHref(
  pathname: string,
  items: readonly NavItemConfig[]
): string | null {
  return (
    items.find((item) => {
      const itemPath = item.href.split("?")[0] ?? item.href
      if (itemPath === "/dashboard") return pathname === "/dashboard"
      if (pathname.startsWith(itemPath)) return true
      return (item.matchPrefixes ?? []).some((prefix) =>
        pathname.startsWith(prefix)
      )
    })?.href ?? null
  )
}

/** The dashboard's navigation. */
export function AppSidebar() {
  const { locale, role } = useHangBong()
  const [inviteOpen, setInviteOpen] = React.useState(false)
  const canInvite = hasStorePermission(role, "team:invite_below_manager")
  const invitableRoles: StoreRole[] = hasStorePermission(
    role,
    "team:invite_all"
  )
    ? ["manager", "cashier", "fulfillment", "catalog_editor"]
    : ["cashier", "fulfillment", "catalog_editor"]

  return (
    <>
      <SidebarPanel aria-label={locale === "km" ? "ម៉ឺនុយ" : "Navigation"}>
        {(layout) => (
          <SidebarContents
            {...layout}
            onOpenInvite={() => setInviteOpen(true)}
          />
        )}
      </SidebarPanel>
      {canInvite ? (
        <InviteStaffDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          roles={invitableRoles}
        />
      ) : null}
    </>
  )
}

function SidebarContents({
  mobile,
  folded,
  onOpenInvite,
}: {
  mobile: boolean
  folded: boolean
  onOpenInvite: () => void
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { setDrawerOpen } = useAppFrame()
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
  const khqrHidden = useKhqrHidden()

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
      key: "live",
      href: "/dashboard/live",
      icon: RiLiveLine,
      permission: "orders:view",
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
      key: "marketing",
      href: "/dashboard/marketing",
      icon: RiMegaphoneLine,
      anyOfPermissions: ["catalog:edit", "broadcasts:view"],
      matchPrefixes: ["/dashboard/posts", "/dashboard/broadcasts"],
      section: "telegram",
    },
    {
      key: "builder",
      href: "/dashboard/builder",
      icon: RiRobot2Line,
      permission: "builder:edit",
      section: "telegram",
    },
    {
      key: "automation",
      href: "/dashboard/automation",
      icon: RiReplyLine,
      anyOfPermissions: ["builder:edit", "settings:bot", "inbox:view"],
      matchPrefixes: ["/dashboard/auto-replies", "/dashboard/quick-replies"],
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
  ]

  const isNavItemVisible = (item: NavItemConfig) => {
    if (item.anyOfPermissions) {
      return item.anyOfPermissions.some((perm) =>
        hasStorePermission(role, perm)
      )
    }
    return !item.permission || hasStorePermission(role, item.permission)
  }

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

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3 px-2.75 pt-2.75">
        <SidebarTop mobile={mobile} folded={folded} isKm={isKm}>
          <StoreSwitcher
            stores={storeOptions}
            value={activeStore.id}
            locale={locale}
            folded={folded}
            onValueChange={setActiveStoreId}
            settingsHref={canOpenSettings ? defaultSettingsHref : undefined}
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
                ? () => {
                    if (mobile) setDrawerOpen(false)
                    onOpenInvite()
                  }
                : () =>
                    toast.warning(
                      isKm
                        ? "ការអញ្ជើញបុគ្គលិកត្រូវការសិទ្ធិម្ចាស់ហាង ឬអ្នកគ្រប់គ្រង"
                        : "Staff invitations require owner or manager role"
                    )
            }
            createStoreHref="/onboarding?mode=new-store"
          />
        </SidebarTop>
        <PageSearchTrigger
          variant={folded ? "rail" : "sidebar"}
          onOpen={mobile ? () => setDrawerOpen(false) : undefined}
        />
      </div>

      <SidebarNav
        aria-label={isKm ? "ម៉ឺនុយផ្ទាំងគ្រប់គ្រង" : "Dashboard"}
        folded={folded}
        isKm={isKm}
        matchedHref={matchRouteHref(pathname, visibleItems)}
        onPrefetch={handlePrefetch}
        groups={SECTION_ORDER.map((sectionId) => ({
          id: sectionId,
          title: SECTION_TITLES[sectionId][isKm ? "km" : "en"],
          items: visibleItems
            .filter((item) => item.section === sectionId)
            .map((item) => ({
              href: item.href,
              label: labels[item.key],
              icon: item.icon,
              badge: item.badgeCount,
            })),
        }))}
      />

      <div className="flex shrink-0 flex-col gap-3 px-2.75 pb-2.75">
        {folded ? null : khqrHidden ? <KhqrHiddenNotice /> : <StoreSetupCard />}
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
