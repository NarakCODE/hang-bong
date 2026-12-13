"use client"

import * as React from "react"
import Link from "next/link"
import { Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export function Pricing({ locale = "en" }: { locale?: Locale }) {
  const [period, setPeriod] = React.useState<"monthly" | "yearly">("yearly")
  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].pricing

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="scroll-mt-24 bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <h2
            id="pricing-heading"
            className={cn(
              "text-3xl font-medium tracking-tight text-balance sm:text-5xl",
              isKm && "leading-relaxed"
            )}
          >
            <span className="block text-text-primary">
              {copy.headingLine1}
            </span>
            <span className="block text-text-secondary">
              {copy.headingLine2}
            </span>
          </h2>
          <p className="mt-4 text-body-regular text-text-secondary sm:text-title-mini-regular">
            {copy.subtitle}
          </p>

          {/* Concentric frame: outer rounded-xl + p-1.5 + trigger rounded-md */}
          <div className="mt-8 rounded-xl border border-border-gray bg-bg-secondary p-1.5">
            <SegmentedTabs.Root
              value={period}
              onValueChange={(next) => setPeriod(next as "monthly" | "yearly")}
            >
              <SegmentedTabs.List aria-label={copy.headingLine1}>
                <SegmentedTabs.Trigger value="monthly">
                  {copy.monthly}
                </SegmentedTabs.Trigger>
                <SegmentedTabs.Trigger value="yearly" className="gap-1.5">
                  <span>{copy.yearly}</span>
                  <span className="text-blue-emphasis tabular-nums">
                    {copy.saveLabel}
                  </span>
                </SegmentedTabs.Trigger>
              </SegmentedTabs.List>
            </SegmentedTabs.Root>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {copy.tiers.map((tier) => {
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
                    <h3
                      className={cn(
                        "text-body-regular-medium text-text-primary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      {tier.name}
                    </h3>
                    {tier.recommended ? (
                      <Badge
                        title={copy.popularBadge}
                        type="blue"
                        size="small"
                      />
                    ) : null}
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <span className="text-title-small-medium text-text-primary tabular-nums">
                      ${monthlyDisplay}
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      {copy.perMonth}
                    </span>
                    {period === "yearly" && tier.yearlyTotalUsd > 0 ? (
                      <span className="ms-auto text-body-micro-regular text-text-tertiary tabular-nums">
                        ${tier.yearlyTotalUsd}
                        {copy.perYearSuffix}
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

        <p className="mt-8 text-center text-body-small-regular text-text-secondary">
          {copy.enterprisePrompt}{" "}
          <Link
            href="/signup?next=/onboarding&plan=pro"
            className="font-medium text-text-primary underline underline-offset-4 transition-colors duration-150 ease-out hover:text-blue-emphasis"
          >
            {copy.enterpriseCta}
          </Link>
        </p>
      </div>
    </section>
  )
}
