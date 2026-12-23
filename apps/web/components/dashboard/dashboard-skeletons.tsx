"use client"
import { RiErrorWarningLine, RiRefreshLine } from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { cx } from "@workspace/ui/utils/cx"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { PageSkeleton } from "@/components/ui/page-skeleton"

export function DashboardListSkeleton({
  label = "Loading items",
  rows = 5,
}: {
  label?: string
  rows?: number
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="divide-y divide-separator-border overflow-hidden rounded-xl border border-border-button-default bg-background-full"
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton
              className="shrink-0 rounded-md"
              style={{ width: "36px", height: "36px" }}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "42%" }}
              />
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "28%" }}
              />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Skeleton
              className="rounded-full"
              style={{ width: "68px", height: "22px" }}
            />
            <Skeleton style={{ width: "56px", height: "20px" }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function DashboardRouteSkeleton({
  label = "Loading workspace",
  showToolbar = true,
}: {
  label?: string
  showToolbar?: boolean
}) {
  return <PageSkeleton variant="list" label={label} showToolbar={showToolbar} />
}

export function DashboardCardsSkeleton({
  label = "Loading settings",
}: {
  label?: string
}) {
  return <PageSkeleton variant="split" splitRatio="7-5" label={label} />
}

export function DashboardSettingsSkeleton({
  label = "Loading settings",
}: {
  label?: string
}) {
  return <PageSkeleton variant="settings" label={label} />
}

export function DashboardInlineListSkeleton({
  label = "Loading items",
  rows = 3,
}: {
  label?: string
  rows?: number
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="flex flex-col divide-y divide-separator-border"
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Skeleton shape="text" className="h-3.5" style={{ width: "48%" }} />
            <Skeleton shape="text" className="h-3.5" style={{ width: "32%" }} />
          </div>
          <Skeleton
            className="shrink-0"
            style={{ width: "64px", height: "20px" }}
          />
        </div>
      ))}
    </div>
  )
}

export function DashboardQueryError({
  title = "Unable to load data",
  message,
  onRetry,
  retrying = false,
  framed = true,
}: {
  title?: string
  message: string
  onRetry: () => void
  retrying?: boolean
  /** Off inside a card that already has a border. */
  framed?: boolean
}) {
  return (
    <div
      className={cx(
        "p-6",
        framed
          ? "rounded-3xl border border-border-button-default bg-background-full"
          : "border-t border-separator-border"
      )}
    >
      <EmptyState
        figure="no-results"
        size="section"
        title={title}
        description={message}
        actions={
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={retrying}
            type="button"
            onClick={onRetry}
          >
            Try again
          </LoadingButton>
        }
      />
    </div>
  )
}

export function DashboardInlineError({
  message,
  onRetry,
  retrying = false,
}: {
  message: string
  onRetry: () => void
  retrying?: boolean
}) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-xl border border-transparent bg-status-yellow-background px-4 py-2.5 text-body-regular text-status-yellow-text"
    >
      <div className="flex min-w-0 items-center gap-2">
        <RiErrorWarningLine aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{message}</span>
      </div>
      <LoadingButton
        variant="secondary"
        size="xs"
        leadingIcon={RiRefreshLine}
        isLoading={retrying}
        type="button"
        onClick={onRetry}
      >
        Retry
      </LoadingButton>
    </div>
  )
}
