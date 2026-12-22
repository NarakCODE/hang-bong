"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  ArrowUpRightIcon,
  CreditCardIcon,
  DashboardSquare01Icon,
  InboxIcon,
  Message01Icon,
  Notification03Icon,
  PaintBoardIcon,
  Plug01Icon,
  SearchIcon,
  SettingsIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  ActivityIcon,
  FileCheck2Icon,
  GlobeIcon,
  LandmarkIcon,
  MegaphoneIcon,
  PackageIcon,
  PlusIcon,
  PrinterIcon,
  QrCodeIcon,
  ReceiptTextIcon,
  ScrollTextIcon,
  ServerIcon,
  SlidersHorizontalIcon,
  StoreIcon,
  TagIcon,
  TagsIcon,
  TruckIcon,
  UserCheckIcon,
  UserRoundIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Command } from "@workspace/ui/components/ui/command-bar"
import { Dialog, DialogContent } from "@workspace/ui/components/ui/dialog"
import { Kbd } from "@workspace/ui/components/ui/kbd"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import { useAdmin } from "@/components/admin/admin-provider"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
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
import { prefetchAdminRoute, prefetchDashboardRoute } from "@/lib/query/prefetch"
import { createAdminScope, createMerchantScope } from "@/lib/query/scope"
import { cn } from "@/lib/utils"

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

function renderEntryIcon(icon: PageSearchIconId): React.ReactNode {
  switch (icon) {
    case "inbox":
      return (
        <HugeiconsIcon icon={InboxIcon} strokeWidth={2} aria-hidden="true" />
      )
    case "overview":
      return (
        <HugeiconsIcon
          icon={DashboardSquare01Icon}
          strokeWidth={2}
          aria-hidden="true"
        />
      )
    case "orders":
      return <ReceiptTextIcon aria-hidden="true" />
    case "customers":
      return <UserRoundIcon aria-hidden="true" />
    case "products":
      return <PackageIcon aria-hidden="true" />
    case "categories":
      return <TagsIcon aria-hidden="true" />
    case "builder":
      return (
        <HugeiconsIcon icon={Message01Icon} strokeWidth={2} aria-hidden="true" />
      )
    case "broadcasts":
      return <MegaphoneIcon aria-hidden="true" />
    case "finance":
      return <LandmarkIcon aria-hidden="true" />
    case "team":
      return (
        <HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} aria-hidden="true" />
      )
    case "billing":
      return (
        <HugeiconsIcon
          icon={CreditCardIcon}
          strokeWidth={2}
          aria-hidden="true"
        />
      )
    case "settings":
    case "store":
      return (
        <HugeiconsIcon icon={SettingsIcon} strokeWidth={2} aria-hidden="true" />
      )
    case "profile":
      return <UserRoundIcon aria-hidden="true" />
    case "appearance":
      return (
        <HugeiconsIcon
          icon={PaintBoardIcon}
          strokeWidth={2}
          aria-hidden="true"
        />
      )
    case "notifications":
      return (
        <HugeiconsIcon
          icon={Notification03Icon}
          strokeWidth={2}
          aria-hidden="true"
        />
      )
    case "channels":
      return (
        <HugeiconsIcon
          icon={Plug01Icon}
          strokeWidth={2}
          aria-hidden="true"
        />
      )
    case "payments":
      return <QrCodeIcon aria-hidden="true" />
    case "delivery":
      return <TruckIcon aria-hidden="true" />
    case "printing":
      return <PrinterIcon aria-hidden="true" />
    case "labels":
      return <TagIcon aria-hidden="true" />
    case "quick-replies":
      return (
        <HugeiconsIcon icon={Message01Icon} strokeWidth={2} aria-hidden="true" />
      )
    case "webhooks":
      return <SlidersHorizontalIcon aria-hidden="true" />
    case "plus":
      return <PlusIcon aria-hidden="true" />
    case "external":
      return (
        <HugeiconsIcon
          icon={ArrowUpRightIcon}
          strokeWidth={2}
          aria-hidden="true"
        />
      )
    case "admin":
      return <ActivityIcon aria-hidden="true" />
    case "stores":
      return <StoreIcon aria-hidden="true" />
    case "approvals":
      return <UserCheckIcon aria-hidden="true" />
    case "kyc":
      return <FileCheck2Icon aria-hidden="true" />
    case "audit":
      return <ScrollTextIcon aria-hidden="true" />
    case "system":
      return <ServerIcon aria-hidden="true" />
    case "country-access":
      return <GlobeIcon aria-hidden="true" />
  }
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

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSearch("")
    }
    onOpenChange(nextOpen)
  }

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

  const entryByValue = React.useMemo(() => {
    const map = new Map<string, PageSearchEntry>()
    for (const group of allGroups) {
      for (const item of group.items) {
        map.set(`${item.titleEn} ${item.titleKm} ${item.href}`, item)
      }
    }
    return map
  }, [allGroups])

  const handleHighlightChange = (value: string) => {
    const matched = entryByValue.get(value)
    if (matched) onHighlightEntry?.(matched)
  }

  const placeholder =
    locale === "km"
      ? "ស្វែងរកទំព័រ ការកំណត់ ឬទំនិញ..."
      : "Search pages and settings"
  const emptyText =
    locale === "km"
      ? "រកមិនឃើញទំព័រដែលត្រូវគ្នាទេ"
      : "No matching pages found."

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        aria-label={locale === "km" ? "ស្វែងរកទំព័រ" : "Global page search"}
        showCloseButton={false}
        className="top-12 w-150 min-w-0 translate-y-0 overflow-hidden sm:top-32"
      >
        <Command.Root inDialog loop onValueChange={handleHighlightChange}>
          <Command.Input
            autoFocus
            value={search}
            onValueChange={setSearch}
            aria-label={placeholder}
            placeholder={placeholder}
          />
          <Command.List>
            <Command.Empty>{emptyText}</Command.Empty>
            {allGroups.map((group, groupIdx) => (
              <React.Fragment key={group.id}>
                {groupIdx > 0 ? <Command.Separator /> : null}
                <Command.Group heading={group.heading}>
                  {group.items.map((item) => {
                    const itemValue = `${item.titleEn} ${item.titleKm} ${item.href}`
                    const isCurrent =
                      !item.external && isPageEntryActive(pathname, item.href)
                    return (
                      <Command.Item
                        key={item.id}
                        value={itemValue}
                        keywords={[...item.keywords]}
                        onSelect={() => {
                          handleOpenChange(false)
                          onNavigate(item)
                        }}
                      >
                        {renderEntryIcon(item.icon)}
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate",
                            locale === "km" && "leading-relaxed"
                          )}
                        >
                          {item.title}
                        </span>
                        {item.badge && item.badge > 0 ? (
                          <Badge
                            title={item.badge}
                            type={item.badgeTone ?? "amber"}
                            size="micro"
                            className="min-w-6 justify-center tabular-nums"
                          />
                        ) : isCurrent ? (
                          <span className="shrink-0 text-body-mini-regular text-text-tertiary">
                            {locale === "km" ? "បច្ចុប្បន្ន" : "Current"}
                          </span>
                        ) : item.external ? (
                          <HugeiconsIcon
                            icon={ArrowUpRightIcon}
                            strokeWidth={2}
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-text-tertiary"
                          />
                        ) : item.subtitle && group.id === "products" ? (
                          <span className="hidden shrink-0 font-mono text-body-mini-regular text-text-tertiary sm:inline">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </Command.Item>
                    )
                  })}
                </Command.Group>
              </React.Fragment>
            ))}
          </Command.List>
          <div className="flex flex-wrap items-center gap-3 border-t border-fill-quaternary px-4 py-2 text-body-mini-regular text-text-secondary">
            <span className="flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              <span>{locale === "km" ? "រុករក" : "Navigate"}</span>
            </span>
            <span className="flex items-center gap-1">
              <Kbd keys={["enter"]} />
              <span>{locale === "km" ? "បើក" : "Open"}</span>
            </span>
            <span className="flex items-center gap-1">
              <Kbd>Esc</Kbd>
              <span>{locale === "km" ? "បិទ" : "Close"}</span>
            </span>
          </div>
        </Command.Root>
      </DialogContent>
    </Dialog>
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
  className,
}: {
  variant?: "icon" | "header" | "sidebar"
  className?: string
}) {
  const { openSearch, locale } = useGlobalPageSearch()
  const label = locale === "km" ? "ស្វែងរកទំព័រ" : "Search pages"

  if (variant === "sidebar") {
    return (
      <button
        type="button"
        onClick={openSearch}
        aria-label={label}
        className={cn(
          "flex h-7 w-full items-center justify-between gap-2 rounded-sm border border-border-gray bg-control-bg px-2 text-body-small-regular text-text-tertiary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
          className
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <HugeiconsIcon
            icon={SearchIcon}
            strokeWidth={2}
            aria-hidden="true"
            className="size-3.5 shrink-0"
          />
          <span
            className={cn("truncate", locale === "km" && "leading-relaxed")}
          >
            {label}
          </span>
        </span>
        <Kbd keys={["mod", "K"]} />
      </button>
    )
  }

  if (variant === "header") {
    return (
      <Button
        type="button"
        mode="secondary"
        secondarySurface="page"
        size="small"
        iconStart={
          <HugeiconsIcon icon={SearchIcon} strokeWidth={2} aria-hidden="true" />
        }
        aria-label={label}
        onClick={openSearch}
        className={cn("gap-2", className)}
      >
        <span className={cn("hidden sm:inline", locale === "km" && "leading-relaxed")}>
          {label}
        </span>
        <Kbd keys={["mod", "K"]} className="hidden md:inline-flex" />
      </Button>
    )
  }

  return (
    <Tooltip
      content={
        <span className="inline-flex items-center gap-1.5">
          <span>{label}</span>
          <Kbd keys={["mod", "K"]} />
        </span>
      }
    >
      <Button
        type="button"
        mode="ghost"
        size="icon-sm"
        aria-label={label}
        onClick={openSearch}
        className={cn("text-text-secondary hover:text-text-primary", className)}
      >
        <HugeiconsIcon icon={SearchIcon} strokeWidth={2} aria-hidden="true" />
      </Button>
    </Tooltip>
  )
}
