"use client"

import * as React from "react"
import type {
  SubscriptionBillingCycle,
  SubscriptionPlanCode,
  SubscriptionPlanDto,
} from "@hangbong/contracts"
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import {
  FALLBACK_ONBOARDING_PLANS,
  type OnboardingCopy,
} from "@/components/onboarding/onboarding-copy"
import { computeYearlySavingsPercent } from "@/lib/billing-plan-matrix"
import { cn } from "@/lib/utils"

function formatUsdWhole(minor: number): string {
  if (minor <= 0) return "$0"
  const dollars = minor / 100
  return Number.isInteger(dollars)
    ? `$${dollars.toLocaleString("en-US")}`
    : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export interface OnboardingStepPlansProps {
  plans?: readonly SubscriptionPlanDto[]
  copy: OnboardingCopy
  isKm: boolean
  busy: boolean
  onSelectPlan: (
    planCode: SubscriptionPlanCode,
    cycle: SubscriptionBillingCycle
  ) => void
  onSkip: () => void
  onExploreAll: () => void
}

export function OnboardingStepPlans({
  plans,
  copy,
  isKm,
  busy,
  onSelectPlan,
  onSkip,
  onExploreAll,
}: OnboardingStepPlansProps) {
  const [cycle, setCycle] = React.useState<SubscriptionBillingCycle>("monthly")
  const [windowOffset, setWindowOffset] = React.useState(0)

  const resolvedPlans = React.useMemo(() => {
    const source = plans && plans.length >= 3 ? plans : FALLBACK_ONBOARDING_PLANS
    return [...source].sort((a, b) => a.sortOrder - b.sortOrder)
  }, [plans])

  const maxOffset = Math.max(0, resolvedPlans.length - 3)
  const safeOffset = Math.min(windowOffset, maxOffset)
  const visiblePlans = resolvedPlans.slice(safeOffset, safeOffset + 3)
  const savingsPct = computeYearlySavingsPercent(resolvedPlans) || 20
  const hasMoreRight = safeOffset < maxOffset

  return (
    <div className="flex flex-col gap-8">
      {/* Split Header: Heading + short subtitle left; Monthly/Yearly toggle + inline badge right */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1
            className={cn(
              "text-title-small-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {copy.plans.heading}
          </h1>
          <p
            className={cn(
              "text-body-small-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {copy.plans.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs.Root
            value={cycle}
            onValueChange={(value) =>
              setCycle(value as SubscriptionBillingCycle)
            }
          >
            <SegmentedTabs.List className="rounded-lg border border-border-gray bg-bg-secondary p-1">
              <SegmentedTabs.Trigger value="monthly">
                {copy.plans.monthly}
              </SegmentedTabs.Trigger>
              <SegmentedTabs.Trigger value="yearly">
                {copy.plans.yearly}
              </SegmentedTabs.Trigger>
            </SegmentedTabs.List>
          </SegmentedTabs.Root>

          <Tag className="border border-green-border bg-green-muted-fill text-green-emphasis tabular-nums">
            {copy.plans.savePercent(savingsPct)}
          </Tag>
        </div>
      </div>

      {/* Three equal-width pricing cards sharing bottom edge + floating next-arrow outside right edge */}
      <div className="relative">
        <div className="grid grid-cols-1 items-end gap-5 md:grid-cols-3">
          {visiblePlans.map((plan, idx) => {
            const isMiddle = idx === 1
            const displayPriceMinor =
              cycle === "yearly" && plan.yearlyPriceUsdMinor > 0
                ? Math.round(plan.yearlyPriceUsdMinor / 12)
                : plan.monthlyPriceUsdMinor
            const priceText = formatUsdWhole(displayPriceMinor)

            return (
              <div
                key={plan.code}
                className={cn(
                  "flex flex-col overflow-hidden rounded-xl border bg-bg-primary",
                  isMiddle
                    ? "border-fill-secondary md:min-h-100"
                    : "border-border-gray md:min-h-92"
                )}
              >
                {isMiddle ? (
                  <div className="border-b border-border-gray bg-bg-secondary px-5 py-2 text-center text-body-mini-medium text-text-primary">
                    {copy.plans.mostPopular}
                  </div>
                ) : null}

                <div className="flex flex-1 flex-col gap-5 p-6">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-body-regular-medium text-text-primary">
                        {plan.name}
                      </h2>
                      {plan.code === "free" ? (
                        <Tag className="border border-border-gray bg-bg-secondary text-text-secondary">
                          {copy.plans.currentTag}
                        </Tag>
                      ) : null}
                    </div>

                    <div className="flex items-baseline gap-1">
                      <span className="text-title-small-medium text-text-primary tabular-nums">
                        {priceText}
                      </span>
                      {displayPriceMinor > 0 ? (
                        <span className="text-body-mini-regular text-text-secondary">
                          {copy.plans.perMonth}
                        </span>
                      ) : null}
                    </div>

                    <p className="line-clamp-2 min-h-9 text-body-small-regular text-text-secondary">
                      {plan.tagline}
                    </p>
                  </div>

                  <ul className="flex flex-col gap-2 text-body-small-regular text-text-secondary">
                    {plan.features.slice(0, 4).map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <CheckIcon
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-text-primary"
                        />
                        <span className="min-w-0 flex-1">{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto pt-2">
                    <Button
                      type="button"
                      mode={isMiddle ? "primary" : "secondary"}
                      className="w-full"
                      disabled={busy}
                      onClick={() => onSelectPlan(plan.code, cycle)}
                    >
                      {copy.plans.selectPlan}
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {maxOffset > 0 ? (
          <Button
            type="button"
            mode="secondary"
            size="icon"
            aria-label={
              hasMoreRight
                ? copy.plans.nextPlansLabel
                : copy.plans.prevPlansLabel
            }
            onClick={() =>
              setWindowOffset((prev) => (prev < maxOffset ? prev + 1 : 0))
            }
            className="mt-4 md:absolute md:top-1/2 md:-right-12 md:mt-0 md:-translate-y-1/2"
          >
            {hasMoreRight ? (
              <ChevronRightIcon aria-hidden="true" className="size-4" />
            ) : (
              <ChevronLeftIcon aria-hidden="true" className="size-4" />
            )}
          </Button>
        ) : null}
      </div>

      {/* Full-width two-line centered banner below cards */}
      <div className="rounded-xl border border-border-gray bg-bg-secondary/60 px-6 py-4 text-center">
        <p
          className={cn(
            "text-body-small-medium text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {copy.plans.bannerLine1}
        </p>
        <p
          className={cn(
            "mt-0.5 text-body-small-regular text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {copy.plans.bannerLine2}
        </p>
      </div>

      {/* Centered actions: Skip + Explore all plans (no back arrow) */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          type="button"
          mode="ghost"
          disabled={busy}
          onClick={onSkip}
        >
          {copy.common.skip}
        </Button>
        <Button
          type="button"
          mode="secondary"
          disabled={busy}
          onClick={onExploreAll}
        >
          {copy.plans.exploreAll}
        </Button>
      </div>
    </div>
  )
}
