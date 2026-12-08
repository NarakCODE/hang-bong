"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  ArrowLeft01Icon,
  Award01Icon,
  CreditCardIcon,
  Logout01Icon,
  Message01Icon,
  Notification03Icon,
  SettingsIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  MessageSquareIcon,
  QrCodeIcon,
  SlidersHorizontalIcon,
  TruckIcon,
  UserRoundIcon,
} from "lucide-react"

import { ActiveBar } from "@workspace/ui/components/ui/active-bar"
import { Button } from "@workspace/ui/components/ui/button"
import { Kbd } from "@workspace/ui/components/ui/kbd"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  DashboardInlineError,
  DashboardQueryError,
  DashboardSettingsSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"
import { ModeToggle } from "@/components/mode-toggle"
import { logoutAction } from "@/lib/auth/actions"
import {
  formatBrowserTabTitle,
  isLocalRuntime,
  resolveDashboardRouteTitle,
} from "@/lib/browser-tab"
import { hasStorePermission, NAV_LABELS } from "@/lib/hangbong-types"
import { firstMerchantHref } from "@/lib/models/access"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import {
  getVisibleSettingsNavItems,
  resolveSettingsSectionByPathname,
  resolveSettingsSectionLabel,
  type SettingsNavGroup,
  type SettingsNavItem,
  type SettingsSectionId,
} from "@/lib/settings-navigation"
import { cn } from "@/lib/utils"

const ITEM_HEIGHT = 36
const GROUP_LABEL_HEIGHT = 24
const GROUP_GAP = 16

const SECTION_ICONS: Record<SettingsSectionId, React.ReactNode> = {
  profile: <UserRoundIcon aria-hidden="true" className="size-4 shrink-0" />,
  appearance: (
    <SlidersHorizontalIcon aria-hidden="true" className="size-4 shrink-0" />
  ),
  notifications: (
    <HugeiconsIcon
      icon={Notification03Icon}
      strokeWidth={2}
      aria-hidden="true"
      className="size-4 shrink-0"
    />
  ),
  store: (
    <HugeiconsIcon
      icon={SettingsIcon}
      strokeWidth={2}
      aria-hidden="true"
      className="size-4 shrink-0"
    />
  ),
  team: (
    <HugeiconsIcon
      icon={UserGroupIcon}
      strokeWidth={2}
      aria-hidden="true"
      className="size-4 shrink-0"
    />
  ),
  billing: (
    <HugeiconsIcon
      icon={CreditCardIcon}
      strokeWidth={2}
      aria-hidden="true"
      className="size-4 shrink-0"
    />
  ),
  channels: <MessageSquareIcon aria-hidden="true" className="size-4 shrink-0" />,
  payments: <QrCodeIcon aria-hidden="true" className="size-4 shrink-0" />,
  delivery: <TruckIcon aria-hidden="true" className="size-4 shrink-0" />,
  loyalty: (
    <HugeiconsIcon
      icon={Award01Icon}
      strokeWidth={2}
      aria-hidden="true"
      className="size-4 shrink-0"
    />
  ),
  "quick-replies": (
    <HugeiconsIcon
      icon={Message01Icon}
      strokeWidth={2}
      aria-hidden="true"
      className="size-4 shrink-0"
    />
  ),
}

const GROUP_LABELS: Record<SettingsNavGroup, { en: string; km: string }> = {
  preferences: { en: "My settings", km: "ការកំណត់ផ្ទាល់ខ្លួន" },
  store: { en: "Store", km: "ហាង" },
  features: { en: "Features", km: "មុខងារ" },
}

const WIDE_SECTIONS = new Set<SettingsSectionId>(["team", "billing"])

export function SettingsShell({
  children,
  banner,
}: {
  children: React.ReactNode
  banner?: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { role, products } = useHangBong()
  const {
    activeStore,
    storeStatus,
    locale,
    canManageSettings,
    sectionAccess,
    storeUnavailable,
    saveStatus,
  } = useSettingsWorkspace()

  const [navInputMode, setNavInputMode] = React.useState<"pointer" | "keyboard">(
    "pointer"
  )
  const [searchQuery, setSearchQuery] = React.useState("")
  const [isLoggingOut, startLogoutTransition] = React.useTransition()
  const logoutLockRef = React.useRef(false)
  const navLinkRefs = React.useRef<Array<HTMLAnchorElement | null>>([])
  const searchContainerRef = React.useRef<HTMLDivElement | null>(null)

  const visibleItems = React.useMemo(
    () => getVisibleSettingsNavItems(sectionAccess),
    [sectionAccess]
  )

  const filteredItems = React.useMemo(() => {
    const needle = searchQuery.trim().toLowerCase()
    if (!needle) return visibleItems
    return visibleItems.filter((item) => {
      const haystack = `${item.labelEn} ${item.labelKm} ${item.keywords}`.toLowerCase()
      return haystack.includes(needle)
    })
  }, [searchQuery, visibleItems])

  const groupedSections = React.useMemo(() => {
    const order: SettingsNavGroup[] = ["preferences", "store", "features"]
    return order
      .map((group) => ({
        group,
        items: filteredItems.filter((item) => item.group === group),
      }))
      .filter((entry) => entry.items.length > 0)
  }, [filteredItems])

  const activeSection = resolveSettingsSectionByPathname(pathname)
  const activeSectionTitle = activeSection
    ? resolveSettingsSectionLabel(activeSection, locale)
    : locale === "km"
      ? "ការកំណត់"
      : "Settings"

  const isWideSection = activeSection !== null && WIDE_SECTIONS.has(activeSection)
  const backHref = hasStorePermission(role, "analytics:view")
    ? "/dashboard"
    : (firstMerchantHref(role) ?? "/dashboard")
  const backLabel = locale === "km" ? "ត្រឡប់ទៅផ្ទាំងគ្រប់គ្រង" : "Back to app"

  React.useEffect(() => {
    const labels = NAV_LABELS[locale]
    const routeTitle = resolveDashboardRouteTitle(
      pathname,
      labels,
      products,
      locale
    )
    document.title = formatBrowserTabTitle(routeTitle, {
      storeName: activeStore.name,
      isLocal: isLocalRuntime({ hostname: window.location.hostname }),
    })
  }, [activeStore.name, locale, pathname, products])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      const typing =
        target &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      if (event.key === "/" && !typing) {
        const input = searchContainerRef.current?.querySelector("input")
        if (input) {
          event.preventDefault()
          input.focus()
        }
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const { itemTopById, activeTop } = React.useMemo(() => {
    const map = new Map<SettingsSectionId, number>()
    let y = 0
    groupedSections.forEach((section, groupIdx) => {
      if (groupIdx > 0) y += GROUP_GAP
      y += GROUP_LABEL_HEIGHT
      for (const item of section.items) {
        map.set(item.id, y)
        y += ITEM_HEIGHT
      }
    })
    return {
      itemTopById: map,
      activeTop: activeSection ? (map.get(activeSection) ?? null) : null,
    }
  }, [activeSection, groupedSections])

  const orderedItems = React.useMemo(
    () => groupedSections.flatMap((section) => section.items),
    [groupedSections]
  )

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

  const handlePrefetch = (href: string) => {
    router.prefetch(href)
  }

  const handleLogout = () => {
    if (logoutLockRef.current || isLoggingOut) return
    logoutLockRef.current = true
    resetPrivateQueries(getBrowserQueryClient())
    startLogoutTransition(() => {
      void logoutAction().finally(() => {
        logoutLockRef.current = false
      })
    })
  }

  const saveStatusText =
    saveStatus === "saving"
      ? locale === "km"
        ? "កំពុងរក្សាទុក..."
        : "Saving…"
      : saveStatus === "saved"
        ? locale === "km"
          ? "បានរក្សាទុក"
          : "All changes saved"
        : ""

  const renderDesktopItem = (item: SettingsNavItem, index: number) => {
    const isActive = item.id === activeSection
    const label = locale === "km" ? item.labelKm : item.labelEn
    return (
      <Link
        key={item.id}
        ref={(el) => {
          navLinkRefs.current[index] = el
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
        onKeyDown={(event) => handleDesktopNavKeyDown(event, index)}
        className={cn(
          "relative z-10 flex h-9 items-center gap-2.5 rounded-md px-2.5 text-body-small-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
        <span
          className={cn(
            "shrink-0",
            isActive ? "text-text-primary" : "text-text-tertiary"
          )}
        >
          {SECTION_ICONS[item.id]}
        </span>
        <span className={cn("truncate", locale === "km" && "leading-relaxed")}>
          {label}
        </span>
      </Link>
    )
  }

  if (storeStatus.loading) {
    return <DashboardSettingsSkeleton label="Loading settings" />
  }

  let runningIndex = 0

  return (
    <div className="flex min-h-svh w-full bg-bg-base text-text-primary">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r border-border-gray bg-bg-sidebar px-3 py-4 md:flex lg:w-64">
        <div className="flex flex-col gap-3">
          <Link
            href={backHref}
            className="inline-flex h-8 w-fit items-center gap-2 rounded-md px-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            <HugeiconsIcon
              icon={ArrowLeft01Icon}
              strokeWidth={2}
              aria-hidden="true"
              className="size-4 shrink-0"
            />
            <span className={locale === "km" ? "leading-relaxed" : undefined}>
              {backLabel}
            </span>
          </Link>

          <span className="px-2 text-body-regular-medium text-text-primary">
            {locale === "km" ? "ការកំណត់ទាំងអស់" : "All settings"}
          </span>

          <div ref={searchContainerRef} className="relative px-0.5">
            <SearchField
              size="small"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={locale === "km" ? "ស្វែងរក..." : "Quick search"}
              aria-label="Search settings"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setSearchQuery("")
                  event.currentTarget.blur()
                }
              }}
            />
            {!searchQuery ? (
              <Kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2">
                /
              </Kbd>
            ) : null}
          </div>
        </div>

        <nav
          aria-label={locale === "km" ? "ផ្នែកការកំណត់" : "Settings sections"}
          style={{ "--item-height": `${ITEM_HEIGHT}px` } as React.CSSProperties}
          className="relative mt-4 flex flex-1 flex-col overflow-y-auto"
        >
          {activeTop !== null && itemTopById.size > 0 ? (
            <ActiveBar
              top={activeTop}
              className={
                navInputMode === "keyboard" ? "transition-none" : undefined
              }
            />
          ) : null}

          {groupedSections.length === 0 ? (
            <span className="px-2.5 py-3 text-body-mini-regular text-text-tertiary">
              {locale === "km" ? "រកមិនឃើញ" : "No matching settings"}
            </span>
          ) : (
            groupedSections.map((section, groupIdx) => {
              const label =
                locale === "km"
                  ? GROUP_LABELS[section.group].km
                  : GROUP_LABELS[section.group].en
              return (
                <div
                  key={section.group}
                  className={cn("flex flex-col", groupIdx > 0 && "mt-4")}
                >
                  <div className="flex h-6 items-center px-2.5">
                    <span
                      className={cn(
                        "text-body-mini-medium text-text-tertiary",
                        locale === "km" && "leading-relaxed"
                      )}
                    >
                      {label}
                    </span>
                  </div>
                  {section.items.map((item) => {
                    const idx = runningIndex
                    runningIndex += 1
                    return renderDesktopItem(item, idx)
                  })}
                </div>
              )
            })
          )}
        </nav>

        <div className="mt-4 flex flex-col gap-2 border-t border-border-gray pt-3">
          <div className="flex items-center justify-between gap-2 px-2">
            <span className="truncate text-body-mini-medium text-text-secondary">
              {activeStore.name}
            </span>
            <ModeToggle />
          </div>
          <Button
            type="button"
            mode="ghost"
            size="small"
            iconStart={
              <HugeiconsIcon
                icon={Logout01Icon}
                strokeWidth={2}
                aria-hidden="true"
              />
            }
            loading={{ isLoading: isLoggingOut }}
            disabled={isLoggingOut}
            onClick={handleLogout}
            className="justify-start px-2 text-text-secondary hover:text-text-primary"
          >
            {locale === "km" ? "ចាកចេញ" : "Log out"}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {banner}

        <div className="sticky top-0 z-20 flex flex-col gap-2.5 border-b border-border-gray bg-bg-primary px-4 py-3 md:hidden">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={backHref}
              className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary motion-reduce:transition-none"
            >
              <HugeiconsIcon
                icon={ArrowLeft01Icon}
                strokeWidth={2}
                aria-hidden="true"
                className="size-4 shrink-0"
              />
              <span
                className={cn(
                  "truncate",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {backLabel}
              </span>
            </Link>
            <div className="flex min-w-0 shrink-0 items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "max-w-32 truncate text-right text-body-mini-medium text-text-secondary transition-opacity duration-150 ease-out motion-reduce:transition-none",
                  saveStatus === "idle" ? "opacity-0" : "opacity-100"
                )}
              >
                {saveStatusText}
              </span>
              <ModeToggle />
            </div>
          </div>

          <nav
            aria-label={locale === "km" ? "ផ្នែកការកំណត់" : "Settings sections"}
            className="-mx-1 flex items-center gap-1 overflow-x-auto overflow-y-hidden px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {visibleItems.map((item) => {
              const isActive = item.id === activeSection
              const label = locale === "km" ? item.labelKm : item.labelEn
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  onMouseEnter={() => {
                    if (!isActive) handlePrefetch(item.href)
                  }}
                  onFocus={() => {
                    if (!isActive) handlePrefetch(item.href)
                  }}
                  className={cn(
                    "flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-body-small-medium whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                    isActive
                      ? "bg-fill-quinary text-text-primary"
                      : "text-text-secondary hover:bg-control-hover hover:text-text-primary"
                  )}
                >
                  <span
                    className={cn(
                      "shrink-0",
                      isActive ? "text-text-primary" : "text-text-tertiary"
                    )}
                  >
                    {SECTION_ICONS[item.id]}
                  </span>
                  <span className={locale === "km" ? "leading-relaxed" : undefined}>
                    {label}
                  </span>
                </Link>
              )
            })}
          </nav>
        </div>

        <main
          className={cn(
            "mx-auto flex w-full flex-1 flex-col gap-5 px-4 py-6 sm:px-8 md:pt-8 md:pb-10",
            isWideSection ? "max-w-6xl" : "max-w-5xl"
          )}
        >
          <header className="flex items-baseline justify-between gap-4">
            <h1
              className={cn(
                "min-w-0 flex-1 wrap-anywhere text-title-small-medium text-text-primary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {activeSectionTitle}
            </h1>
            <span
              role="status"
              aria-live="polite"
              className={cn(
                "hidden min-w-28 shrink-0 whitespace-nowrap text-right text-body-mini-medium text-text-secondary transition-opacity duration-150 ease-out motion-reduce:transition-none md:inline",
                saveStatus === "idle" ? "opacity-0" : "opacity-100"
              )}
            >
              {saveStatusText}
            </span>
          </header>

          {storeStatus.error && canManageSettings ? (
            storeUnavailable ? (
              <DashboardQueryError
                title="Could not load store settings"
                message={storeStatus.error}
                onRetry={() => void storeStatus.retry()}
                retrying={storeStatus.refreshing}
              />
            ) : (
              <DashboardInlineError
                message={storeStatus.error}
                onRetry={() => void storeStatus.retry()}
                retrying={storeStatus.refreshing}
              />
            )
          ) : null}

          <div className="min-w-0 flex-1">{children}</div>
        </main>
      </div>
    </div>
  )
}
