"use client"

import * as React from "react"
import Link from "next/link"
import { DEFAULT_USD_TO_KHR_RATE, formatMinor } from "@hangbong/contracts"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowRight01Icon, DownloadIcon } from "@hugeicons/core-free-icons"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  DashboardInlineError,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ResourceIndexTableFrame } from "@/components/dashboard/resource-index-layout"
import {
  SegmentedBreakdownBar,
  SummarySparkline,
  type SegmentedBreakdownItem,
} from "@/components/dashboard/summary-primitives"
import {
  useQueryStatus,
  useStorePaywayConfig,
  useStoreReconciliation,
} from "@/hooks"
import {
  FINANCE_DATE_PRESETS,
  buildFinanceExportUrl,
  formatDualCurrencySummary,
  formatFinanceMethodLabel,
  getFinanceDatePresetRange,
  type FinanceDatePreset,
} from "@/lib/finance-helpers"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { cn } from "@/lib/utils"

function parseDownloadFilename(
  header: string | null,
  fallback: string
): string {
  if (!header) return fallback
  const match = header.match(/filename="?([^";]+)"?/i)
  return match?.[1]?.trim() || fallback
}

function FinancePanelSkeleton() {
  return (
    <SkeletonGroup
      label="Loading finance & reconciliation"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <SkeletonText variant="text-body-regular-medium" width="180px" />
            <SkeletonText variant="text-body-mini-regular" width="220px" />
          </div>
          <SkeletonText variant="text-body-mini-regular" width="120px" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex min-w-0 flex-col gap-2 rounded-lg bg-bg-secondary px-4 py-3.5"
            >
              <SkeletonText variant="text-body-mini-medium" width="45%" />
              <SkeletonText variant="text-title-mini-medium" width="60%" />
              <SkeletonText variant="text-body-mini-regular" width="55%" />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <SkeletonText variant="text-body-regular-medium" width="140px" />
        <Skeleton className="h-44 w-full rounded-lg" />
      </div>
    </SkeletonGroup>
  )
}

export function FinanceHeaderControls({
  preset,
  onPresetChange,
}: {
  preset: FinanceDatePreset
  onPresetChange: (next: FinanceDatePreset) => void
}) {
  const { activeStore, role } = useHangBong()
  const impersonation = useImpersonationSession()
  const [exportingFormat, setExportingFormat] = React.useState<
    "csv" | "xlsx" | null
  >(null)
  const exportingRef = React.useRef(false)

  const canExportFinance =
    Boolean(impersonation) || hasStorePermission(role, "finance:export")
  const range = React.useMemo(() => getFinanceDatePresetRange(preset), [preset])
  const impersonationSessionId = impersonation?.id

  const activePresetLabel =
    FINANCE_DATE_PRESETS.find((item) => item.value === preset)?.label ??
    "Last 30 days"

  const handleExport = async (format: "csv" | "xlsx") => {
    if (!activeStore.id || exportingRef.current) return
    exportingRef.current = true
    setExportingFormat(format)
    try {
      const url = buildFinanceExportUrl(activeStore.id, {
        format,
        from: range.from,
        to: range.to,
        impersonationSessionId,
      })
      const response = await fetch(url, { method: "GET", cache: "no-store" })
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string
        } | null
        toast.error({
          heading: "Could not export report",
          description: payload?.error ?? "Try again in a moment.",
        })
        return
      }
      const blob = await response.blob()
      const downloadUrl = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = downloadUrl
      anchor.download = parseDownloadFilename(
        response.headers.get("content-disposition"),
        `hangbong-finance-${range.from}-${range.to}.${format}`
      )
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(downloadUrl)
      toast.success({
        heading:
          format === "xlsx" ? "Excel report exported" : "CSV report exported",
      })
    } catch {
      toast.error({
        heading: "Could not export report",
        description: "Check your connection and try again.",
      })
    } finally {
      exportingRef.current = false
      setExportingFormat(null)
    }
  }

  return (
    <>
      <Dropdown.Root>
        <Dropdown.Trigger
          buttonWithChevron
          iconStart="calendar"
          aria-label={`${activePresetLabel} — Reconciliation date range`}
          className="min-w-32 justify-between"
        >
          {activePresetLabel}
        </Dropdown.Trigger>
        <Dropdown.Content align="end" size={180}>
          <Dropdown.RadioGroup
            value={preset}
            onValueChange={(next) => onPresetChange(next as FinanceDatePreset)}
          >
            {FINANCE_DATE_PRESETS.map((item) => (
              <Dropdown.RadioItem key={item.value} value={item.value}>
                {item.label}
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
        </Dropdown.Content>
      </Dropdown.Root>

      {canExportFinance ? (
        <Dropdown.Root>
          <Dropdown.Trigger asChild>
            <Button
              type="button"
              mode="secondary"
              iconStart={
                <HugeiconsIcon
                  icon={DownloadIcon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              iconEnd="chevron-down"
              loading={{ isLoading: exportingFormat !== null }}
              disabled={exportingFormat !== null}
              aria-label="Export reconciliation report"
            >
              Export
            </Button>
          </Dropdown.Trigger>
          <Dropdown.Content align="end" size={184}>
            <Dropdown.Item
              start="file-text"
              disabled={exportingFormat !== null}
              onSelect={() => void handleExport("csv")}
            >
              Export CSV
            </Dropdown.Item>
            <Dropdown.Item
              start="download"
              disabled={exportingFormat !== null}
              onSelect={() => void handleExport("xlsx")}
            >
              Export Excel
            </Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Root>
      ) : null}
    </>
  )
}

export function FinancePanel({ preset }: { preset: FinanceDatePreset }) {
  const { activeStore, storeStatus, role, orders } = useHangBong()
  const impersonation = useImpersonationSession()

  const canViewFinance =
    Boolean(impersonation) || hasStorePermission(role, "finance:view")
  const range = React.useMemo(() => getFinanceDatePresetRange(preset), [preset])
  const impersonationSessionId = impersonation?.id

  const reconciliationQuery = useStoreReconciliation(
    activeStore.id,
    { from: range.from, to: range.to },
    {
      enabled: Boolean(activeStore.id) && canViewFinance,
      impersonationSessionId,
    }
  )

  const paywayConfigQuery = useStorePaywayConfig(activeStore.id, {
    enabled: Boolean(activeStore.id) && canViewFinance,
    impersonationSessionId,
  })

  const reconciliationStatus = useQueryStatus(reconciliationQuery)
  const reconciliationSwitching = reconciliationQuery.isPlaceholderData
  const usdToKhrRate =
    paywayConfigQuery.data?.usdToKhrRate ?? DEFAULT_USD_TO_KHR_RATE

  const pendingCod = React.useMemo(() => {
    const unpaidCodOrders = orders.filter(
      (order) =>
        order.paymentMethod === "cod" &&
        order.codStatus === "unpaid" &&
        !["rejected", "expired", "refunded"].includes(order.status)
    )
    const totalMinor = unpaidCodOrders.reduce((sum, order) => {
      const remaining = Math.max(0, order.totalMinor - (order.paidMinor ?? 0))
      return sum + remaining
    }, 0)
    return { count: unpaidCodOrders.length, totalMinor }
  }, [orders])

  if (!canViewFinance) {
    return (
      <EmptyState
        size="section"
        icon="lock"
        title="Finance access required"
        description="Only store owners, managers, and cashiers can view settlement and reconciliation reports."
      />
    )
  }

  if (
    storeStatus.loading ||
    (reconciliationStatus.loading && !reconciliationQuery.data)
  ) {
    return <FinancePanelSkeleton />
  }

  if (reconciliationStatus.error && !reconciliationQuery.data) {
    return (
      <DashboardQueryError
        title="Could not load finance report"
        message={reconciliationStatus.error}
        onRetry={() => void reconciliationStatus.retry()}
        retrying={reconciliationStatus.refreshing}
      />
    )
  }

  const reconciliation = reconciliationQuery.data
  const usdTotals = reconciliation?.totalsByCurrency.USD ?? {
    grossMinor: 0,
    refundMinor: 0,
    netMinor: 0,
    txCount: 0,
  }
  const khrTotals = reconciliation?.totalsByCurrency.KHR ?? {
    grossMinor: 0,
    refundMinor: 0,
    netMinor: 0,
    txCount: 0,
  }
  const rows = reconciliation?.rows ?? []

  const grossDual = formatDualCurrencySummary(
    usdTotals.grossMinor,
    "USD",
    usdToKhrRate
  )
  const refundDual = formatDualCurrencySummary(
    usdTotals.refundMinor,
    "USD",
    usdToKhrRate
  )
  const netDual = formatDualCurrencySummary(
    usdTotals.netMinor,
    "USD",
    usdToKhrRate
  )
  const pendingCodFormatted = formatDualCurrencySummary(
    pendingCod.totalMinor,
    activeStore.currency,
    usdToKhrRate
  )

  const dailyNetSeries = (() => {
    const byDate = new Map<string, number>()
    for (const row of rows) {
      const usdEquiv =
        row.currency === "KHR"
          ? Math.round((row.netMinor / usdToKhrRate) * 100)
          : row.netMinor
      byDate.set(
        row.settlementDate,
        (byDate.get(row.settlementDate) ?? 0) + usdEquiv
      )
    }
    return [...byDate.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, net]) => net)
  })()

  const methodSegments: SegmentedBreakdownItem[] = (() => {
    const palette = [
      { dotClass: "bg-fill-primary", colorVar: "var(--fill-primary)" },
      { dotClass: "bg-fill-green", colorVar: "var(--fill-green)" },
      { dotClass: "bg-fill-blue", colorVar: "var(--fill-blue)" },
      { dotClass: "bg-amber-base", colorVar: "var(--amber-base)" },
      { dotClass: "bg-purple-base", colorVar: "var(--purple-base)" },
    ]
    const grouped = new Map<string, { netUsdMinor: number; txCount: number }>()
    for (const row of rows) {
      const usdEquiv =
        row.currency === "KHR"
          ? Math.round((row.netMinor / usdToKhrRate) * 100)
          : row.netMinor
      const prev = grouped.get(row.paymentMethod) ?? {
        netUsdMinor: 0,
        txCount: 0,
      }
      grouped.set(row.paymentMethod, {
        netUsdMinor: prev.netUsdMinor + Math.max(0, usdEquiv),
        txCount: prev.txCount + row.txCount,
      })
    }
    return [...grouped.entries()].map(([method, stats], idx) => {
      const color = palette[idx % palette.length]!
      const formatted = formatDualCurrencySummary(
        stats.netUsdMinor,
        "USD",
        usdToKhrRate
      )
      return {
        key: method,
        label: formatFinanceMethodLabel(method),
        value: stats.netUsdMinor,
        formattedValue: formatted.primary,
        sublabel: `${stats.txCount} ${stats.txCount === 1 ? "transaction" : "transactions"}`,
        dotClass: color.dotClass,
        colorVar: color.colorVar,
      }
    })
  })()

  const settledTxCount = rows.reduce((sum, r) => sum + r.txCount, 0)

  return (
    <div className="flex flex-col gap-6">
      {reconciliationStatus.error && reconciliation ? (
        <DashboardInlineError
          message={reconciliationStatus.error}
          onRetry={() => void reconciliationStatus.retry()}
          retrying={reconciliationStatus.refreshing}
        />
      ) : null}

      <section
        aria-labelledby="reconciliation-heading"
        aria-busy={reconciliationSwitching}
        className={cn(
          "flex flex-col gap-5 transition-opacity duration-150 ease-out motion-reduce:transition-none",
          reconciliationSwitching && "opacity-60"
        )}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2
              id="reconciliation-heading"
              className="min-w-0 wrap-anywhere text-body-regular-medium text-text-primary"
            >
              Reconciliation statement
            </h2>
            <p className="text-body-mini-regular text-text-secondary tabular-nums">
              {range.from} to {range.to} · 1 USD ={" "}
              {usdToKhrRate.toLocaleString("en-US")}៛
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {dailyNetSeries.length >= 2 ? (
              <SummarySparkline
                values={dailyNetSeries}
                label="Daily net payout trend"
                tone="green"
              />
            ) : null}
            <span className="text-body-mini-regular text-text-secondary tabular-nums">
              {settledTxCount}{" "}
              {settledTxCount === 1
                ? "settled transaction"
                : "settled transactions"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-bg-secondary px-4 py-3.5">
            <span className="text-body-mini-medium text-text-secondary">
              Gross sales
            </span>
            <span className="wrap-anywhere text-title-mini-medium text-text-primary tabular-nums">
              {grossDual.primary}
            </span>
            <span className="wrap-anywhere text-body-mini-regular text-text-tertiary tabular-nums">
              {khrTotals.grossMinor > 0
                ? `${formatMinor(khrTotals.grossMinor, "KHR")} KHR settled`
                : `≈ ${grossDual.secondary}`}
            </span>
          </div>

          <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-bg-secondary px-4 py-3.5">
            <span className="text-body-mini-medium text-text-secondary">
              Refunds
            </span>
            <span
              className={cn(
                "wrap-anywhere text-title-mini-medium tabular-nums",
                usdTotals.refundMinor > 0 || khrTotals.refundMinor > 0
                  ? "text-red-emphasis"
                  : "text-text-primary"
              )}
            >
              {refundDual.primary}
            </span>
            <span className="wrap-anywhere text-body-mini-regular text-text-tertiary tabular-nums">
              {khrTotals.refundMinor > 0
                ? `${formatMinor(khrTotals.refundMinor, "KHR")} KHR refunded`
                : `≈ ${refundDual.secondary}`}
            </span>
          </div>

          <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-bg-secondary px-4 py-3.5">
            <span className="text-body-mini-medium text-text-secondary">
              Net payout
            </span>
            <span className="wrap-anywhere text-title-mini-medium text-green-emphasis tabular-nums">
              {netDual.primary}
            </span>
            <span className="wrap-anywhere text-body-mini-regular text-text-tertiary tabular-nums">
              {khrTotals.netMinor > 0
                ? `${formatMinor(khrTotals.netMinor, "KHR")} KHR net`
                : `≈ ${netDual.secondary}`}
            </span>
          </div>

          <Link
            href="/dashboard/orders"
            className="group flex min-w-0 flex-col gap-1 rounded-lg bg-bg-secondary px-4 py-3.5 transition-colors duration-150 ease-out hover:bg-brand-tint-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-body-mini-medium text-text-secondary">
                Pending COD
              </span>
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                strokeWidth={2}
                aria-hidden="true"
                className="size-3.5 shrink-0 text-text-tertiary transition-colors duration-150 ease-out group-hover:text-text-primary motion-reduce:transition-none"
              />
            </div>
            <span
              className={cn(
                "wrap-anywhere text-title-mini-medium tabular-nums",
                pendingCod.count > 0
                  ? "text-amber-emphasis"
                  : "text-text-primary"
              )}
            >
              {pendingCodFormatted.primary}
            </span>
            <span className="wrap-anywhere text-body-mini-regular text-text-tertiary tabular-nums">
              {pendingCod.count === 1
                ? "1 unpaid COD order"
                : `${pendingCod.count} unpaid COD orders`}
            </span>
          </Link>
        </div>

        {methodSegments.length > 0 ? (
          <div className="flex flex-col gap-2.5">
            <span className="text-body-mini-medium text-text-secondary">
              Settlement mix by method
            </span>
            <SegmentedBreakdownBar
              segments={methodSegments}
              ariaLabel="Net settlements grouped by payment method"
              columnsClassName="grid-cols-2 sm:grid-cols-4"
            />
          </div>
        ) : null}
      </section>

      {rows.length === 0 ? (
        <section
          aria-label="Daily settlements"
          aria-busy={reconciliationSwitching}
          className={cn(
            "py-4 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            reconciliationSwitching && "opacity-60"
          )}
        >
          <EmptyState
            size="section"
            icon="chart-line"
            title="No settled transactions in this range"
            description="Paid KHQR, wallet, and collected COD settlements appear here as daily summaries."
          />
        </section>
      ) : (
        <section
          aria-labelledby="daily-settlements-heading"
          aria-busy={reconciliationSwitching}
          className={cn(
            "flex flex-col gap-3 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            reconciliationSwitching && "opacity-60"
          )}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="daily-settlements-heading"
              className="min-w-0 wrap-anywhere text-body-regular-medium text-text-primary"
            >
              Daily settlements
            </h2>
            <span className="text-body-mini-regular text-text-secondary tabular-nums">
              {rows.length} {rows.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          <div className="divide-y divide-border-gray border-y border-border-gray sm:hidden">
            {rows.map((row) => (
              <div
                key={`${row.settlementDate}:${row.currency}:${row.paymentMethod}`}
                className="flex flex-col gap-2 py-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-body-small-medium text-text-primary tabular-nums">
                    {row.settlementDate}
                  </span>
                  <Badge
                    title={formatFinanceMethodLabel(row.paymentMethod)}
                    type="gray"
                    size="small"
                  />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-body-mini-regular text-text-secondary tabular-nums">
                    {row.txCount}{" "}
                    {row.txCount === 1 ? "transaction" : "transactions"}
                  </span>
                  <span className="text-body-small-medium text-text-primary tabular-nums">
                    {formatMinor(row.netMinor, row.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-body-mini-regular text-text-tertiary tabular-nums">
                  <span>
                    Gross {formatMinor(row.grossMinor, row.currency)}
                  </span>
                  <span>
                    Refunds {formatMinor(row.refundMinor, row.currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <ResourceIndexTableFrame
            ariaLabel="Daily settlements table"
            className="hidden sm:block"
          >
            <table className="w-full min-w-160 table-fixed border-separate border-spacing-0 text-start">
              <thead>
                <tr className="text-body-mini-medium text-text-secondary">
                  <th className="w-[17%] border-y border-s border-border-gray bg-bg-secondary/70 py-2.5 ps-4 pe-3 text-start font-medium first:rounded-s-lg">
                    Date
                  </th>
                  <th className="w-[23%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-start font-medium">
                    Method
                  </th>
                  <th className="w-[14%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-end font-medium">
                    Transactions
                  </th>
                  <th className="w-[15%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-end font-medium">
                    Gross
                  </th>
                  <th className="w-[15%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-end font-medium">
                    Refunds
                  </th>
                  <th className="w-[16%] border-y border-e border-border-gray bg-bg-secondary/70 py-2.5 ps-3 pe-4 text-end font-medium last:rounded-e-lg">
                    Net
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={`${row.settlementDate}:${row.currency}:${row.paymentMethod}`}
                    className="transition-none hover:bg-brand-tint-subtle"
                  >
                    <td className="border-b border-border-gray py-3 ps-4 pe-3 font-mono text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                      {row.settlementDate}
                    </td>
                    <td className="border-b border-border-gray px-3 py-3">
                      <span className="block truncate text-body-small-regular text-text-primary">
                        {formatFinanceMethodLabel(row.paymentMethod)}
                      </span>
                    </td>
                    <td className="border-b border-border-gray px-3 py-3 text-end text-body-small-regular whitespace-nowrap text-text-secondary tabular-nums">
                      {row.txCount}
                    </td>
                    <td className="border-b border-border-gray px-3 py-3 text-end text-body-small-regular whitespace-nowrap text-text-primary tabular-nums">
                      {formatMinor(row.grossMinor, row.currency)}
                    </td>
                    <td
                      className={cn(
                        "border-b border-border-gray px-3 py-3 text-end text-body-small-regular whitespace-nowrap tabular-nums",
                        row.refundMinor > 0
                          ? "text-red-emphasis"
                          : "text-text-tertiary"
                      )}
                    >
                      {formatMinor(row.refundMinor, row.currency)}
                    </td>
                    <td className="border-b border-border-gray py-3 ps-3 pe-4 text-end text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                      {formatMinor(row.netMinor, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ResourceIndexTableFrame>
        </section>
      )}
    </div>
  )
}
