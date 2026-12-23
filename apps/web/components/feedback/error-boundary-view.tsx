"use client"

import * as React from "react"
import {
  RiArrowDownSLine,
  RiCheckLine,
  RiFileCopyLine,
  RiRefreshLine,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import {
  StatusPage,
  type StatusVariant,
} from "@/components/feedback/status-page"
import { ButtonNextLink } from "@/components/ui/links"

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
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-body-2-regular text-text-tertiary">
        <span>Reference</span>
        <code className="font-mono text-body-2-medium break-all text-text-secondary tabular-nums">
          {digest}
        </code>
      </div>

      <Button
        variant="secondary"
        size="xs"
        type="button"
        leadingIcon={copied ? RiCheckLine : RiFileCopyLine}
        onClick={() => void handleCopy()}
        aria-label={copied ? "Reference ID copied" : "Copy reference ID"}
        className="shrink-0 self-start"
      >
        {copied ? "Copied" : "Copy ID"}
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
        <LoadingButton
          size="small"
          leadingIcon={RiRefreshLine}
          isLoading={retrying}
          type="button"
          onClick={handleRetry}
        >
          Try again
        </LoadingButton>
      }
      secondaryAction={
        secondaryAction !== undefined ? (
          secondaryAction
        ) : backHref ? (
          <ButtonNextLink variant="secondary" size="small" href={backHref}>
            {backLabel}
          </ButtonNextLink>
        ) : undefined
      }
      footer={
        <details className="group">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-sm text-body-2-medium text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <span>Technical details</span>
            <RiArrowDownSLine className="size-3.5 shrink-0 transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <div className="mt-3 flex flex-col gap-2.5 rounded-lg border border-border-button-default bg-background-secondary-default p-3">
            <div className="flex flex-wrap items-center gap-2 text-body-2-regular text-text-secondary">
              <span
                aria-hidden="true"
                className={cx(
                  "size-1.5 shrink-0 rounded-full",
                  resolvedTone === "amber" ? "bg-yellow-500" : "bg-red-500"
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
