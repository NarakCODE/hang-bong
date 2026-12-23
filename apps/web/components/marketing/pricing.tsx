"use client"

import * as React from "react"
import { RiCheckLine } from "@remixicon/react"

import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { SectionHeading } from "@/components/marketing/marketing-parts"
import type { Locale } from "@/lib/hangbong-types"
import { ButtonNextLink, TextNextLink } from "@/components/ui/links"

export function Pricing({ locale = "en" }: { locale?: Locale }) {
  const [period, setPeriod] = React.useState<"monthly" | "yearly">("yearly")
  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].pricing

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="scroll-mt-24 py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="pricing-heading"
          line1={copy.headingLine1}
          line2={copy.headingLine2}
          subtitle={copy.subtitle}
          isKm={isKm}
        />
        <div className="mt-8 flex justify-center">
          <SegmentedControl
            aria-label={copy.headingLine1}
            selectedKeys={[period]}
            onSelectionChange={(keys) => {
              const [next] = keys
              if (next != null) setPeriod(next as "monthly" | "yearly")
            }}
          >
            <SegmentedControlItem id="monthly">
              {copy.monthly}
            </SegmentedControlItem>
            <SegmentedControlItem id="yearly" className="gap-1.5">
              <span>{copy.yearly}</span>
              <span className="text-accent-600 tabular-nums">
                {copy.saveLabel}
              </span>
            </SegmentedControlItem>
          </SegmentedControl>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {copy.tiers.map((tier) => {
            const monthlyDisplay =
              period === "yearly" ? tier.yearlyUsd : tier.monthlyUsd

            return (
              <article
                key={tier.id}
                className={cx(
                  "flex flex-col justify-between gap-6 rounded-3xl border bg-background-full p-6",
                  tier.recommended
                    ? "border-accent-600"
                    : "border-border-button-default"
                )}
              >
                <div className="flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className={cx(
                        "text-headline-medium text-text-primary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      {tier.name}
                    </h3>
                    {tier.recommended ? (
                      <Chip variant="caption" color="blue">
                        {copy.popularBadge}
                      </Chip>
                    ) : null}
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <span className="text-title-1-medium text-text-primary tabular-nums">
                      ${monthlyDisplay}
                    </span>
                    <span className="text-body-2-regular text-text-secondary">
                      {copy.perMonth}
                    </span>
                    {period === "yearly" && tier.yearlyTotalUsd > 0 ? (
                      <span className="ms-auto text-caption-1-regular text-text-tertiary tabular-nums">
                        ${tier.yearlyTotalUsd}
                        {copy.perYearSuffix}
                      </span>
                    ) : null}
                  </div>

                  <p className="text-body-regular text-text-secondary">
                    {tier.summary}
                  </p>

                  <ul className="space-y-2.5 border-t border-separator-border pt-4 text-body-regular text-text-secondary">
                    {tier.features.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <RiCheckLine
                          className="mt-0.5 size-4 shrink-0 text-accent-600"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <ButtonNextLink
                  variant="secondary"
                  href={`/signup?next=/onboarding&plan=${tier.id}&billing=${period}`}
                  className="w-full"
                >
                  {tier.ctaLabel}
                </ButtonNextLink>
              </article>
            )
          })}
        </div>

        <p className="mt-8 text-center text-body-regular text-text-secondary">
          {copy.enterprisePrompt}{" "}
          <TextNextLink href="/signup?next=/onboarding&plan=pro">
            {copy.enterpriseCta}
          </TextNextLink>
        </p>
      </div>
    </section>
  )
}
