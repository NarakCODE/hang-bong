"use client"

import * as React from "react"
import Link from "next/link"
import { DEFAULT_USD_TO_KHR_RATE, formatMinor } from "@hangbong/contracts"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Separator } from "@workspace/ui/components/ui/separator"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  SegmentedBreakdownBar,
  SummarySparkline,
  type SegmentedBreakdownItem,
} from "@/components/dashboard/summary-primitives"
import {
  DashboardCardsSkeleton,
  DashboardInlineError,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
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
import { HugeiconsIcon } from "@hugeicons/react";
import { DownloadIcon } from "@hugeicons/core-free-icons";

function parseDownloadFilename(
  header: string | null,
  fallback: string
): string {
  if (!header) return fallback
  const match = header.match(/filename="?([^";]+)"?/i)
  return match?.[1]?.trim() || fallback
}

export default function FinancePage() {
  const { activeStore, storeStatus, role, orders } = useHangBong()
  const impersonation = useImpersonationSession()
  const [preset, setPreset] = React.useState<FinanceDatePreset>("30d")
  const [exportingFormat, setExportingFormat] = React.useState<
    "csv" | "xlsx" | null
  >(null)
  const exportingRef = React.useRef(false)

  const canViewFinance =
    Boolean(impersonation) || hasStorePermission(role, "finance:view")
  const canExportFinance =
    Boolean(impersonation) || hasStorePermission(role, "finance:export")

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
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col p-4 md:p-6">
        <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="section"
            icon="shield"
            title="Finance access required"
            description="Only store owners, managers, and cashiers can view settlement and reconciliation reports."
          />
        </div>
      </div>
    )
  }

  if (storeStatus.loading || (reconciliationStatus.loading && !reconciliationQuery.data)) {
    return <DashboardCardsSkeleton label="Loading finance & reconciliation" />
  }

  if (reconciliationStatus.error && !reconciliationQuery.data) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col p-4 md:p-6">
        <DashboardQueryError
          title="Could not load finance report"
          message={reconciliationStatus.error}
          onRetry={() => void reconciliationStatus.retry()}
          retrying={reconciliationStatus.refreshing}
        />
      </div>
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
      { dotClass: "bg-fill-amber", colorVar: "var(--fill-amber)" },
      { dotClass: "bg-fill-purple", colorVar: "var(--fill-purple)" },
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
        sublabel: `${stats.txCount} ${stats.txCount === 1 ? "txn" : "txns"}`,
        dotClass: color.dotClass,
        colorVar: color.colorVar,
      }
    })
  })()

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
          description:
            payload?.error ?? "Try again in a moment.",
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
        description: "Check your connection and try exporting again.",
      })
    } finally {
      exportingRef.current = false
      setExportingFormat(null)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-title-mini-medium text-text-primary">
            Finance & reconciliation
          </h1>
          <p className="text-body-mini-regular text-text-secondary tabular-nums">
            {range.from} to {range.to} · 1 USD ={" "}
            {usdToKhrRate.toLocaleString("en-US")}៛
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              aria-label={`${activePresetLabel} — Reconciliation date range`}
              className="min-w-32 justify-between"
            >
              {activePresetLabel}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={180}>
              <Dropdown.RadioGroup
                value={preset}
                onValueChange={(next) => setPreset(next as FinanceDatePreset)}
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
            <>
              <Button
                type="button"
                mode="secondary"
                iconStart={<HugeiconsIcon icon={DownloadIcon} strokeWidth={2} aria-hidden="true" />}
                loading={{ isLoading: exportingFormat === "csv" }}
                disabled={exportingFormat !== null}
                onClick={() => void handleExport("csv")}
              >
                Export CSV
              </Button>
              <Button
                type="button"
                mode="secondary"
                iconStart={<HugeiconsIcon icon={DownloadIcon} strokeWidth={2} aria-hidden="true" />}
                loading={{ isLoading: exportingFormat === "xlsx" }}
                disabled={exportingFormat !== null}
                onClick={() => void handleExport("xlsx")}
              >
                Export Excel
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {reconciliationStatus.error && reconciliation ? (
        <DashboardInlineError
          message={reconciliationStatus.error}
          onRetry={() => void reconciliationStatus.retry()}
          retrying={reconciliationStatus.refreshing}
        />
      ) : null}

      <Card
        aria-busy={reconciliationSwitching}
        className={cn(
          "border border-border-gray bg-bg-primary shadow-none transition-opacity duration-150 ease-out motion-reduce:transition-none",
          reconciliationSwitching && "opacity-60"
        )}
      >
        <CardHeader className="px-4 pt-4 md:px-5 md:pt-5">
          <CardTitle>
            <h2 className="text-body-regular-medium text-text-primary">
              Reconciliation statement
            </h2>
          </CardTitle>
          <CardAction>
            <div className="flex items-center gap-3">
              {dailyNetSeries.length >= 2 ? (
                <SummarySparkline
                  values={dailyNetSeries}
                  label="Daily net payout trend"
                  tone="green"
                />
              ) : null}
              <span className="text-body-mini-regular text-text-secondary tabular-nums">
                {rows.reduce((sum, r) => sum + r.txCount, 0)} settled txns
              </span>
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 px-4 pb-4 md:px-5 md:pb-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-bg-secondary px-3.5 py-3">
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

            <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-bg-secondary px-3.5 py-3">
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

            <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-bg-secondary px-3.5 py-3">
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
              className="flex min-w-0 flex-col gap-1 rounded-lg bg-bg-secondary px-3.5 py-3 transition-colors duration-150 ease-out hover:bg-control-hover/60 motion-reduce:transition-none"
            >
              <span className="text-body-mini-medium text-text-secondary">
                Pending COD
              </span>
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
            <>
              <Separator />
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
            </>
          ) : null}
        </CardContent>
      </Card>

      {rows.length === 0 ? (
        <Card
          aria-busy={reconciliationSwitching}
          className={cn(
            "border border-border-gray bg-bg-primary p-6 shadow-none transition-opacity duration-150 ease-out motion-reduce:transition-none",
            reconciliationSwitching && "opacity-60"
          )}
        >
          <EmptyState
            size="section"
            icon="chart"
            title="No settled transactions in this range"
            description="Paid ABA PayWay, KHQR, wallet, and collected COD settlements appear here as daily summaries."
          />
        </Card>
      ) : (
        <Card
          aria-busy={reconciliationSwitching}
          className={cn(
            "border border-border-gray bg-bg-primary shadow-none transition-opacity duration-150 ease-out motion-reduce:transition-none",
            reconciliationSwitching && "opacity-60"
          )}
        >
          <CardHeader className="px-4 pt-4 md:px-5 md:pt-5">
            <CardTitle>
              <h2 className="text-body-regular-medium text-text-primary">
                Daily settlements
              </h2>
            </CardTitle>
            <CardAction>
              <span className="text-body-mini-regular text-text-secondary tabular-nums">
                {rows.length} {rows.length === 1 ? "entry" : "entries"}
              </span>
            </CardAction>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            <div className="divide-y divide-border-gray sm:hidden">
              {rows.map((row) => (
                <div
                  key={`${row.settlementDate}:${row.currency}:${row.paymentMethod}`}
                  className="flex flex-col gap-2 px-4 py-3.5"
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

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-y border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="w-[18%] px-4 py-2.5 font-medium">Date</th>
                    <th className="w-[24%] px-4 py-2.5 font-medium">Method</th>
                    <th className="w-[10%] px-4 py-2.5 text-right font-medium">
                      Txns
                    </th>
                    <th className="w-[16%] px-4 py-2.5 text-right font-medium">
                      Gross
                    </th>
                    <th className="w-[16%] px-4 py-2.5 text-right font-medium">
                      Refunds
                    </th>
                    <th className="w-[16%] px-4 py-2.5 text-right font-medium">
                      Net
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {rows.map((row) => (
                    <tr
                      key={`${row.settlementDate}:${row.currency}:${row.paymentMethod}`}
                      className="transition-none hover:bg-control-hover/40"
                    >
                      <td className="px-4 py-3 font-mono text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                        {row.settlementDate}
                      </td>
                      <td className="px-4 py-3">
                        <span className="block truncate text-body-small-regular text-text-primary">
                          {formatFinanceMethodLabel(row.paymentMethod)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-body-small-regular whitespace-nowrap text-text-secondary tabular-nums">
                        {row.txCount}
                      </td>
                      <td className="px-4 py-3 text-right text-body-small-regular whitespace-nowrap text-text-primary tabular-nums">
                        {formatMinor(row.grossMinor, row.currency)}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-3 text-right text-body-small-regular whitespace-nowrap tabular-nums",
                          row.refundMinor > 0
                            ? "text-red-emphasis"
                            : "text-text-tertiary"
                        )}
                      >
                        {formatMinor(row.refundMinor, row.currency)}
                      </td>
                      <td className="px-4 py-3 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                        {formatMinor(row.netMinor, row.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
