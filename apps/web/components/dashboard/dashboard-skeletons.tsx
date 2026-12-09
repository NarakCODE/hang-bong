"use client"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { PageSkeleton } from "@/components/ui/page-skeleton"
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon } from "@hugeicons/core-free-icons";

export function DashboardListSkeleton({
  label = "Loading items",
  rows = 5,
}: {
  label?: string
  rows?: number
}) {
  return (
    <SkeletonGroup
      label={label}
      className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary"
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton width="36px" height="36px" className="shrink-0 rounded-md" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <SkeletonText variant="text-body-small-medium" width="42%" />
              <SkeletonText variant="text-body-mini-regular" width="28%" />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Skeleton width="68px" height="22px" className="rounded-full" />
            <Skeleton width="56px" height="20px" />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  )
}

export function DashboardRouteSkeleton({
  label = "Loading workspace",
  showToolbar = true,
}: {
  label?: string
  showToolbar?: boolean
}) {
  return (
    <PageSkeleton
      variant="list"
      label={label}
      showToolbar={showToolbar}
    />
  )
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
    <SkeletonGroup label={label} className="flex flex-col divide-y divide-border-gray">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <SkeletonText variant="text-body-small-medium" width="48%" />
            <SkeletonText variant="text-body-mini-regular" width="32%" />
          </div>
          <Skeleton width="64px" height="20px" className="shrink-0" />
        </div>
      ))}
    </SkeletonGroup>
  )
}

export function DashboardQueryError({
  title = "Unable to load data",
  message,
  onRetry,
  retrying = false,
}: {
  title?: string
  message: string
  onRetry: () => void
  retrying?: boolean
}) {
  return (
    <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
      <EmptyState
        size="section"
        icon="triangle-warning"
        title={title}
        description={message}
        action={
          <Button
            type="button"
            mode="secondary"
            size="small"
            iconStart="refresh"
            loading={{ isLoading: retrying }}
            onClick={onRetry}
          >
            Try again
          </Button>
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
      className="flex items-center justify-between gap-3 rounded-xl border border-amber-border bg-amber-muted-fill px-4 py-2.5 text-body-small-regular text-amber-emphasis"
    >
      <div className="flex min-w-0 items-center gap-2">
        <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{message}</span>
      </div>
      <Button
        type="button"
        mode="secondary"
        size="micro"
        iconStart="refresh"
        loading={{ isLoading: retrying }}
        onClick={onRetry}
      >
        Retry
      </Button>
    </div>
  )
}
