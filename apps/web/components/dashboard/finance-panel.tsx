"use client"

import * as React from "react"
import Link from "next/link"
import { DEFAULT_USD_TO_KHR_RATE, formatMinor } from "@hangbong/contracts"
import {
  RiFileTextLine,
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiDownloadLine,
} from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  ActionMenu,
  ActionMenuItem,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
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
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading finance & reconciliation"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <Skeleton
              shape="text"
              className="h-3.5"
              style={{ width: "180px" }}
            />
            <Skeleton
              shape="text"
              className="h-3.5"
              style={{ width: "220px" }}
            />
          </div>
          <Skeleton shape="text" className="h-3.5" style={{ width: "120px" }} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex min-w-0 flex-col gap-2 rounded-lg bg-background-secondary-default px-4 py-3.5"
            >
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "45%" }}
              />
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "60%" }}
              />
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "55%" }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton shape="text" className="h-3.5" style={{ width: "140px" }} />
        <Skeleton className="h-44 w-full rounded-lg" />
      </div>
    </div>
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
        toast.error("Could not export report", {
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
      toast.success(
        format === "xlsx" ? "Excel report exported" : "CSV report exported"
      )
    } catch {
      toast.error("Could not export report", {
        description: "Check your connection and try again.",
      })
    } finally {
      exportingRef.current = false
      setExportingFormat(null)
    }
  }

  return (
    <>
      <Select
        aria-label={`${activePresetLabel} — Reconciliation date range`}
        size="sm"
        className="min-w-32"
        selectedKey={preset}
        onSelectionChange={(key) => {
          const next = String(key)
          onPresetChange(next as FinanceDatePreset)
        }}
      >
        {FINANCE_DATE_PRESETS.map((item) => (
          <SelectItem id={item.value} key={item.value} textValue={item.label}>
            {item.label}
          </SelectItem>
        ))}
      </Select>

      {canExportFinance ? (
        <ActionMenu
          aria-label="Export reconciliation report"
          trigger={
            <LoadingButton
              variant="secondary"
              size="small"
              leadingIcon={RiDownloadLine}
              trailingIcon={RiArrowDownSLine}
              isLoading={exportingFormat !== null}
              type="button"
              disabled={exportingFormat !== null}
              aria-label="Export reconciliation report"
            >
              Export
            </LoadingButton>
          }
        >
          <ActionMenuItem
            icon={RiFileTextLine}
            onAction={() => void handleExport("csv")}
            isDisabled={exportingFormat !== null}
          >
            Export CSV
          </ActionMenuItem>
          <ActionMenuItem
            icon={RiDownloadLine}
            onAction={() => void handleExport("xlsx")}
            isDisabled={exportingFormat !== null}
          >
            Export Excel
          </ActionMenuItem>
        </ActionMenu>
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
        figure="no-files"
        size="section"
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
      "var(--color-chart-6)",
      "var(--color-chart-7)",
      "var(--color-chart-5)",
      "var(--color-chart-8)",
      "var(--color-chart-3)",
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
        colorVar: color,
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
        className={cx(
          "flex flex-col gap-5 transition-opacity duration-150 ease-out motion-reduce:transition-none",
          reconciliationSwitching && "opacity-60"
        )}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2
              id="reconciliation-heading"
              className="min-w-0 text-headline-medium wrap-anywhere text-text-primary"
            >
              Reconciliation statement
            </h2>
            <p className="text-body-2-regular text-text-secondary tabular-nums">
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
            <span className="text-body-2-regular text-text-secondary tabular-nums">
              {settledTxCount}{" "}
              {settledTxCount === 1
                ? "settled transaction"
                : "settled transactions"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-background-secondary-default px-4 py-3.5">
            <span className="text-body-2-medium text-text-secondary">
              Gross sales
            </span>
            <span className="text-title-3-medium wrap-anywhere text-text-primary tabular-nums">
              {grossDual.primary}
            </span>
            <span className="text-body-2-regular wrap-anywhere text-text-tertiary tabular-nums">
              {khrTotals.grossMinor > 0
                ? `${formatMinor(khrTotals.grossMinor, "KHR")} KHR settled`
                : `≈ ${grossDual.secondary}`}
            </span>
          </div>

          <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-background-secondary-default px-4 py-3.5">
            <span className="text-body-2-medium text-text-secondary">
              Refunds
            </span>
            <span
              className={cx(
                "text-title-3-medium wrap-anywhere tabular-nums",
                usdTotals.refundMinor > 0 || khrTotals.refundMinor > 0
                  ? "text-text-error-primary"
                  : "text-text-primary"
              )}
            >
              {refundDual.primary}
            </span>
            <span className="text-body-2-regular wrap-anywhere text-text-tertiary tabular-nums">
              {khrTotals.refundMinor > 0
                ? `${formatMinor(khrTotals.refundMinor, "KHR")} KHR refunded`
                : `≈ ${refundDual.secondary}`}
            </span>
          </div>

          <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-background-secondary-default px-4 py-3.5">
            <span className="text-body-2-medium text-text-secondary">
              Net payout
            </span>
            <span className="text-title-3-medium wrap-anywhere text-status-lime-text tabular-nums">
              {netDual.primary}
            </span>
            <span className="text-body-2-regular wrap-anywhere text-text-tertiary tabular-nums">
              {khrTotals.netMinor > 0
                ? `${formatMinor(khrTotals.netMinor, "KHR")} KHR net`
                : `≈ ${netDual.secondary}`}
            </span>
          </div>

          <Link
            href="/dashboard/orders"
            className="group flex min-w-0 flex-col gap-1 rounded-lg bg-background-secondary-default px-4 py-3.5 transition-colors duration-150 ease-out hover:bg-background-secondary-default focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-body-2-medium text-text-secondary">
                Pending COD
              </span>
              <RiArrowRightSLine
                aria-hidden="true"
                className="size-3.5 shrink-0 text-text-tertiary transition-colors duration-150 ease-out group-hover:text-text-primary motion-reduce:transition-none"
              />
            </div>
            <span
              className={cx(
                "text-title-3-medium wrap-anywhere tabular-nums",
                pendingCod.count > 0
                  ? "text-status-yellow-text"
                  : "text-text-primary"
              )}
            >
              {pendingCodFormatted.primary}
            </span>
            <span className="text-body-2-regular wrap-anywhere text-text-tertiary tabular-nums">
              {pendingCod.count === 1
                ? "1 unpaid COD order"
                : `${pendingCod.count} unpaid COD orders`}
            </span>
          </Link>
        </div>

        {methodSegments.length > 0 ? (
          <div className="flex flex-col gap-2.5">
            <span className="text-body-2-medium text-text-secondary">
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
          className={cx(
            "py-4 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            reconciliationSwitching && "opacity-60"
          )}
        >
          <EmptyState
            figure="no-usage"
            size="section"
            title="No settled transactions in this range"
            description="Paid KHQR, wallet, and collected COD settlements appear here as daily summaries."
          />
        </section>
      ) : (
        <section
          aria-labelledby="daily-settlements-heading"
          aria-busy={reconciliationSwitching}
          className={cx(
            "flex flex-col gap-3 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            reconciliationSwitching && "opacity-60"
          )}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="daily-settlements-heading"
              className="min-w-0 text-headline-medium wrap-anywhere text-text-primary"
            >
              Daily settlements
            </h2>
            <span className="text-body-2-regular text-text-secondary tabular-nums">
              {rows.length} {rows.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          <div className="divide-y divide-separator-border border-y border-border-button-default sm:hidden">
            {rows.map((row) => (
              <div
                key={`${row.settlementDate}:${row.currency}:${row.paymentMethod}`}
                className="flex flex-col gap-2 py-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-body-medium text-text-primary tabular-nums">
                    {row.settlementDate}
                  </span>
                  <Chip variant="caption" color="soft">
                    {formatFinanceMethodLabel(row.paymentMethod)}
                  </Chip>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-body-2-regular text-text-secondary tabular-nums">
                    {row.txCount}{" "}
                    {row.txCount === 1 ? "transaction" : "transactions"}
                  </span>
                  <span className="text-body-medium text-text-primary tabular-nums">
                    {formatMinor(row.netMinor, row.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-body-2-regular text-text-tertiary tabular-nums">
                  <span>Gross {formatMinor(row.grossMinor, row.currency)}</span>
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
            <Table
              aria-label="Daily settlements table"
              className="w-full min-w-160 table-fixed"
            >
              <TableHeader>
                <TableColumn isRowHeader className="w-[17%]">
                  Date
                </TableColumn>
                <TableColumn className="w-[23%]">Method</TableColumn>
                <TableColumn className="w-[14%] text-end">
                  Transactions
                </TableColumn>
                <TableColumn className="w-[15%] text-end">Gross</TableColumn>
                <TableColumn className="w-[15%] text-end">Refunds</TableColumn>
                <TableColumn className="w-[16%] text-end last:rounded-e-lg">
                  Net
                </TableColumn>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={`${row.settlementDate}:${row.currency}:${row.paymentMethod}`}
                    id={`${row.settlementDate}:${row.currency}:${row.paymentMethod}`}
                    className="cursor-pointer hover:bg-background-secondary-default"
                  >
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {row.settlementDate}
                    </TableCell>
                    <TableCell>
                      <span className="block truncate text-body-regular text-text-primary">
                        {formatFinanceMethodLabel(row.paymentMethod)}
                      </span>
                    </TableCell>
                    <TableCell className="text-end whitespace-nowrap tabular-nums">
                      {row.txCount}
                    </TableCell>
                    <TableCell className="text-end whitespace-nowrap tabular-nums">
                      {formatMinor(row.grossMinor, row.currency)}
                    </TableCell>
                    <TableCell
                      className={cx(
                        "text-end whitespace-nowrap tabular-nums",
                        row.refundMinor > 0 ? "" : ""
                      )}
                    >
                      {formatMinor(row.refundMinor, row.currency)}
                    </TableCell>
                    <TableCell className="text-end whitespace-nowrap tabular-nums">
                      {formatMinor(row.netMinor, row.currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ResourceIndexTableFrame>
        </section>
      )}
    </div>
  )
}
