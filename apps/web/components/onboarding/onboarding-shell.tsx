"use client"

import * as React from "react"
import Link from "next/link"
import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import { HangBongMark, HangBongWordmark } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"
import { logoutAction } from "@/lib/auth/actions"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { HugeiconsIcon } from "@hugeicons/react";
import { Logout01Icon } from "@hugeicons/core-free-icons";

export interface OnboardingShellProps {
  mainLabel?: string
  backHref?: string
  backLabel?: string
  logoutLabel?: string
  accountLabel?: string | null
  progress?: number
  instantMotion?: boolean
  sidebar?: React.ReactNode
  mobileNav?: React.ReactNode
  children: React.ReactNode
}

export function OnboardingShell({
  mainLabel = "Store setup",
  backHref,
  backLabel = "Back to dashboard",
  logoutLabel = "Log out",
  accountLabel,
  progress,
  instantMotion = false,
  sidebar,
  mobileNav,
  children,
}: OnboardingShellProps) {
  const [loggingOut, setLoggingOut] = React.useState(false)
  const loggingOutRef = React.useRef(false)

  const handleLogout = async () => {
    if (loggingOutRef.current) return
    loggingOutRef.current = true
    setLoggingOut(true)
    try {
      resetPrivateQueries(getBrowserQueryClient())
      await logoutAction()
    } finally {
      loggingOutRef.current = false
      setLoggingOut(false)
    }
  }

  const clampedProgress =
    typeof progress === "number" ? Math.max(0, Math.min(1, progress)) : null

  return (
    <div className="flex min-h-dvh flex-col bg-bg-base text-text-primary">
      <header className="sticky top-0 z-30 border-b border-border-gray bg-bg-primary pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex h-12 w-full max-w-5xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 md:h-14 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href={backHref ?? "/"}
              aria-label="HangBong home"
              className="inline-flex shrink-0 touch-manipulation items-center gap-2 rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <HangBongMark className="size-5 shrink-0" />
              <HangBongWordmark
                className={
                  backHref
                    ? "hidden text-body-regular-medium text-text-primary sm:inline"
                    : "text-body-regular-medium text-text-primary"
                }
              />
            </Link>
            {backHref ? (
              <>
                <Separator
                  orientation="vertical"
                  decorative
                  className="h-4 self-center"
                />
                <Button
                  mode="ghost"
                  size="small"
                  href={backHref}
                  iconStart="arrow-left"
                  className="touch-manipulation"
                >
                  <span className="hidden sm:inline">{backLabel}</span>
                  <span className="sm:hidden">Dashboard</span>
                </Button>
              </>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {accountLabel ? (
              <span className="hidden max-w-48 truncate px-2 text-body-mini-regular text-text-secondary sm:inline-block">
                {accountLabel}
              </span>
            ) : null}

            <ModeToggle />

            <Button
              type="button"
              mode="ghost"
              size="small"
              aria-label={logoutLabel}
              className="touch-manipulation max-sm:size-7 max-sm:ps-0 max-sm:pe-0"
              iconStart={<HugeiconsIcon icon={Logout01Icon} strokeWidth={2} aria-hidden="true" />}
              loading={{ isLoading: loggingOut }}
              onClick={() => void handleLogout()}
            >
              <span className="hidden sm:inline">{logoutLabel}</span>
            </Button>
          </div>
        </div>

        {clampedProgress !== null ? (
          <div
            aria-hidden="true"
            className="h-0.5 w-full overflow-hidden bg-bg-secondary"
          >
            <div
              className={
                instantMotion
                  ? "size-full origin-left bg-blue-base transition-none"
                  : "size-full origin-left bg-blue-base transition-transform duration-200 motion-reduce:transition-none"
              }
              style={{
                transform: `scaleX(${clampedProgress})`,
                transitionTimingFunction: "var(--ease-out)",
              }}
            />
          </div>
        ) : null}
      </header>

      <main
        aria-label={mainLabel}
        className="flex w-full flex-1 scroll-pt-16 flex-col justify-start px-0 pt-0 pb-0 md:mx-auto md:max-w-5xl md:px-6 md:pt-10 md:pb-12 lg:px-8"
      >
        {sidebar || mobileNav ? (
          <div className="foundation-row-enter flex min-w-0 flex-1 flex-col md:grid md:flex-none md:grid-cols-[13.5rem_minmax(0,1fr)] md:items-start md:gap-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
            {mobileNav ? (
              <div className="border-b border-border-gray bg-bg-base px-4 py-2 sm:px-6 md:hidden">
                {mobileNav}
              </div>
            ) : null}
            {sidebar ? (
              <aside className="hidden min-w-0 md:sticky md:top-24 md:flex md:flex-col md:gap-4">
                {sidebar}
              </aside>
            ) : null}
            <div className="flex min-w-0 w-full flex-1 flex-col md:max-w-2xl md:flex-none">
              {children}
            </div>
          </div>
        ) : (
          <div className="foundation-row-enter flex min-w-0 w-full flex-1 flex-col md:mx-auto md:max-w-2xl md:flex-none">
            {children}
          </div>
        )}
      </main>

      <footer className="hidden border-t border-border-gray bg-bg-base md:block">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-body-mini-regular text-text-tertiary sm:px-6 lg:px-8">
          <span>Copyright 2026 HangBong. All rights reserved.</span>
          {accountLabel ? (
            <span className="min-w-0 max-w-full truncate sm:hidden">{accountLabel}</span>
          ) : null}
        </div>
      </footer>
    </div>
  )
}
