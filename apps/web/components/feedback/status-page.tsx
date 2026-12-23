import * as React from "react"
import Link from "next/link"

import { cx } from "@workspace/ui/utils/cx"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { BoardUIScope } from "@/components/ui/boardui-scope"

export type StatusTone = "neutral" | "amber" | "red"
export type StatusVariant = "full" | "embedded"

const TONE_DOT_CLASS: Record<StatusTone, string> = {
  neutral: "bg-text-tertiary",
  amber: "bg-yellow-500",
  red: "bg-red-500",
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
  /** Optional reference digest or recovery links. */
  footer?: React.ReactNode
  /** Hide the top status code/label row when surfaced inside technical details. @default false */
  hideHeaderMeta?: boolean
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
  hideHeaderMeta = false,
  className,
}: StatusPageProps) {
  const hasActions = Boolean(primaryAction || secondaryAction)
  const showDistinctLabel =
    label.trim().toLowerCase() !== title.trim().toLowerCase()

  const content = (
    <div
      role={role}
      className={cx(
        "w-full max-w-md transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none starting:translate-y-1.5 starting:opacity-0 motion-reduce:starting:translate-y-0",
        className
      )}
    >
      {!hideHeaderMeta ? (
        <div className="mb-3 flex items-center gap-2 text-body-2-medium text-text-tertiary">
          <span
            aria-hidden="true"
            className={cx(
              "size-1.5 shrink-0 rounded-full",
              TONE_DOT_CLASS[tone]
            )}
          />
          <span className="font-mono tabular-nums">{code}</span>
          {showDistinctLabel ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{label}</span>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <h1 className="text-title-1-medium text-text-primary">{title}</h1>

        <p className="max-w-prose text-headline-regular text-text-secondary">
          {description}
        </p>
      </div>

      {hasActions ? (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {primaryAction}
          {secondaryAction}
        </div>
      ) : null}

      {footer ? <div className="mt-6">{footer}</div> : null}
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
    <BoardUIScope>
      <div className="flex min-h-dvh flex-col bg-background-full px-6 py-8 text-text-primary sm:px-12 lg:py-12">
        {showChrome ? (
          <header className="mx-auto flex w-full max-w-md items-center">
            <Link
              href="/"
              aria-label="HangBong home"
              className="inline-flex items-center rounded-sm focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
            >
              <HangBongLogo className="h-5 w-auto text-accent-600 dark:text-text-primary" />
            </Link>
          </header>
        ) : null}

        <main className="mx-auto flex w-full max-w-md flex-1 items-center py-12">
          {content}
        </main>
      </div>
    </BoardUIScope>
  )
}
