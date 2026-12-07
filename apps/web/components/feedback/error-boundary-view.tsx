"use client"

import * as React from "react"
import { Button } from "@workspace/ui/components/ui/button"
import {
  StatusPage,
  type StatusVariant,
} from "@/components/feedback/status-page"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, Copy01Icon } from "@hugeicons/core-free-icons";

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
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2 text-body-mini-regular text-text-tertiary">
        <span>Reference</span>
        <code className="truncate font-mono text-body-mini-medium tabular-nums text-text-secondary">
          {digest}
        </code>
      </div>

      <Button
        type="button"
        mode="ghost"
        size="micro"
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
  title = "Something went wrong",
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
      code={isApiUnavailable ? "503" : code}
      label={isApiUnavailable ? "Service unavailable" : label}
      title={resolvedTitle}
      description={resolvedDescription}
      tone={isApiUnavailable ? "amber" : "red"}
      variant={variant}
      showChrome={showChrome}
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
        details.digest ? <DigestCopyRow digest={details.digest} /> : undefined
      }
    />
  )
}
