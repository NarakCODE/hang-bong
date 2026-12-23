"use client"

import * as React from "react"
import {
  RiAddLine,
  RiArrowRightLine,
  RiAttachment2,
  RiBarChart2Line,
  RiDownloadLine,
  RiGitBranchLine,
  RiGroupLine,
  RiHistoryLine,
  RiMessage2Line,
  RiPulseLine,
  RiShoppingBag3Line,
  RiStackLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Input } from "@workspace/ui/components/base/input/input"
import { RadioCard } from "@workspace/ui/components/base/radio/radio-card"
import { RadioGroup } from "@workspace/ui/components/base/radio/radio"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { cx } from "@workspace/ui/utils/cx"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import { BENTO_REVENUE_SERIES } from "@/components/marketing/demo-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import {
  ActivityRow,
  ChatPreview,
  SectionHeading,
} from "@/components/marketing/marketing-parts"
import { PersonAvatar } from "@/components/ui/person-avatar"
import { ValueBarChart } from "@/components/ui/value-bar-chart"
import { getUserAvatarUrl, type Locale } from "@/lib/hangbong-types"

function BentoCardFrame({
  icon: Icon,
  title,
  countLabel,
  spanClassName,
  children,
}: {
  icon: RemixiconComponentType
  title: string
  countLabel: string
  spanClassName: string
  children: React.ReactNode
}) {
  return (
    <div className={cx("flex min-w-0 flex-col", spanClassName)}>
      <div className="mb-2 flex min-h-6 items-center justify-between gap-2 px-0.5 text-body-medium">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-text-primary">
          <Icon aria-hidden className="size-4 shrink-0 text-text-tertiary" />
          <span className="truncate">{title}</span>
        </span>
        <span className="shrink-0 text-body-2-regular text-text-tertiary tabular-nums">
          {countLabel}
        </span>
      </div>
      <article className="flex flex-1 flex-col justify-between rounded-3xl border border-border-button-default bg-background-full p-5">
        {children}
      </article>
    </div>
  )
}

function UpdateRow({
  icon: Icon,
  title,
  description,
  failed,
}: {
  icon: RemixiconComponentType
  title: string
  description: string
  failed?: boolean
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border-button-default p-2.5">
      <span
        className={cx(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          failed
            ? "bg-status-rose-background text-status-rose-text"
            : "bg-background-secondary-default text-text-secondary"
        )}
      >
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-body-medium text-text-primary">{title}</p>
        <p className="truncate text-body-2-regular text-text-tertiary">
          {description}
        </p>
      </div>
    </div>
  )
}

export function BentoShowcase({ locale = "en" }: { locale?: Locale }) {
  const [selectedBranch, setSelectedBranch] = React.useState("bkk1")
  const [currencyView, setCurrencyView] = React.useState<"usd" | "khr">("usd")
  const [phoneInput, setPhoneInput] = React.useState("012 884 210")
  const [zoneInput, setZoneInput] = React.useState("Street 302, BKK1")

  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].bento
  const cards = copy.cards
  const weeklyDisplay = currencyView === "usd" ? "$4,160" : "17,056,000 ៛"

  const chartSeries = React.useMemo(
    () =>
      BENTO_REVENUE_SERIES.map((point, idx) => ({
        label: cards.sales.dayLabels[idx] ?? point.day,
        value: point.usd,
      })),
    [cards.sales.dayLabels]
  )

  return (
    <section
      aria-labelledby="bento-heading"
      className="py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="bento-heading"
          line1={copy.headingLine1}
          line2={copy.headingLine2}
          subtitle={copy.subtitle}
          pill={{ lead: copy.pillLead, trail: copy.pillTrail }}
          isKm={isKm}
        />

        <div className="mt-12 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-6">
          <BentoCardFrame
            icon={RiMessage2Line}
            title={cards.inbox.title}
            countLabel={cards.inbox.count}
            spanClassName="lg:col-span-2"
          >
            <ChatPreview
              messages={[
                {
                  from: "customer",
                  text: cards.inbox.customerMsg,
                  meta: cards.inbox.customerMeta,
                },
                {
                  from: "shop",
                  text: cards.inbox.staffMsg,
                  meta: cards.inbox.staffMeta,
                },
              ]}
            />

            <div className="mt-5 flex items-center justify-between gap-2 border-t border-separator-border pt-3">
              <div className="flex items-center gap-2">
                <ChannelProviderIcon provider="telegram" className="size-4" />
                <ChannelProviderIcon provider="messenger" className="size-4" />
                <ChannelProviderIcon provider="instagram" className="size-4" />
                <ChannelProviderIcon provider="whatsapp" className="size-4" />
              </div>
              <Chip variant="caption" color="blue">
                {cards.inbox.linkedBadge}
              </Chip>
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={RiGroupLine}
            title={cards.crm.title}
            countLabel={cards.crm.count}
            spanClassName="lg:col-span-2"
          >
            <ul className="divide-y divide-separator-border">
              {cards.crm.rows.map((customer) => (
                <li
                  key={customer.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <PersonAvatar
                      name={customer.name}
                      src={getUserAvatarUrl(customer.handle)}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-body-medium text-text-primary">
                        {customer.name}
                      </p>
                      <p className="truncate text-body-2-regular text-text-tertiary">
                        {customer.handle}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Chip variant="caption" color="soft">
                      {customer.segment}
                    </Chip>
                    <span className="text-body-medium text-text-primary tabular-nums">
                      {customer.spent}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-separator-border pt-3 text-body-2-regular text-text-tertiary">
              <span className="min-w-0 truncate">{cards.crm.footerNote}</span>
              <span className="shrink-0 tabular-nums">
                {cards.crm.buyerCount}
              </span>
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={RiShoppingBag3Line}
            title={cards.recovery.title}
            countLabel={cards.recovery.count}
            spanClassName="lg:col-span-2"
          >
            <div className="my-auto flex flex-col items-center gap-4 py-4 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-background-secondary-default text-text-secondary">
                <RiHistoryLine aria-hidden className="size-5" />
              </span>
              <div className="flex flex-col gap-1">
                <p className="text-headline-medium text-text-primary">
                  {cards.recovery.emptyTitle}
                </p>
                <p className="text-body-regular text-pretty text-text-secondary">
                  {cards.recovery.emptyDescription}
                </p>
              </div>
              <span inert>
                <Button variant="secondary" size="small" type="button">
                  {cards.recovery.buttonLabel}
                </Button>
              </span>
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={RiGitBranchLine}
            title={cards.branch.title}
            countLabel={cards.branch.count}
            spanClassName="lg:col-span-2"
          >
            <RadioGroup
              value={selectedBranch}
              aria-label={cards.branch.ariaLabel}
              className="gap-2"
              onChange={setSelectedBranch}
            >
              {cards.branch.options.map((branch) => (
                <RadioCard
                  key={branch.id}
                  value={branch.id}
                  title={branch.name}
                  description={`${branch.meta} · ${branch.currency}`}
                />
              ))}
            </RadioGroup>
          </BentoCardFrame>

          <BentoCardFrame
            icon={RiStackLine}
            title={cards.fields.title}
            countLabel={cards.fields.count}
            spanClassName="lg:col-span-2"
          >
            <div className="flex flex-col gap-4">
              <Input
                label={cards.fields.phoneLabel}
                value={phoneInput}
                onChange={setPhoneInput}
              />
              <Input
                label={cards.fields.zoneLabel}
                value={zoneInput}
                onChange={setZoneInput}
              />
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={RiAttachment2}
            title={cards.attachments.title}
            countLabel={cards.attachments.count}
            spanClassName="lg:col-span-2"
          >
            <div className="flex flex-col gap-2">
              <UpdateRow
                icon={RiPulseLine}
                title={cards.attachments.doneTitle}
                description={cards.attachments.doneDesc}
              />
              <UpdateRow
                icon={RiStackLine}
                title={cards.attachments.processingTitle}
                description={cards.attachments.processingDesc}
              />
              <UpdateRow
                icon={RiHistoryLine}
                title={cards.attachments.errorTitle}
                description={cards.attachments.errorDesc}
                failed
              />
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={RiBarChart2Line}
            title={cards.sales.title}
            countLabel={cards.sales.count}
            spanClassName="sm:col-span-2 lg:col-span-4"
          >
            <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
              <div className="flex min-w-0 flex-col gap-4 md:col-span-5">
                <div>
                  <p className="text-body-2-regular text-text-tertiary">
                    {cards.sales.periodLabel}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-title-1-medium text-text-primary tabular-nums">
                      {weeklyDisplay}
                    </span>
                    <SegmentedControl
                      aria-label={cards.sales.periodLabel}
                      selectedKeys={[currencyView]}
                      onSelectionChange={(keys) => {
                        const [next] = keys
                        if (next != null) setCurrencyView(next as "usd" | "khr")
                      }}
                    >
                      <SegmentedControlItem id="usd">
                        USD ($)
                      </SegmentedControlItem>
                      <SegmentedControlItem id="khr">
                        KHR (៛)
                      </SegmentedControlItem>
                    </SegmentedControl>
                  </div>
                </div>

                <div inert className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiAddLine}
                    type="button"
                  >
                    {cards.sales.createProduct}
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiDownloadLine}
                    type="button"
                  >
                    {cards.sales.exportCsv}
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    trailingIcon={RiArrowRightLine}
                    type="button"
                  >
                    {cards.sales.comparePlans}
                  </Button>
                </div>
              </div>

              <div className="min-w-0 md:col-span-7">
                <ValueBarChart
                  aria-label={cards.sales.periodLabel}
                  data={chartSeries}
                  seriesLabel={cards.sales.chartLabel}
                  formatValue={(value) => `$${value.toLocaleString("en-US")}`}
                  className="h-48"
                />
              </div>
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={RiPulseLine}
            title={cards.timeline.title}
            countLabel={cards.timeline.count}
            spanClassName="lg:col-span-2"
          >
            <div className="my-auto flex flex-col gap-3.5">
              <ActivityRow icon={RiGroupLine} tone="accent">
                {cards.timeline.step1}
              </ActivityRow>
              <ActivityRow icon={RiShoppingBag3Line}>
                {cards.timeline.step2}
              </ActivityRow>
              <div className="flex items-center gap-3 text-body-2-regular text-text-tertiary before:h-px before:flex-1 before:bg-separator-border after:h-px after:flex-1 after:bg-separator-border">
                {cards.timeline.separator}
              </div>
              <ActivityRow icon={RiPulseLine} tone="success">
                {cards.timeline.step3}
              </ActivityRow>
              <ActivityRow icon={RiGitBranchLine}>
                {cards.timeline.step4}
              </ActivityRow>
            </div>
          </BentoCardFrame>
        </div>
      </div>
    </section>
  )
}
