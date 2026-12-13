"use client"

import * as React from "react"
import Image from "next/image"
import { Check } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import {
  Bubble,
  BubbleContent,
  BubbleFooter,
  BubbleGroup,
} from "@workspace/ui/components/ui/bubble"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from "@workspace/ui/components/ui/marker"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { type HeroWorkflowStepId } from "@/components/marketing/demo-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { resolveAppHost } from "@/lib/app-url"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

interface Hero31Props {
  signedIn: boolean
  dashboardHref: string
  locale?: Locale
}

const HERO_IMAGE_GRID = [
  {
    src: "/landing/hero-1.jpeg",
    priority: true,
  },
  {
    src: "/editorial/arch-steering-commerce.jpg",
    priority: false,
  },
  {
    src: "/landing/hero-3.jpeg",
    priority: true,
  },
] as const

export function Hero31({ signedIn, dashboardHref, locale = "en" }: Hero31Props) {
  const [activeStepId, setActiveStepId] =
    React.useState<HeroWorkflowStepId>("order")
  const [replayEpoch, setReplayEpoch] = React.useState(0)

  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].hero
  const ctaHref = signedIn ? dashboardHref : "/signup?next=/onboarding"
  const ctaLabel = signedIn ? copy.openDashboard : copy.startSelling

  const activeStep =
    copy.steps.find((step) => step.id === activeStepId) ?? copy.steps[1]!

  React.useEffect(() => {
    if (replayEpoch === 0) return

    const timerOne = window.setTimeout(() => {
      setActiveStepId("order")
    }, 900)
    const timerTwo = window.setTimeout(() => {
      setActiveStepId("dispatch")
    }, 1800)

    return () => {
      window.clearTimeout(timerOne)
      window.clearTimeout(timerTwo)
    }
  }, [replayEpoch])

  function handleReplay() {
    setActiveStepId("catalog")
    setReplayEpoch((prev) => prev + 1)
  }

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative flex min-h-dvh flex-col overflow-hidden border-b border-border-gray bg-bg-base pt-24 pb-0 text-text-primary sm:pt-28 lg:pt-20"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 grid grid-cols-1 md:grid-cols-3"
      >
        {HERO_IMAGE_GRID.map((image, index) => (
          <div
            key={image.src}
            className={
              index === 2
                ? "relative min-h-0"
                : "relative hidden min-h-0 md:block"
            }
          >
            <Image
              src={image.src}
              alt=""
              fill
              priority={image.priority}
              sizes="(max-width: 767px) 100vw, 34vw"
              className="block object-cover"
            />
          </div>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="hero-black-fade pointer-events-none absolute inset-0"
      />

      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-4 sm:px-6">
        <div className="flex max-w-3xl flex-1 flex-col items-center justify-center py-6 text-center sm:py-8 lg:py-4">
          <span
            className={cn(
              "inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full border border-border-gray bg-bg-primary px-3 py-1 text-body-mini-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            <span className="font-medium text-text-primary">
              {copy.pillLead}
            </span>
            <span>{copy.pillTrail}</span>
          </span>

          <h1
            id="hero-heading"
            className={cn(
              "mt-3.5 text-4xl font-medium tracking-tight text-balance sm:text-5xl",
              isKm && "leading-relaxed"
            )}
          >
            <span className="block text-text-primary">
              {copy.headingLine1}
            </span>
            <span className="block text-text-secondary">
              {copy.headingLine2}
            </span>
          </h1>

          <p className="mt-2.5 max-w-2xl text-body-regular leading-relaxed text-pretty text-text-secondary sm:text-base sm:leading-relaxed">
            {copy.subtitle}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 sm:mt-5">
            <Button
              mode="primary"
              size="large"
              href={ctaHref}
              iconEnd="arrow-right"
            >
              {ctaLabel}
            </Button>
            <Button mode="secondary" size="large" href="#demo">
              {copy.seeLiveWorkflow}
            </Button>
          </div>
        </div>

        <figure
          id="demo"
          className="mt-auto w-full scroll-mt-24 pt-2 sm:pt-3"
          aria-label={copy.seeLiveWorkflow}
        >
          {/* Bottom-docked concentric shell: open bottom edge dissolves smoothly into section divider */}
          <div className="hero-demo-fade rounded-t-2xl border-x border-t border-border-gray bg-bg-secondary px-2 pt-2 pb-4 sm:pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-0.5 pb-2">
              <SegmentedTabs.Root
                size="small"
                value={activeStep.id}
                onValueChange={(next) =>
                  setActiveStepId(next as HeroWorkflowStepId)
                }
                className="min-w-0 max-w-full"
              >
                <SegmentedTabs.List aria-label={copy.seeLiveWorkflow}>
                  {copy.steps.map((step) => (
                    <SegmentedTabs.Trigger key={step.id} value={step.id}>
                      <span className="sm:hidden">{step.mobileLabel}</span>
                      <span className="hidden sm:inline">{step.label}</span>
                    </SegmentedTabs.Trigger>
                  ))}
                </SegmentedTabs.List>
              </SegmentedTabs.Root>

              <div className="flex shrink-0 items-center gap-3">
                <span className="hidden font-mono text-body-mini-regular text-text-tertiary sm:inline">
                  @roastbkk1_bot
                </span>
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  onClick={handleReplay}
                  iconStart="refresh"
                >
                  {copy.playAgain}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
              {/* Left Pane: Telegram Bot & Mini App Chat Flow */}
              <div className="flex min-w-0 flex-col justify-between gap-3 rounded-lg bg-bg-primary p-4 lg:col-span-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative size-9 shrink-0 overflow-hidden rounded-md">
                      <Image
                        src="/landing/hero-1.jpeg"
                        alt="Roast & Co. BKK1 counter"
                        fill
                        sizes="36px"
                        className="block rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-body-small-medium text-text-primary">
                        Roast & Co. BKK1
                      </p>
                      <p className="truncate font-mono text-body-micro-regular text-text-tertiary">
                        {copy.storeSubtitle}
                      </p>
                    </div>
                  </div>
                  <Badge
                    title={activeStep.orderStatus}
                    type={activeStep.badgeType}
                    size="small"
                  />
                </div>

                <BubbleGroup className="gap-2">
                  <Bubble variant="default" align="end" position="single">
                    <BubbleContent>{copy.customerMessage}</BubbleContent>
                    <BubbleFooter>{copy.customerMeta}</BubbleFooter>
                  </Bubble>

                  <Bubble variant="secondary" align="start" position="single">
                    <BubbleContent>
                      {activeStep.botEvent}. {activeStep.botDetail}.
                    </BubbleContent>
                    <BubbleFooter>{copy.botMeta}</BubbleFooter>
                  </Bubble>
                </BubbleGroup>

                <div className="space-y-1.5 border-t border-border-gray pt-2.5">
                  {copy.steps.map((step, index) => {
                    const completed = index <= activeStep.stepIndex
                    return (
                      <Marker key={step.id}>
                        <MarkerIcon>
                          <span
                            className={cn(
                              "flex items-center justify-center rounded-full",
                              completed
                                ? "text-blue-emphasis"
                                : "text-text-quaternary"
                            )}
                          >
                            <Check
                              className="size-3.5 shrink-0"
                              strokeWidth={1.5}
                              absoluteStrokeWidth
                              aria-hidden="true"
                            />
                          </span>
                        </MarkerIcon>
                        <MarkerContent>
                          <span
                            className={
                              completed
                                ? "text-text-primary"
                                : "text-text-tertiary"
                            }
                          >
                            {step.botEvent}
                          </span>
                        </MarkerContent>
                      </Marker>
                    )
                  })}
                </div>
              </div>

              {/* Right Pane: Merchant Console Order & Dispatch Preview */}
              <div className="flex min-w-0 flex-col justify-between gap-3 rounded-lg bg-bg-primary p-4 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-gray pb-2.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2 font-mono text-body-mini-regular text-text-tertiary">
                    <span className="truncate">{`${resolveAppHost()}/dashboard/orders/1048`}</span>
                  </div>
                  <Badge title={copy.orderBadge} type="gray" size="small" />
                </div>

                {/* 4-Step Horizontal Fulfillment Stepper */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {copy.milestones.map((milestone, idx) => {
                    const isActive = idx === activeStep.stepIndex + 1
                    const isDone = idx <= activeStep.stepIndex
                    return (
                      <div key={milestone.label} className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-2 shrink-0 rounded-full",
                              isDone || isActive
                                ? "bg-brand-solid"
                                : "bg-bg-quaternary"
                            )}
                          />
                          <span
                            className={cn(
                              "truncate text-body-mini-medium",
                              isDone || isActive
                                ? "text-text-primary"
                                : "text-text-tertiary"
                            )}
                          >
                            {milestone.label}
                          </span>
                        </div>
                        <span className="ps-4 font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                          {milestone.meta}
                        </span>
                      </div>
                    )
                  })}
                </div>

                <Separator />

                <div className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-12">
                  <div className="flex min-w-0 flex-col justify-between gap-3 sm:col-span-7">
                    <div className="space-y-2 text-body-small-regular">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-text-primary">
                          {copy.itemOne}
                        </span>
                        <span className="shrink-0 text-text-primary tabular-nums">
                          $18.00
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-text-secondary">
                          {copy.itemTwo}
                        </span>
                        <span className="shrink-0 text-text-secondary tabular-nums">
                          $6.50
                        </span>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <Separator />

                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-body-mini-regular text-text-tertiary">
                            {copy.orderTotalLabel}
                          </p>
                          <p className="text-title-mini-medium text-text-primary tabular-nums">
                            $24.50
                          </p>
                        </div>
                        <div className="shrink-0 text-end">
                          <p className="text-body-small-medium text-text-primary tabular-nums">
                            100,450 ៛
                          </p>
                          <p className="text-body-micro-regular text-text-tertiary">
                            {activeStep.courierLine}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Branch & Courier Summary Block */}
                  <div className="flex min-w-0 flex-col justify-between gap-2.5 rounded-lg bg-bg-secondary p-3.5 sm:col-span-5">
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-body-mini-medium text-text-primary">
                        {copy.branchDispatchTitle}
                      </span>
                      <span className="shrink-0 font-mono text-body-micro-regular text-text-tertiary">
                        USD · KHR
                      </span>
                    </div>

                    <dl className="space-y-2 text-body-mini-regular">
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="shrink-0 text-text-tertiary">
                          {copy.branchLabel}
                        </dt>
                        <dd className="min-w-0 truncate text-end font-medium text-text-primary">
                          {copy.branchValue}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="shrink-0 text-text-tertiary">
                          {copy.courierLabel}
                        </dt>
                        <dd className="min-w-0 truncate text-end text-text-secondary">
                          GrabExpress
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-text-tertiary">
                          {copy.stockLockLabel}
                        </dt>
                        <dd className="text-text-secondary tabular-nums">
                          {copy.stockLockValue}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </figure>
      </div>
    </section>
  )
}
