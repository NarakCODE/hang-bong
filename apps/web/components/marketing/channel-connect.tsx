"use client"

import * as React from "react"
import { Check, MessageSquare, Package, Store, Truck } from "lucide-react"

import { UserAvatar } from "@workspace/ui/components/ui/avatar"
import { Badge } from "@workspace/ui/components/ui/badge"
import {
  Bubble,
  BubbleContent,
  BubbleFooter,
  BubbleGroup,
} from "@workspace/ui/components/ui/bubble"
import { Button } from "@workspace/ui/components/ui/button"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import {
  type ChannelConnectId,
  type ChannelWorkflowStage,
} from "@/components/marketing/demo-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { getUserAvatarUrl, type Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

const STAGE_ICONS: Record<ChannelWorkflowStage["id"], React.ReactNode> = {
  entry: (
    <MessageSquare
      className="size-3.5 shrink-0"
      strokeWidth={1.75}
      absoluteStrokeWidth
      aria-hidden="true"
    />
  ),
  order: (
    <Package
      className="size-3.5 shrink-0"
      strokeWidth={1.75}
      absoluteStrokeWidth
      aria-hidden="true"
    />
  ),
  dispatch: (
    <Truck
      className="size-3.5 shrink-0"
      strokeWidth={1.75}
      absoluteStrokeWidth
      aria-hidden="true"
    />
  ),
}

export function ChannelConnect({ locale = "en" }: { locale?: Locale }) {
  const [activeChannelId, setActiveChannelId] =
    React.useState<ChannelConnectId>("telegram")
  const [activeStageId, setActiveStageId] =
    React.useState<ChannelWorkflowStage["id"]>("entry")

  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].channels

  const activeChannel =
    copy.specs.find((item) => item.id === activeChannelId) ?? copy.specs[0]!

  const activeStage =
    activeChannel.stages.find((stage) => stage.id === activeStageId) ??
    activeChannel.stages[0]!

  return (
    <section
      id="channels"
      aria-labelledby="channels-heading"
      className="scroll-mt-24 bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="channels-heading"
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
          <p className="mt-4 text-body-regular leading-relaxed text-text-secondary sm:text-title-mini-regular sm:leading-relaxed">
            {activeChannel.shortSummary}
          </p>
        </div>

        <div className="mt-8 flex justify-center">
          <SegmentedTabs.Root
            value={activeChannel.id}
            onValueChange={(next) =>
              setActiveChannelId(next as ChannelConnectId)
            }
            className="flex max-w-full justify-center"
          >
            <SegmentedTabs.List aria-label={copy.headingLine2}>
              {copy.specs.map((channel) => (
                <SegmentedTabs.Trigger key={channel.id} value={channel.id}>
                  <ChannelProviderIcon
                    provider={channel.id}
                    className="size-4 shrink-0"
                  />
                  <span>{channel.name}</span>
                </SegmentedTabs.Trigger>
              ))}
            </SegmentedTabs.List>
          </SegmentedTabs.Root>
        </div>

        {/* Concentric merchant workflow preview */}
        <div className="mt-8 rounded-2xl border border-border-gray bg-bg-secondary p-2">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
            {/* Left Pane: Friendly Store Workflow Steps */}
            <div className="flex min-w-0 flex-col justify-between gap-4 rounded-lg bg-bg-primary p-4 sm:p-5 md:col-span-4">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2 px-2.5 py-1.5 text-body-mini-medium text-text-secondary">
                  <Store
                    className="size-4 shrink-0"
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                  <span className="truncate">Roast & Co. BKK1</span>
                </div>

                <ul className="mt-2 space-y-1">
                  {activeChannel.stages.map((stage) => {
                    const selected = stage.id === activeStage.id
                    return (
                      <li key={stage.id}>
                        <Button
                          type="button"
                          mode={selected ? "tertiary" : "subtle"}
                          size="regular"
                          aria-pressed={selected}
                          onClick={() => setActiveStageId(stage.id)}
                          className="w-full"
                          contentClassName="w-full justify-between gap-2"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 text-text-tertiary">
                              {STAGE_ICONS[stage.id]}
                            </span>
                            <span className="truncate text-body-small-medium">
                              {stage.title}
                            </span>
                          </span>
                          <span className="hidden shrink-0 text-body-micro-regular text-text-tertiary lg:inline">
                            {stage.subtitle}
                          </span>
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <div className="flex min-w-0 items-center justify-between gap-2 border-t border-border-gray pt-3 text-body-micro-regular text-text-tertiary">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <ChannelProviderIcon
                    provider={activeChannel.id}
                    className="size-3.5 shrink-0"
                  />
                  <span className="truncate">{activeChannel.storeLabel}</span>
                </span>
                <span className="shrink-0">{copy.syncedLabel}</span>
              </div>
            </div>

            {/* Right Pane: Non-technical Customer & Order Ledger Preview */}
            <div className="flex min-w-0 flex-col justify-between gap-4 rounded-lg bg-bg-primary p-4 sm:p-5 md:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-gray pb-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <UserAvatar
                    alt={activeStage.customerName}
                    src={getUserAvatarUrl(activeStage.customerHandle)}
                    size={28}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-body-small-medium text-text-primary">
                      {activeStage.customerName}
                    </p>
                    <p className="truncate text-body-micro-regular text-text-tertiary">
                      {activeStage.customerHandle}
                    </p>
                  </div>
                </div>

                <Badge
                  title={activeStage.statusLabel}
                  type={activeStage.statusType}
                  size="small"
                />
              </div>

              <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
                <div className="flex min-w-0 flex-col justify-center lg:col-span-7">
                  <BubbleGroup className="gap-2.5">
                    <Bubble variant="secondary" align="start" position="single">
                      <BubbleContent>
                        {activeStage.customerMessage}
                      </BubbleContent>
                      <BubbleFooter>
                        {activeStage.customerName} · {activeChannel.name}
                      </BubbleFooter>
                    </Bubble>
                    <Bubble variant="default" align="end" position="single">
                      <BubbleContent>{activeStage.botReply}</BubbleContent>
                      <BubbleFooter>{copy.automatedReply}</BubbleFooter>
                    </Bubble>
                  </BubbleGroup>
                </div>

                <div className="flex min-w-0 flex-col justify-between gap-4 rounded-lg bg-bg-secondary p-4 lg:col-span-5">
                  <div>
                    <p className="text-body-mini-medium text-text-primary">
                      {activeStage.branchLabel}
                    </p>
                    <p className="mt-1 text-body-mini-regular text-text-secondary">
                      {activeStage.itemSummary}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <Separator />

                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-title-mini-medium text-text-primary tabular-nums">
                          {activeStage.totalLabel}
                        </span>
                        <span className="text-body-mini-regular text-text-secondary tabular-nums">
                          {activeStage.secondaryTotalLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-body-micro-regular text-text-tertiary">
                        {activeStage.courierLabel}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-border-gray pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex min-w-0 items-start gap-2 text-body-mini-regular text-text-secondary sm:items-center">
                  <Check
                    className="mt-0.5 size-3.5 shrink-0 text-blue-emphasis sm:mt-0"
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                  <span className="min-w-0">{activeStage.outcomeSummary}</span>
                </p>
                <Button
                  mode="secondary"
                  size="small"
                  href="/signup?next=/onboarding"
                  iconEnd="arrow-right"
                  className="shrink-0 self-start sm:self-auto"
                >
                  {copy.connectChannel}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
