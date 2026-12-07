"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/ui/button"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { PRICING_TIERS } from "@/components/marketing/demo-data"
import "@/components/marketing/pricing.css"

export function Pricing({ onBookDemo }: { onBookDemo?: () => void }) {
  const [period, setPeriod] = React.useState<"monthly" | "annual">("annual")

  return (
    <section id="pricing" className="dh-pricing scroll-mt-20">
      <header className="dh-pricing-head">
        <div>
          <h2>Clear plans for every stage</h2>
          <p>Zero per-order commission on every tier.</p>
        </div>
        <Tabs.Root
          value={period}
          onValueChange={(next) => setPeriod(next as "monthly" | "annual")}
        >
          <Tabs.List
            aria-label="Billing period"
            className="border-b border-fill-quaternary"
          >
            <Tabs.Trigger value="monthly" className="h-10">
              Monthly
            </Tabs.Trigger>
            <Tabs.Trigger value="annual" className="h-10 gap-1.5">
              Yearly <span className="text-blue-emphasis">save 17%</span>
            </Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>
      </header>
      <div className="dh-pricing-plans">
        {PRICING_TIERS.map((tier) => {
          const price = period === "annual" ? tier.annualUsd : tier.monthlyUsd

          return (
            <article key={tier.id}>
              <div className="dh-pricing-body">
                <div className="dh-pricing-title">
                  <h3>{tier.name}</h3>
                  {tier.recommended ? (
                    <span className="dh-pricing-flag">Popular</span>
                  ) : null}
                  <p className="dh-pricing-price">
                    <b>${price}</b> a month
                    {period === "annual" && price > 0 ? (
                      <span className="text-body-mini-regular text-text-secondary">
                        {" "}
                        · billed annually
                      </span>
                    ) : null}
                  </p>
                </div>
                <p>{tier.summary}</p>
                {tier.ctaHref === "#demo-booking" ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="regular"
                    onClick={onBookDemo}
                    className="mt-auto w-full"
                  >
                    {tier.ctaLabel}
                  </Button>
                ) : (
                  <Button
                    mode={tier.recommended ? "primary" : "secondary"}
                    size="regular"
                    href={`/signup?next=/onboarding&plan=${tier.id}&billing=${period}`}
                    className="mt-auto w-full"
                  >
                    {tier.ctaLabel}
                  </Button>
                )}
              </div>
            </article>
          )
        })}
      </div>
      <p className="dh-pricing-foot">
        Running multiple branches?{" "}
        <button type="button" onClick={onBookDemo}>
          Book a walkthrough with an engineer
        </button>
        .
      </p>
    </section>
  )
}
