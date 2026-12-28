"use client"

import * as React from "react"
import { RiAddLine } from "@remixicon/react"

import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { cx } from "@workspace/ui/utils/cx"
import type { LandingCopy } from "@/components/marketing/landing-copy"
import {
  LandingHeading,
  motionVars,
} from "@/components/marketing/landing-parts"
import { ButtonNextLink } from "@/components/ui/links"

type Period = "monthly" | "yearly"

export function Pricing({
  copy,
  isKm,
}: {
  copy: LandingCopy["pricing"]
  isKm: boolean
}) {
  const [periodState, setPeriodState] = React.useState<{
    period: Period
    direction: 1 | -1
    seq: number
  }>({ period: "yearly", direction: 1, seq: 0 })
  const [openTier, setOpenTier] = React.useState<string | null>("growth")
  const period = periodState.period

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="border-y border-white/15"
    >
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <LandingHeading id="pricing-heading" isKm={isKm}>
            {copy.heading}
          </LandingHeading>
          <SegmentedControl
            aria-label={copy.periodLabel}
            selectedKeys={[period]}
            onSelectionChange={(keys) => {
              const [next] = keys
              if (next != null && next !== period) {
                const nextPeriod = next as Period
                setPeriodState((current) => ({
                  period: nextPeriod,
                  direction: nextPeriod === "yearly" ? 1 : -1,
                  seq: current.seq + 1,
                }))
              }
            }}
          >
            <SegmentedControlItem id="monthly">
              {copy.monthly}
            </SegmentedControlItem>
            <SegmentedControlItem id="yearly">
              {copy.yearly}
            </SegmentedControlItem>
          </SegmentedControl>
        </div>

        <div className="mt-10">
          {copy.tiers.map((tier) => {
            const open = tier.id === openTier
            const tierTiming = open
              ? "duration-[240ms] ease-[var(--ease-out)]"
              : "duration-[180ms] ease-[var(--ease-out)]"
            return (
              <div key={tier.id} className="border-t border-white/15">
                <h3>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`plan-${tier.id}`}
                    onClick={() => setOpenTier(open ? null : tier.id)}
                    className="flex w-full items-center gap-4 rounded-sm py-6 text-start text-title-1-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring sm:text-display-4-medium"
                  >
                    <span className={cx("flex-1", isKm && "leading-relaxed")}>
                      {tier.name}
                    </span>
                    <span
                      key={
                        periodState.seq > 0
                          ? `${tier.id}-${period}-${periodState.seq}`
                          : tier.id
                      }
                      style={
                        periodState.seq > 0
                          ? motionVars({
                              "--enter-y": `${periodState.direction * 4}px`,
                              "--enter-dur": "180ms",
                            })
                          : undefined
                      }
                      className={cx(
                        "tabular-nums",
                        periodState.seq > 0 && "landing-enter"
                      )}
                    >
                      ${period === "yearly" ? tier.yearlyUsd : tier.monthlyUsd}
                    </span>
                    <span className="w-16 text-body-regular text-white/65 sm:w-20">
                      {copy.perMonth}
                    </span>
                    <RiAddLine
                      aria-hidden="true"
                      className={cx(
                        "size-6 shrink-0 text-white/65 transition-transform motion-reduce:transition-none",
                        tierTiming,
                        open && "rotate-45"
                      )}
                    />
                  </button>
                </h3>
                <div
                  id={`plan-${tier.id}`}
                  inert={!open}
                  className={cx(
                    "grid transition-[grid-template-rows,opacity] motion-reduce:transition-none",
                    tierTiming,
                    open
                      ? "grid-rows-[1fr] opacity-100"
                      : "grid-rows-[0fr] opacity-0"
                  )}
                >
                  <div className="overflow-hidden">
                    <div className="flex flex-wrap items-end justify-between gap-6 px-1 pb-8">
                      <ul
                        className={cx(
                          "grid gap-x-12 gap-y-2 text-headline-regular text-white/75 sm:grid-cols-2",
                          isKm && "leading-relaxed"
                        )}
                      >
                        {tier.features.map((feature) => (
                          <li key={feature}>{feature}</li>
                        ))}
                      </ul>
                      <ButtonNextLink
                        href={`/signup?next=/onboarding&plan=${tier.id}&billing=${period}`}
                      >
                        {tier.ctaLabel}
                      </ButtonNextLink>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
