"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiBankCardLine,
  RiChat3Line,
  RiGroupLine,
  RiNotification3Line,
  RiPaletteLine,
  RiPlugLine,
  RiPriceTag3Line,
  RiPrinterLine,
  RiQrCodeLine,
  RiStore2Line,
  RiTruckLine,
  RiUserLine,
  RiWebhookLine,
} from "@remixicon/react"

import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { Kbd } from "@workspace/ui/components/base/kbd/kbd"
import { cx } from "@workspace/ui/utils/cx"
import {
  DashboardInlineError,
  DashboardQueryError,
  DashboardSettingsSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"
import { ModeToggle } from "@/components/mode-toggle"
import { PageSearchTrigger } from "@/components/search/page-search"
import {
  formatBrowserTabTitle,
  isLocalRuntime,
  resolveDashboardRouteTitle,
} from "@/lib/browser-tab"
import { hasStorePermission, NAV_LABELS } from "@/lib/hangbong-types"
import { firstMerchantHref, merchantRouteAllowed } from "@/lib/models/access"
import { getBrowserQueryClient } from "@/lib/query/client"
import { prefetchDashboardRoute } from "@/lib/query/prefetch"
import { createMerchantScope } from "@/lib/query/scope"
import {
  getVisibleSettingsNavItems,
  readSettingsReturnHref,
  resolveSettingsBackHref,
  resolveSettingsSectionByPathname,
  resolveSettingsSectionLabel,
  type SettingsNavGroup,
  type SettingsNavItem,
  type SettingsSectionId,
} from "@/lib/settings-navigation"

const SECTION_ICONS: Record<SettingsSectionId, React.ReactNode> = {
  profile: <RiUserLine aria-hidden="true" className="size-5 shrink-0" />,
  appearance: <RiPaletteLine aria-hidden="true" className="size-5 shrink-0" />,
  notifications: (
    <RiNotification3Line aria-hidden="true" className="size-5 shrink-0" />
  ),
  store: <RiStore2Line aria-hidden="true" className="size-5 shrink-0" />,
  team: <RiGroupLine aria-hidden="true" className="size-5 shrink-0" />,
  billing: <RiBankCardLine aria-hidden="true" className="size-5 shrink-0" />,
  channels: <RiPlugLine aria-hidden="true" className="size-5 shrink-0" />,
  payments: <RiQrCodeLine aria-hidden="true" className="size-5 shrink-0" />,
  delivery: <RiTruckLine aria-hidden="true" className="size-5 shrink-0" />,
  printing: <RiPrinterLine aria-hidden="true" className="size-5 shrink-0" />,
  labels: <RiPriceTag3Line aria-hidden="true" className="size-5 shrink-0" />,
  "quick-replies": (
    <RiChat3Line aria-hidden="true" className="size-5 shrink-0" />
  ),
  webhooks: <RiWebhookLine aria-hidden="true" className="size-5 shrink-0" />,
}

const GROUP_LABELS: Record<SettingsNavGroup, { en: string; km: string }> = {
  preferences: { en: "My settings", km: "ការកំណត់ផ្ទាល់ខ្លួន" },
  store: { en: "Store", km: "ហាង" },
  features: { en: "Features", km: "មុខងារ" },
}

const WIDE_SECTIONS = new Set<SettingsSectionId>(["team", "billing"])
const FULL_BLEED_SECTIONS = new Set<SettingsSectionId>(["printing"])

function subscribeNoop(): () => void {
  return () => undefined
}

export function SettingsShell({
  children,
  banner,
}: {
  children: React.ReactNode
  banner?: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { role, products, catalogScope } = useHangBong()
  const {
    activeStore,
    storeStatus,
    locale,
    canManageSettings,
    sectionAccess,
    storeUnavailable,
    saveStatus,
  } = useSettingsWorkspace()

  const [pendingSection, setPendingSection] = React.useState<{
    from: string
    section: SettingsSectionId
  } | null>(null)
  const [prevPathname, setPrevPathname] = React.useState(pathname)
  const [navigatedWithinSettings, setNavigatedWithinSettings] =
    React.useState(false)
  if (pathname !== prevPathname) {
    if (
      resolveSettingsSectionByPathname(prevPathname) !== null &&
      resolveSettingsSectionByPathname(pathname) !== null
    ) {
      setNavigatedWithinSettings(true)
    }
    setPrevPathname(pathname)
    setPendingSection(null)
  }
  React.useEffect(() => {
    if (!pendingSection) return
    const timer = window.setTimeout(() => setPendingSection(null), 1500)
    return () => window.clearTimeout(timer)
  }, [pendingSection])

  const [navInputMode, setNavInputMode] = React.useState<
    "pointer" | "keyboard"
  >("pointer")
  const [searchQuery, setSearchQuery] = React.useState("")
  const navLinkRefs = React.useRef<Array<HTMLAnchorElement | null>>([])
  const searchContainerRef = React.useRef<HTMLDivElement | null>(null)
  const mobileNavRef = React.useRef<HTMLElement | null>(null)
  const [mobileNavScroll, setMobileNavScroll] = React.useState({
    canScrollLeft: false,
    canScrollRight: false,
  })

  const updateMobileNavScroll = React.useCallback(() => {
    const el = mobileNavRef.current
    if (!el) return
    const nextLeft = el.scrollLeft > 2
    const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setMobileNavScroll((prev) =>
      prev.canScrollLeft === nextLeft && prev.canScrollRight === nextRight
        ? prev
        : { canScrollLeft: nextLeft, canScrollRight: nextRight }
    )
  }, [])

  const visibleItems = React.useMemo(
    () => getVisibleSettingsNavItems(sectionAccess),
    [sectionAccess]
  )

  React.useEffect(() => {
    const el = mobileNavRef.current
    if (!el) return
    updateMobileNavScroll()
    window.addEventListener("resize", updateMobileNavScroll, { passive: true })
    if (typeof ResizeObserver === "undefined") {
      return () => window.removeEventListener("resize", updateMobileNavScroll)
    }
    const observer = new ResizeObserver(updateMobileNavScroll)
    observer.observe(el)
    return () => {
      window.removeEventListener("resize", updateMobileNavScroll)
      observer.disconnect()
    }
  }, [updateMobileNavScroll, visibleItems.length])

  const filteredItems = React.useMemo(() => {
    const needle = searchQuery.trim().toLowerCase()
    if (!needle) return visibleItems
    return visibleItems.filter((item) => {
      const haystack =
        `${item.labelEn} ${item.labelKm} ${item.keywords}`.toLowerCase()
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

  const resolvedSection = resolveSettingsSectionByPathname(pathname)
  const activeSection =
    pendingSection && pendingSection.from === pathname
      ? pendingSection.section
      : resolvedSection
  const activeSectionTitle = activeSection
    ? resolveSettingsSectionLabel(activeSection, locale)
    : locale === "km"
      ? "ការកំណត់"
      : "Settings"

  const isWideSection =
    resolvedSection !== null && WIDE_SECTIONS.has(resolvedSection)
  const isFullBleedSection =
    resolvedSection !== null && FULL_BLEED_SECTIONS.has(resolvedSection)
  const fallbackBackHref = hasStorePermission(role, "analytics:view")
    ? "/dashboard"
    : (firstMerchantHref(role) ?? "/dashboard")
  const storedBackHref = React.useSyncExternalStore(
    subscribeNoop,
    () =>
      resolveSettingsBackHref({
        storedHref: readSettingsReturnHref(),
        referrer: typeof document !== "undefined" ? document.referrer : null,
        origin: typeof window !== "undefined" ? window.location.origin : null,
        fallbackHref: fallbackBackHref,
        isAllowed: (targetPath) =>
          !targetPath.startsWith("/dashboard") ||
          merchantRouteAllowed(role, targetPath),
      }).href,
    () => fallbackBackHref
  )
  const backHref = storedBackHref
  const backLabel = locale === "km" ? "ត្រឡប់ទៅផ្ទាំងគ្រប់គ្រង" : "Back to app"

  const handleBackClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }
    const resolved = resolveSettingsBackHref({
      storedHref: readSettingsReturnHref(),
      referrer: typeof document !== "undefined" ? document.referrer : null,
      origin: typeof window !== "undefined" ? window.location.origin : null,
      fallbackHref: fallbackBackHref,
      isAllowed: (targetPath) =>
        !targetPath.startsWith("/dashboard") ||
        merchantRouteAllowed(role, targetPath),
    })
    if (
      !navigatedWithinSettings &&
      resolved.fromHistory &&
      typeof window !== "undefined" &&
      window.history.length > 1
    ) {
      event.preventDefault()
      router.back()
    }
  }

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
        onClick={(event) => {
          if (
            !isActive &&
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey
          ) {
            setPendingSection({ from: pathname, section: item.id })
          }
        }}
        onKeyDown={(event) => handleDesktopNavKeyDown(event, index)}
        className={cx(
          "flex items-center gap-2 rounded-2lg p-2 text-body-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
          isActive
            ? "bg-background-secondary-hover text-text-primary"
            : cx(
                "text-text-secondary hover:bg-background-secondary-hover/60",
                navInputMode === "keyboard"
                  ? "transition-none"
                  : "transition-colors duration-150 ease-out motion-reduce:transition-none"
              )
        )}
      >
        <span className="shrink-0 text-foreground-icon-secondary">
          {SECTION_ICONS[item.id]}
        </span>
        <span className={cx("truncate", locale === "km" && "leading-relaxed")}>
          {label}
        </span>
      </Link>
    )
  }

  let runningIndex = 0

  return (
    <div
      className={cx(
        "flex w-full bg-background-full text-text-primary",
        isFullBleedSection ? "h-dvh overflow-hidden" : "min-h-svh"
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-70 focus:rounded-md focus:border focus:border-border-button-default focus:bg-background-full focus:px-3 focus:py-2 focus:text-body-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
      >
        {locale === "km" ? "រំលងទៅខ្លឹមសារចម្បង" : "Skip to main content"}
      </a>
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-e border-separator-border bg-background-secondary-default md:flex">
        <div className="flex flex-col gap-2.5 p-2.5">
          <div className="flex items-center justify-between gap-1">
            <Link
              href={backHref}
              onClick={handleBackClick}
              onMouseEnter={() => handlePrefetch(backHref)}
              onFocus={() => handlePrefetch(backHref)}
              className="inline-flex h-8 min-w-0 items-center gap-2 rounded-2lg px-2 text-body-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none"
            >
              <RiArrowLeftSLine
                aria-hidden="true"
                className="size-4 shrink-0"
              />
              <span
                className={cx("truncate", locale === "km" && "leading-relaxed")}
              >
                {backLabel}
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-1">
              <PageSearchTrigger variant="icon" />
              <ModeToggle />
            </div>
          </div>

          <div ref={searchContainerRef} className="relative">
            <SearchField
              value={searchQuery}
              placeholder={
                locale === "km" ? "ស្វែងរកការកំណត់..." : "Search settings"
              }
              aria-label="Search settings"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setSearchQuery("")
                  event.currentTarget.blur()
                }
              }}
              onChange={(value) => setSearchQuery(value)}
            />
            {!searchQuery ? (
              <Kbd className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2">
                /
              </Kbd>
            ) : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pt-1 pb-4">
          <nav
            aria-label={locale === "km" ? "ផ្នែកការកំណត់" : "Settings sections"}
            className="flex flex-col gap-5"
          >
            {groupedSections.length === 0 ? (
              <span className="px-2 py-3 text-body-2-regular text-text-tertiary">
                {locale === "km" ? "រកមិនឃើញ" : "No matching settings"}
              </span>
            ) : (
              groupedSections.map((section) => {
                const label =
                  locale === "km"
                    ? GROUP_LABELS[section.group].km
                    : GROUP_LABELS[section.group].en
                return (
                  <div key={section.group} className="flex flex-col gap-1.5">
                    <span
                      className={cx(
                        "truncate px-2 text-body-medium text-text-secondary",
                        locale === "km" && "leading-relaxed"
                      )}
                    >
                      {label}
                    </span>
                    <div className="flex flex-col gap-1">
                      {section.items.map((item) => {
                        const idx = runningIndex
                        runningIndex += 1
                        return renderDesktopItem(item, idx)
                      })}
                    </div>
                  </div>
                )
              })
            )}
          </nav>
        </div>

        {activeStore.name ? (
          <div className="border-t border-separator-border p-2.5">
            <div className="flex min-w-0 flex-col gap-0.5 rounded-md px-2 py-1.5">
              <span
                className={cx(
                  "truncate text-body-medium text-text-primary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {activeStore.name}
              </span>
              <span className="truncate text-body-2-regular text-text-tertiary">
                {activeStore.slug
                  ? `@${activeStore.slug}`
                  : locale === "km"
                    ? "ការកំណត់ហាង"
                    : "Store settings"}
              </span>
            </div>
          </div>
        ) : null}
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {banner}

        <div className="sticky top-0 z-20 flex flex-col gap-2.5 border-b border-border-button-default bg-background-full px-4 py-3 md:hidden">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={backHref}
              onClick={handleBackClick}
              onMouseEnter={() => handlePrefetch(backHref)}
              onFocus={() => handlePrefetch(backHref)}
              className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-body-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-background-secondary-default hover:text-text-primary motion-reduce:transition-none"
            >
              <RiArrowLeftSLine
                aria-hidden="true"
                className="size-4 shrink-0"
              />
              <span
                className={cx("truncate", locale === "km" && "leading-relaxed")}
              >
                {backLabel}
              </span>
            </Link>
            <div className="flex min-w-0 shrink-0 items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cx(
                  "max-w-32 truncate text-end text-body-2-medium text-text-secondary transition-opacity duration-150 ease-out motion-reduce:transition-none",
                  saveStatus === "idle" ? "opacity-0" : "opacity-100"
                )}
              >
                {saveStatusText}
              </span>
              <PageSearchTrigger variant="icon" />
              <ModeToggle />
            </div>
          </div>

          <div className="relative -mx-4">
            <nav
              ref={mobileNavRef}
              onScroll={updateMobileNavScroll}
              aria-label={locale === "km" ? "ផ្នែកការកំណត់" : "Settings sections"}
              className="flex scroll-px-4 items-center gap-1 overflow-x-auto overflow-y-hidden px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                    onClick={(event) => {
                      if (
                        !isActive &&
                        event.button === 0 &&
                        !event.metaKey &&
                        !event.ctrlKey &&
                        !event.shiftKey &&
                        !event.altKey
                      ) {
                        setPendingSection({ from: pathname, section: item.id })
                      }
                    }}
                    className={cx(
                      "flex h-9 shrink-0 items-center gap-1.5 rounded-2lg px-2.5 text-body-medium whitespace-nowrap transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none",
                      isActive
                        ? "bg-background-tertiary-default text-text-primary"
                        : "text-text-secondary hover:bg-background-secondary-default"
                    )}
                  >
                    <span className="shrink-0 text-foreground-icon-secondary">
                      {SECTION_ICONS[item.id]}
                    </span>
                    <span
                      className={
                        locale === "km" ? "leading-relaxed" : undefined
                      }
                    >
                      {label}
                    </span>
                  </Link>
                )
              })}
            </nav>
            {mobileNavScroll.canScrollLeft ? (
              <button
                type="button"
                aria-label={
                  locale === "km" ? "រំកិលទៅឆ្វេង" : "Scroll settings left"
                }
                onClick={() => {
                  const prefersReduced =
                    typeof window !== "undefined" &&
                    window.matchMedia("(prefers-reduced-motion: reduce)")
                      .matches
                  mobileNavRef.current?.scrollBy({
                    left: -160,
                    behavior: prefersReduced ? "auto" : "smooth",
                  })
                }}
                className="absolute inset-y-0 start-0 flex w-8 items-center justify-center border-e border-border-button-default bg-background-full/95 text-text-secondary backdrop-blur-xs hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                <RiArrowLeftSLine aria-hidden="true" className="size-4" />
              </button>
            ) : null}
            {mobileNavScroll.canScrollRight ? (
              <button
                type="button"
                aria-label={
                  locale === "km" ? "រំកិលទៅស្តាំ" : "Scroll settings right"
                }
                onClick={() => {
                  const prefersReduced =
                    typeof window !== "undefined" &&
                    window.matchMedia("(prefers-reduced-motion: reduce)")
                      .matches
                  mobileNavRef.current?.scrollBy({
                    left: 160,
                    behavior: prefersReduced ? "auto" : "smooth",
                  })
                }}
                className="absolute inset-y-0 end-0 flex w-8 items-center justify-center border-s border-border-button-default bg-background-full/95 text-text-secondary backdrop-blur-xs hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                <RiArrowRightSLine aria-hidden="true" className="size-4" />
              </button>
            ) : null}
          </div>
        </div>

        {isFullBleedSection ? (
          <main
            id="main-content"
            tabIndex={-1}
            className="flex min-h-0 w-full flex-1 flex-col outline-none"
          >
            {storeStatus.error && canManageSettings ? (
              <div className="shrink-0 p-4">
                {storeUnavailable ? (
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
                )}
              </div>
            ) : null}

            <div className="min-h-0 min-w-0 flex-1">
              {storeStatus.loading ? (
                <div className="mx-auto w-full max-w-6xl p-4 sm:p-8">
                  <DashboardSettingsSkeleton label="Loading settings" />
                </div>
              ) : (
                children
              )}
            </div>
          </main>
        ) : (
          <main
            id="main-content"
            tabIndex={-1}
            className={cx(
              "mx-auto flex w-full flex-1 scroll-pt-28 flex-col gap-5 px-4 py-6 outline-none sm:px-8 md:scroll-pt-8 md:pt-8 md:pb-10",
              isWideSection ? "max-w-6xl" : "max-w-3xl"
            )}
          >
            <header className="flex items-baseline justify-between gap-4">
              <h1
                className={cx(
                  "min-w-0 flex-1 text-title-1-medium wrap-anywhere text-text-primary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {activeSectionTitle}
              </h1>
              <span
                role="status"
                aria-live="polite"
                className={cx(
                  "hidden min-w-28 shrink-0 text-end text-body-2-medium whitespace-nowrap text-text-secondary transition-opacity duration-150 ease-out motion-reduce:transition-none md:inline",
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

            <div className="min-w-0 flex-1">
              {storeStatus.loading ? (
                <DashboardSettingsSkeleton label="Loading settings" />
              ) : (
                children
              )}
            </div>
          </main>
        )}
      </div>
    </div>
  )
}
