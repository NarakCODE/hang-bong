"use client"

import * as React from "react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Card } from "@workspace/ui/components/ui/card"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { Separator } from "@workspace/ui/components/ui/separator"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { formatMoney } from "@/lib/hangbong-types"
import { computeSkuMargins } from "@/lib/static-mvp-helpers"
import { useStaticMvp } from "@/lib/static-mvp-store"
import { cn } from "@/lib/utils"

type AnalyticsTimeframe = "1d" | "7d" | "30d"

const TIMEFRAME_OPTIONS: ReadonlyArray<{
  value: AnalyticsTimeframe
  label: string
  days: number
  scaleFactor: number
}> = [
  { value: "1d", label: "Today", days: 1, scaleFactor: 0.08 },
  { value: "7d", label: "Last 7 days", days: 7, scaleFactor: 0.32 },
  { value: "30d", label: "Last 30 days", days: 30, scaleFactor: 1 },
]

const SEED_SKU_LINES: ReadonlyArray<{
  sku: string
  productName: string
  variantTitle: string
  quantity: number
  unitPriceMinor: number
  unitCostMinor: number
}> = [
  {
    sku: "MK-ARB-500",
    productName: "Mondulkiri Arabica Roast",
    variantTitle: "500g Whole Bean",
    quantity: 48,
    unitPriceMinor: 1200,
    unitCostMinor: 620,
  },
  {
    sku: "MTC-OAT-L",
    productName: "Iced Matcha Oat Latte",
    variantTitle: "Large 22oz",
    quantity: 112,
    unitPriceMinor: 390,
    unitCostMinor: 145,
  },
  {
    sku: "DRP-WHT-01",
    productName: "Ceramic Pour-Over Dripper",
    variantTitle: "Matte White",
    quantity: 22,
    unitPriceMinor: 1900,
    unitCostMinor: 850,
  },
  {
    sku: "KP-PEP-250",
    productName: "Kampot Red Peppercorn",
    variantTitle: "250g Glass Jar",
    quantity: 34,
    unitPriceMinor: 950,
    unitCostMinor: 430,
  },
  {
    sku: "CBM-BTL-500",
    productName: "Cold Brew Concentrate",
    variantTitle: "500ml Bottle",
    quantity: 41,
    unitPriceMinor: 750,
    unitCostMinor: 310,
  },
]

export default function AnalyticsPage() {
  const { orders, products, currency, locale, activeStore } = useHangBong()
  const { posOrders, branches, customers, getVariantCostMinor } = useStaticMvp()

  const [timeframe, setTimeframe] = React.useState<AnalyticsTimeframe>("30d")
  const [branchFilter, setBranchFilter] = React.useState<string>("all")
  const [nowMs] = React.useState(() => Date.now())

  const activeTimeframe =
    TIMEFRAME_OPTIONS.find((item) => item.value === timeframe) ??
    TIMEFRAME_OPTIONS[2]!

  const selectedBranches = React.useMemo(
    () =>
      branchFilter === "all"
        ? branches
        : branches.filter((branch) => branch.id === branchFilter),
    [branches, branchFilter]
  )

  const branchShareRatio = React.useMemo(() => {
    const totalAll = branches.reduce((sum, b) => sum + b.monthlyRevenueMinor, 0)
    const totalSel = selectedBranches.reduce(
      (sum, b) => sum + b.monthlyRevenueMinor,
      0
    )
    if (totalAll <= 0) return 1
    return totalSel / totalAll
  }, [branches, selectedBranches])

  const includesPrimaryBranch =
    branchFilter === "all" ||
    branchFilter === activeStore.id ||
    branchFilter === branches[0]?.id

  const variantLookup = React.useMemo(() => {
    const map = new Map<
      string,
      { sku: string; productId: string; priceMinor: number }
    >()
    for (const product of products) {
      for (const variant of product.variants) {
        map.set(variant.id, {
          sku: variant.sku,
          productId: product.id,
          priceMinor: variant.priceMinor,
        })
      }
    }
    return map
  }, [products])

  const metrics = React.useMemo(() => {
    const cutoffMs = nowMs - activeTimeframe.days * 86_400_000

    const eligibleLiveOrders = includesPrimaryBranch
      ? orders.filter((order) => {
          if (order.status === "rejected" || order.status === "expired") {
            return false
          }
          const ts = Date.parse(order.createdAt)
          return Number.isNaN(ts) || ts >= cutoffMs
        })
      : []

    const eligiblePosOrders = includesPrimaryBranch
      ? posOrders.filter((order) => {
          const ts = Date.parse(order.createdAt)
          return Number.isNaN(ts) || ts >= cutoffMs
        })
      : []

    const branchBaselineRevenue = Math.round(
      selectedBranches.reduce((sum, b) => sum + b.monthlyRevenueMinor, 0) *
        activeTimeframe.scaleFactor
    )
    const branchBaselineCogs = Math.round(
      selectedBranches.reduce((sum, b) => sum + b.monthlyCogsMinor, 0) *
        activeTimeframe.scaleFactor
    )

    const liveGross = eligibleLiveOrders.reduce(
      (sum, order) => sum + order.subtotalMinor,
      0
    )
    const liveRefunds = eligibleLiveOrders.reduce(
      (sum, order) => sum + (order.refundedMinor ?? 0),
      0
    )
    const liveCogs = eligibleLiveOrders.reduce((sum, order) => {
      return (
        sum +
        order.items.reduce((lineSum, item) => {
          const cost =
            item.productId && item.variantId
              ? getVariantCostMinor(
                  item.productId,
                  item.variantId,
                  item.unitPriceMinor
                )
              : Math.round(item.unitPriceMinor * 0.48)
          return lineSum + cost * item.quantity
        }, 0)
      )
    }, 0)

    const posGross = eligiblePosOrders.reduce(
      (sum, order) => sum + order.subtotalMinor,
      0
    )
    const posDiscounts = eligiblePosOrders.reduce(
      (sum, order) => sum + order.discountMinor,
      0
    )
    const posCogs = eligiblePosOrders.reduce(
      (sum, order) =>
        sum +
        order.items.reduce(
          (lineSum, item) => lineSum + item.unitCostMinor * item.quantity,
          0
        ),
      0
    )

    const grossSalesMinor = branchBaselineRevenue + liveGross + posGross
    const discountsMinor =
      posDiscounts + Math.round(branchBaselineRevenue * 0.045)
    const refundsMinor =
      liveRefunds + Math.round(branchBaselineRevenue * 0.018)
    const netRevenueMinor = Math.max(
      0,
      grossSalesMinor - discountsMinor - refundsMinor
    )
    const cogsMinor = branchBaselineCogs + liveCogs + posCogs
    const grossProfitMinor = netRevenueMinor - cogsMinor
    const grossMarginPct =
      netRevenueMinor > 0 ? (grossProfitMinor / netRevenueMinor) * 100 : 0
    const cogsSharePct =
      netRevenueMinor > 0 ? (cogsMinor / netRevenueMinor) * 100 : 0

    // Build combined SKU margin lines (real orders + POS + scaled baseline)
    const combinedLines: Array<{
      sku: string
      productName: string
      variantTitle: string
      quantity: number
      unitPriceMinor: number
      unitCostMinor: number
    }> = []

    for (const order of eligibleLiveOrders) {
      for (const item of order.items) {
        const meta = item.variantId ? variantLookup.get(item.variantId) : null
        const sku =
          meta?.sku ??
          item.name
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, "-")
            .slice(0, 10)
        const unitCostMinor =
          item.productId && item.variantId
            ? getVariantCostMinor(
                item.productId,
                item.variantId,
                item.unitPriceMinor
              )
            : Math.round(item.unitPriceMinor * 0.48)
        combinedLines.push({
          sku,
          productName: item.name,
          variantTitle: item.variantTitle || "Standard",
          quantity: item.quantity,
          unitPriceMinor: item.unitPriceMinor,
          unitCostMinor,
        })
      }
    }

    for (const order of eligiblePosOrders) {
      for (const item of order.items) {
        combinedLines.push({
          sku: item.sku,
          productName: item.name,
          variantTitle: item.variantTitle,
          quantity: item.quantity,
          unitPriceMinor: item.unitPriceMinor,
          unitCostMinor: item.unitCostMinor,
        })
      }
    }

    if (
      combinedLines.length === 0 &&
      products.length === 0 &&
      activeStore.businessType === "food_beverage"
    ) {
      const seedFactor = activeTimeframe.scaleFactor * branchShareRatio
      for (const seed of SEED_SKU_LINES) {
        const qty = Math.max(1, Math.round(seed.quantity * seedFactor))
        combinedLines.push({
          ...seed,
          quantity: qty,
        })
      }
    }

    const skuMargins = computeSkuMargins(combinedLines)

    return {
      grossSalesMinor,
      discountsMinor,
      refundsMinor,
      netRevenueMinor,
      cogsMinor,
      grossProfitMinor,
      grossMarginPct,
      cogsSharePct,
      skuMargins,
    }
  }, [
    activeStore.businessType,
    activeTimeframe,
    branchShareRatio,
    getVariantCostMinor,
    includesPrimaryBranch,
    nowMs,
    orders,
    posOrders,
    products.length,
    selectedBranches,
    variantLookup,
  ])

  const retention = React.useMemo(() => {
    const activeCustomers = customers.filter((c) => !c.isBlacklisted)
    const total = activeCustomers.length
    const oneOrder = activeCustomers.filter((c) => c.orderCount <= 1).length
    const twoToFour = activeCustomers.filter(
      (c) => c.orderCount >= 2 && c.orderCount <= 4
    ).length
    const fivePlus = activeCustomers.filter((c) => c.orderCount >= 5).length
    const repeatCount = twoToFour + fivePlus
    const newCount = oneOrder
    const repeatRatePct = total > 0 ? (repeatCount / total) * 100 : 0
    return {
      total,
      newCount,
      repeatCount,
      repeatRatePct,
      oneOrder,
      twoToFour,
      fivePlus,
    }
  }, [customers])

  const branchRows = React.useMemo(() => {
    return branches.map((branch) => {
      const revenueMinor = Math.round(
        branch.monthlyRevenueMinor * activeTimeframe.scaleFactor
      )
      const cogsMinor = Math.round(
        branch.monthlyCogsMinor * activeTimeframe.scaleFactor
      )
      const grossProfitMinor = revenueMinor - cogsMinor
      const marginPct =
        revenueMinor > 0 ? (grossProfitMinor / revenueMinor) * 100 : 0
      return {
        id: branch.id,
        name: branch.name,
        location: branch.location,
        revenueMinor,
        cogsMinor,
        grossProfitMinor,
        marginPct,
      }
    })
  }, [branches, activeTimeframe.scaleFactor])

  const consolidatedTotals = React.useMemo(() => {
    const revenueMinor = branchRows.reduce((sum, b) => sum + b.revenueMinor, 0)
    const cogsMinor = branchRows.reduce((sum, b) => sum + b.cogsMinor, 0)
    const grossProfitMinor = revenueMinor - cogsMinor
    const marginPct =
      revenueMinor > 0 ? (grossProfitMinor / revenueMinor) * 100 : 0
    return { revenueMinor, cogsMinor, grossProfitMinor, marginPct }
  }, [branchRows])

  const activeBranchLabel =
    branchFilter === "all"
      ? "All branches (Consolidated)"
      : (branches.find((b) => b.id === branchFilter)?.name ??
        "All branches (Consolidated)")

  const waterfallRows = [
    {
      label: "Gross sales",
      amountMinor: metrics.grossSalesMinor,
      pct: metrics.grossSalesMinor > 0 ? 100 : 0,
      fill: "bg-fill-primary",
      prefix: "",
      tone: "text-text-primary",
    },
    {
      label: "Discounts & promotions",
      amountMinor: metrics.discountsMinor,
      pct:
        metrics.grossSalesMinor > 0
          ? (metrics.discountsMinor / metrics.grossSalesMinor) * 100
          : 0,
      fill: "bg-fill-amber",
      prefix: "-",
      tone: "text-amber-emphasis",
    },
    {
      label: "Refunds",
      amountMinor: metrics.refundsMinor,
      pct:
        metrics.grossSalesMinor > 0
          ? (metrics.refundsMinor / metrics.grossSalesMinor) * 100
          : 0,
      fill: "bg-fill-red",
      prefix: "-",
      tone: "text-red-emphasis",
    },
    {
      label: "Cost of goods (COGS)",
      amountMinor: metrics.cogsMinor,
      pct:
        metrics.grossSalesMinor > 0
          ? (metrics.cogsMinor / metrics.grossSalesMinor) * 100
          : 0,
      fill: "bg-fill-secondary",
      prefix: "-",
      tone: "text-text-secondary",
    },
    {
      label: "Net gross profit",
      amountMinor: Math.max(0, metrics.grossProfitMinor),
      pct:
        metrics.grossSalesMinor > 0
          ? (Math.max(0, metrics.grossProfitMinor) / metrics.grossSalesMinor) *
            100
          : 0,
      fill: "bg-fill-green",
      prefix: "",
      tone: "text-green-emphasis",
    },
  ]

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1
          className={cn(
            "text-title-mini-medium text-text-primary",
            locale === "km" && "leading-relaxed"
          )}
        >
          {locale === "km"
            ? "របាយការណ៍ប្រាក់ចំណេញ និងការរក្សាអតិថិជន"
            : "Profit margin & retention analytics"}
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              size="small"
              aria-label="Select analytics timeframe"
              className="min-w-32 justify-between"
            >
              {activeTimeframe.label}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={180}>
              <Dropdown.RadioGroup
                value={timeframe}
                onValueChange={(next) =>
                  setTimeframe(next as AnalyticsTimeframe)
                }
              >
                {TIMEFRAME_OPTIONS.map((item) => (
                  <Dropdown.RadioItem key={item.value} value={item.value}>
                    {item.label}
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>

          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              size="small"
              aria-label="Filter analytics branch"
              className="min-w-48 justify-between"
            >
              {activeBranchLabel}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={240}>
              <Dropdown.RadioGroup
                value={branchFilter}
                onValueChange={setBranchFilter}
              >
                <Dropdown.RadioItem value="all">
                  All branches (Consolidated)
                </Dropdown.RadioItem>
                {branches.map((branch) => (
                  <Dropdown.RadioItem key={branch.id} value={branch.id}>
                    {branch.name}
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-none border border-border-gray flex flex-col gap-1 p-4">
          <span className="text-body-mini-medium text-text-secondary">
            Gross revenue
          </span>
          <span className="text-title-small-medium text-text-primary tabular-nums">
            {formatMoney(metrics.grossSalesMinor, currency)}
          </span>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
            Net {formatMoney(metrics.netRevenueMinor, currency)} after discounts
          </span>
        </Card>

        <Card className="shadow-none border border-border-gray flex flex-col gap-1 p-4">
          <span className="text-body-mini-medium text-text-secondary">
            Cost of goods (COGS)
          </span>
          <span className="text-title-small-medium text-text-primary tabular-nums">
            {formatMoney(metrics.cogsMinor, currency)}
          </span>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
            {metrics.cogsSharePct.toFixed(1)}% of net revenue
          </span>
        </Card>

        <Card className="shadow-none border border-border-gray flex flex-col gap-1 p-4">
          <span className="text-body-mini-medium text-text-secondary">
            Gross profit & margin
          </span>
          <span
            className={cn(
              "text-title-small-medium tabular-nums",
              metrics.grossProfitMinor >= 0
                ? "text-green-emphasis"
                : "text-red-emphasis"
            )}
          >
            {formatMoney(metrics.grossProfitMinor, currency)}
          </span>
          <span className="text-body-mini-regular text-green-emphasis tabular-nums">
            {metrics.grossMarginPct.toFixed(1)}% gross margin
          </span>
        </Card>

        <Card className="shadow-none border border-border-gray flex flex-col gap-1 p-4">
          <span className="text-body-mini-medium text-text-secondary">
            Repeat customer rate
          </span>
          <span className="text-title-small-medium text-text-primary tabular-nums">
            {retention.repeatRatePct.toFixed(1)}%
          </span>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
            {retention.repeatCount} of {retention.total} active buyers
          </span>
        </Card>
      </div>

      {/* Profit margin waterfall / breakdown */}
      <Card className="shadow-none border border-border-gray flex flex-col gap-4 p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            Profit margin waterfall
          </h2>
          <span className="text-body-mini-regular text-text-secondary tabular-nums">
            {activeTimeframe.label} · {activeBranchLabel}
          </span>
        </div>

        <div className="flex flex-col gap-3.5">
          {waterfallRows.map((row) => (
            <div key={row.label} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-body-small-regular text-text-primary">
                  {row.label}
                </span>
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  <span className="text-body-mini-regular text-text-tertiary">
                    {row.pct.toFixed(1)}%
                  </span>
                  <span className={cn("text-body-small-medium", row.tone)}>
                    {row.prefix}
                    {formatMoney(row.amountMinor, currency)}
                  </span>
                </div>
              </div>
              <LinearProgress
                value={row.pct}
                size="md"
                fill={row.fill}
                label={row.label}
              />
            </div>
          ))}
        </div>
      </Card>

      {/* Top-selling SKU breakdown */}
      <Card className="shadow-none border border-border-gray flex flex-col gap-4 p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            Top-selling SKU breakdown
          </h2>
          <span className="text-body-mini-regular text-text-secondary tabular-nums">
            {metrics.skuMargins.length} SKUs ranked by revenue
          </span>
        </div>

        {metrics.skuMargins.length === 0 ? (
          <EmptyState
            size="inline"
            icon="chart-line"
            title="No SKU sales in this period"
            description="Completed Telegram and Counter POS orders populate unit margins here."
          />
        ) : (
          <>
            <div className="divide-y divide-border-gray sm:hidden">
              {metrics.skuMargins.map((row) => (
                <div
                  key={row.sku}
                  className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-body-small-medium text-text-primary">
                      {row.productName}
                    </span>
                    <Badge
                      title={`${row.marginPercent.toFixed(1)}%`}
                      type={row.marginPercent >= 45 ? "green" : "amber"}
                      size="micro"
                      className="tabular-nums"
                    />
                  </div>
                  <span className="font-mono text-body-mini-regular text-text-tertiary">
                    {row.sku} · {row.variantTitle}
                  </span>
                  <div className="flex items-center justify-between text-body-mini-regular text-text-secondary tabular-nums">
                    <span>{row.unitsSold} sold</span>
                    <span>Rev {formatMoney(row.revenueMinor, currency)}</span>
                    <span className="text-green-emphasis">
                      Profit {formatMoney(row.grossProfitMinor, currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="w-[14%] px-3 py-2 font-medium">SKU</th>
                    <th className="w-[26%] px-3 py-2 font-medium">
                      Product & variant
                    </th>
                    <th className="w-[10%] px-3 py-2 text-right font-medium">
                      Units
                    </th>
                    <th className="w-[13%] px-3 py-2 text-right font-medium">
                      Revenue
                    </th>
                    <th className="w-[13%] px-3 py-2 text-right font-medium">
                      COGS
                    </th>
                    <th className="w-[13%] px-3 py-2 text-right font-medium">
                      Gross profit
                    </th>
                    <th className="w-[11%] px-3 py-2 text-right font-medium">
                      Margin
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {metrics.skuMargins.map((row) => (
                    <tr
                      key={row.sku}
                      className="transition-none hover:bg-control-hover/40"
                    >
                      <td className="px-3 py-2.5 font-mono text-body-mini-medium text-text-secondary">
                        <span className="block truncate">{row.sku}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {row.productName}
                          </span>
                          <span className="truncate text-body-mini-regular text-text-tertiary">
                            {row.variantTitle}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right text-body-small-regular whitespace-nowrap text-text-secondary tabular-nums">
                        {row.unitsSold}
                      </td>
                      <td className="px-3 py-2.5 text-right text-body-small-regular whitespace-nowrap text-text-primary tabular-nums">
                        {formatMoney(row.revenueMinor, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-body-small-regular whitespace-nowrap text-text-secondary tabular-nums">
                        {formatMoney(row.cogsMinor, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-body-small-medium whitespace-nowrap text-green-emphasis tabular-nums">
                        {formatMoney(row.grossProfitMinor, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <Badge
                          title={`${row.marginPercent.toFixed(1)}%`}
                          type={row.marginPercent >= 45 ? "green" : "amber"}
                          size="small"
                          className="tabular-nums"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Repeat-customer & Multi-Branch Comparison */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="shadow-none border border-border-gray flex flex-col gap-4 p-4 md:p-5 lg:col-span-5">
          <h2 className="text-body-regular-medium text-text-primary">
            Repeat-customer retention
          </h2>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2 text-body-small-regular tabular-nums">
              <span className="text-text-secondary">
                Repeat buyers ({retention.repeatCount})
              </span>
              <span className="text-text-primary font-medium">
                {retention.repeatRatePct.toFixed(1)}%
              </span>
            </div>
            <LinearProgress
              value={retention.repeatRatePct}
              size="md"
              fill="bg-fill-primary"
              label="Repeat buyer share"
            />
            <div className="flex items-center justify-between text-body-mini-regular text-text-tertiary tabular-nums">
              <span>New buyers: {retention.newCount}</span>
              <span>Active CRM profiles: {retention.total}</span>
            </div>
          </div>

          <Separator />

          <div className="flex flex-col gap-3">
            <span className="text-body-mini-medium text-text-secondary">
              Order frequency cohorts
            </span>
            {[
              {
                label: "1 order (New)",
                count: retention.oneOrder,
                fill: "bg-fill-secondary",
              },
              {
                label: "2–4 orders (Returning)",
                count: retention.twoToFour,
                fill: "bg-fill-blue",
              },
              {
                label: "5+ orders (VIP)",
                count: retention.fivePlus,
                fill: "bg-fill-green",
              },
            ].map((cohort) => {
              const pct =
                retention.total > 0
                  ? (cohort.count / retention.total) * 100
                  : 0
              return (
                <div key={cohort.label} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between text-body-small-regular tabular-nums">
                    <span className="text-text-primary">{cohort.label}</span>
                    <span className="text-text-secondary">
                      {cohort.count} ({pct.toFixed(0)}%)
                    </span>
                  </div>
                  <LinearProgress
                    value={pct}
                    size="sm"
                    fill={cohort.fill}
                    label={cohort.label}
                  />
                </div>
              )
            })}
          </div>
        </Card>

        <Card className="shadow-none border border-border-gray flex flex-col gap-4 p-4 md:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-body-regular-medium text-text-primary">
              Consolidated multi-branch performance
            </h2>
            <span className="text-body-mini-regular text-text-secondary tabular-nums">
              {branches.length} branches · {activeTimeframe.label}
            </span>
          </div>

          <div className="divide-y divide-border-gray sm:hidden">
            {branchRows.map((branch) => (
              <div
                key={branch.id}
                className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-body-small-medium text-text-primary">
                    {branch.name}
                  </span>
                  <span className="text-body-mini-medium text-green-emphasis tabular-nums">
                    {branch.marginPct.toFixed(1)}%
                  </span>
                </div>
                <div className="flex items-center justify-between text-body-mini-regular text-text-secondary tabular-nums">
                  <span>Rev {formatMoney(branch.revenueMinor, currency)}</span>
                  <span>COGS {formatMoney(branch.cogsMinor, currency)}</span>
                  <span className="text-text-primary font-medium">
                    {formatMoney(branch.grossProfitMinor, currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                  <th className="w-[34%] px-3 py-2 font-medium">Branch</th>
                  <th className="w-[17%] px-3 py-2 text-right font-medium">
                    Revenue
                  </th>
                  <th className="w-[17%] px-3 py-2 text-right font-medium">
                    COGS
                  </th>
                  <th className="w-[18%] px-3 py-2 text-right font-medium">
                    Gross profit
                  </th>
                  <th className="w-[14%] px-3 py-2 text-right font-medium">
                    Margin
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-gray">
                {branchRows.map((branch) => {
                  const selected = branchFilter === branch.id
                  return (
                    <tr
                      key={branch.id}
                      className={cn(
                        "transition-none hover:bg-control-hover/40",
                        selected && "bg-blue-muted-fill/50"
                      )}
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {branch.name}
                          </span>
                          <span className="truncate text-body-mini-regular text-text-tertiary">
                            {branch.location}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right text-body-small-regular whitespace-nowrap text-text-primary tabular-nums">
                        {formatMoney(branch.revenueMinor, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-body-small-regular whitespace-nowrap text-text-secondary tabular-nums">
                        {formatMoney(branch.cogsMinor, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-body-small-medium whitespace-nowrap text-green-emphasis tabular-nums">
                        {formatMoney(branch.grossProfitMinor, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                        {branch.marginPct.toFixed(1)}%
                      </td>
                    </tr>
                  )
                })}
                <tr className="bg-bg-secondary/60">
                  <td className="px-3 py-2.5 text-body-small-medium text-text-primary">
                    Consolidated total
                  </td>
                  <td className="px-3 py-2.5 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                    {formatMoney(consolidatedTotals.revenueMinor, currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-body-small-medium whitespace-nowrap text-text-secondary tabular-nums">
                    {formatMoney(consolidatedTotals.cogsMinor, currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-body-small-medium whitespace-nowrap text-green-emphasis tabular-nums">
                    {formatMoney(consolidatedTotals.grossProfitMinor, currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                    {consolidatedTotals.marginPct.toFixed(1)}%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  )
}
