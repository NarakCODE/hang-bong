"use client"

import * as React from "react"
import type {
  Currency,
  PaidSubscriptionPlanCode,
  StoreSubscriptionDto,
  SubscriptionBillingCycle,
  SubscriptionInvoiceDto,
  SubscriptionPlanCode,
  SubscriptionPlanDto,
} from "@hangbong/contracts"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  ArrowDownRight01Icon,
  ArrowUpRightIcon,
  BarChartIcon,
  CreditCardIcon,
  EyeIcon,
  Globe02Icon,
  InboxIcon,
  MinusSignIcon,
  PackageIcon,
  QrCodeIcon,
  RepeatIcon,
  Store01Icon,
  Tick02Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@workspace/ui/components/ui/popover"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import {
  buildPlanColumns,
  getWideTableColumnWidths,
  SUBSCRIPTION_PLAN_MATRIX_CATEGORIES,
  type PlanColumnModel,
  type PlanFeatureCategorySpec,
  type PlanFeatureCellValue,
  type PlanFeatureRowSpec,
  type PlanMatrixCategoryId,
} from "@/lib/billing-plan-matrix"
import { cn } from "@/lib/utils"

const CATEGORY_ICONS: Record<PlanMatrixCategoryId, IconSvgElement> = {
  store_management: Store01Icon,
  sales_channels: Globe02Icon,
  inbox_automation: InboxIcon,
  orders_inventory: PackageIcon,
  payments_delivery: CreditCardIcon,
  analytics_reporting: BarChartIcon,
  team_permissions: UserGroupIcon,
}

export interface SubscriptionPlanMatrixProps {
  heading?: string
  description?: string
  plans: readonly SubscriptionPlanDto[]
  subscription: StoreSubscriptionDto
  invoices: readonly SubscriptionInvoiceDto[]
  billingCycle: SubscriptionBillingCycle
  currency: Currency
  usdToKhrRate: number
  canManageBilling: boolean
  creatingPlan: PaidSubscriptionPlanCode | null
  onSelectPlan: (planCode: PaidSubscriptionPlanCode) => void
  onOpenInvoice: (invoice: SubscriptionInvoiceDto) => void
  categories?: readonly PlanFeatureCategorySpec[]
  headerControls?: React.ReactNode
  stickyTopClassName?: string
  className?: string
}

function resolveActionIcon(column: PlanColumnModel): React.ReactNode {
  switch (column.actionKind) {
    case "upgrade":
      return <HugeiconsIcon icon={ArrowUpRightIcon} strokeWidth={1.75} aria-hidden="true" />
    case "downgrade":
      return <HugeiconsIcon icon={ArrowDownRight01Icon} strokeWidth={1.75} aria-hidden="true" />
    case "renew":
      return <HugeiconsIcon icon={RepeatIcon} strokeWidth={1.75} aria-hidden="true" />
    case "pending_payment":
      return <HugeiconsIcon icon={QrCodeIcon} strokeWidth={1.75} aria-hidden="true" />
    case "pending_review":
      return <HugeiconsIcon icon={EyeIcon} strokeWidth={1.75} aria-hidden="true" />
    default:
      return undefined
  }
}

function PlanCtaButton({
  column,
  creatingPlan,
  onSelectPlan,
  onOpenInvoice,
}: {
  column: PlanColumnModel
  creatingPlan: PaidSubscriptionPlanCode | null
  onSelectPlan: (planCode: PaidSubscriptionPlanCode) => void
  onOpenInvoice: (invoice: SubscriptionInvoiceDto) => void
}) {
  const isLoading =
    column.plan.code !== "free" && creatingPlan === column.plan.code
  const icon = resolveActionIcon(column)

  const handleClick = () => {
    if (column.pendingInvoice) {
      onOpenInvoice(column.pendingInvoice)
      return
    }
    if (column.plan.code === "free") return
    onSelectPlan(column.plan.code)
  }

  return (
    <div className="flex flex-col">
      {isLoading || icon ? (
        <Button
          type="button"
          mode={column.ctaMode}
          iconStart={icon ?? <HugeiconsIcon icon={CreditCardIcon} strokeWidth={1.75} aria-hidden="true" />}
          loading={isLoading ? { isLoading: true } : undefined}
          disabled={column.ctaDisabled}
          aria-label={column.ctaAriaLabel}
          onClick={handleClick}
        >
          {column.ctaLabel}
        </Button>
      ) : (
        <Button
          type="button"
          mode={column.ctaMode}
          disabled={column.ctaDisabled}
          aria-label={column.ctaAriaLabel}
          onClick={handleClick}
        >
          {column.ctaLabel}
        </Button>
      )}
    </div>
  )
}

function FeatureLabelCell({
  row,
  compact,
}: {
  row: PlanFeatureRowSpec
  compact?: boolean
}) {
  return (
    <th
      scope="row"
      className={cn(
        "border-t border-border-gray py-2.5 pr-4 text-left align-middle font-normal",
        row.indented ? (compact ? "pl-7" : "pl-9") : "pl-4"
      )}
    >
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "inline max-w-full cursor-pointer text-left underline decoration-text-tertiary decoration-dotted underline-offset-4 transition-colors duration-150 ease-out hover:text-text-primary hover:decoration-text-secondary focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              row.indented
                ? "text-body-small-regular text-text-secondary"
                : "text-body-small-regular text-text-primary"
            )}
          >
            {row.label}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" side="top" sideOffset={6}>
          <PopoverHeader>
            <PopoverTitle>{row.label}</PopoverTitle>
            <PopoverDescription>{row.description}</PopoverDescription>
          </PopoverHeader>
        </PopoverContent>
      </Popover>
    </th>
  )
}

function FeatureValueCell({
  value,
  planName,
}: {
  value: PlanFeatureCellValue
  planName: string
}) {
  return (
    <td className="border-t border-l border-border-gray px-3 py-2.5 text-center align-middle">
      {value.kind === "boolean" ? (
        value.included ? (
          <span className="inline-flex items-center justify-center">
            <HugeiconsIcon icon={Tick02Icon} strokeWidth={1.75} aria-hidden="true" className="size-4 text-green-emphasis" />
            <span className="sr-only">Included in {planName}</span>
          </span>
        ) : (
          <span className="inline-flex items-center justify-center">
            <HugeiconsIcon icon={MinusSignIcon} strokeWidth={1.75} aria-hidden="true" className="size-4 text-text-tertiary" />
            <span className="sr-only">Not included in {planName}</span>
          </span>
        )
      ) : (
        <span className="text-body-small-medium text-text-primary tabular-nums">
          {value.label}
        </span>
      )}
    </td>
  )
}

function CategoryHeaderRow({
  category,
  colSpan,
  isFirst,
}: {
  category: PlanFeatureCategorySpec
  colSpan: number
  isFirst?: boolean
}) {
  const Icon = CATEGORY_ICONS[category.id]
  return (
    <tr className="bg-bg-secondary">
      <th
        scope="colgroup"
        colSpan={colSpan}
        className={cn(
          "px-4 py-3.5 text-left font-normal",
          !isFirst && "border-t border-border-gray"
        )}
      >
        <div className="flex items-center gap-3">
          <div
            data-slot="card"
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border-gray bg-control-bg text-text-primary"
          >
            <HugeiconsIcon icon={Icon} strokeWidth={1.75} aria-hidden="true" className="size-4" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-regular-medium text-text-primary">
              {category.title}
            </span>
            <span className="text-body-mini-regular text-text-secondary">
              {category.description}
            </span>
          </div>
        </div>
      </th>
    </tr>
  )
}

function PlanHeaderSummary({
  column,
  creatingPlan,
  onSelectPlan,
  onOpenInvoice,
}: {
  column: PlanColumnModel
  creatingPlan: PaidSubscriptionPlanCode | null
  onSelectPlan: (planCode: PaidSubscriptionPlanCode) => void
  onOpenInvoice: (invoice: SubscriptionInvoiceDto) => void
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-body-regular-medium text-text-primary">
            {column.plan.name}
          </span>
          {column.badgeTitle && column.badgeType ? (
            <Badge
              title={column.badgeTitle}
              type={column.badgeType}
              size="micro"
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
          <span className="text-title-mini-medium text-text-primary tabular-nums">
            {column.formattedPrice}
          </span>
          {column.periodSuffix ? (
            <span className="text-body-mini-regular text-text-tertiary">
              {column.periodSuffix}
            </span>
          ) : null}
        </div>
        {column.helperNote ? (
          <span className="truncate text-body-micro-regular text-text-tertiary tabular-nums">
            {column.helperNote}
          </span>
        ) : null}
      </div>
      <PlanCtaButton
        column={column}
        creatingPlan={creatingPlan}
        onSelectPlan={onSelectPlan}
        onOpenInvoice={onOpenInvoice}
      />
    </div>
  )
}

export function SubscriptionPlanMatrix({
  heading = "Compare subscription plans",
  description = "Transparent limits across every store, channel, payment rail, and team seat.",
  plans,
  subscription,
  invoices,
  billingCycle,
  currency,
  usdToKhrRate,
  canManageBilling,
  creatingPlan,
  onSelectPlan,
  onOpenInvoice,
  categories = SUBSCRIPTION_PLAN_MATRIX_CATEGORIES,
  headerControls,
  stickyTopClassName = "top-13",
  className,
}: SubscriptionPlanMatrixProps) {
  const columns = React.useMemo(
    () =>
      buildPlanColumns({
        plans,
        subscription,
        invoices,
        billingCycle,
        currency,
        usdToKhrRate,
        canManageBilling,
        creatingPlan,
      }),
    [
      billingCycle,
      canManageBilling,
      creatingPlan,
      currency,
      invoices,
      plans,
      subscription,
      usdToKhrRate,
    ]
  )

  const defaultCompactPlanCode = React.useMemo<SubscriptionPlanCode>(() => {
    const withPending = columns.find((col) => Boolean(col.pendingInvoice))
    if (withPending) return withPending.plan.code
    const current = columns.find((col) => col.isCurrent)
    if (current) return current.plan.code
    return columns[0]?.plan.code ?? "free"
  }, [columns])

  const [selectedPlanCode, setSelectedPlanCode] =
    React.useState<SubscriptionPlanCode>(defaultCompactPlanCode)

  const activeCompactColumn =
    columns.find((col) => col.plan.code === selectedPlanCode) ??
    columns[0] ??
    null

  if (columns.length === 0) return null

  const { featurePercent, planPercent } = getWideTableColumnWidths(
    columns.length
  )

  return (
    <section
      aria-labelledby="subscription-plan-matrix-heading"
      className={cn(
        "mx-auto flex w-full max-w-6xl flex-col gap-6 @container/pricing",
        className
      )}
    >
      <div className="mx-auto flex max-w-xl flex-col items-center gap-2 text-center">
        <h2
          id="subscription-plan-matrix-heading"
          className="text-title-small-medium text-text-primary"
        >
          {heading}
        </h2>
        <p className="text-body-small-regular text-text-secondary">
          {description}
        </p>
        {headerControls ? (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {headerControls}
          </div>
        ) : null}
      </div>

      <Card
        padding="none"
        className="overflow-clip border border-border-gray shadow-none"
      >
        <div className="hidden @3xl/pricing:block">
          <table className="w-full table-fixed border-separate border-spacing-0 text-left">
            <colgroup>
              <col style={{ width: `${featurePercent}%` }} />
              {columns.map((col) => (
                <col key={col.plan.code} style={{ width: `${planPercent}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th
                  scope="col"
                  className={cn(
                    "sticky z-10 border-b border-border-gray bg-bg-primary px-4 py-4 text-left align-bottom font-normal",
                    stickyTopClassName
                  )}
                >
                  <div className="flex flex-col gap-1">
                    <span className="text-body-small-medium text-text-primary">
                      Features
                    </span>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      1 USD = {usdToKhrRate.toLocaleString("en-US")} KHR
                    </span>
                  </div>
                </th>
                {columns.map((col) => (
                  <th
                    key={col.plan.code}
                    scope="col"
                    className={cn(
                      "sticky z-10 border-b border-l border-border-gray bg-bg-primary px-4 py-4 text-left align-top font-normal",
                      stickyTopClassName
                    )}
                  >
                    <PlanHeaderSummary
                      column={col}
                      creatingPlan={creatingPlan}
                      onSelectPlan={onSelectPlan}
                      onOpenInvoice={onOpenInvoice}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {categories.map((category, categoryIdx) => (
                <React.Fragment key={category.id}>
                  <CategoryHeaderRow
                    category={category}
                    colSpan={columns.length + 1}
                    isFirst={categoryIdx === 0}
                  />
                  {category.rows.map((row) => (
                    <tr
                      key={row.id}
                      className="transition-none hover:bg-brand-tint-subtle"
                    >
                      <FeatureLabelCell row={row} />
                      {columns.map((col) => (
                        <FeatureValueCell
                          key={`${row.id}-${col.plan.code}`}
                          value={row.resolve(col.plan)}
                          planName={col.plan.name}
                        />
                      ))}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {activeCompactColumn ? (
          <div className="@3xl/pricing:hidden">
            <div
              className={cn(
                "sticky z-10 flex flex-col gap-3 border-b border-border-gray bg-bg-primary px-4 py-3.5",
                stickyTopClassName
              )}
            >
              <div className="flex justify-center">
                <div className="inline-flex max-w-full rounded-lg bg-bg-secondary p-1">
                  <SegmentedTabs.Root
                    size="small"
                    value={activeCompactColumn.plan.code}
                    onValueChange={(next) =>
                      setSelectedPlanCode(next as SubscriptionPlanCode)
                    }
                  >
                    <SegmentedTabs.List aria-label="Select subscription plan">
                      {columns.map((col) => (
                        <SegmentedTabs.Trigger
                          key={col.plan.code}
                          value={col.plan.code}
                        >
                          {col.plan.name}
                        </SegmentedTabs.Trigger>
                      ))}
                    </SegmentedTabs.List>
                  </SegmentedTabs.Root>
                </div>
              </div>

              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-body-regular-medium text-text-primary">
                      {activeCompactColumn.plan.name}
                    </span>
                    {activeCompactColumn.badgeTitle &&
                    activeCompactColumn.badgeType ? (
                      <Badge
                        title={activeCompactColumn.badgeTitle}
                        type={activeCompactColumn.badgeType}
                        size="micro"
                      />
                    ) : null}
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-title-mini-medium text-text-primary tabular-nums">
                      {activeCompactColumn.formattedPrice}
                    </span>
                    {activeCompactColumn.periodSuffix ? (
                      <span className="text-body-mini-regular text-text-tertiary">
                        {activeCompactColumn.periodSuffix}
                      </span>
                    ) : null}
                  </div>
                </div>
                <span className="shrink-0 text-right text-body-micro-regular text-text-tertiary tabular-nums">
                  {activeCompactColumn.helperNote ??
                    `1 USD = ${usdToKhrRate.toLocaleString("en-US")} KHR`}
                </span>
              </div>

              <PlanCtaButton
                column={activeCompactColumn}
                creatingPlan={creatingPlan}
                onSelectPlan={onSelectPlan}
                onOpenInvoice={onOpenInvoice}
              />
            </div>

            <table className="w-full table-fixed border-separate border-spacing-0 text-left">
              <colgroup>
                <col style={{ width: "55%" }} />
                <col style={{ width: "45%" }} />
              </colgroup>
              <thead className="sr-only">
                <tr>
                  <th scope="col">Feature</th>
                  <th scope="col">{activeCompactColumn.plan.name}</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((category, categoryIdx) => (
                  <React.Fragment key={category.id}>
                    <CategoryHeaderRow
                      category={category}
                      colSpan={2}
                      isFirst={categoryIdx === 0}
                    />
                    {category.rows.map((row) => (
                      <tr
                        key={row.id}
                        className="transition-none hover:bg-brand-tint-subtle"
                      >
                        <FeatureLabelCell row={row} compact />
                        <FeatureValueCell
                          value={row.resolve(activeCompactColumn.plan)}
                          planName={activeCompactColumn.plan.name}
                        />
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
    </section>
  )
}
