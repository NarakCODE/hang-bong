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
  children: React.ReactNode
}

export function OnboardingShell({
  mainLabel = "Store setup",
  backHref,
  backLabel = "Back to dashboard",
  logoutLabel = "Log out",
  accountLabel,
  progress,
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
    <div className="flex min-h-screen flex-col bg-bg-base text-text-primary">
      <header className="sticky top-0 z-30 border-b border-border-gray bg-bg-primary">
        <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href={backHref ?? "/"}
              aria-label="HangBong home"
              className="inline-flex shrink-0 items-center gap-2 rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <HangBongMark className="size-5 shrink-0" />
              <HangBongWordmark className="text-body-regular-medium text-text-primary" />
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
                >
                  <span className="hidden sm:inline">{backLabel}</span>
                  <span className="sm:hidden">Dashboard</span>
                </Button>
              </>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {accountLabel ? (
              <span className="hidden max-w-44 truncate px-2 text-body-mini-regular text-text-secondary sm:inline-block">
                {accountLabel}
              </span>
            ) : null}

            <ModeToggle />

            <Button
              type="button"
              mode="ghost"
              size="small"
              iconStart={<HugeiconsIcon icon={Logout01Icon} strokeWidth={2} aria-hidden="true" />}
              loading={{ isLoading: loggingOut }}
              onClick={() => void handleLogout()}
            >
              {logoutLabel}
            </Button>
          </div>
        </div>

        {clampedProgress !== null ? (
          <div
            aria-hidden="true"
            className="h-0.5 w-full overflow-hidden bg-bg-secondary"
          >
            <div
              className="h-full w-full origin-left bg-blue-base transition-transform duration-200 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleX(${clampedProgress})` }}
            />
          </div>
        ) : null}
      </header>

      <main
        aria-label={mainLabel}
        className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-start px-4 pt-6 pb-12 sm:px-6 md:pt-10"
      >
        <div className="foundation-row-enter flex flex-col gap-6 md:flex-row md:items-start md:gap-10">
          {children}
        </div>
      </main>

      <footer className="border-t border-border-gray bg-bg-base">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-body-mini-regular text-text-tertiary sm:px-6">
          <span>Copyright 2026 HangBong. All rights reserved.</span>
          {accountLabel ? (
            <span className="truncate sm:hidden">{accountLabel}</span>
          ) : null}
        </div>
      </footer>
    </div>
  )
}
