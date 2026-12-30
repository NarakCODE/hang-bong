import * as React from "react"
import Image from "next/image"
import Link from "next/link"

import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"

export interface AuthShellProps {
  mainLabel: string
  logoHref?: string
  /** The line over the photo. */
  headline?: string
  children: React.ReactNode
}

/** One photograph fills the screen, and the form is a panel in front of it. */
export function AuthShell({
  mainLabel,
  logoHref = "/",
  headline = "See what sold while you were closed.",
  children,
}: AuthShellProps) {
  return (
    <div
      data-auth-shell=""
      className="relative flex min-h-dvh flex-col bg-neutral-950 lg:flex-row lg:justify-end lg:p-4"
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[44svh] min-h-64 overflow-hidden lg:inset-0 lg:h-auto"
      >
        <Image
          src="/editorial/auth-shophouse-dusk.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-[50%_72%]"
        />
        <div className="absolute inset-0 bg-linear-to-t from-neutral-950/85 via-neutral-950/25 to-neutral-950/45" />
      </div>

      <div className="relative flex h-[34svh] min-h-52 flex-col justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top,0px))] pb-6 lg:h-auto lg:min-h-0 lg:flex-1 lg:p-8">
        <Link
          href={logoHref}
          aria-label="HangBong home"
          className="inline-flex self-start rounded-sm focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
        >
          <HangBongLogo className="text-text-white" />
        </Link>
        <p className="page-fade-in max-w-2xl text-[clamp(1.75rem,5vw,4.25rem)] leading-[1.05] font-medium tracking-[-0.03em] text-balance text-text-white">
          {headline}
        </p>
      </div>

      <main
        aria-label={mainLabel}
        className="relative flex flex-1 flex-col overflow-x-clip rounded-t-3xl bg-background-full px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] text-text-primary sm:px-10 lg:w-115 lg:flex-none lg:rounded-3xl"
      >
        <div className="flex justify-end">
          <ModeToggle />
        </div>
        <div className="page-enter mx-auto w-full max-w-sm pt-2 pb-4 lg:pt-[13svh] lg:pb-8">
          {children}
        </div>
      </main>
    </div>
  )
}

/** The screen's title, with an optional line under it. */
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
    <>
      <h1 className="text-title-1-semibold tracking-tight wrap-anywhere text-text-primary">
        {title}
      </h1>
      {children ? (
        <p
          id={hintId}
          className="mt-1.5 text-headline-regular text-pretty wrap-anywhere text-text-secondary"
        >
          {children}
        </p>
      ) : null}
    </>
  )
}
