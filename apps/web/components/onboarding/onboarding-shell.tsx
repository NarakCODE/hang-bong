"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/ui/button"

export interface OnboardingShellProps {
  mainLabel?: string
  backHref?: string
  backLabel?: string
  children: React.ReactNode
}

export function OnboardingShell({
  mainLabel = "Store setup",
  backHref,
  backLabel = "Back to dashboard",
  children,
}: OnboardingShellProps) {
  return (
    <div className="min-h-screen bg-bg-base text-text-primary">
      <div className="flex min-h-screen flex-col px-4 pt-6 pb-10 sm:px-8 lg:px-12 lg:py-10">
        {backHref ? (
          <header className="mx-auto flex w-full max-w-4xl items-center justify-start">
            <Button
              mode="ghost"
              size="small"
              href={backHref}
              iconStart="arrow-left"
            >
              {backLabel}
            </Button>
          </header>
        ) : null}

        <main
          aria-label={mainLabel}
          className="mx-auto flex w-full max-w-4xl flex-1 flex-col pt-6 md:pt-10"
        >
          <div className="foundation-row-enter flex flex-col gap-8 md:flex-row md:items-start md:gap-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
