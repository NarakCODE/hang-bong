"use client"

import * as React from "react"
import {
  RiBox3Line,
  RiCheckLine,
  RiMessage2Line,
  RiStore2Line,
  RiTruckLine,
} from "@remixicon/react"
import { RiArrowRightLine } from "@remixicon/react"

import { PersonAvatar } from "@/components/ui/person-avatar"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import {
  type ChannelConnectId,
  type ChannelWorkflowStage,
} from "@/components/marketing/demo-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import {
  ChatPreview,
  PickRow,
  SectionHeading,
} from "@/components/marketing/marketing-parts"
import { getUserAvatarUrl, type Locale } from "@/lib/hangbong-types"
import { chipColor } from "@/lib/chip-color"
import { ButtonNextLink } from "@/components/ui/links"

const STAGE_ICONS: Record<ChannelWorkflowStage["id"], React.ReactNode> = {
  entry: <RiMessage2Line className="size-3.5 shrink-0" aria-hidden="true" />,
  order: <RiBox3Line className="size-3.5 shrink-0" aria-hidden="true" />,
  dispatch: <RiTruckLine className="size-3.5 shrink-0" aria-hidden="true" />,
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
      className="scroll-mt-24 py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="channels-heading"
          line1={copy.headingLine1}
          line2={copy.headingLine2}
          subtitle={activeChannel.shortSummary}
          isKm={isKm}
        />

        <div className="mt-8 flex justify-center">
          <SegmentedControl
            aria-label={copy.headingLine2}
            selectedKeys={[activeChannel.id]}
            onSelectionChange={(keys) => {
              const [next] = keys
              if (next != null) setActiveChannelId(next as ChannelConnectId)
            }}
          >
            {copy.specs.map((channel) => (
              <SegmentedControlItem
                key={channel.id}
                id={channel.id}
                className="gap-1.5 px-2 sm:px-2.5"
              >
                <ChannelProviderIcon
                  provider={channel.id}
                  className="hidden size-4 shrink-0 sm:block"
                />
                <span>{channel.name}</span>
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </div>

        {/* Concentric merchant workflow preview */}
        <div className="mt-8 rounded-3xl border border-border-button-default bg-background-secondary-default p-2">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
            {/* Left Pane: Friendly Store Workflow Steps */}
            <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl bg-background-full p-4 sm:p-5 md:col-span-4">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2 px-2.5 py-1.5 text-body-2-medium text-text-secondary">
                  <RiStore2Line
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Roast & Co. BKK1</span>
                </div>

                <ul className="mt-2 space-y-1">
                  {activeChannel.stages.map((stage) => {
                    const selected = stage.id === activeStage.id
                    return (
                      <li key={stage.id}>
                        <PickRow
                          selected={selected}
                          onPress={() => setActiveStageId(stage.id)}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 text-text-tertiary">
                              {STAGE_ICONS[stage.id]}
                            </span>
                            <span className="truncate text-body-medium">
                              {stage.title}
                            </span>
                          </span>
                          <span className="hidden shrink-0 text-caption-1-regular text-text-tertiary lg:inline">
                            {stage.subtitle}
                          </span>
                        </PickRow>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <div className="flex min-w-0 items-center justify-between gap-2 border-t border-separator-border pt-3 text-caption-1-regular text-text-tertiary">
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
            <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl bg-background-full p-4 sm:p-5 md:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator-border pb-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <PersonAvatar
                    name={activeStage.customerName}
                    src={getUserAvatarUrl(activeStage.customerHandle)}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-body-medium text-text-primary">
                      {activeStage.customerName}
                    </p>
                    <p className="truncate text-caption-1-regular text-text-tertiary">
                      {activeStage.customerHandle}
                    </p>
                  </div>
                </div>

                <Chip
                  variant="caption"
                  color={chipColor(activeStage.statusType)}
                >
                  {activeStage.statusLabel}
                </Chip>
              </div>

              <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
                <div className="flex min-w-0 flex-col justify-center lg:col-span-7">
                  <ChatPreview
                    messages={[
                      {
                        from: "customer",
                        text: activeStage.customerMessage,
                        meta: `${activeStage.customerName} · ${activeChannel.name}`,
                      },
                      {
                        from: "shop",
                        text: activeStage.botReply,
                        meta: copy.automatedReply,
                      },
                    ]}
                  />
                </div>

                <div className="flex min-w-0 flex-col justify-between gap-4 rounded-xl bg-background-secondary-default p-4 lg:col-span-5">
                  <div>
                    <p className="text-body-2-medium text-text-primary">
                      {activeStage.branchLabel}
                    </p>
                    <p className="mt-1 text-body-2-regular text-text-secondary">
                      {activeStage.itemSummary}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div
                      role="separator"
                      className="h-px w-full shrink-0 bg-separator-border"
                    />

                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-title-3-medium text-text-primary tabular-nums">
                          {activeStage.totalLabel}
                        </span>
                        <span className="text-body-2-regular text-text-secondary tabular-nums">
                          {activeStage.secondaryTotalLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-caption-1-regular text-text-tertiary">
                        {activeStage.courierLabel}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-separator-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex min-w-0 items-start gap-2 text-body-2-regular text-text-secondary sm:items-center">
                  <RiCheckLine
                    className="mt-0.5 size-3.5 shrink-0 text-accent-600 sm:mt-0"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">{activeStage.outcomeSummary}</span>
                </p>
                <ButtonNextLink
                  variant="secondary"
                  size="small"
                  trailingIcon={RiArrowRightLine}
                  href="/signup?next=/onboarding"
                  className="shrink-0 self-start sm:self-auto"
                >
                  {copy.connectChannel}
                </ButtonNextLink>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
