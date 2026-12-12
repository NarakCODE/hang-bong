"use client"

import * as React from "react"
import Link from "next/link"
import { Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { PRICING_TIERS } from "@/components/marketing/demo-data"
import { cn } from "@/lib/utils"

export function Pricing() {
  const [period, setPeriod] = React.useState<"monthly" | "yearly">("yearly")

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="scroll-mt-20 bg-bg-base text-text-primary"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-8 sm:py-24">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2
              id="pricing-heading"
              className="text-title-small-medium tracking-tight text-text-primary sm:text-3xl"
            >
              Clear plans for every stage
            </h2>
            <p className="mt-2 text-body-regular text-text-secondary">
              Zero per-order commission on every tier.
            </p>
          </div>

          {/* Concentric frame: outer rounded-xl (14px) = p-1.5 (6px) + trigger rounded-md (8px) */}
          <div className="rounded-xl border border-border-gray bg-bg-secondary p-1.5">
            <SegmentedTabs.Root
              value={period}
              onValueChange={(next) => setPeriod(next as "monthly" | "yearly")}
            >
              <SegmentedTabs.List aria-label="Billing period">
                <SegmentedTabs.Trigger value="monthly">
                  Monthly
                </SegmentedTabs.Trigger>
                <SegmentedTabs.Trigger value="yearly" className="gap-1.5">
                  <span>Yearly</span>
                  <span className="text-blue-emphasis tabular-nums">
                    Save 20%
                  </span>
                </SegmentedTabs.Trigger>
              </SegmentedTabs.List>
            </SegmentedTabs.Root>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRICING_TIERS.map((tier) => {
            const monthlyDisplay =
              period === "yearly" ? tier.yearlyUsd : tier.monthlyUsd

            return (
              <article
                key={tier.id}
                className={cn(
                  "flex flex-col justify-between gap-6 rounded-xl border bg-bg-primary p-6",
                  tier.recommended
                    ? "border-blue-border"
                    : "border-border-gray"
                )}
              >
                <div className="flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-body-regular-medium text-text-primary">
                      {tier.name}
                    </h3>
                    {tier.recommended ? (
                      <Badge title="Popular" type="blue" size="small" />
                    ) : null}
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <span className="text-title-small-medium text-text-primary tabular-nums">
                      ${monthlyDisplay}
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      / month
                    </span>
                    {period === "yearly" && tier.yearlyTotalUsd > 0 ? (
                      <span className="ml-auto text-body-micro-regular text-text-tertiary tabular-nums">
                        ${tier.yearlyTotalUsd}/yr
                      </span>
                    ) : null}
                  </div>

                  <p className="text-body-small-regular text-text-secondary">
                    {tier.summary}
                  </p>

                  <ul className="space-y-2.5 border-t border-border-gray pt-4 text-body-small-regular text-text-secondary">
                    {tier.features.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <HugeiconsIcon
                          icon={Tick02Icon}
                          strokeWidth={1.5}
                          className="mt-0.5 size-4 shrink-0 text-blue-emphasis"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button
                  mode="secondary"
                  size="regular"
                  href={`/signup?next=/onboarding&plan=${tier.id}&billing=${period}`}
                  className="w-full"
                >
                  {tier.ctaLabel}
                </Button>
              </article>
            )
          })}
        </div>

        <p className="mt-8 text-body-small-regular text-text-secondary">
          Operating 15+ branches or need custom onboarding?{" "}
          <Link
            href="/signup?next=/onboarding&plan=pro"
            className="font-medium text-text-primary underline underline-offset-4 transition-colors duration-150 ease-out hover:text-blue-emphasis"
          >
            Start multi-branch setup
          </Link>
          .
        </p>
      </div>
    </section>
  )
}
