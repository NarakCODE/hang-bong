"use client"

import * as React from "react"
import Link from "next/link"
import { RiArrowRightSLine } from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { cx } from "@workspace/ui/utils/cx"

export type SummaryTone = "primary" | "green" | "amber" | "red" | "blue"

const VALUE_TONE_CLASSES: Record<SummaryTone, string> = {
  primary: "text-text-primary",
  green: "text-status-lime-text",
  amber: "text-status-yellow-text",
  red: "text-text-error-primary",
  blue: "text-accent-600",
}

const SPARKLINE_TONE_CLASSES: Record<SummaryTone, string> = {
  primary: "text-accent-600",
  blue: "text-accent-600",
  green: "text-status-lime-text",
  amber: "text-status-yellow-text",
  red: "text-text-error-primary",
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
      className={cx(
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
    <div
      className={cx(
        "flex flex-col gap-1.5 px-4 py-3.5 transition-opacity duration-150 ease-out motion-reduce:transition-none",
        dimmed && "opacity-60"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-body-2-medium text-text-secondary">
          {label}
        </span>
        {href ? (
          <RiArrowRightSLine
            aria-hidden="true"
            className="size-3.5 shrink-0 text-text-tertiary opacity-0 transition-opacity duration-150 ease-out group-hover:opacity-100 motion-reduce:transition-none"
          />
        ) : null}
      </div>

      {loading ? (
        <>
          <Skeleton shape="text" className="h-3.5" style={{ width: "55%" }} />
          <Skeleton shape="text" className="h-3.5" style={{ width: "65%" }} />
        </>
      ) : errorFallback ? (
        errorFallback
      ) : (
        <>
          <div className="flex min-w-0 items-end justify-between gap-3">
            <div className="flex min-w-0 items-baseline gap-2">
              <span
                className={cx(
                  "text-title-1-medium wrap-anywhere tabular-nums",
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
            <span className="text-body-2-regular wrap-anywhere text-text-tertiary tabular-nums">
              {hint}
            </span>
          ) : null}
        </>
      )}
    </div>
  )

  return (
    <div
      className={cx(
        "group rounded-3xl border border-border-button-default bg-background-full",
        href &&
          "transition-colors duration-150 ease-out hover:border-text-tertiary/50 hover:bg-background-secondary-default/30 motion-reduce:transition-none",
        className
      )}
    >
      {href ? (
        <Link
          href={href}
          className="block rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus-ring"
        >
          {inner}
        </Link>
      ) : (
        inner
      )}
    </div>
  )
}

export interface SegmentedBreakdownItem {
  key: string
  label: string
  value: number
  formattedValue: string
  sublabel?: string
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
        className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-background-secondary-default"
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
              className={cx(
                "h-full transition-opacity duration-150 ease-out outline-none first:rounded-l-full last:rounded-r-full focus-visible:ring-2 focus-visible:ring-border-focus-ring motion-reduce:transition-none",
                activeKey && activeKey !== seg.key && "opacity-35"
              )}
            />
          )
        })}
      </div>

      <ul className={cx("grid gap-x-4 gap-y-2.5", columnsClassName)}>
        {segments.map((seg) => {
          const pct = total > 0 ? (Math.max(0, seg.value) / total) * 100 : 0
          const isDimmed = activeKey !== null && activeKey !== seg.key
          return (
            <li
              key={seg.key}
              onMouseEnter={() => seg.value > 0 && setActiveKey(seg.key)}
              onMouseLeave={() => setActiveKey(null)}
              className={cx(
                "flex min-w-0 flex-col gap-0.5 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                isDimmed && "opacity-45"
              )}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: seg.colorVar }}
                  aria-hidden="true"
                />
                <span className="truncate text-body-2-regular text-text-secondary">
                  {seg.label}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 pl-3.5 tabular-nums">
                <span
                  className={cx(
                    "text-body-medium",
                    seg.toneClass ?? "text-text-primary"
                  )}
                >
                  {seg.formattedValue}
                </span>
                <span className="text-body-2-regular text-text-tertiary">
                  {pct.toFixed(0)}%
                </span>
              </div>
              {seg.sublabel ? (
                <span className="truncate pl-3.5 text-caption-1-regular text-text-tertiary tabular-nums">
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
    <div className={cx("grid grid-cols-3 gap-2", className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-background-secondary-default px-3 py-2"
        >
          <span className="truncate text-body-2-regular text-text-secondary">
            {item.label}
          </span>
          <span
            className={cx(
              "text-headline-medium wrap-anywhere tabular-nums",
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
