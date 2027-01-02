import * as React from "react"
import Link from "next/link"

import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"

export interface AuthShellProps {
  mainLabel: string
  logoHref?: string
  /** Legacy prop kept optional for callers; Quiet layout renders no cover overlay. */
  headline?: string
  children: React.ReactNode
}

/** Full-viewport borderless authentication layout on the page ground. */
export function AuthShell({
  mainLabel,
  logoHref = "/",
  children,
}: AuthShellProps) {
  return (
    <div
      data-auth-shell=""
      className="flex min-h-dvh flex-col bg-background-full text-text-primary"
    >
      <header className="flex items-center justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top,0px))] pb-4 sm:px-8">
        <Link
          href={logoHref}
          aria-label="HangBong home"
          className="inline-flex rounded-sm focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
        >
          <HangBongLogo />
        </Link>

        <ModeToggle />
      </header>

      <main
        aria-label={mainLabel}
        className="flex flex-1 flex-col items-center justify-center px-5 py-8 sm:px-8"
      >
        <div className="auth-enter w-full max-w-95">{children}</div>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-separator-border px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] text-caption-1-regular text-text-tertiary sm:px-8">
        <span>HangBong Commerce</span>
        <div className="flex items-center gap-4">
          <Link
            href="/terms"
            className="transition-colors duration-150 hover:text-text-primary"
          >
            Terms
          </Link>
          <Link
            href="/privacy"
            className="transition-colors duration-150 hover:text-text-primary"
          >
            Privacy
          </Link>
        </div>
      </footer>
    </div>
  )
}

/** Centered screen title with an optional supporting line beneath it. */
export function AuthHeading({
  title,
  hintId,
  children,
}: {
  title: React.ReactNode
  hintId?: string
  children?: React.ReactNode
}) {
  return (
    <div className="text-center">
      <h1 className="text-title-1-semibold tracking-tight wrap-anywhere text-text-primary">
        {title}
      </h1>
      {children ? (
        <p
          id={hintId}
          className="mt-1.5 text-body-regular text-pretty wrap-anywhere text-text-secondary"
        >
          {children}
        </p>
      ) : null}
    </div>
  )
}
