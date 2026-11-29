"use client"

import * as React from "react"
import Link from "next/link"

import { HangBongLogo } from "@/components/brand/hangbong-logo"

export interface AuthShellProps {
  mainLabel: string
  logoHref?: string
  children: React.ReactNode
}

export function AuthShell({ mainLabel, children }: AuthShellProps) {
  return (
    <div className="dark min-h-screen bg-bg-base text-text-primary">
      <main
        aria-label={mainLabel}
        className="flex min-h-screen flex-col justify-between px-6 pt-8 pb-8 sm:px-12 lg:px-16 lg:py-12"
      >
        <div className="mx-auto flex w-full max-w-md items-center">
          <Link
            href="/"
            aria-label="HangBong home"
            className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo className="h-5 w-auto text-text-primary" />
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <div className="foundation-row-enter">{children}</div>
        </div>

        <footer className="mx-auto w-full max-w-md">
          <p className="text-body-mini-regular text-text-tertiary">
            Copyright 2026 HangBong. All rights reserved.
          </p>
        </footer>
      </main>
    </div>
  )
}
