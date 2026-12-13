"use client"

import * as React from "react"
import {
  Activity,
  BarChart3,
  GitBranch,
  Layers,
  MessageSquare,
  Paperclip,
  RotateCcw,
  ShoppingBag,
  Users,
} from "lucide-react"
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"

import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@workspace/ui/components/ui/attachment"
import { UserAvatar } from "@workspace/ui/components/ui/avatar"
import { Badge } from "@workspace/ui/components/ui/badge"
import {
  Bubble,
  BubbleContent,
  BubbleFooter,
  BubbleGroup,
} from "@workspace/ui/components/ui/bubble"
import { Button } from "@workspace/ui/components/ui/button"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@workspace/ui/components/ui/chart"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@workspace/ui/components/ui/field"
import { Input } from "@workspace/ui/components/ui/input"
import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from "@workspace/ui/components/ui/marker"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import { BENTO_REVENUE_SERIES } from "@/components/marketing/demo-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { getUserAvatarUrl, type Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

function BentoCardFrame({
  icon,
  title,
  countLabel,
  spanClassName,
  children,
}: {
  icon: React.ReactNode
  title: string
  countLabel: string
  spanClassName: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("flex min-w-0 flex-col", spanClassName)}>
      <div className="mb-2 flex h-6 items-center justify-between gap-2 px-0.5 text-body-mini-medium">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-text-primary">
          <span className="shrink-0 text-text-tertiary" aria-hidden="true">
            {icon}
          </span>
          <span className="truncate">{title}</span>
        </span>
        <span className="shrink-0 text-text-tertiary tabular-nums">
          {countLabel}
        </span>
      </div>
      <article className="flex flex-1 flex-col justify-between rounded-2xl border border-border-gray bg-bg-primary p-5">
        {children}
      </article>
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

  const revenueChartConfig = React.useMemo(
    () =>
      ({
        usd: {
          label: cards.sales.chartLabel,
          color: "var(--chart-4)",
        },
      }) satisfies ChartConfig,
    [cards.sales.chartLabel]
  )

  const chartSeries = React.useMemo(
    () =>
      BENTO_REVENUE_SERIES.map((point, idx) => ({
        day: cards.sales.dayLabels[idx] ?? point.day,
        usd: point.usd,
      })),
    [cards.sales.dayLabels]
  )

  return (
    <section
      aria-labelledby="bento-heading"
      className="bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <span
            className={cn(
              "inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full border border-border-gray bg-bg-primary px-3 py-1 text-body-mini-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            <span className="font-medium text-text-primary">
              {copy.pillLead}
            </span>
            <span>{copy.pillTrail}</span>
          </span>

          <h2
            id="bento-heading"
            className={cn(
              "mt-6 text-3xl font-medium tracking-tight text-balance sm:text-5xl",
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

          <p className="mt-4 max-w-xl text-body-regular leading-relaxed text-pretty text-text-secondary sm:text-title-mini-regular sm:leading-relaxed">
            {copy.subtitle}
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-6">
          {/* Row 1: 3 cards x 2 cols */}
          <BentoCardFrame
            icon={
              <MessageSquare
                className="size-4"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            }
            title={cards.inbox.title}
            countLabel={cards.inbox.count}
            spanClassName="lg:col-span-2"
          >
            <BubbleGroup className="gap-2.5">
              <Bubble variant="secondary" align="start" position="single">
                <BubbleContent>{cards.inbox.customerMsg}</BubbleContent>
                <BubbleFooter>{cards.inbox.customerMeta}</BubbleFooter>
              </Bubble>
              <Bubble variant="default" align="end" position="single">
                <BubbleContent>{cards.inbox.staffMsg}</BubbleContent>
                <BubbleFooter>{cards.inbox.staffMeta}</BubbleFooter>
              </Bubble>
            </BubbleGroup>

            <div className="mt-5 flex items-center justify-between gap-2 border-t border-border-gray pt-3">
              <div className="flex items-center gap-2">
                <ChannelProviderIcon provider="telegram" className="size-4" />
                <ChannelProviderIcon provider="messenger" className="size-4" />
                <ChannelProviderIcon provider="instagram" className="size-4" />
                <ChannelProviderIcon provider="whatsapp" className="size-4" />
              </div>
              <Badge title={cards.inbox.linkedBadge} type="blue" size="small" />
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={
              <Users
                className="size-4"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            }
            title={cards.crm.title}
            countLabel={cards.crm.count}
            spanClassName="lg:col-span-2"
          >
            <ul className="divide-y divide-border-gray">
              {cards.crm.rows.map((customer) => (
                <li
                  key={customer.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      alt={customer.name}
                      src={getUserAvatarUrl(customer.handle)}
                      size={28}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-body-small-medium text-text-primary">
                        {customer.name}
                      </p>
                      <p className="truncate text-body-micro-regular text-text-tertiary">
                        {customer.handle}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge title={customer.segment} type="gray" size="small" />
                    <span className="text-body-small-medium text-text-primary tabular-nums">
                      {customer.spent}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-border-gray pt-3 text-body-mini-regular text-text-tertiary">
              <span className="min-w-0 truncate">{cards.crm.footerNote}</span>
              <span className="shrink-0 tabular-nums">
                {cards.crm.buyerCount}
              </span>
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={
              <ShoppingBag
                className="size-4"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            }
            title={cards.recovery.title}
            countLabel={cards.recovery.count}
            spanClassName="lg:col-span-2"
          >
            <Empty>
              <EmptyMedia variant="icon">
                <RotateCcw
                  className="size-5"
                  strokeWidth={1.5}
                  absoluteStrokeWidth
                  aria-hidden="true"
                />
              </EmptyMedia>
              <EmptyHeader>
                <EmptyTitle>{cards.recovery.emptyTitle}</EmptyTitle>
                <EmptyDescription>
                  {cards.recovery.emptyDescription}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="flex-row justify-center gap-2">
                <div aria-hidden="true" className="pointer-events-none select-none">
                  <Button asChild mode="secondary" size="small">
                    <span>{cards.recovery.buttonLabel}</span>
                  </Button>
                </div>
              </EmptyContent>
            </Empty>
          </BentoCardFrame>

          {/* Row 2: 3 cards x 2 cols */}
          <BentoCardFrame
            icon={
              <GitBranch
                className="size-4"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            }
            title={cards.branch.title}
            countLabel={cards.branch.count}
            spanClassName="lg:col-span-2"
          >
            <RadioGroup
              value={selectedBranch}
              onValueChange={setSelectedBranch}
              aria-label={cards.branch.ariaLabel}
              className="gap-2"
            >
              {cards.branch.options.map((branch) => {
                const isSelected = selectedBranch === branch.id
                return (
                  <label
                    key={branch.id}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-150 ease-out motion-reduce:transition-none",
                      isSelected
                        ? "border-fill-secondary bg-control-selected text-text-primary"
                        : "border-border-gray bg-bg-primary text-text-primary hover:bg-control-hover"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <RadioGroupItem value={branch.id} />
                      <div className="min-w-0">
                        <p className="truncate text-body-small-medium">
                          {branch.name}
                        </p>
                        <p className="truncate text-body-micro-regular text-text-tertiary">
                          {branch.meta}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-body-micro-regular text-text-secondary tabular-nums">
                      {branch.currency}
                    </span>
                  </label>
                )
              })}
            </RadioGroup>
          </BentoCardFrame>

          <BentoCardFrame
            icon={
              <Layers
                className="size-4"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            }
            title={cards.fields.title}
            countLabel={cards.fields.count}
            spanClassName="lg:col-span-2"
          >
            <FieldGroup className="gap-3">
              <Field>
                <FieldLabel htmlFor="bento-phone">
                  {cards.fields.phoneLabel}
                </FieldLabel>
                <Input
                  id="bento-phone"
                  value={phoneInput}
                  onChange={(event) => setPhoneInput(event.target.value)}
                  reserveFeedbackSpace={false}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="bento-zone">
                  {cards.fields.zoneLabel}
                </FieldLabel>
                <Input
                  id="bento-zone"
                  value={zoneInput}
                  onChange={(event) => setZoneInput(event.target.value)}
                  reserveFeedbackSpace={false}
                />
              </Field>
            </FieldGroup>
          </BentoCardFrame>

          <BentoCardFrame
            icon={
              <Paperclip
                className="size-4"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            }
            title={cards.attachments.title}
            countLabel={cards.attachments.count}
            spanClassName="lg:col-span-2"
          >
            <div className="flex flex-col gap-2">
              <Attachment state="done" size="sm" className="w-full">
                <AttachmentMedia variant="icon">
                  <Activity
                    className="size-4"
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>
                    {cards.attachments.doneTitle}
                  </AttachmentTitle>
                  <AttachmentDescription>
                    {cards.attachments.doneDesc}
                  </AttachmentDescription>
                </AttachmentContent>
              </Attachment>

              <Attachment state="processing" size="sm" className="w-full">
                <AttachmentMedia variant="icon">
                  <Layers
                    className="size-4"
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>
                    {cards.attachments.processingTitle}
                  </AttachmentTitle>
                  <AttachmentDescription>
                    {cards.attachments.processingDesc}
                  </AttachmentDescription>
                </AttachmentContent>
              </Attachment>

              <Attachment state="error" size="sm" className="w-full">
                <AttachmentMedia variant="icon">
                  <RotateCcw
                    className="size-4"
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>
                    {cards.attachments.errorTitle}
                  </AttachmentTitle>
                  <AttachmentDescription>
                    {cards.attachments.errorDesc}
                  </AttachmentDescription>
                </AttachmentContent>
              </Attachment>
            </div>
          </BentoCardFrame>

          {/* Row 3: 4-col Actions + Revenue Chart & 2-col Order Timeline */}
          <BentoCardFrame
            icon={
              <BarChart3
                className="size-4"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            }
            title={cards.sales.title}
            countLabel={cards.sales.count}
            spanClassName="sm:col-span-2 lg:col-span-4"
          >
            <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
              <div className="flex min-w-0 flex-col gap-4 md:col-span-5">
                <div>
                  <p className="text-body-mini-regular text-text-tertiary">
                    {cards.sales.periodLabel}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-title-small-medium text-text-primary tabular-nums">
                      {weeklyDisplay}
                    </span>
                    <SegmentedTabs.Root
                      size="micro"
                      value={currencyView}
                      onValueChange={(next) =>
                        setCurrencyView(next as "usd" | "khr")
                      }
                    >
                      <SegmentedTabs.List aria-label={cards.sales.periodLabel}>
                        <SegmentedTabs.Trigger value="usd">
                          USD ($)
                        </SegmentedTabs.Trigger>
                        <SegmentedTabs.Trigger value="khr">
                          KHR (៛)
                        </SegmentedTabs.Trigger>
                      </SegmentedTabs.List>
                    </SegmentedTabs.Root>
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="pointer-events-none flex flex-wrap items-center gap-2 select-none"
                >
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    tabIndex={-1}
                    iconStart="plus"
                  >
                    {cards.sales.createProduct}
                  </Button>
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    tabIndex={-1}
                    iconStart="download"
                  >
                    {cards.sales.exportCsv}
                  </Button>
                  <Button
                    type="button"
                    mode="dashed"
                    size="small"
                    tabIndex={-1}
                    iconEnd="arrow-right"
                  >
                    {cards.sales.comparePlans}
                  </Button>
                </div>
              </div>

              <div className="min-w-0 md:col-span-7">
                <ChartContainer
                  config={revenueChartConfig}
                  className="aspect-auto h-48 w-full"
                >
                  <BarChart
                    data={chartSeries}
                    margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} />
                    <XAxis
                      dataKey="day"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                    />
                    <ChartTooltip
                      cursor={false}
                      content={<ChartTooltipContent hideLabel />}
                    />
                    <Bar
                      dataKey="usd"
                      fill="var(--color-usd)"
                      radius={4}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ChartContainer>
              </div>
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={
              <Activity
                className="size-4"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            }
            title={cards.timeline.title}
            countLabel={cards.timeline.count}
            spanClassName="lg:col-span-2"
          >
            <div className="flex flex-col gap-3">
              <Marker>
                <MarkerIcon>
                  <span className="text-blue-emphasis">
                    <Users
                      className="size-3.5"
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      aria-hidden="true"
                    />
                  </span>
                </MarkerIcon>
                <MarkerContent>
                  <span className="text-text-primary">
                    {cards.timeline.step1}
                  </span>
                </MarkerContent>
              </Marker>

              <Marker>
                <MarkerIcon>
                  <ShoppingBag
                    className="size-3.5"
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                </MarkerIcon>
                <MarkerContent>{cards.timeline.step2}</MarkerContent>
              </Marker>

              <Marker variant="separator">
                <MarkerContent>{cards.timeline.separator}</MarkerContent>
              </Marker>

              <Marker>
                <MarkerIcon>
                  <span className="text-green-emphasis">
                    <Activity
                      className="size-3.5"
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      aria-hidden="true"
                    />
                  </span>
                </MarkerIcon>
                <MarkerContent>
                  <span className="text-text-primary">
                    {cards.timeline.step3}
                  </span>
                </MarkerContent>
              </Marker>

              <Marker>
                <MarkerIcon>
                  <GitBranch
                    className="size-3.5"
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                </MarkerIcon>
                <MarkerContent>{cards.timeline.step4}</MarkerContent>
              </Marker>
            </div>
          </BentoCardFrame>
        </div>
      </div>
    </section>
  )
}
