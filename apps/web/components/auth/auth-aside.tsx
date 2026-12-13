"use client"

import * as React from "react"
import Link from "next/link"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"

export interface AuthAsideProps {
  logoHref?: string
}

export const AUTH_HIGHLIGHTS = [
  {
    title: "One stock count",
    description: "Shared by your Mini App, store bot and counter",
  },
  {
    title: "Unified chat inbox",
    description: "Build orders directly inside Telegram and Messenger",
  },
  {
    title: "Multi-branch control",
    description: "Role-based access and reports across every store",
  },
] as const

/** Light-and-dark adaptive aside panel for authentication screens. */
export function AuthAside({ logoHref = "/" }: AuthAsideProps) {
  return (
    <aside
      aria-label="Workspace overview"
      className="relative hidden min-h-screen flex-col overflow-hidden bg-bg-base text-text-primary lg:col-span-7 lg:flex xl:col-span-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center select-none"
        style={{ backgroundImage: "url('/editorial/auth-aside-bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="auth-aside-bottom-fade-mask pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-bg-base/80 backdrop-blur-sm dark:bg-bg-base/70"
      />
      <div className="relative z-10 flex flex-1 flex-col justify-between gap-8 p-10 xl:p-12">
        <div className="flex items-center justify-between gap-4">
          <Link
            href={logoHref}
            aria-label="HangBong home"
            className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo
              variant="cobalt"
              className="h-5 w-auto text-text-white"
            />
          </Link>
          <ModeToggle />
        </div>

        <div className="mt-auto flex flex-col gap-6">
          <div className="flex max-w-md flex-col gap-3 starting:opacity-0 transition-opacity duration-200 ease-out motion-reduce:transition-none">
            <h2 className="text-3xl leading-tight font-medium tracking-tight text-balance text-text-primary xl:text-4xl">
              Every order, payment and store in one place.
            </h2>
            <p className="max-w-prose text-base text-pretty text-text-primary opacity-80">
              Orders, chat messaging, inventory and customer history for your
              storefront and branches, in one workspace.
            </p>
          </div>

          <div className="grid w-full grid-cols-3 gap-6 border-t border-border-gray pt-5">
            {AUTH_HIGHLIGHTS.map((highlight) => (
              <div key={highlight.title} className="flex flex-col gap-1">
                <span className="text-body-small-medium text-text-primary">
                  {highlight.title}
                </span>
                <span className="text-body-mini-regular text-text-primary opacity-75">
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
