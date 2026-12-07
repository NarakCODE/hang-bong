"use client"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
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
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton width="200px" height="28px" />
        <Skeleton width="120px" height="32px" className="rounded-md" />
      </div>
      {showToolbar ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Skeleton width="280px" height="36px" className="rounded-md" />
          <Skeleton width="220px" height="32px" className="rounded-md" />
        </div>
      ) : null}
      <DashboardListSkeleton label={label} rows={6} />
    </div>
  )
}

export function DashboardCardsSkeleton({
  label = "Loading settings",
}: {
  label?: string
}) {
  return (
    <SkeletonGroup
      label={label}
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton width="240px" height="28px" />
        <Skeleton width="116px" height="32px" className="rounded-md" />
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          {Array.from({ length: 2 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5"
            >
              <SkeletonText variant="text-body-regular-medium" width="36%" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton height="36px" className="rounded-md" />
                <Skeleton height="36px" className="rounded-md" />
              </div>
              <Skeleton height="36px" className="rounded-md" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3 lg:col-span-5">
          <div className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
            <SkeletonText variant="text-body-small-medium" width="45%" />
            <Skeleton height="240px" className="rounded-lg" />
          </div>
        </div>
      </div>
    </SkeletonGroup>
  )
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
