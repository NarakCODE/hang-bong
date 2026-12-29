"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  RiAddLine,
  RiArchiveLine,
  RiArrowDownLine,
  RiArrowRightUpLine,
  RiArrowUpLine,
  RiBankCardLine,
  RiBankLine,
  RiArticleLine,
  RiChat3Line,
  RiCornerDownLeftLine,
  RiDashboardLine,
  RiFileCheckLine,
  RiFileList3Line,
  RiGlobalLine,
  RiGroupLine,
  RiHistoryLine,
  RiInbox2Line,
  RiLiveLine,
  RiMegaphoneLine,
  RiNotification3Line,
  RiPaletteLine,
  RiPlugLine,
  RiPriceTag3Line,
  RiPrinterLine,
  RiPulseLine,
  RiQrCodeLine,
  RiReplyLine,
  RiRobot2Line,
  RiSearchLine,
  RiServerLine,
  RiSettings4Line,
  RiStore2Line,
  RiTruckLine,
  RiUserFollowLine,
  RiUserLine,
  RiWebhookLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Counter } from "@workspace/ui/components/base/badges/counter"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import {
  CommandPalette,
  CommandPaletteItem,
  CommandPaletteSection,
} from "@workspace/ui/components/base/command-palette/command-palette"
import { Kbd } from "@workspace/ui/components/base/kbd/kbd"
import { cx } from "@workspace/ui/utils/cx"
import { useAdmin } from "@/components/admin/admin-provider"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { Shortcut, useShortcutLabel } from "@/components/ui/shortcut"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { requestGuardedNavigation } from "@/lib/unsaved-navigation-guard"
import { hasStorePermission, type Locale } from "@/lib/hangbong-types"
import { isPlatformAdminSession } from "@/lib/models/access"
import {
  buildAdminPageSearchGroups,
  buildMerchantPageSearchGroups,
  buildMerchantProductSearchItems,
  isPageEntryActive,
  type PageSearchEntry,
  type PageSearchGroup,
  type PageSearchIconId,
} from "@/lib/page-search"
import { getBrowserQueryClient } from "@/lib/query/client"
import {
  prefetchAdminRoute,
  prefetchDashboardRoute,
} from "@/lib/query/prefetch"
import { createAdminScope, createMerchantScope } from "@/lib/query/scope"

interface GlobalPageSearchContextValue {
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
  openSearch: () => void
  locale: Locale
}

const GlobalPageSearchContext =
  React.createContext<GlobalPageSearchContextValue | null>(null)

export function useGlobalPageSearch(): GlobalPageSearchContextValue {
  const ctx = React.useContext(GlobalPageSearchContext)
  if (!ctx) {
    throw new Error(
      "useGlobalPageSearch must be used within a PageSearchProvider"
    )
  }
  return ctx
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
}

const ENTRY_ICONS: Record<PageSearchIconId, RemixiconComponentType> = {
  inbox: RiInbox2Line,
  live: RiLiveLine,
  overview: RiDashboardLine,
  orders: RiFileList3Line,
  customers: RiUserLine,
  products: RiArchiveLine,
  categories: RiPriceTag3Line,
  marketing: RiMegaphoneLine,
  posts: RiArticleLine,
  builder: RiRobot2Line,
  broadcasts: RiMegaphoneLine,
  finance: RiBankLine,
  team: RiGroupLine,
  billing: RiBankCardLine,
  settings: RiSettings4Line,
  store: RiStore2Line,
  profile: RiUserLine,
  appearance: RiPaletteLine,
  notifications: RiNotification3Line,
  channels: RiPlugLine,
  payments: RiQrCodeLine,
  delivery: RiTruckLine,
  printing: RiPrinterLine,
  labels: RiPriceTag3Line,
  "quick-replies": RiChat3Line,
  "auto-replies": RiReplyLine,
  developer: RiWebhookLine,
  plus: RiAddLine,
  external: RiArrowRightUpLine,
  admin: RiPulseLine,
  stores: RiStore2Line,
  approvals: RiUserFollowLine,
  kyc: RiFileCheckLine,
  audit: RiHistoryLine,
  system: RiServerLine,
  "country-access": RiGlobalLine,
}

/** Every word typed must appear somewhere in the entry, in any order. */
function matchesEveryWord(text: string, query: string): boolean {
  const haystack = text.toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word))
}

export function PageSearchDialog({
  open,
  onOpenChange,
  groups,
  locale = "en",
  pathname,
  onNavigate,
  onHighlightEntry,
  dynamicProductEntries,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  groups: PageSearchGroup[]
  locale?: Locale
  pathname: string
  onNavigate: (entry: PageSearchEntry) => void
  onHighlightEntry?: (entry: PageSearchEntry) => void
  dynamicProductEntries?: (search: string) => PageSearchEntry[]
}) {
  const [search, setSearch] = React.useState("")

  const productItems = React.useMemo(
    () => (dynamicProductEntries ? dynamicProductEntries(search) : []),
    [dynamicProductEntries, search]
  )

  const allGroups = React.useMemo<PageSearchGroup[]>(() => {
    if (productItems.length === 0) return groups
    return [
      ...groups,
      {
        id: "products",
        heading: locale === "km" ? "ទំនិញ" : "Products",
        items: productItems,
      },
    ]
  }, [groups, locale, productItems])

  const placeholder =
    locale === "km" ? "ស្វែងរកទំព័រ ការកំណត់ ឬទំនិញ..." : "Search pages and settings"
  const emptyText =
    locale === "km" ? "រកមិនឃើញទំព័រដែលត្រូវគ្នាទេ" : "No matching pages found."

  const isKm = locale === "km"
  const khmerClass = isKm ? "leading-relaxed" : undefined

  return (
    <CommandPalette
      isOpen={open}
      onOpenChange={onOpenChange}
      shortcut={false}
      aria-label={isKm ? "ស្វែងរកទំព័រ" : "Global page search"}
      placeholder={placeholder}
      inputValue={search}
      onInputChange={setSearch}
      filter={matchesEveryWord}
      emptyState={emptyText}
      footer={
        <>
          <span className={cx("flex items-center gap-1.5", khmerClass)}>
            <Kbd aria-hidden="true">
              <RiArrowUpLine className="size-3" />
            </Kbd>
            <Kbd aria-hidden="true">
              <RiArrowDownLine className="size-3" />
            </Kbd>
            {isKm ? "រុករក" : "Navigate"}
          </span>
          <span className={cx("flex items-center gap-1.5", khmerClass)}>
            <Kbd aria-hidden="true">
              <RiCornerDownLeftLine className="size-3" />
            </Kbd>
            {isKm ? "បើក" : "Open"}
          </span>
        </>
      }
    >
      {allGroups.map((group) => (
        <CommandPaletteSection key={group.id} title={group.heading}>
          {group.items.map((item) => (
            <CommandPaletteItem
              key={item.id}
              id={`${group.id}:${item.id}`}
              textValue={[
                item.title,
                item.titleEn,
                item.titleKm,
                item.href,
                ...item.keywords,
              ].join(" ")}
              icon={ENTRY_ICONS[item.icon]}
              description={
                item.badge && item.badge > 0 ? (
                  <Counter className="min-w-5 tabular-nums">
                    {item.badge}
                  </Counter>
                ) : !item.external && isPageEntryActive(pathname, item.href) ? (
                  isKm ? (
                    "បច្ចុប្បន្ន"
                  ) : (
                    "Current"
                  )
                ) : item.external ? (
                  <RiArrowRightUpLine aria-hidden="true" className="size-4" />
                ) : item.subtitle && group.id === "products" ? (
                  <span className="font-mono max-sm:hidden">
                    {item.subtitle}
                  </span>
                ) : undefined
              }
              onFocus={() => onHighlightEntry?.(item)}
              onHoverStart={() => onHighlightEntry?.(item)}
              onAction={() => onNavigate(item)}
            >
              <span className={cx("truncate", khmerClass)}>{item.title}</span>
            </CommandPaletteItem>
          ))}
        </CommandPaletteSection>
      ))}
    </CommandPalette>
  )
}

function useGlobalShortcut(
  open: boolean,
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
) {
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.shiftKey) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (!open && isEditableTarget(event.target)) return
        event.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, setOpen])
}

export function MerchantPageSearchProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const access = useAccess()
  const {
    activeStore,
    role,
    locale,
    inboxUnreadCount,
    awaitingVerificationCount,
    products,
    catalogScope,
  } = useHangBong()
  const [open, setOpen] = React.useState(false)

  useGlobalShortcut(open, setOpen)

  const canOpenAdmin = access
    ? isPlatformAdminSession(
        access.user.platformRole,
        access.user.mfaEnabled,
        access.user.amr
      )
    : false
  const canViewCatalog = hasStorePermission(role, "catalog:view")

  const groups = React.useMemo(
    () =>
      buildMerchantPageSearchGroups({
        role,
        locale,
        storeSlug: activeStore.slug,
        inboxUnreadCount,
        awaitingVerificationCount,
        canOpenAdmin,
      }),
    [
      activeStore.slug,
      awaitingVerificationCount,
      canOpenAdmin,
      inboxUnreadCount,
      locale,
      role,
    ]
  )

  const dynamicProductEntries = React.useCallback(
    (search: string) => {
      if (!canViewCatalog) return []
      return buildMerchantProductSearchItems(products, search, locale)
    },
    [canViewCatalog, locale, products]
  )

  const handleHighlight = React.useCallback(
    (entry: PageSearchEntry) => {
      if (entry.external) return
      router.prefetch(entry.href)
      if (!catalogScope.enabled || !entry.href.startsWith("/dashboard")) return
      prefetchDashboardRoute({
        href: entry.href,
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

  const handleNavigate = React.useCallback(
    (entry: PageSearchEntry) => {
      if (entry.external) {
        window.open(entry.href, "_blank", "noopener,noreferrer")
        return
      }
      requestGuardedNavigation(entry.href, () => {
        notifyNavigationStart(entry.href)
        router.push(entry.href)
      })
    },
    [router]
  )

  const ctxValue = React.useMemo<GlobalPageSearchContextValue>(
    () => ({
      open,
      setOpen,
      openSearch: () => setOpen(true),
      locale,
    }),
    [locale, open]
  )

  return (
    <GlobalPageSearchContext.Provider value={ctxValue}>
      {children}
      <PageSearchDialog
        open={open}
        onOpenChange={setOpen}
        groups={groups}
        locale={locale}
        pathname={pathname}
        onNavigate={handleNavigate}
        onHighlightEntry={handleHighlight}
        dynamicProductEntries={dynamicProductEntries}
      />
    </GlobalPageSearchContext.Provider>
  )
}

export function AdminPageSearchProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()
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
  const [open, setOpen] = React.useState(false)

  useGlobalShortcut(open, setOpen)

  const groups = React.useMemo(
    () =>
      buildAdminPageSearchGroups({
        adminRole,
        pendingApprovalsCount,
        pendingKycCount,
        pendingBillingCount,
        deadLetterCount,
      }),
    [
      adminRole,
      deadLetterCount,
      pendingApprovalsCount,
      pendingBillingCount,
      pendingKycCount,
    ]
  )

  const handleHighlight = React.useCallback(
    (entry: PageSearchEntry) => {
      router.prefetch(entry.href)
      if (!principalId || !entry.href.startsWith("/admin")) return
      prefetchAdminRoute({
        href: entry.href,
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

  const handleNavigate = React.useCallback(
    (entry: PageSearchEntry) => {
      requestGuardedNavigation(entry.href, () => {
        notifyNavigationStart(entry.href)
        router.push(entry.href)
      })
    },
    [router]
  )

  const ctxValue = React.useMemo<GlobalPageSearchContextValue>(
    () => ({
      open,
      setOpen,
      openSearch: () => setOpen(true),
      locale: "en",
    }),
    [open]
  )

  return (
    <GlobalPageSearchContext.Provider value={ctxValue}>
      {children}
      <PageSearchDialog
        open={open}
        onOpenChange={setOpen}
        groups={groups}
        locale="en"
        pathname={pathname}
        onNavigate={handleNavigate}
        onHighlightEntry={handleHighlight}
      />
    </GlobalPageSearchContext.Provider>
  )
}

export function PageSearchTrigger({
  variant = "icon",
  onOpen,
  className,
}: {
  /** `sidebar` is the full-width field, `rail` its round form in a folded sidebar. */
  variant?: "icon" | "sidebar" | "rail"
  onOpen?: () => void
  className?: string
}) {
  const { openSearch, locale } = useGlobalPageSearch()
  const shortcut = useShortcutLabel("K")
  const label = locale === "km" ? "ស្វែងរកទំព័រ" : "Search pages"
  const handleClick = () => {
    onOpen?.()
    openSearch()
  }

  if (variant === "sidebar") {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={cx(
          "flex h-9 w-full cursor-pointer items-center gap-2 rounded-2lg bg-background-tertiary-default px-2 text-text-secondary transition-colors duration-150 ease-out outline-none hover:bg-background-tertiary-hover/55 focus-visible:ring-2 focus-visible:ring-border-focus-ring",
          className
        )}
      >
        <RiSearchLine
          aria-hidden="true"
          className="size-5 shrink-0 text-foreground-icon-secondary"
        />
        <span
          className={cx(
            "min-w-0 flex-1 truncate text-start text-body-medium",
            locale === "km" && "leading-relaxed"
          )}
        >
          {label}
        </span>
        <span aria-hidden="true">
          <Shortcut letter="K" />
        </span>
      </button>
    )
  }

  return (
    <IconButton
      icon={RiSearchLine}
      size={variant === "rail" ? "medium" : "small"}
      aria-label={label}
      title={`${label} (${shortcut})`}
      onClick={handleClick}
      className={cx(
        variant === "rail" &&
          "mx-auto rounded-full bg-background-tertiary-default",
        className
      )}
    />
  )
}
