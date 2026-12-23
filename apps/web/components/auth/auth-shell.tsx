"use client"

import * as React from "react"
import Link from "next/link"

import { AuthAside } from "@/components/auth/auth-aside"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"

export interface AuthShellProps {
  mainLabel: string
  logoHref?: string
  children: React.ReactNode
}

export function AuthShell({
  mainLabel,
  logoHref = "/",
  children,
}: AuthShellProps) {
  return (
    <div className="boardui min-h-dvh bg-background-full lg:grid lg:grid-cols-12">
      <AuthAside logoHref={logoHref} />

      <main
        aria-label={mainLabel}
        className="flex min-h-dvh flex-col justify-between border-separator-border bg-background-full px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-12 lg:col-span-5 lg:border-l lg:px-8 lg:py-12 xl:col-span-4 2xl:px-12"
      >
        <div className="mx-auto flex w-full max-w-sm items-center justify-between gap-3 lg:hidden">
          <Link
            href={logoHref}
            aria-label="HangBong home"
            className="inline-flex items-center rounded-sm focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
          >
            <HangBongLogo
              variant="cobalt"
              className="h-5 w-auto dark:text-text-primary"
            />
          </Link>
          <ModeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-8 lg:py-12">
          <div className="foundation-row-enter">{children}</div>
        </div>

        <footer className="mx-auto w-full max-w-sm text-center">
          <p className="text-caption-1-medium text-text-secondary">
            Copyright 2026 HangBong. All rights reserved.
          </p>
        </footer>
      </main>
    </div>
  )
}
