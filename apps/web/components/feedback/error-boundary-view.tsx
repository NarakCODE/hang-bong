"use client"

import * as React from "react"
import { Button } from "@workspace/ui/components/ui/button"
import {
  StatusPage,
  type StatusVariant,
} from "@/components/feedback/status-page"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  Copy01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"

function extractErrorDetails(error: unknown): {
  message: string | null
  digest: string | null
} {
  if (error instanceof Error) {
    const withDigest = error as Error & { digest?: unknown }
    return {
      message: error.message.trim() || null,
      digest: typeof withDigest.digest === "string" ? withDigest.digest : null,
    }
  }
  if (typeof error === "object" && error !== null) {
    const record = error as { message?: unknown; digest?: unknown }
    return {
      message:
        typeof record.message === "string" && record.message.trim()
          ? record.message.trim()
          : null,
      digest: typeof record.digest === "string" ? record.digest : null,
    }
  }
  return { message: null, digest: null }
}

function DigestCopyRow({ digest }: { digest: string }) {
  const [copied, setCopied] = React.useState(false)
  const resetTimerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current)
      }
    }
  }, [])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(digest)
      setCopied(true)
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current)
      }
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null
        setCopied(false)
      }, 1800)
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-body-mini-regular text-text-tertiary">
        <span>Reference</span>
        <code className="break-all font-mono text-body-mini-medium tabular-nums text-text-secondary">
          {digest}
        </code>
      </div>

      <Button
        type="button"
        mode="ghost"
        size="micro"
        className="shrink-0 self-start"
        onClick={() => void handleCopy()}
        aria-label={copied ? "Reference ID copied" : "Copy reference ID"}
      >
        <span className="relative inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              "inline-flex items-center gap-1 transition-[opacity,filter] duration-150 ease-out motion-reduce:transition-none",
              copied ? "opacity-0 blur-xs" : "opacity-100"
            )}
          >
            <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} className="size-3" />
            <span>Copy ID</span>
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-0 inline-flex items-center gap-1 text-green-emphasis transition-[opacity,filter] duration-150 ease-out motion-reduce:transition-none",
              copied ? "opacity-100" : "opacity-0 blur-xs"
            )}
          >
            <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-3" />
            <span>Copied</span>
          </span>
        </span>
      </Button>
    </div>
  )
}

export interface ErrorBoundaryViewProps {
  error: unknown
  retry?: () => void
  reset?: () => void
  code?: string
  label?: string
  title?: string
  description?: string
  unavailableTitle?: string
  unavailableDescription?: string
  variant?: StatusVariant
  showChrome?: boolean
  backHref?: string
  backLabel?: string
  secondaryAction?: React.ReactNode
}

/**
 * Interactive recovery boundary with non-blocking transition retry feedback
 * and an optional error digest copy micro-interaction.
 */
export function ErrorBoundaryView({
  error,
  retry,
  reset,
  code = "500",
  label = "Unexpected error",
  title = "Unable to load this page",
  description = "This page ran into an unexpected error. Try reloading or return to a safe view.",
  unavailableTitle = "HangBong API is unavailable",
  unavailableDescription = "The workspace could not reach the HangBong API. Check your connection and try again.",
  variant = "full",
  showChrome = true,
  backHref = "/",
  backLabel = "Go home",
  secondaryAction,
}: ErrorBoundaryViewProps) {
  const [retrying, startTransition] = React.useTransition()
  const details = React.useMemo(() => extractErrorDetails(error), [error])

  React.useEffect(() => {
    console.error(error)
  }, [error])

  const isApiUnavailable = Boolean(
    details.message && details.message.includes("HangBong API is unavailable")
  )

  const resolvedCode = isApiUnavailable ? "503" : code
  const resolvedLabel = isApiUnavailable ? "Service unavailable" : label
  const resolvedTone = isApiUnavailable ? "amber" : "red"
  const resolvedTitle = isApiUnavailable ? unavailableTitle : title
  const resolvedDescription = isApiUnavailable
    ? unavailableDescription
    : description

  const handleRetry = () => {
    startTransition(() => {
      if (retry) {
        retry()
      } else if (reset) {
        reset()
      } else if (typeof window !== "undefined") {
        window.location.reload()
      }
    })
  }

  return (
    <StatusPage
      code={resolvedCode}
      label={resolvedLabel}
      title={resolvedTitle}
      description={resolvedDescription}
      tone={resolvedTone}
      variant={variant}
      showChrome={showChrome}
      hideHeaderMeta
      role="alert"
      primaryAction={
        <Button
          type="button"
          mode="primary"
          size="regular"
          loading={{ isLoading: retrying }}
          iconStart="refresh"
          onClick={handleRetry}
        >
          Try again
        </Button>
      }
      secondaryAction={
        secondaryAction !== undefined ? (
          secondaryAction
        ) : backHref ? (
          <Button mode="secondary" size="regular" href={backHref}>
            {backLabel}
          </Button>
        ) : undefined
      }
      footer={
        <details className="group">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-sm text-body-mini-medium text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <span>Technical details</span>
            <HugeiconsIcon
              icon={ArrowDown01Icon}
              strokeWidth={2}
              className="size-3.5 shrink-0 transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="mt-3 flex flex-col gap-2.5 rounded-lg border border-border-gray bg-bg-secondary p-3">
            <div className="flex flex-wrap items-center gap-2 text-body-mini-regular text-text-secondary">
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  resolvedTone === "amber" ? "bg-amber-base" : "bg-red-base"
                )}
              />
              <span className="font-mono tabular-nums">{resolvedCode}</span>
              <span aria-hidden="true">·</span>
              <span>{resolvedLabel}</span>
            </div>
            {details.digest ? <DigestCopyRow digest={details.digest} /> : null}
          </div>
        </details>
      }
    />
  )
}
