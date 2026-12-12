"use client"

import * as React from "react"
import { SkeletonText } from "@workspace/ui/components/ui/skeleton"
import {
  SummarySparkline,
  type SummaryTone,
} from "@/components/dashboard/summary-primitives"
import { cn } from "@/lib/utils"

const KPI_TONE_CLASSES: Record<SummaryTone, string> = {
  primary: "text-text-primary",
  green: "text-green-emphasis",
  amber: "text-amber-emphasis",
  red: "text-red-emphasis",
  blue: "text-blue-emphasis",
}

export function ResourceIndexPage({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      data-slot="resource-index-page"
      className={cn(
        "mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6",
        className
      )}
    >
      {children}
    </div>
  )
}

export function ResourceIndexHeader({
  title,
  description,
  actions,
  khmer = false,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  khmer?: boolean
  className?: string
}) {
  return (
    <header
      data-slot="resource-index-header"
      className={cn(
        "flex flex-wrap items-start justify-between gap-3",
        className
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1
          className={cn(
            "wrap-anywhere text-title-small-medium text-text-primary",
            khmer && "leading-relaxed"
          )}
        >
          {title}
        </h1>
        {description ? (
          <p className="max-w-prose text-body-small-regular text-text-secondary">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      ) : null}
    </header>
  )
}

export function ResourceIndexViewBar({
  tabs,
  actions,
  className,
}: {
  tabs: React.ReactNode
  actions?: React.ReactNode
  className?: string
}) {
  return (
    <div
      data-slot="resource-index-view-bar"
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="min-w-0 flex-1">{tabs}</div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  )
}

export type ResourceIndexKpiItemProps = {
  label: string
  value: React.ReactNode
  detail?: React.ReactNode
  tone?: SummaryTone
  sparkline?: ReadonlyArray<number>
  sparklineLabel?: string
  loading?: boolean
}

export function ResourceIndexKpiStrip({
  items,
  ariaLabel = "Key metrics",
  className,
}: {
  items: ReadonlyArray<ResourceIndexKpiItemProps>
  ariaLabel?: string
  className?: string
}) {
  if (items.length === 0) return null
  return (
    <section
      data-slot="resource-index-kpi-strip"
      aria-label={ariaLabel}
      className={cn(
        "flex flex-wrap items-start gap-x-8 gap-y-4 sm:gap-x-10",
        className
      )}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="flex min-w-0 flex-col gap-1"
        >
          <span className="text-body-mini-medium text-text-secondary">
            {item.label}
          </span>
          {item.loading ? (
            <SkeletonText variant="text-title-small-medium" width="72px" />
          ) : (
            <div className="flex items-end gap-3">
              <div className="flex min-w-0 items-baseline gap-2">
                <span
                  className={cn(
                    "text-title-small-medium tabular-nums",
                    KPI_TONE_CLASSES[item.tone ?? "primary"]
                  )}
                >
                  {item.value}
                </span>
                {item.detail ? (
                  <span className="text-body-mini-regular text-text-tertiary">
                    {item.detail}
                  </span>
                ) : null}
              </div>
              {item.sparkline && item.sparkline.length >= 2 ? (
                <SummarySparkline
                  values={item.sparkline}
                  label={item.sparklineLabel ?? `${item.label} trend`}
                  tone={item.tone ?? "primary"}
                />
              ) : null}
            </div>
          )}
        </div>
      ))}
    </section>
  )
}

export function ResourceIndexToolbar({
  search,
  filters,
  trailing,
  className,
}: {
  search: React.ReactNode
  filters?: React.ReactNode
  trailing?: React.ReactNode
  className?: string
}) {
  return (
    <div
      data-slot="resource-index-toolbar"
      className={cn(
        "flex flex-col gap-2 sm:flex-row sm:items-center",
        className
      )}
    >
      <div className="min-w-0 flex-1">{search}</div>
      {filters || trailing ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {filters}
          {trailing}
        </div>
      ) : null}
    </div>
  )
}

export function ResourceIndexTableFrame({
  ariaLabel,
  children,
  className,
}: {
  ariaLabel: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      data-slot="resource-index-table"
      tabIndex={0}
      role="region"
      aria-label={ariaLabel}
      className={cn(
        "overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
    >
      {children}
    </div>
  )
}

export function ResourceIndexEmptyFrame({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      data-slot="resource-index-empty"
      className={cn(
        "rounded-xl border border-border-gray bg-bg-primary px-6 py-10",
        className
      )}
    >
      {children}
    </div>
  )
}
