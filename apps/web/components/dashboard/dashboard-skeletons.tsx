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

export function DashboardSettingsSkeleton({
  label = "Loading settings",
}: {
  label?: string
}) {
  return (
    <SkeletonGroup
      label={label}
      className="flex min-h-svh w-full bg-bg-base"
    >
      <div className="hidden w-60 shrink-0 flex-col gap-5 border-r border-border-gray bg-bg-sidebar px-3 py-4 md:flex lg:w-64">
        <Skeleton width="120px" height="32px" className="rounded-md" />
        <Skeleton height="32px" className="w-full rounded-md" />
        <div className="flex flex-col gap-1.5">
          <Skeleton width="72px" height="16px" className="mb-1" />
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} height="36px" className="w-full rounded-md" />
          ))}
          <Skeleton width="48px" height="16px" className="mt-3 mb-1" />
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} height="36px" className="w-full rounded-md" />
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-col gap-2.5 border-b border-border-gray bg-bg-primary px-4 py-3 md:hidden">
          <Skeleton width="110px" height="28px" className="rounded-md" />
          <div className="flex items-center gap-1.5 overflow-hidden">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} width="84px" height="32px" className="rounded-md" />
            ))}
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-8 md:pt-8 md:pb-10">
          <div className="flex items-center justify-between gap-3">
            <Skeleton width="140px" height="32px" />
            <Skeleton width="96px" height="20px" />
          </div>
          {Array.from({ length: 2 }).map((_, groupIndex) => (
            <div key={groupIndex} className="flex flex-col gap-2.5">
              {groupIndex > 0 ? (
                <SkeletonText variant="text-body-regular-medium" width="160px" />
              ) : null}
              <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
                {Array.from({ length: 3 }).map((__, rowIndex) => (
                  <div
                    key={rowIndex}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <SkeletonText variant="text-body-small-medium" width="38%" />
                      <SkeletonText variant="text-body-mini-regular" width="62%" />
                    </div>
                    <Skeleton height="36px" className="w-full rounded-md sm:w-72" />
                  </div>
                ))}
              </div>
            </div>
          ))}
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
