"use client"

import * as React from "react"
import Image from "next/image"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Check, RefreshCw } from "lucide-react"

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
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  HERO_WORKFLOW_STEPS,
  type HeroWorkflowStepId,
} from "@/components/marketing/demo-data"
import { cn } from "@/lib/utils"

interface Hero31Props {
  signedIn: boolean
  dashboardHref: string
}

const ORDER_PROGRESS_MILESTONES = [
  { label: "Ordered", meta: "14:02" },
  { label: "KHQR paid", meta: "1.4s" },
  { label: "Packed", meta: "BKK1" },
  { label: "Out for delivery", meta: "GrabExpress" },
] as const

function SampleKhqrMatrix() {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-label="Sample Bakong KHQR code"
      role="img"
      className="size-24 shrink-0 text-text-black"
    >
      <rect width="64" height="64" fill="none" />
      <path
        fill="currentColor"
        d="M4 4h18v18H4V4zm4 4v10h10V8H8zm3 3h4v4h-4v-4zM42 4h18v18H42V4zm4 4v10h10V8H46zm3 3h4v4h-4v-4zM4 42h18v18H4V42zm4 4v10h10V46H8zm3 3h4v4h-4v-4zM26 6h4v4h-4V6zm8 0h4v8h-4V6zm-8 8h4v8h-4v-8zm8 4h4v4h-4v-4zm-4 8h8v4h-8v-4zm12 0h6v4h-6v-4zM6 26h8v4H6v-4zm12 0h4v8h-4v-8zm8 6h6v6h-6v-6zm10-4h4v10h-4V28zm8 0h16v4H44v-4zm0 8h4v12h-4V36zm8 0h8v4h-8v-4zm-26 6h8v4h-8v-4zm-6 8h6v10h-6V50zm10 0h4v4h-4v-4zm8 4h10v6H40v-6zm14-8h6v8h-6v-8zm-10 2h4v4h-4v-4zm10 10h6v2h-6v-2z"
      />
    </svg>
  )
}

export function Hero31({ signedIn, dashboardHref }: Hero31Props) {
  const [activeStepId, setActiveStepId] =
    React.useState<HeroWorkflowStepId>("khqr")
  const [replayEpoch, setReplayEpoch] = React.useState(0)

  const ctaHref = signedIn ? dashboardHref : "/signup?next=/onboarding"
  const ctaLabel = signedIn ? "Open dashboard" : "Start selling"

  const activeStep =
    HERO_WORKFLOW_STEPS.find((step) => step.id === activeStepId) ??
    HERO_WORKFLOW_STEPS[1]!

  React.useEffect(() => {
    if (replayEpoch === 0) return

    setActiveStepId("checkout")
    const timerOne = window.setTimeout(() => {
      setActiveStepId("khqr")
    }, 900)
    const timerTwo = window.setTimeout(() => {
      setActiveStepId("dispatch")
    }, 1800)

    return () => {
      window.clearTimeout(timerOne)
      window.clearTimeout(timerTwo)
    }
  }, [replayEpoch])

  return (
    <section
      aria-labelledby="hero-heading"
      className="bg-bg-base pt-14 pb-10 text-text-primary sm:pt-20 sm:pb-14"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-4 sm:px-6">
        <div className="flex max-w-3xl flex-col items-center text-center">
          <Tag className="gap-2 border border-border-gray bg-bg-primary px-3 py-1 text-body-mini-regular text-text-secondary">
            <span className="font-medium text-text-primary">
              Telegram Mini App
            </span>
            <span>and Bakong KHQR settlement</span>
          </Tag>

          <h1
            id="hero-heading"
            className="mt-6 text-4xl font-medium tracking-tight text-balance sm:text-5xl lg:text-6xl"
          >
            <span className="block text-text-primary">
              Run your Telegram store.
            </span>
            <span className="block text-text-secondary">
              Settle in seconds with KHQR.
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-body-regular leading-relaxed text-pretty text-text-secondary sm:text-title-mini-regular sm:leading-relaxed">
            Customers browse your bilingual Khmer and English Mini App and pay
            in USD or KHR. Your team handles omnichannel chat, stock, and local
            couriers from one console.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button
              mode="primary"
              size="large"
              href={ctaHref}
              iconEnd={
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  strokeWidth={2}
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
              }
            >
              {ctaLabel}
            </Button>
            <Button mode="secondary" size="large" href="#demo">
              See live workflow
            </Button>
          </div>
        </div>

        <figure
          id="demo"
          className="mt-12 w-full scroll-mt-20 sm:mt-14"
          aria-label="Interactive Telegram checkout to Bakong KHQR workflow preview"
        >
          {/* Concentric shell: outer rounded-2xl + p-2 + inner borderless rounded-lg panes */}
          <div className="rounded-2xl border border-border-gray bg-bg-secondary p-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-1 pb-2.5">
              <SegmentedTabs.Root
                size="small"
                value={activeStep.id}
                onValueChange={(next) =>
                  setActiveStepId(next as HeroWorkflowStepId)
                }
                className="max-w-full"
              >
                <SegmentedTabs.List aria-label="Order workflow stages">
                  {HERO_WORKFLOW_STEPS.map((step) => (
                    <SegmentedTabs.Trigger key={step.id} value={step.id}>
                      <span className="sm:hidden">{step.mobileLabel}</span>
                      <span className="hidden sm:inline">{step.label}</span>
                    </SegmentedTabs.Trigger>
                  ))}
                </SegmentedTabs.List>
              </SegmentedTabs.Root>

              <span className="hidden font-mono text-body-mini-regular text-text-tertiary sm:inline">
                @roastbkk1_bot
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
              {/* Left Pane: Telegram Bot & Mini App Chat Flow */}
              <div className="flex flex-col justify-between gap-5 rounded-lg bg-bg-primary p-5 lg:col-span-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative size-9 shrink-0 overflow-hidden rounded-md border border-border-gray">
                      <Image
                        src="/landing/hero-1.jpeg"
                        alt="Roast & Co. BKK1 counter"
                        fill
                        sizes="36px"
                        className="block object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-body-small-medium text-text-primary">
                        Roast & Co. BKK1
                      </p>
                      <p className="truncate font-mono text-body-micro-regular text-text-tertiary">
                        Telegram Mini App
                      </p>
                    </div>
                  </div>
                  <Badge
                    title={activeStep.orderStatus}
                    type={activeStep.badgeType}
                    size="small"
                  />
                </div>

                <BubbleGroup className="gap-2.5">
                  <Bubble variant="default" align="end" position="single">
                    <BubbleContent>
                      Order 2x Mondulkiri roast and 1x Iced latte box for BKK1
                      pickup.
                    </BubbleContent>
                    <BubbleFooter>Sophea Chan · 14:02</BubbleFooter>
                  </Bubble>

                  <Bubble variant="secondary" align="start" position="single">
                    <BubbleContent>
                      {activeStep.botEvent}. {activeStep.botDetail}.
                    </BubbleContent>
                    <BubbleFooter>HangBong bot · Automated</BubbleFooter>
                  </Bubble>
                </BubbleGroup>

                <div className="space-y-2.5 border-t border-border-gray pt-4">
                  {HERO_WORKFLOW_STEPS.map((step, index) => {
                    const completed = index <= activeStep.stepIndex
                    return (
                      <Marker key={step.id}>
                        <MarkerIcon
                          className={cn(
                            "flex items-center justify-center rounded-full",
                            completed
                              ? "text-blue-emphasis"
                              : "text-text-quaternary"
                          )}
                        >
                          <Check className="size-3.5" />
                        </MarkerIcon>
                        <MarkerContent
                          className={
                            completed
                              ? "text-text-primary"
                              : "text-text-tertiary"
                          }
                        >
                          {step.botEvent}
                        </MarkerContent>
                      </Marker>
                    )
                  })}
                </div>
              </div>

              {/* Right Pane: Merchant Console Order & Bakong KHQR Preview */}
              <div className="flex flex-col justify-between gap-5 rounded-lg bg-bg-primary p-5 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-gray pb-3">
                  <div className="flex items-center gap-2 font-mono text-body-mini-regular text-text-tertiary">
                    <span>hangbong.com/dashboard/orders/1048</span>
                  </div>
                  <Badge title="Order #1048" type="gray" size="small" />
                </div>

                {/* 4-Step Horizontal Fulfillment Stepper */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {ORDER_PROGRESS_MILESTONES.map((milestone, idx) => {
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
                        <span className="pl-4 font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                          {milestone.meta}
                        </span>
                      </div>
                    )
                  })}
                </div>

                <Separator />

                <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-12">
                  <div className="space-y-3 sm:col-span-7">
                    <div className="space-y-2 text-body-small-regular">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-text-primary">
                          Mondulkiri roast · 250g × 2
                        </span>
                        <span className="shrink-0 text-text-primary tabular-nums">
                          $18.00
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-text-secondary">
                          Iced latte box · BKK1 pickup
                        </span>
                        <span className="shrink-0 text-text-secondary tabular-nums">
                          $6.50
                        </span>
                      </div>
                    </div>

                    <Separator />

                    <div className="flex items-baseline justify-between gap-3">
                      <div>
                        <p className="text-body-mini-regular text-text-tertiary">
                          Total settled
                        </p>
                        <p className="text-title-mini-medium text-text-primary tabular-nums">
                          $24.50
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-body-small-medium text-text-primary tabular-nums">
                          100,450 ៛
                        </p>
                        <p className="text-body-micro-regular text-text-tertiary">
                          {activeStep.courierLine}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Dark-on-light QR block stays scannable in both light and dark modes */}
                  <div className="flex flex-col items-center gap-2 rounded-lg bg-bg-secondary p-4 sm:col-span-5">
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-body-mini-medium text-text-primary">
                        Bakong KHQR
                      </span>
                      <span className="font-mono text-body-micro-regular text-text-tertiary">
                        USD · KHR
                      </span>
                    </div>
                    <div className="rounded-md border border-border-gray bg-text-white p-2 text-text-black">
                      <SampleKhqrMatrix />
                    </div>
                    <p className="text-center text-body-micro-regular text-text-tertiary">
                      ABA · ACLEDA · Wing
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex justify-center">
            <Button
              type="button"
              mode="ghost"
              size="small"
              onClick={() => setReplayEpoch((prev) => prev + 1)}
              iconStart={<RefreshCw className="size-3.5" aria-hidden="true" />}
            >
              Play it again
            </Button>
          </div>
        </figure>
      </div>
    </section>
  )
}
