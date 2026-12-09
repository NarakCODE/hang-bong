"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Card, CardContent } from "@workspace/ui/components/ui/card"
import { SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type SummaryTone = "primary" | "green" | "amber" | "red" | "blue"

const VALUE_TONE_CLASSES: Record<SummaryTone, string> = {
  primary: "text-text-primary",
  green: "text-green-emphasis",
  amber: "text-amber-emphasis",
  red: "text-red-emphasis",
  blue: "text-blue-emphasis",
}

const SPARKLINE_TONE_CLASSES: Record<SummaryTone, string> = {
  primary: "text-blue-base",
  blue: "text-blue-base",
  green: "text-green-base",
  amber: "text-amber-base",
  red: "text-red-base",
}

/** Compact inline SVG trend line derived from real series values. */
export function SummarySparkline({
  values,
  label,
  tone = "primary",
  className,
}: {
  values: ReadonlyArray<number>
  label: string
  tone?: SummaryTone
  className?: string
}) {
  if (values.length < 2) return null

  const width = 64
  const height = 24
  const padY = 3
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min

  const points = values
    .map((val, idx) => {
      const x = (idx / (values.length - 1)) * width
      const normalized = span > 0 ? (val - min) / span : 0.5
      const y = height - padY - normalized * (height - padY * 2)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(" ")

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className={cn(
        "h-6 w-16 shrink-0 overflow-visible",
        SPARKLINE_TONE_CLASSES[tone],
        className
      )}
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  )
}

/** Polished KPI metric tile matching Accordee density and HangBong tokens. */
export function SummaryMetricCard({
  label,
  value,
  hint,
  badge,
  sparkline,
  sparklineLabel,
  sparklineTone = "primary",
  valueTone = "primary",
  href,
  loading = false,
  dimmed = false,
  errorFallback,
  className,
}: {
  label: React.ReactNode
  value: React.ReactNode
  hint?: React.ReactNode
  badge?: React.ReactNode
  sparkline?: ReadonlyArray<number>
  sparklineLabel?: string
  sparklineTone?: SummaryTone
  valueTone?: SummaryTone
  href?: string
  loading?: boolean
  dimmed?: boolean
  errorFallback?: React.ReactNode
  className?: string
}) {
  const inner = (
    <CardContent
      className={cn(
        "flex flex-col gap-1.5 px-4 py-3.5 transition-opacity duration-150 ease-out motion-reduce:transition-none",
        dimmed && "opacity-60"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-body-mini-medium text-text-secondary">
          {label}
        </span>
        {href ? (
          <HugeiconsIcon
            icon={ArrowRight01Icon}
            strokeWidth={2}
            aria-hidden="true"
            className="size-3.5 shrink-0 text-text-tertiary opacity-0 transition-opacity duration-150 ease-out group-hover:opacity-100 motion-reduce:transition-none"
          />
        ) : null}
      </div>

      {loading ? (
        <>
          <SkeletonText variant="text-title-small-medium" width="55%" />
          <SkeletonText variant="text-body-mini-regular" width="65%" />
        </>
      ) : errorFallback ? (
        errorFallback
      ) : (
        <>
          <div className="flex min-w-0 items-end justify-between gap-3">
            <div className="flex min-w-0 items-baseline gap-2">
              <span
                className={cn(
                  "wrap-anywhere text-title-small-medium tabular-nums",
                  VALUE_TONE_CLASSES[valueTone]
                )}
              >
                {value}
              </span>
              {badge}
            </div>
            {sparkline && sparkline.length >= 2 ? (
              <SummarySparkline
                values={sparkline}
                label={sparklineLabel ?? "Metric trend"}
                tone={sparklineTone}
              />
            ) : null}
          </div>
          {hint ? (
            <span className="wrap-anywhere text-body-mini-regular text-text-tertiary tabular-nums">
              {hint}
            </span>
          ) : null}
        </>
      )}
    </CardContent>
  )

  return (
    <Card
      padding="none"
      className={cn(
        "group border border-border-gray bg-bg-primary shadow-none",
        href &&
          "transition-colors duration-150 ease-out hover:border-text-tertiary/50 hover:bg-bg-secondary/30 motion-reduce:transition-none",
        className
      )}
    >
      {href ? (
        <Link
          href={href}
          className="block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-base"
        >
          {inner}
        </Link>
      ) : (
        inner
      )}
    </Card>
  )
}

export interface SegmentedBreakdownItem {
  key: string
  label: string
  value: number
  formattedValue: string
  sublabel?: string
  dotClass: string
  colorVar: string
  toneClass?: string
}

/** Interactive segmented horizontal proportion bar with borderless legend. */
export function SegmentedBreakdownBar({
  segments,
  ariaLabel,
  columnsClassName = "grid-cols-2 sm:grid-cols-4",
  emptyState,
}: {
  segments: ReadonlyArray<SegmentedBreakdownItem>
  ariaLabel: string
  columnsClassName?: string
  emptyState?: React.ReactNode
}) {
  const [activeKey, setActiveKey] = React.useState<string | null>(null)
  const total = React.useMemo(
    () => segments.reduce((sum, item) => sum + Math.max(0, item.value), 0),
    [segments]
  )
  const visibleSegments = React.useMemo(
    () => segments.filter((item) => item.value > 0),
    [segments]
  )

  if (total <= 0 && emptyState) {
    return <>{emptyState}</>
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div
        role="img"
        aria-label={ariaLabel}
        className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-bg-secondary"
        onMouseLeave={() => setActiveKey(null)}
      >
        {visibleSegments.map((seg) => {
          const pct = total > 0 ? (seg.value / total) * 100 : 0
          return (
            <span
              key={seg.key}
              tabIndex={0}
              aria-label={`${seg.label}: ${seg.formattedValue} (${pct.toFixed(0)}%)`}
              onMouseEnter={() => setActiveKey(seg.key)}
              onFocus={() => setActiveKey(seg.key)}
              onBlur={() => setActiveKey(null)}
              style={{
                width: `${Math.max(2, pct)}%`,
                background: seg.colorVar,
              }}
              className={cn(
                "h-full transition-opacity duration-150 ease-out outline-none first:rounded-l-full last:rounded-r-full focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                activeKey && activeKey !== seg.key && "opacity-35"
              )}
            />
          )
        })}
      </div>

      <ul className={cn("grid gap-x-4 gap-y-2.5", columnsClassName)}>
        {segments.map((seg) => {
          const pct = total > 0 ? (Math.max(0, seg.value) / total) * 100 : 0
          const isDimmed = activeKey !== null && activeKey !== seg.key
          return (
            <li
              key={seg.key}
              onMouseEnter={() => seg.value > 0 && setActiveKey(seg.key)}
              onMouseLeave={() => setActiveKey(null)}
              className={cn(
                "flex min-w-0 flex-col gap-0.5 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                isDimmed && "opacity-45"
              )}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={cn("size-2 shrink-0 rounded-full", seg.dotClass)}
                  aria-hidden="true"
                />
                <span className="truncate text-body-mini-regular text-text-secondary">
                  {seg.label}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 pl-3.5 tabular-nums">
                <span
                  className={cn(
                    "text-body-small-medium",
                    seg.toneClass ?? "text-text-primary"
                  )}
                >
                  {seg.formattedValue}
                </span>
                <span className="text-body-mini-regular text-text-tertiary">
                  {pct.toFixed(0)}%
                </span>
              </div>
              {seg.sublabel ? (
                <span className="truncate pl-3.5 text-body-micro-regular text-text-tertiary tabular-nums">
                  {seg.sublabel}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Borderless surface-tinted summary strip for secondary KPIs inside a Card. */
export function SummaryMiniStatStrip({
  items,
  className,
}: {
  items: ReadonlyArray<{
    label: string
    value: React.ReactNode
    toneClass?: string
  }>
  className?: string
}) {
  return (
    <div className={cn("grid grid-cols-3 gap-2", className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-bg-secondary px-3 py-2"
        >
          <span className="truncate text-body-mini-regular text-text-secondary">
            {item.label}
          </span>
          <span
            className={cn(
              "wrap-anywhere text-body-regular-medium tabular-nums",
              item.toneClass ?? "text-text-primary"
            )}
          >
            {item.value}
          </span>
        </div>
      ))}
    </div>
  )
}
