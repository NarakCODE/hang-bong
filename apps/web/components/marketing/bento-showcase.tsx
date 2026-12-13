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
import { Card } from "@workspace/ui/components/ui/card"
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
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import {
  BENTO_REVENUE_SERIES,
  HERO_CUSTOMER_ROWS,
} from "@/components/marketing/demo-data"
import { cn } from "@/lib/utils"

const REVENUE_CHART_CONFIG = {
  usd: {
    label: "KHQR sales",
    color: "var(--chart-4)",
  },
} satisfies ChartConfig

const BRANCH_OPTIONS = [
  {
    id: "bkk1",
    name: "Phnom Penh · BKK1",
    meta: "14 orders open",
    currency: "USD · KHR",
  },
  {
    id: "siem-reap",
    name: "Siem Reap · Pub St",
    meta: "6 orders open",
    currency: "USD · KHR",
  },
  {
    id: "kampot",
    name: "Kampot · Riverfront",
    meta: "4 orders open",
    currency: "15m hold",
  },
] as const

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
    <div className={cn("flex flex-col", spanClassName)}>
      <div className="mb-2 flex h-6 items-center justify-between gap-2 px-0.5 text-body-mini-medium">
        <span className="inline-flex items-center gap-1.5 text-text-primary">
          <span className="text-text-tertiary" aria-hidden="true">
            {icon}
          </span>
          <span>{title}</span>
        </span>
        <span className="text-text-tertiary tabular-nums">{countLabel}</span>
      </div>
      <Card className="flex flex-1 flex-col justify-between rounded-xl border border-border-gray bg-bg-primary p-5 shadow-none">
        {children}
      </Card>
    </div>
  )
}

export function BentoShowcase() {
  const [selectedBranch, setSelectedBranch] = React.useState("bkk1")
  const [recoverySent, setRecoverySent] = React.useState(false)
  const [currencyView, setCurrencyView] = React.useState<"usd" | "khr">("usd")
  const [phoneInput, setPhoneInput] = React.useState("012 884 210")
  const [zoneInput, setZoneInput] = React.useState("Street 302, BKK1")

  const weeklyDisplay = currencyView === "usd" ? "$4,160" : "17,056,000 ៛"

  return (
    <section
      aria-labelledby="bento-heading"
      className="bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <Tag className="gap-2 border border-border-gray bg-bg-primary px-3 py-1 text-body-mini-regular text-text-secondary">
            <span className="font-medium text-text-primary">
              Zero per-order commission
            </span>
            <span>Keep 100% of every KHQR sale</span>
          </Tag>

          <h2
            id="bento-heading"
            className="mt-6 text-3xl font-medium tracking-tight text-balance sm:text-5xl"
          >
            <span className="block text-text-primary">Every commerce tool,</span>
            <span className="block text-text-secondary">
              built for Telegram chat.
            </span>
          </h2>

          <p className="mt-4 max-w-xl text-body-regular leading-relaxed text-pretty text-text-secondary sm:text-title-mini-regular sm:leading-relaxed">
            Bilingual Mini App checkouts, omnichannel conversations, customer
            CRM, and multi-branch dispatch working from one shared ledger.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-6">
          {/* Row 1: 3 cards x 2 cols */}
          <BentoCardFrame
            icon={<MessageSquare className="size-4" />}
            title="Omnichannel inbox"
            countLabel="4 channels"
            spanClassName="lg:col-span-2"
          >
            <BubbleGroup className="gap-2.5">
              <Bubble variant="secondary" align="start" position="single">
                <BubbleContent>
                  Paid via ABA KHQR, please deliver to BKK1 before 2pm.
                </BubbleContent>
                <BubbleFooter>Sophea Chan · Telegram</BubbleFooter>
              </Bubble>
              <Bubble variant="default" align="end" position="single">
                <BubbleContent>
                  Confirmed #1048. Sending via GrabExpress now.
                </BubbleContent>
                <BubbleFooter>Staff · 1m ago</BubbleFooter>
              </Bubble>
            </BubbleGroup>

            <div className="mt-5 flex items-center justify-between gap-2 border-t border-border-gray pt-3">
              <div className="flex items-center gap-2">
                <ChannelProviderIcon provider="telegram" className="size-4" />
                <ChannelProviderIcon provider="messenger" className="size-4" />
                <ChannelProviderIcon provider="instagram" className="size-4" />
                <ChannelProviderIcon provider="whatsapp" className="size-4" />
              </div>
              <Badge title="Auto-linked #1048" type="blue" size="small" />
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={<Users className="size-4" />}
            title="Customer CRM"
            countLabel="Auto-captured"
            spanClassName="lg:col-span-2"
          >
            <ul className="divide-y divide-border-gray">
              {HERO_CUSTOMER_ROWS.map((customer) => (
                <li
                  key={customer.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar alt={customer.name} size={28} />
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
              <span>Captured automatically on /start</span>
              <span className="tabular-nums">148 buyers</span>
            </div>
          </BentoCardFrame>

          <BentoCardFrame
            icon={<ShoppingBag className="size-4" />}
            title="Cart recovery"
            countLabel="15 min hold"
            spanClassName="lg:col-span-2"
          >
            <Empty className="p-2">
              <EmptyMedia variant="icon">
                <RotateCcw className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyHeader>
                <EmptyTitle>
                  {recoverySent
                    ? "Reminder sent to @darasok_kh"
                    : "Unpaid cart held"}
                </EmptyTitle>
                <EmptyDescription>
                  {recoverySent
                    ? "15-minute stock lock active with one-tap KHQR retry link."
                    : "Automated follow-up triggers when a buyer drops before scanning KHQR."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="flex-row justify-center gap-2">
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  onClick={() => setRecoverySent((prev) => !prev)}
                >
                  {recoverySent ? "Reset preview" : "Send reminder"}
                </Button>
              </EmptyContent>
            </Empty>
          </BentoCardFrame>

          {/* Row 2: 3 cards x 2 cols */}
          <BentoCardFrame
            icon={<GitBranch className="size-4" />}
            title="Branch routing"
            countLabel="Multi-branch"
            spanClassName="lg:col-span-2"
          >
            <RadioGroup
              value={selectedBranch}
              onValueChange={setSelectedBranch}
              aria-label="Select active branch preview"
              className="gap-2"
            >
              {BRANCH_OPTIONS.map((branch) => {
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
            icon={<Layers className="size-4" />}
            title="Checkout fields"
            countLabel="EN · KM"
            spanClassName="lg:col-span-2"
          >
            <FieldGroup className="gap-3">
              <Field>
                <FieldLabel htmlFor="bento-phone">Customer phone</FieldLabel>
                <Input
                  id="bento-phone"
                  value={phoneInput}
                  onChange={(event) => setPhoneInput(event.target.value)}
                  reserveFeedbackSpace={false}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="bento-zone">Delivery address</FieldLabel>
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
            icon={<Paperclip className="size-4" />}
            title="Dispatch & receipts"
            countLabel="Live states"
            spanClassName="lg:col-span-2"
          >
            <div className="flex flex-col gap-2">
              <Attachment state="done" size="sm" className="w-full">
                <AttachmentMedia variant="icon">
                  <Activity className="size-4" />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>ABA KHQR settled · #1048</AttachmentTitle>
                  <AttachmentDescription>
                    $24.50 verified automatically
                  </AttachmentDescription>
                </AttachmentContent>
              </Attachment>

              <Attachment state="processing" size="sm" className="w-full">
                <AttachmentMedia variant="icon">
                  <Layers className="size-4" />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>J&T Express waybill</AttachmentTitle>
                  <AttachmentDescription>
                    Syncing tracking link to chat
                  </AttachmentDescription>
                </AttachmentContent>
              </Attachment>

              <Attachment state="error" size="sm" className="w-full">
                <AttachmentMedia variant="icon">
                  <RotateCcw className="size-4" />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>15m hold expired · #1041</AttachmentTitle>
                  <AttachmentDescription>
                    Reserved SKU stock released
                  </AttachmentDescription>
                </AttachmentContent>
              </Attachment>
            </div>
          </BentoCardFrame>

          {/* Row 3: 4-col Actions + Revenue Chart & 2-col Order Timeline */}
          <BentoCardFrame
            icon={<BarChart3 className="size-4" />}
            title="Actions & daily sales"
            countLabel="USD · KHR"
            spanClassName="sm:col-span-2 lg:col-span-4"
          >
            <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
              <div className="flex flex-col gap-4 md:col-span-5">
                <div>
                  <p className="text-body-mini-regular text-text-tertiary">
                    7-day KHQR volume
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
                      <SegmentedTabs.List aria-label="Sales currency display">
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

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    mode="secondary"
                    size="small"
                    href="/signup?next=/onboarding"
                    iconStart="plus"
                  >
                    Create product
                  </Button>
                  <Button
                    mode="ghost"
                    size="small"
                    href="#channels"
                    iconStart="download"
                  >
                    Export CSV
                  </Button>
                  <Button
                    mode="dashed"
                    size="small"
                    href="#pricing"
                    iconEnd="arrow-right"
                  >
                    Compare plans
                  </Button>
                </div>
              </div>

              <div className="md:col-span-7">
                <ChartContainer
                  config={REVENUE_CHART_CONFIG}
                  className="aspect-auto h-48 w-full"
                >
                  <BarChart
                    data={[...BENTO_REVENUE_SERIES]}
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
            icon={<Activity className="size-4" />}
            title="Order timeline"
            countLabel="Real-time SSE"
            spanClassName="lg:col-span-2"
          >
            <div className="flex flex-col gap-3">
              <Marker>
                <MarkerIcon className="text-blue-emphasis">
                  <Users className="size-3.5" />
                </MarkerIcon>
                <MarkerContent className="text-text-primary">
                  Started @roastbkk1_bot
                </MarkerContent>
              </Marker>

              <Marker>
                <MarkerIcon>
                  <ShoppingBag className="size-3.5" />
                </MarkerIcon>
                <MarkerContent>Locked 2 items · 15m hold</MarkerContent>
              </Marker>

              <Marker variant="separator">
                <MarkerContent>Order #1048</MarkerContent>
              </Marker>

              <Marker>
                <MarkerIcon className="text-green-emphasis">
                  <Activity className="size-3.5" />
                </MarkerIcon>
                <MarkerContent className="text-text-primary">
                  ABA KHQR paid · $24.50
                </MarkerContent>
              </Marker>

              <Marker>
                <MarkerIcon>
                  <GitBranch className="size-3.5" />
                </MarkerIcon>
                <MarkerContent>Dispatched via GrabExpress</MarkerContent>
              </Marker>
            </div>
          </BentoCardFrame>
        </div>
      </div>
    </section>
  )
}
