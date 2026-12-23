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
import {
  RiArrowRightDownLine,
  RiArrowRightUpLine,
  RiBankCardLine,
  RiBarChartLine,
  RiBox3Line,
  RiCheckLine,
  RiEyeLine,
  RiGlobalLine,
  RiGroupLine,
  RiInboxLine,
  RiQrCodeLine,
  RiRefreshLine,
  RiStore2Line,
  RiSubtractLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import {
  Popover,
  PopoverHeader,
  PopoverTrigger,
} from "@workspace/ui/components/base/popover/popover"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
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
import { chipColor } from "@/lib/chip-color"

const CATEGORY_ICONS: Record<PlanMatrixCategoryId, RemixiconComponentType> = {
  store_management: RiStore2Line,
  sales_channels: RiGlobalLine,
  inbox_automation: RiInboxLine,
  orders_inventory: RiBox3Line,
  payments_delivery: RiBankCardLine,
  analytics_reporting: RiBarChartLine,
  team_permissions: RiGroupLine,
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

function resolveActionIcon(
  column: PlanColumnModel
): RemixiconComponentType | undefined {
  switch (column.actionKind) {
    case "upgrade":
      return RiArrowRightUpLine
    case "downgrade":
      return RiArrowRightDownLine
    case "renew":
      return RiRefreshLine
    case "pending_payment":
      return RiQrCodeLine
    case "pending_review":
      return RiEyeLine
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
      <LoadingButton
        variant={column.ctaMode}
        size="small"
        leadingIcon={icon}
        isLoading={isLoading}
        type="button"
        disabled={column.ctaDisabled}
        aria-label={column.ctaAriaLabel}
        onClick={handleClick}
      >
        {column.ctaLabel}
      </LoadingButton>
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
      className={cx(
        "border-t border-border-button-default py-2.5 pr-4 text-left align-middle font-normal",
        row.indented ? (compact ? "pl-7" : "pl-9") : "pl-4"
      )}
    >
      <PopoverTrigger>
        <button
          type="button"
          className={cx(
            "inline max-w-full cursor-pointer text-left underline decoration-text-tertiary decoration-dotted underline-offset-4 transition-colors duration-150 ease-out hover:text-text-primary hover:decoration-text-secondary focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none",
            row.indented
              ? "text-body-regular text-text-secondary"
              : "text-body-regular text-text-primary"
          )}
        >
          {row.label}
        </button>
        <Popover
          placement="top start"
          offset={6}
          className="w-72"
          dialogClassName="p-2"
        >
          <PopoverHeader title={row.label} description={row.description} />
        </Popover>
      </PopoverTrigger>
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
    <td className="border-t border-l border-border-button-default px-3 py-2.5 text-center align-middle">
      {value.kind === "boolean" ? (
        value.included ? (
          <span className="inline-flex items-center justify-center">
            <RiCheckLine
              aria-hidden="true"
              className="size-4 text-status-lime-text"
            />
            <span className="sr-only">Included in {planName}</span>
          </span>
        ) : (
          <span className="inline-flex items-center justify-center">
            <RiSubtractLine
              aria-hidden="true"
              className="size-4 text-text-tertiary"
            />
            <span className="sr-only">Not included in {planName}</span>
          </span>
        )
      ) : (
        <span className="text-body-medium text-text-primary tabular-nums">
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
    <tr className="bg-background-secondary-default">
      <th
        scope="colgroup"
        colSpan={colSpan}
        className={cx(
          "px-4 py-3.5 text-left font-normal",
          !isFirst && "border-t border-border-button-default"
        )}
      >
        <div className="flex items-center gap-3">
          <div
            data-slot="card"
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border-button-default bg-background-full text-text-primary"
          >
            <Icon aria-hidden="true" className="size-4" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-headline-medium text-text-primary">
              {category.title}
            </span>
            <span className="text-body-2-regular text-text-secondary">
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
          <span className="truncate text-headline-medium text-text-primary">
            {column.plan.name}
          </span>
          {column.badgeTitle && column.badgeType ? (
            <Chip variant="caption" color={chipColor(column.badgeType)}>
              {column.badgeTitle}
            </Chip>
          ) : null}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
          <span className="text-title-3-medium text-text-primary tabular-nums">
            {column.formattedPrice}
          </span>
          {column.periodSuffix ? (
            <span className="text-body-2-regular text-text-tertiary">
              {column.periodSuffix}
            </span>
          ) : null}
        </div>
        {column.helperNote ? (
          <span className="truncate text-caption-1-regular text-text-tertiary tabular-nums">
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
      className={cx(
        "@container/pricing mx-auto flex w-full max-w-6xl flex-col gap-6",
        className
      )}
    >
      <div className="mx-auto flex max-w-xl flex-col items-center gap-2 text-center">
        <h2
          id="subscription-plan-matrix-heading"
          className="text-title-1-medium text-text-primary"
        >
          {heading}
        </h2>
        <p className="text-body-regular text-text-secondary">{description}</p>
        {headerControls ? (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {headerControls}
          </div>
        ) : null}
      </div>

      <div className="overflow-clip rounded-3xl border border-border-button-default bg-background-full">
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
                  className={cx(
                    "sticky z-10 border-b border-border-button-default bg-background-full px-4 py-4 text-left align-bottom font-normal",
                    stickyTopClassName
                  )}
                >
                  <div className="flex flex-col gap-1">
                    <span className="text-body-medium text-text-primary">
                      Features
                    </span>
                    <span className="text-body-2-regular text-text-tertiary tabular-nums">
                      1 USD = {usdToKhrRate.toLocaleString("en-US")} KHR
                    </span>
                  </div>
                </th>
                {columns.map((col) => (
                  <th
                    key={col.plan.code}
                    scope="col"
                    className={cx(
                      "sticky z-10 border-b border-l border-border-button-default bg-background-full px-4 py-4 text-left align-top font-normal",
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
                      className="transition-none hover:bg-background-secondary-default"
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
              className={cx(
                "sticky z-10 flex flex-col gap-3 border-b border-border-button-default bg-background-full px-4 py-3.5",
                stickyTopClassName
              )}
            >
              <div className="flex justify-center">
                <div className="inline-flex max-w-full rounded-lg bg-background-secondary-default p-1">
                  <SegmentedControl
                    aria-label="Select subscription plan"
                    selectedKeys={[activeCompactColumn.plan.code]}
                    onSelectionChange={(keys) => {
                      const [next] = keys
                      if (next != null)
                        setSelectedPlanCode(next as SubscriptionPlanCode)
                    }}
                  >
                    {columns.map((col) => (
                      <SegmentedControlItem
                        key={col.plan.code}
                        id={col.plan.code}
                      >
                        {col.plan.name}
                      </SegmentedControlItem>
                    ))}
                  </SegmentedControl>
                </div>
              </div>

              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-headline-medium text-text-primary">
                      {activeCompactColumn.plan.name}
                    </span>
                    {activeCompactColumn.badgeTitle &&
                    activeCompactColumn.badgeType ? (
                      <Chip
                        variant="caption"
                        color={chipColor(activeCompactColumn.badgeType)}
                      >
                        {activeCompactColumn.badgeTitle}
                      </Chip>
                    ) : null}
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-title-3-medium text-text-primary tabular-nums">
                      {activeCompactColumn.formattedPrice}
                    </span>
                    {activeCompactColumn.periodSuffix ? (
                      <span className="text-body-2-regular text-text-tertiary">
                        {activeCompactColumn.periodSuffix}
                      </span>
                    ) : null}
                  </div>
                </div>
                <span className="shrink-0 text-right text-caption-1-regular text-text-tertiary tabular-nums">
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
                        className="transition-none hover:bg-background-secondary-default"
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
      </div>
    </section>
  )
}
