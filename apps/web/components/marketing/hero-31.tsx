"use client"

import * as React from "react"
import Image from "next/image"
import { RiCheckLine, RiArrowRightLine, RiRefreshLine } from "@remixicon/react"

import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import { type HeroWorkflowStepId } from "@/components/marketing/demo-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import {
  ActivityRow,
  ChatPreview,
  MarketingPill,
} from "@/components/marketing/marketing-parts"
import { resolveAppHost } from "@/lib/app-url"
import type { Locale } from "@/lib/hangbong-types"
import { ButtonNextLink } from "@/components/ui/links"
import { chipColor } from "@/lib/chip-color"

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

export function Hero31({
  signedIn,
  dashboardHref,
  locale = "en",
}: Hero31Props) {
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
      className="relative flex min-h-dvh flex-col overflow-hidden border-b border-separator-border bg-background-full pt-24 pb-0 text-text-primary sm:pt-28 lg:pt-20"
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
        className="pointer-events-none absolute inset-0 bg-linear-to-b from-background-full/75 via-background-full/90 to-background-full"
      />

      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-4 sm:px-6">
        <div className="flex max-w-3xl flex-1 flex-col items-center justify-center py-6 text-center sm:py-8 lg:py-4">
          <MarketingPill
            lead={copy.pillLead}
            trail={copy.pillTrail}
            isKm={isKm}
          />

          <h1
            id="hero-heading"
            className={cx(
              "mt-4 text-display-3-medium text-balance sm:text-display-2-medium",
              isKm && "leading-relaxed sm:leading-relaxed"
            )}
          >
            <span className="block text-text-primary">{copy.headingLine1}</span>
            <span className="block text-text-secondary">
              {copy.headingLine2}
            </span>
          </h1>

          <p
            className={cx(
              "mt-3 max-w-2xl text-headline-regular text-pretty text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {copy.subtitle}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 sm:mt-5">
            <ButtonNextLink trailingIcon={RiArrowRightLine} href={ctaHref}>
              {ctaLabel}
            </ButtonNextLink>
            <ButtonNextLink variant="secondary" href="#demo">
              {copy.seeLiveWorkflow}
            </ButtonNextLink>
          </div>
        </div>

        <figure
          id="demo"
          className="mt-auto w-full scroll-mt-24 pt-2 sm:pt-3"
          aria-label={copy.seeLiveWorkflow}
        >
          <div className="rounded-t-3xl border-x border-t border-separator-border bg-background-secondary-default mask-b-from-85% px-2 pt-2 pb-4 sm:pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-0.5 pb-2">
              <SegmentedControl
                aria-label={copy.seeLiveWorkflow}
                selectedKeys={[activeStep.id]}
                onSelectionChange={(keys) => {
                  const [next] = keys
                  if (next != null) setActiveStepId(next as HeroWorkflowStepId)
                }}
              >
                {copy.steps.map((step) => (
                  <SegmentedControlItem key={step.id} id={step.id}>
                    <span className="sm:hidden">{step.mobileLabel}</span>
                    <span className="hidden sm:inline">{step.label}</span>
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>

              <div className="flex shrink-0 items-center gap-3">
                <span className="hidden font-mono text-body-2-regular text-text-tertiary sm:inline">
                  @roastbkk1_bot
                </span>
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  type="button"
                  onClick={handleReplay}
                >
                  {copy.playAgain}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
              {/* Left Pane: Telegram Bot & Mini App Chat Flow */}
              <div className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl bg-background-full p-4 lg:col-span-5">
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
                      <p className="truncate text-body-medium text-text-primary">
                        Roast & Co. BKK1
                      </p>
                      <p className="truncate font-mono text-caption-1-regular text-text-tertiary">
                        {copy.storeSubtitle}
                      </p>
                    </div>
                  </div>
                  <Chip
                    variant="caption"
                    color={chipColor(activeStep.badgeType)}
                  >
                    {activeStep.orderStatus}
                  </Chip>
                </div>

                <ChatPreview
                  viewer="customer"
                  messages={[
                    {
                      from: "customer",
                      text: copy.customerMessage,
                      meta: copy.customerMeta,
                    },
                    {
                      from: "shop",
                      text: `${activeStep.botEvent}. ${activeStep.botDetail}.`,
                      meta: copy.botMeta,
                    },
                  ]}
                />

                <div className="space-y-1.5 border-t border-separator-border pt-2.5">
                  {copy.steps.map((step, index) => {
                    const completed = index <= activeStep.stepIndex
                    return (
                      <ActivityRow
                        key={step.id}
                        icon={RiCheckLine}
                        tone={completed ? "accent" : "muted"}
                      >
                        {step.botEvent}
                      </ActivityRow>
                    )
                  })}
                </div>
              </div>

              {/* Right Pane: Merchant Console Order & Dispatch Preview */}
              <div className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl bg-background-full p-4 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator-border pb-2.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2 font-mono text-body-2-regular text-text-tertiary">
                    <span className="truncate">{`${resolveAppHost()}/dashboard/orders/1048`}</span>
                  </div>
                  <Chip variant="caption" color="soft">
                    {copy.orderBadge}
                  </Chip>
                </div>

                {/* 4-Step Horizontal Fulfillment Stepper */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {copy.milestones.map((milestone, idx) => {
                    const isActive = idx === activeStep.stepIndex + 1
                    const isDone = idx <= activeStep.stepIndex
                    return (
                      <div
                        key={milestone.label}
                        className="flex flex-col gap-1"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={cx(
                              "size-2 shrink-0 rounded-full",
                              isDone || isActive
                                ? "bg-accent-500"
                                : "bg-background-tertiary-default"
                            )}
                          />
                          <span
                            className={cx(
                              "truncate text-body-2-medium",
                              isDone || isActive
                                ? "text-text-primary"
                                : "text-text-tertiary"
                            )}
                          >
                            {milestone.label}
                          </span>
                        </div>
                        <span className="ps-4 font-mono text-caption-1-regular text-text-tertiary tabular-nums">
                          {milestone.meta}
                        </span>
                      </div>
                    )
                  })}
                </div>

                <div
                  role="separator"
                  className="h-px w-full shrink-0 bg-separator-border"
                />

                <div className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-12">
                  <div className="flex min-w-0 flex-col justify-between gap-3 sm:col-span-7">
                    <div className="space-y-2 text-body-regular">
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
                      <div
                        role="separator"
                        className="h-px w-full shrink-0 bg-separator-border"
                      />

                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-body-2-regular text-text-tertiary">
                            {copy.orderTotalLabel}
                          </p>
                          <p className="text-title-3-medium text-text-primary tabular-nums">
                            $24.50
                          </p>
                        </div>
                        <div className="shrink-0 text-end">
                          <p className="text-body-medium text-text-primary tabular-nums">
                            100,450 ៛
                          </p>
                          <p className="text-caption-1-regular text-text-tertiary">
                            {activeStep.courierLine}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Branch & Courier Summary Block */}
                  <div className="flex min-w-0 flex-col justify-between gap-2.5 rounded-xl bg-background-secondary-default p-3.5 sm:col-span-5">
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-body-2-medium text-text-primary">
                        {copy.branchDispatchTitle}
                      </span>
                      <span className="shrink-0 font-mono text-caption-1-regular text-text-tertiary">
                        USD · KHR
                      </span>
                    </div>

                    <dl className="space-y-2 text-body-2-regular">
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
