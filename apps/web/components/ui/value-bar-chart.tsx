"use client"

import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import { cx } from "@workspace/ui/utils/cx"

export interface ValueBarChartPoint {
  label: string
  value: number
}

const TICK = { fontSize: 12, fill: "var(--color-text-tertiary)" }

/** One series of bars, drawn like BoardUI's chart cards. */
export function ValueBarChart({
  "aria-label": ariaLabel,
  data,
  seriesLabel,
  formatValue,
  formatTick,
  className,
}: {
  "aria-label": string
  data: readonly ValueBarChartPoint[]
  seriesLabel: string
  formatValue: (value: number) => string
  /** Shows the scale at the side when given. */
  formatTick?: (value: number) => string
  className?: string
}) {
  return (
    <div role="img" aria-label={ariaLabel} className={cx("w-full", className)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[...data]}
          margin={{ top: 4, right: 6, bottom: 0, left: formatTick ? 0 : 6 }}
          barCategoryGap="28%"
        >
          <YAxis
            hide={!formatTick}
            width={52}
            tickCount={4}
            tickFormatter={formatTick}
            tickLine={false}
            axisLine={false}
            tick={TICK}
          />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tickMargin={12}
            interval="preserveStartEnd"
            tick={TICK}
          />
          <Tooltip
            cursor={{ fill: "var(--color-chart-track)", opacity: 0.5 }}
            content={({ active, payload, label }) => {
              const value = payload?.[0]?.value
              if (!active || typeof value !== "number") return null
              return (
                <div className="flex flex-col gap-0.5 rounded-2lg border border-border-button-default bg-background-primary-default px-3 py-2 shadow-dropdown">
                  <span className="text-caption-1-regular text-text-tertiary">
                    {label}
                  </span>
                  <span className="flex items-center justify-between gap-4 text-body-2-regular text-text-secondary">
                    {seriesLabel}
                    <span className="text-body-2-medium text-text-primary tabular-nums">
                      {formatValue(value)}
                    </span>
                  </span>
                </div>
              )
            }}
          />
          <Bar
            dataKey="value"
            fill="var(--color-chart-9-active)"
            radius={[4, 4, 0, 0]}
            maxBarSize={48}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
