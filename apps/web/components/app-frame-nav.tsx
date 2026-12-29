"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  RiCloseLine,
  RiSideBarFill,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Counter } from "@workspace/ui/components/base/badges/counter"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { Drawer } from "@workspace/ui/components/base/drawer/drawer"
import { cx } from "@workspace/ui/utils/cx"
import { useAppFrame } from "@/components/app-frame"
import { useShortcutLabel } from "@/components/ui/shortcut"

export interface AppNavItem {
  href: string
  label: string
  icon: RemixiconComponentType
  badge?: number
}

/** Marks a link as current from the click on, before its page has loaded. */
function useActiveNav(matchedHref: string | null) {
  const pathname = usePathname()
  const [pending, setPending] = React.useState<{
    from: string
    to: string
  } | null>(null)

  React.useEffect(() => {
    if (!pending) return
    const timer = window.setTimeout(() => setPending(null), 8000)
    return () => window.clearTimeout(timer)
  }, [pending])

  return {
    activeHref: pending?.from === pathname ? pending.to : matchedHref,
    onLinkClick: (event: React.MouseEvent, href: string) => {
      const opensElsewhere =
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      if (!opensElsewhere) setPending({ from: pathname, to: href })
    },
  }
}

/** The navigation panel: a floating card that folds to an icon rail, and a drawer on phones. */
export function SidebarPanel({
  "aria-label": ariaLabel,
  children,
}: {
  "aria-label": string
  children: (layout: { mobile: boolean; folded: boolean }) => React.ReactNode
}) {
  const pathname = usePathname()
  const { collapsed, drawerOpen, setDrawerOpen } = useAppFrame()

  React.useEffect(() => {
    setDrawerOpen(false)
  }, [pathname, setDrawerOpen])

  return (
    <>
      <div className="sticky top-0 hidden h-dvh shrink-0 py-3 ps-3 md:block">
        <aside
          className={cx(
            "flex h-full flex-col overflow-hidden rounded-3xl border border-border-button-white bg-background-secondary-default shadow-sidebar transition-[width] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
            collapsed ? "w-15" : "w-65"
          )}
        >
          {children({ mobile: false, folded: collapsed })}
        </aside>
      </div>
      <Drawer
        isOpen={drawerOpen}
        onOpenChange={setDrawerOpen}
        placement="start"
        size="sm"
        aria-label={ariaLabel}
        className="gap-0 bg-background-secondary-default py-0"
      >
        {children({ mobile: true, folded: false })}
      </Drawer>
    </>
  )
}

/** The panel's first row, with the button that folds the panel or closes the drawer. */
export function SidebarTop({
  mobile,
  folded,
  isKm = false,
  children,
}: {
  mobile: boolean
  folded: boolean
  isKm?: boolean
  children: React.ReactNode
}) {
  const { setCollapsed, setDrawerOpen } = useAppFrame()
  const toggleShortcut = useShortcutLabel("B")
  const foldLabel = folded
    ? isKm
      ? "បង្ហាញរបារចំហៀង"
      : "Show sidebar"
    : isKm
      ? "លាក់របារចំហៀង"
      : "Hide sidebar"

  return (
    <div
      className={cx(
        "flex gap-1",
        folded ? "flex-col-reverse items-center gap-2" : "items-center"
      )}
    >
      {children}
      {mobile ? (
        <IconButton
          icon={RiCloseLine}
          aria-label={isKm ? "បិទម៉ឺនុយ" : "Close navigation"}
          onClick={() => setDrawerOpen(false)}
        />
      ) : (
        <IconButton
          icon={RiSideBarFill}
          aria-label={foldLabel}
          aria-expanded={!folded}
          title={`${foldLabel} (${toggleShortcut})`}
          onClick={() => setCollapsed((current) => !current)}
          className="text-foreground-icon-tertiary aria-expanded:bg-transparent aria-expanded:hover:bg-background-tertiary-default"
        />
      )}
    </div>
  )
}

/** Text beside an icon. It fades and folds away as the panel becomes a rail. */
function Foldable({
  folded,
  className,
  children,
}: {
  folded: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cx(
        "flex min-w-0 items-center overflow-hidden transition-[max-width,opacity,filter] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity",
        folded ? "max-w-0 opacity-0 motion-safe:blur-xs" : "max-w-full opacity-100",
        className
      )}
    >
      {children}
    </span>
  )
}

/** The panel's links, in titled groups. */
export function SidebarNav({
  "aria-label": ariaLabel,
  groups,
  matchedHref,
  folded,
  isKm = false,
  onPrefetch,
}: {
  "aria-label": string
  groups: readonly { id: string; title: string; items: readonly AppNavItem[] }[]
  matchedHref: string | null
  folded: boolean
  isKm?: boolean
  onPrefetch: (href: string) => void
}) {
  const { setDrawerOpen } = useAppFrame()
  const { activeHref, onLinkClick } = useActiveNav(matchedHref)

  return (
    <nav
      aria-label={ariaLabel}
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto overscroll-contain px-2.75 py-3 [scrollbar-width:none]"
    >
      {groups.map((group) =>
        group.items.length === 0 ? null : (
          <div
            key={group.id}
            role="group"
            aria-label={group.title}
            className="flex flex-col gap-1"
          >
            <span
              aria-hidden="true"
              className={cx(
                "truncate overflow-hidden px-2 text-body-2-medium text-text-tertiary transition-[max-height,opacity,padding] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity",
                folded ? "max-h-0 pb-0 opacity-0" : "max-h-6 pb-0.5 opacity-100",
                isKm && "leading-relaxed"
              )}
            >
              {group.title}
            </span>
            {group.items.map((item) => (
              <SidebarLink
                key={item.href}
                item={item}
                isActive={item.href === activeHref}
                folded={folded}
                isKm={isKm}
                onPrefetch={onPrefetch}
                onClick={(event) => {
                  onLinkClick(event, item.href)
                  setDrawerOpen(false)
                }}
              />
            ))}
          </div>
        )
      )}
    </nav>
  )
}

function SidebarLink({
  item,
  isActive,
  folded,
  isKm,
  onPrefetch,
  onClick,
}: {
  item: AppNavItem
  isActive: boolean
  folded: boolean
  isKm: boolean
  onPrefetch: (href: string) => void
  onClick: (event: React.MouseEvent) => void
}) {
  const Icon = item.icon
  const prefetch = () => {
    if (!isActive) onPrefetch(item.href)
  }

  return (
    <Link
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      title={folded ? item.label : undefined}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      onPointerDown={prefetch}
      onClick={onClick}
      className={cx(
        "relative flex h-9 shrink-0 items-center justify-between overflow-hidden rounded-2lg px-2 transition-colors duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset motion-reduce:transition-none",
        isActive
          ? "bg-linear-to-b from-accent-500 to-accent-600 text-white shadow-nav-selected active:brightness-95 focus-visible:ring-white"
          : "text-text-secondary hover:bg-background-secondary-hover active:bg-background-tertiary-default"
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Icon
          aria-hidden="true"
          className={cx(
            "size-5 shrink-0",
            isActive ? "text-white" : "text-foreground-icon-secondary"
          )}
        />
        <Foldable folded={folded}>
          <span
            className={cx(
              "truncate text-body-medium",
              isKm && "leading-relaxed"
            )}
          >
            {item.label}
          </span>
        </Foldable>
      </span>
      {item.badge ? (
        <>
          <Foldable folded={folded} className="shrink-0">
            <Counter
              color={isActive ? "primary" : "neutral"}
              className="min-w-5 tabular-nums"
            >
              {item.badge}
            </Counter>
          </Foldable>
          {folded ? (
            <span
              aria-hidden="true"
              className={cx(
                "absolute end-1 top-1 size-2 rounded-full",
                isActive ? "bg-white" : "bg-accent-500"
              )}
            />
          ) : null}
        </>
      ) : null}
    </Link>
  )
}

/** The bar of main pages at the bottom of a phone. */
export function BottomNav({
  "aria-label": ariaLabel,
  items,
  matchedHref,
  isKm = false,
  onPrefetch,
}: {
  "aria-label": string
  items: readonly AppNavItem[]
  matchedHref: string | null
  isKm?: boolean
  onPrefetch: (href: string) => void
}) {
  const { activeHref, onLinkClick } = useActiveNav(matchedHref)
  if (items.length === 0) return null

  return (
    <nav
      aria-label={ariaLabel}
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-separator-border bg-background-full px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom,0px))] md:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon
        const isActive = item.href === activeHref
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            onMouseEnter={() => {
              if (!isActive) onPrefetch(item.href)
            }}
            onTouchStart={() => {
              if (!isActive) onPrefetch(item.href)
            }}
            onFocus={() => {
              if (!isActive) onPrefetch(item.href)
            }}
            onClick={(event) => onLinkClick(event, item.href)}
            className={cx(
              "relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2lg px-0.5 py-1 text-[11px] leading-4 font-medium transition-colors duration-100 ease-out outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset",
              isActive
                ? "bg-button-ghost-background text-button-ghost-foreground active:bg-button-ghost-active"
                : "text-text-secondary active:bg-background-secondary-default"
            )}
          >
            <Icon aria-hidden="true" className="size-5 shrink-0" />
            <span
              className={cx("max-w-full truncate", isKm && "leading-relaxed")}
            >
              {item.label}
            </span>
            {item.badge ? (
              <Counter className="absolute start-[calc(50%+4px)] top-0.5 min-w-5 bg-accent-500 text-white tabular-nums">
                {item.badge}
              </Counter>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}

/** The app's page: the panel, a header, the page itself and the phone's bar. */
export function AppFrameLayout({
  sidebar,
  header,
  bottomNav,
  children,
}: {
  sidebar: React.ReactNode
  header: React.ReactNode
  bottomNav: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-svh w-full bg-background-full text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-70 focus:rounded-md focus:border focus:border-border-button-default focus:bg-background-full focus:px-3 focus:py-2 focus:text-body-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
      >
        Skip to main content
      </a>
      {sidebar}
      <main
        id="main-content"
        tabIndex={-1}
        className="relative flex min-h-svh w-full min-w-0 flex-1 scroll-pt-14 flex-col overflow-x-clip pb-[calc(4rem+env(safe-area-inset-bottom,0px))] outline-none md:pb-0"
      >
        {header}
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </main>
      {bottomNav}
    </div>
  )
}
