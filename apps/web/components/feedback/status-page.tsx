import * as React from "react"
import Link from "next/link"

import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { cn } from "@/lib/utils"

export type StatusTone = "neutral" | "amber" | "red"
export type StatusVariant = "full" | "embedded"

export const STATUS_LINK_PRIMARY =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-body-small-medium text-primary-foreground transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"

export const STATUS_LINK_SECONDARY =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border-gray bg-control-bg px-3 text-body-small-medium text-text-primary transition-[background-color,border-color,transform] duration-150 ease-out hover:bg-control-hover active:bg-control-selected active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"

const TONE_DOT_CLASS: Record<StatusTone, string> = {
  neutral: "bg-text-tertiary",
  amber: "bg-amber-base",
  red: "bg-red-base",
}

export interface StatusPageProps {
  /** Machine-readable status code shown beside the label in tabular figures. */
  code: string
  /** Sentence-case status label paired with the tone indicator. */
  label: string
  /** Clear, concise heading explaining the state. */
  title: string
  /** Single-sentence explanation or next step. */
  description: string
  /** Visual tone for the subtle status dot. @default 'neutral' */
  tone?: StatusTone
  /** 'full' renders a standalone page shell; 'embedded' centers inside an app shell. @default 'full' */
  variant?: StatusVariant
  /** Show the HangBong header and footer on standalone pages. @default true */
  showChrome?: boolean
  /** Semantic ARIA role for urgent failures. */
  role?: React.AriaRole
  /** Primary recovery link or button. */
  primaryAction?: React.ReactNode
  /** Secondary navigation link or button. */
  secondaryAction?: React.ReactNode
  /** Optional reference digest or recovery links below a hairline divider. */
  footer?: React.ReactNode
  className?: string
}

/**
 * Shared status and error surface balancing calm spacing, tabular hierarchy,
 * tactile press feedback, and a single subtle entrance transition.
 */
export function StatusPage({
  code,
  label,
  title,
  description,
  tone = "neutral",
  variant = "full",
  showChrome = true,
  role,
  primaryAction,
  secondaryAction,
  footer,
  className,
}: StatusPageProps) {
  const hasActions = Boolean(primaryAction || secondaryAction)

  const content = (
    <div
      role={role}
      className={cn(
        "w-full max-w-md starting:opacity-0 starting:translate-y-1.5 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none motion-reduce:starting:translate-y-0",
        className
      )}
    >
      <div className="flex items-center gap-2 text-body-mini-medium text-text-tertiary">
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT_CLASS[tone])}
        />
        <span className="font-mono tabular-nums">{code}</span>
        <span aria-hidden="true">·</span>
        <span>{label}</span>
      </div>

      <h1 className="mt-3 text-title-small-medium text-text-primary">
        {title}
      </h1>

      <p className="mt-2.5 max-w-prose text-body-regular-spaced text-text-secondary">
        {description}
      </p>

      {hasActions ? (
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          {primaryAction}
          {secondaryAction}
        </div>
      ) : null}

      {footer ? (
        <div className="mt-8 border-t border-border-gray pt-5">{footer}</div>
      ) : null}
    </div>
  )

  if (variant === "embedded") {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-16 md:px-6">
        {content}
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-bg-base px-6 py-8 text-text-primary sm:px-12 lg:py-12">
      {showChrome ? (
        <header className="mx-auto flex w-full max-w-md items-center">
          <Link
            href="/"
            aria-label="HangBong home"
            className="inline-flex items-center rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <HangBongLogo className="h-5 w-auto text-blue-emphasis dark:text-text-primary" />
          </Link>
        </header>
      ) : (
        <div aria-hidden="true" />
      )}

      <main className="mx-auto flex w-full max-w-md flex-1 items-center py-12">
        {content}
      </main>

      {showChrome ? (
        <footer className="mx-auto w-full max-w-md">
          <p className="text-body-mini-regular text-text-tertiary">
            Copyright 2026 HangBong. All rights reserved.
          </p>
        </footer>
      ) : (
        <div aria-hidden="true" />
      )}
    </div>
  )
}
