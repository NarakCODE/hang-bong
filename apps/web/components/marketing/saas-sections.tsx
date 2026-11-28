"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { ArrowUpRight, Check } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  SegmentedToggleGroup,
  SegmentedToggleGroupItem,
} from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import {
  PLATFORM_TABS,
  PRICING_TIERS,
  STEERING_STAGES,
  TELEMETRY_REGIONS,
  formatDemoMoney,
  type PlatformTabId,
  type SteeringStageId,
  type TelemetryRegionId,
} from "@/components/marketing/demo-data"
import type { Currency } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

function buildChartPath(series: readonly number[]): {
  linePath: string
  lastX: number
  lastY: number
} {
  const width = 400
  const height = 112
  const padX = 12
  const padY = 14
  const usableW = width - padX * 2
  const usableH = height - padY * 2

  const points = series.map((val, idx) => {
    const x = padX + (idx / (series.length - 1)) * usableW
    const y = padY + (1 - val / 100) * usableH
    return { x, y }
  })

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ")

  const last = points[points.length - 1] ?? { x: padX, y: padY }
  return { linePath, lastX: last.x, lastY: last.y }
}

export function SaasSections({
  onBookDemo,
}: {
  onBookDemo: () => void
}) {
  const [standbyActive, setStandbyActive] = React.useState(false)
  const [activeStage, setActiveStage] =
    React.useState<SteeringStageId>("khqr")
  const [activePlatformTab, setActivePlatformTab] =
    React.useState<PlatformTabId>("khqr")
  const [activeRegion, setActiveRegion] =
    React.useState<TelemetryRegionId>("all")
  const [billingCycle, setBillingCycle] = React.useState<"monthly" | "annual">(
    "annual"
  )
  const [pricingCurrency, setPricingCurrency] =
    React.useState<Currency>("USD")

  const platformSpec =
    PLATFORM_TABS.find((tab) => tab.id === activePlatformTab) ??
    PLATFORM_TABS[0]!
  const regionData = TELEMETRY_REGIONS[activeRegion]
  const chart = React.useMemo(
    () => buildChartPath(regionData.series),
    [regionData.series]
  )
  const steeringSpec = STEERING_STAGES[activeStage]

  return (
    <>
      {/* Band 2: Architecture 1:2 Failover & Instant Steering Photo Cards */}
      <section
        id="architecture"
        className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <h2 className="editorial-serif max-w-xl text-3xl leading-tight font-normal tracking-tight text-text-primary sm:text-4xl">
            Zero-friction checkout across every branch.
          </h2>
          <p className="max-w-md text-base text-text-secondary md:text-right">
            Route Telegram orders straight into Bakong settlement and bar prep
            automatically.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 1/3 Card: Automatic KHQR Fallback */}
          <article className="group relative flex h-96 flex-col justify-between overflow-hidden rounded-2xl bg-text-black p-6 sm:h-112 lg:col-span-4">
            <Image
              src="/editorial/arch-failover-khqr.jpg"
              alt="Minimalist matte-black tabletop payment stand on a dark specialty coffee bar counter at dusk"
              fill
              sizes="(max-width: 1024px) 100vw, 33vw"
              data-parallax="true"
              data-parallax-depth="22"
              className="editorial-parallax object-cover transition-transform duration-200 ease-out"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-text-black/35"
            />
            <div
              aria-hidden="true"
              className="editorial-hero-noise pointer-events-none absolute inset-0"
            />

            <div className="relative z-10 flex items-start justify-between gap-3">
              {standbyActive ? (
                <span className="rounded-full bg-bg-tooltip px-3 py-1 text-body-small-medium text-text-white backdrop-blur-md">
                  Static EMVCo active · 0% drop
                </span>
              ) : (
                <span aria-hidden="true" />
              )}

              <button
                type="button"
                onClick={() => setStandbyActive((prev) => !prev)}
                aria-pressed={standbyActive}
                aria-label="Toggle automatic KHQR fallback preview"
                className="rounded-full p-1.5 text-text-white outline-none transition-transform duration-150 ease-out hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <svg
                  viewBox="0 0 56 32"
                  className="h-7 w-12"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    cx="20"
                    cy="16"
                    r="13"
                    stroke="currentColor"
                    strokeWidth={standbyActive ? "1.2" : "2.2"}
                    opacity={standbyActive ? "0.55" : "1"}
                  />
                  <circle
                    cx="36"
                    cy="16"
                    r="13"
                    stroke="currentColor"
                    strokeWidth={standbyActive ? "2.2" : "1.2"}
                    opacity={standbyActive ? "1" : "0.65"}
                  />
                </svg>
              </button>
            </div>

            <div className="relative z-10 flex flex-col gap-1.5 text-center">
              <h3 className="text-base font-medium text-text-white">
                Automatic KHQR fallback
              </h3>
              <p className="text-body-small-regular text-text-white">
                {standbyActive
                  ? "Standby static QR keeps every branch collecting when bank APIs lag."
                  : "Keep stores accepting payments without interruption."}
              </p>
            </div>
          </article>

          {/* 2/3 Card: Instant Order Steering with Gliding Signal Dots */}
          <article className="group relative flex h-96 flex-col justify-between overflow-hidden rounded-2xl bg-text-black p-6 sm:h-112 sm:p-8 lg:col-span-8">
            <Image
              src="/editorial/arch-steering-commerce.jpg"
              alt="Minimalist dusk retail counter with tablet POS terminal, receipt printer, and packed takeaway orders ready for dispatch"
              fill
              sizes="(max-width: 1024px) 100vw, 66vw"
              data-parallax="true"
              data-parallax-depth="26"
              className="editorial-parallax object-cover transition-transform duration-200 ease-out"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-text-black/35"
            />
            <div
              aria-hidden="true"
              className="editorial-hero-noise pointer-events-none absolute inset-0"
            />

            {/* Floating Interactive 3-Node Steering Pipeline */}
            <div className="relative z-10 mt-6 flex flex-col items-center justify-center sm:mt-10">
              <div className="flex w-full max-w-xl items-center justify-between gap-2 sm:gap-3">
                {(["telegram", "khqr", "kitchen"] as const).map(
                  (stageId, idx) => {
                    const selected = activeStage === stageId
                    const stage = STEERING_STAGES[stageId]
                    return (
                      <React.Fragment key={stageId}>
                        <div className="relative flex flex-col items-center">
                          <button
                            type="button"
                            onClick={() => setActiveStage(stageId)}
                            aria-pressed={selected}
                            className={cn(
                              "flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-body-small-medium backdrop-blur-md outline-none transition-[background-color,color,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none sm:px-5",
                              selected
                                ? "bg-text-black text-text-white"
                                : "bg-bg-tooltip text-text-white hover:bg-text-black"
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-2 rounded-full",
                                selected ? "bg-red-base" : "bg-text-tertiary"
                              )}
                            />
                            <span className="whitespace-nowrap">
                              {stage.label}
                            </span>
                          </button>

                          {selected ? (
                            <span className="mt-2 rounded-full bg-text-white px-3 py-1 text-body-small-medium text-text-black">
                              Auto-routed
                            </span>
                          ) : null}
                        </div>

                        {idx < 2 ? (
                          <div
                            aria-hidden="true"
                            className="relative flex flex-1 flex-col items-center gap-1.5"
                          >
                            <span className="rounded-md bg-bg-tooltip px-2 py-0.5 text-body-small-regular text-text-white tabular-nums">
                              {idx === 0
                                ? steeringSpec.hopBefore
                                : steeringSpec.hopAfter}
                            </span>
                            <div className="relative h-0.5 w-full overflow-hidden rounded-full bg-bg-tooltip">
                              <span
                                className={cn(
                                  "absolute top-1/2 left-0 size-2 -translate-y-1/2 rounded-full bg-red-base",
                                  idx === 0
                                    ? "editorial-signal-dot"
                                    : "editorial-signal-dot-delayed"
                                )}
                              />
                            </div>
                          </div>
                        ) : null}
                      </React.Fragment>
                    )
                  }
                )}
              </div>
            </div>

            <div className="relative z-10 flex flex-col gap-1.5 text-center">
              <h3 className="text-base font-medium text-text-white">
                Instant order steering
              </h3>
              <p className="mx-auto max-w-md text-body-small-regular text-text-white">
                {steeringSpec.caption}
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* Band 3: 90-Degree Aerial Infrared River Split */}
      <section
        id="settlement"
        className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-16 sm:px-8 sm:py-24"
      >
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="flex flex-col gap-6 lg:col-span-6">
            <div
              role="tablist"
              aria-label="Platform capabilities"
              className="flex flex-wrap items-center gap-6 border-b border-border-gray"
            >
              {PLATFORM_TABS.map((tab) => {
                const selected = tab.id === activePlatformTab
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActivePlatformTab(tab.id)}
                    className={cn(
                      "-mb-px border-b-2 pb-3 text-body-small-medium outline-none transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                      selected
                        ? "border-red-base text-text-primary"
                        : "border-transparent text-text-secondary hover:text-text-primary"
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>

            <h2 className="editorial-serif text-3xl leading-tight font-normal tracking-tight text-text-primary sm:text-4xl">
              {platformSpec.heading}
            </h2>

            <p className="max-w-prose text-base text-text-secondary">
              {platformSpec.body}
            </p>

            <div className="grid grid-cols-2 divide-x divide-border-gray border-y border-border-gray py-5">
              <div className="flex flex-col gap-1 pr-4">
                <span className="text-3xl font-medium tracking-tight text-red-emphasis tabular-nums sm:text-4xl">
                  {platformSpec.primaryMetric}
                </span>
                <span className="text-body-small-regular text-text-secondary">
                  {platformSpec.primaryLabel}
                </span>
              </div>
              <div className="flex flex-col gap-1 pl-6">
                <span className="text-3xl font-medium tracking-tight text-text-primary tabular-nums sm:text-4xl">
                  {platformSpec.secondaryMetric}
                </span>
                <span className="text-body-small-regular text-text-secondary">
                  {platformSpec.secondaryLabel}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {platformSpec.highlights.map((item) => (
                <div key={item.title} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-2 size-1.5 shrink-0 rounded-full bg-red-base"
                  />
                  <div className="flex flex-col gap-0.5">
                    <h3 className="text-base font-medium text-text-primary">
                      {item.title}
                    </h3>
                    <p className="text-body-small-regular text-text-secondary">
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-text-black">
              <Image
                src="/editorial/platform-commerce-craft.jpg"
                alt="Overhead view of neatly packed kraft delivery boxes, matte coffee pouches, and a smartphone on a dark stone merchant desk"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                data-parallax="true"
                data-parallax-depth="20"
                className="editorial-parallax object-cover"
              />
              <div
                aria-hidden="true"
                className="editorial-hero-noise pointer-events-none absolute inset-0"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Band 4: Dark Evening City Settlement Telemetry Band */}
      <section
        id="telemetry"
        className="relative w-full scroll-mt-24 overflow-hidden bg-text-black py-20 text-text-white sm:py-28"
      >
        <Image
          src="/editorial/topology-city-dusk.jpg"
          alt="Rain-slicked evening retail boulevard with glowing boutique storefronts and warm city bokeh"
          fill
          sizes="100vw"
          data-parallax="true"
          data-parallax-depth="28"
          className="editorial-parallax object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-text-black/40"
        />
        <div
          aria-hidden="true"
          className="editorial-hero-noise pointer-events-none absolute inset-0"
        />

        <div className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-12">
          <div className="flex flex-col items-start gap-5 lg:col-span-5">
            <h2 className="editorial-serif text-3xl leading-tight font-normal tracking-tight text-text-white sm:text-4xl">
              From one Telegram shop to multi-branch control.
            </h2>
            <p className="max-w-prose text-base text-text-white">
              Track live Bakong KHQR settlement volume, paid orders, and direct
              savings against 25% delivery app commissions from a single
              trajectory.
            </p>
            <Link
              href="/onboarding"
              className="mt-2 inline-flex h-10 items-center gap-2 rounded-full bg-text-white px-5 text-body-small-medium text-text-black transition-opacity duration-150 ease-out hover:opacity-90 motion-reduce:transition-none"
            >
              <span>Start your store</span>
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          </div>

          <div className="lg:col-span-7">
            <div className="dark rounded-2xl border border-border-gray bg-bg-primary p-5 text-text-primary sm:p-7">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-regular text-text-secondary">
                    HangBong Telemetry
                  </span>
                  <h3 className="text-base font-medium text-text-primary">
                    Direct KHQR Settlement &amp; Fee Savings
                  </h3>
                </div>

                <SegmentedToggleGroup
                  value={activeRegion}
                  onValueChange={(value) =>
                    setActiveRegion(value as TelemetryRegionId)
                  }
                  aria-label="Filter telemetry by branch"
                  className="w-fit rounded-lg bg-bg-secondary p-1"
                >
                  {(
                    ["all", "bkk1", "toul-kork", "siem-reap"] as const
                  ).map((id) => (
                    <SegmentedToggleGroupItem key={id} value={id}>
                      {TELEMETRY_REGIONS[id].label}
                    </SegmentedToggleGroupItem>
                  ))}
                </SegmentedToggleGroup>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-regular text-text-secondary">
                    Settled volume
                  </span>
                  <span className="text-3xl font-medium tracking-tight text-text-primary tabular-nums">
                    {regionData.settledVolume}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-regular text-text-secondary">
                    Paid orders
                  </span>
                  <span className="text-3xl font-medium tracking-tight text-text-primary tabular-nums">
                    {regionData.paidOrders}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-regular text-text-secondary">
                    Kept vs 25% apps
                  </span>
                  <span className="text-3xl font-medium tracking-tight text-red-base tabular-nums">
                    {regionData.savingsDelta}
                  </span>
                </div>
              </div>

              {/* Trajectory Chart */}
              <div className="mt-6">
                <div className="flex items-center justify-between text-body-small-regular text-text-secondary">
                  <span>Weekly direct KHQR settlement index</span>
                  <span className="rounded-full bg-text-white px-2.5 py-0.5 text-body-small-medium text-text-black tabular-nums">
                    0% KHQR fee
                  </span>
                </div>

                <svg
                  viewBox="0 0 400 112"
                  role="img"
                  aria-label={`Weekly KHQR settlement trajectory for ${regionData.label}`}
                  className="mt-3 h-32 w-full overflow-visible"
                >
                  {[28, 56, 84].map((y) => (
                    <line
                      key={y}
                      x1="12"
                      x2="388"
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      strokeWidth="1"
                      className="text-border-gray"
                    />
                  ))}
                  <path
                    d={chart.linePath}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="text-red-base"
                  />
                  <circle
                    cx={chart.lastX}
                    cy={chart.lastY}
                    r="8"
                    fill="currentColor"
                    className="editorial-pulse-ring text-red-base"
                  />
                  <circle
                    cx={chart.lastX}
                    cy={chart.lastY}
                    r="4"
                    fill="currentColor"
                    className="text-text-white"
                  />
                </svg>

                <div className="mt-1 flex items-center justify-between text-body-small-regular text-text-tertiary">
                  <span>Week 1</span>
                  <span>Week 9</span>
                </div>
              </div>

              <Separator className="my-5" />

              <div className="flex flex-wrap items-center justify-between gap-2 text-body-small-regular text-text-secondary">
                <span>{regionData.footerNote}</span>
                <span className="flex items-center gap-2 text-text-primary tabular-nums">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-red-base"
                  />
                  <span>1.4s poll</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 5: Editorial Pricing */}
      <section
        id="pricing"
        className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="flex flex-col gap-3">
            <h2 className="editorial-serif text-3xl leading-tight font-normal tracking-tight text-text-primary sm:text-4xl">
              Clear plans for every stage.
            </h2>
            <p className="max-w-prose text-base text-text-secondary">
              Zero per-order commission on every tier. Switch plans or add
              branches whenever you grow.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3 sm:flex-nowrap">
            <SegmentedToggleGroup
              value={billingCycle}
              onValueChange={(value) =>
                setBillingCycle(value as "monthly" | "annual")
              }
              aria-label="Billing interval"
              className="rounded-lg border border-border-gray bg-bg-secondary p-1"
            >
              <SegmentedToggleGroupItem value="monthly">
                Monthly
              </SegmentedToggleGroupItem>
              <SegmentedToggleGroupItem value="annual">
                Annual (save 17%)
              </SegmentedToggleGroupItem>
            </SegmentedToggleGroup>

            <SegmentedToggleGroup
              value={pricingCurrency}
              onValueChange={(value) => setPricingCurrency(value as Currency)}
              aria-label="Pricing currency"
              className="rounded-lg border border-border-gray bg-bg-secondary p-1"
            >
              <SegmentedToggleGroupItem value="USD">
                USD
              </SegmentedToggleGroupItem>
              <SegmentedToggleGroupItem value="KHR">
                KHR
              </SegmentedToggleGroupItem>
            </SegmentedToggleGroup>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 divide-y divide-border-gray overflow-hidden rounded-2xl border border-border-gray bg-bg-primary lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {PRICING_TIERS.map((tier) => {
            const usdPrice =
              billingCycle === "annual" ? tier.annualUsd : tier.monthlyUsd
            const displayPrice =
              usdPrice === 0
                ? pricingCurrency === "KHR"
                  ? "0៛"
                  : "$0"
                : pricingCurrency === "USD"
                  ? `$${usdPrice}`
                  : formatDemoMoney(usdPrice * 100, pricingCurrency)

            return (
              <div
                key={tier.id}
                className={cn(
                  "flex flex-col justify-between gap-8 p-6 sm:p-8",
                  tier.recommended && "bg-bg-secondary"
                )}
              >
                <div className="flex flex-col gap-5">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-base font-medium text-text-primary">
                        {tier.name}
                      </h3>
                      {tier.recommended ? (
                        <span className="text-body-small-medium text-red-emphasis">
                          Recommended
                        </span>
                      ) : null}
                    </div>
                    <p className="text-base text-text-secondary">
                      {tier.summary}
                    </p>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-medium tracking-tight text-text-primary tabular-nums sm:text-4xl">
                      {displayPrice}
                    </span>
                    <span className="text-body-small-regular text-text-secondary">
                      {usdPrice === 0 ? "forever" : "per month"}
                    </span>
                  </div>

                  <Separator />

                  <ul className="flex flex-col gap-3">
                    {tier.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2.5 text-base text-text-primary"
                      >
                        <Check
                          aria-hidden="true"
                          className="mt-1 size-4 shrink-0 text-red-emphasis"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  {tier.ctaHref === "#demo-booking" ? (
                    <Button
                      mode="secondary"
                      size="lg"
                      onClick={onBookDemo}
                      className="w-full rounded-full"
                    >
                      {tier.ctaLabel}
                    </Button>
                  ) : (
                    <Button
                      mode={tier.recommended ? "primary" : "secondary"}
                      size="lg"
                      href={tier.ctaHref}
                      className="w-full rounded-full"
                    >
                      {tier.ctaLabel}
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Band 6: Evening Storefront Closing CTA Frame */}
      <section className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-20">
        <div className="relative flex min-h-96 flex-col items-center justify-center overflow-hidden rounded-2xl bg-text-black px-6 py-16 text-center sm:min-h-104 sm:px-12">
          <Image
            src="/editorial/cta-storefront-dusk.jpg"
            alt="Minimalist boutique retail storefront glowing warmly after evening rain with wet pavement reflections"
            fill
            sizes="(max-width: 1152px) 100vw, 1152px"
            data-parallax="true"
            data-parallax-depth="22"
            className="editorial-parallax object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-text-black/45"
          />
          <div
            aria-hidden="true"
            className="editorial-hero-noise pointer-events-none absolute inset-0"
          />

          <div className="relative z-10 mx-auto flex max-w-2xl flex-col items-center pb-8">
            <h2 className="editorial-serif text-3xl leading-tight font-normal tracking-tight text-text-white sm:text-4xl">
              Move your shop to Telegram today.
            </h2>
            <p className="mt-4 max-w-prose text-base text-text-white">
              Connect your bot and accept Bakong KHQR orders in under ten
              minutes.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/onboarding"
                className="inline-flex h-10 items-center justify-center rounded-full bg-text-white px-6 text-body-small-medium text-text-black transition-opacity duration-150 ease-out hover:opacity-90 motion-reduce:transition-none"
              >
                Start your store
              </Link>
              <button
                type="button"
                onClick={onBookDemo}
                className="inline-flex h-10 items-center justify-center rounded-full bg-bg-tooltip px-6 text-body-small-medium text-text-white backdrop-blur-md transition-opacity duration-150 ease-out hover:opacity-90 motion-reduce:transition-none"
              >
                Book a walkthrough
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Minimal Architectural Footer */}
      <footer className="bg-bg-base">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-5 py-12 sm:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
            <div className="flex flex-col gap-3 md:col-span-4">
              <Link href="/" aria-label="HangBong home" className="w-fit">
                <HangBongLogo className="h-5 w-auto dark:text-text-primary" />
              </Link>
              <p className="max-w-xs text-body-small-regular text-text-secondary">
                Telegram Mini App commerce and Bakong KHQR settlement for
                Cambodia merchants.
              </p>
              <span className="text-body-small-regular text-text-tertiary">
                Copyright 2026 HangBong. All rights reserved.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-8">
              <div className="flex flex-col gap-2.5">
                <h3 className="text-body-small-medium text-text-primary">
                  Product
                </h3>
                <a
                  href="#architecture"
                  className="text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
                >
                  Architecture
                </a>
                <a
                  href="#settlement"
                  className="text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
                >
                  KHQR settlement
                </a>
                <a
                  href="#telemetry"
                  className="text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
                >
                  Telemetry
                </a>
                <a
                  href="#pricing"
                  className="text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
                >
                  Pricing
                </a>
              </div>

              <div className="flex flex-col gap-2.5">
                <h3 className="text-body-small-medium text-text-primary">
                  Workspace
                </h3>
                <Link
                  href="/onboarding"
                  className="text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
                >
                  Create store
                </Link>
                <Link
                  href="/login"
                  className="text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
                >
                  Merchant sign in
                </Link>
                <Link
                  href="/dashboard"
                  className="text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
                >
                  Open dashboard
                </Link>
              </div>

              <div className="flex flex-col gap-2.5">
                <h3 className="text-body-small-medium text-text-primary">
                  Contact
                </h3>
                <button
                  type="button"
                  onClick={onBookDemo}
                  className="w-fit text-left text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
                >
                  Book a walkthrough
                </button>
                <span className="text-body-small-regular text-text-tertiary">
                  Phnom Penh, Cambodia
                </span>
                <span className="text-body-small-regular text-text-tertiary">
                  USD and KHR via Bakong
                </span>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </>
  )
}
