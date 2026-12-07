"use client"

import * as React from "react"
import Link from "next/link"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon } from "@hugeicons/core-free-icons";

export interface AuthAsideProps {
  logoHref?: string
}

export const AUTH_HIGHLIGHTS = [
  {
    title: "One stock count",
    description: "Shared by your Mini App, store bot and counter",
  },
  {
    title: "Instant KHQR verification",
    description: "Bakong payments clear without checking screenshots",
  },
  {
    title: "Two-step sign-in",
    description: "A code from your authenticator app",
  },
] as const

/** Light-and-dark adaptive aside panel for authentication screens. */
export function AuthAside({ logoHref = "/" }: AuthAsideProps) {
  return (
    <aside
      aria-label="Workspace overview"
      className="relative hidden min-h-screen flex-col overflow-hidden bg-bg-black dark lg:col-span-7 lg:flex xl:col-span-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-60 select-none"
        style={{ backgroundImage: "url('/editorial/auth-aside-bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-bg-black/65"
      />
      <div className="relative flex flex-1 flex-col justify-between gap-8 p-10 xl:p-12">
        <div className="flex items-center justify-between gap-4">
          <Link
            href={logoHref}
            aria-label="HangBong home"
            className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo className="h-5 w-auto text-text-primary" />
          </Link>
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex max-w-md flex-col gap-3 starting:opacity-0 transition-opacity duration-200 ease-out motion-reduce:transition-none">
            <h2 className="text-3xl leading-tight font-medium tracking-tight text-balance text-text-primary xl:text-4xl">
              Every order, payment and store in one place.
            </h2>
            <p className="max-w-prose text-base text-pretty text-text-secondary">
              Orders, Bakong KHQR verification, stock and customers for your
              Telegram storefront and branches, in one workspace.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-border-gray pt-5">
            {AUTH_HIGHLIGHTS.map((highlight) => (
              <div key={highlight.title} className="flex flex-col gap-1.5">
                <span
                  aria-hidden="true"
                  className="flex size-6 items-center justify-center rounded-full border border-border-gray bg-bg-primary text-text-primary"
                >
                  <HugeiconsIcon icon={Tick02Icon} className="size-3.5" strokeWidth={2.5} />
                </span>
                <span className="text-body-small-medium text-text-primary">
                  {highlight.title}
                </span>
                <span className="text-body-mini-regular text-text-secondary">
                  {highlight.description}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  )
}
