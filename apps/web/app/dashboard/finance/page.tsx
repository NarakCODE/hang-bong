"use client"

import * as React from "react"
import { DEFAULT_USD_TO_KHR_RATE, formatMinor } from "@hangbong/contracts"
import { DownloadIcon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  DashboardCardsSkeleton,
  DashboardInlineError,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useQueryStatus, useServerQuery } from "@/hooks"
import { impersonationCall } from "@/hooks/use-server-call"
import {
  getStorePaywayConfig,
  getStoreReconciliation,
} from "@/lib/api/finance"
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

  const reconciliationQuery = useServerQuery({
    key: `finance-reconciliation:${activeStore.id}:${range.from}:${range.to}:${impersonationSessionId ?? ""}`,
    enabled: Boolean(activeStore.id) && canViewFinance,
    query: () =>
      getStoreReconciliation(
        activeStore.id,
        { from: range.from, to: range.to },
        impersonationCall(impersonationSessionId)
      ),
  })

  const paywayConfigQuery = useServerQuery({
    key: `payway-config:${activeStore.id}:${impersonationSessionId ?? ""}`,
    enabled: Boolean(activeStore.id) && canViewFinance,
    query: () =>
      getStorePaywayConfig(
        activeStore.id,
        impersonationCall(impersonationSessionId)
      ),
  })

  const reconciliationStatus = useQueryStatus(reconciliationQuery)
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
      toast.error({ heading: "Could not export report" })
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
              size="small"
              aria-label="Reconciliation date range"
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
                size="small"
                iconStart={<DownloadIcon aria-hidden="true" />}
                loading={{ isLoading: exportingFormat === "csv" }}
                disabled={exportingFormat !== null}
                onClick={() => void handleExport("csv")}
              >
                Export CSV
              </Button>
              <Button
                type="button"
                mode="secondary"
                size="small"
                iconStart={<DownloadIcon aria-hidden="true" />}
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1 rounded-xl border border-border-gray bg-bg-primary p-4 shadow-none">
          <span className="text-body-mini-medium text-text-secondary">
            Gross sales
          </span>
          <span className="text-title-small-medium text-text-primary tabular-nums">
            {grossDual.primary}
          </span>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
            {khrTotals.grossMinor > 0
              ? `${formatMinor(khrTotals.grossMinor, "KHR")} KHR settled`
              : `≈ ${grossDual.secondary}`}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-xl border border-border-gray bg-bg-primary p-4 shadow-none">
          <span className="text-body-mini-medium text-text-secondary">
            Refunds
          </span>
          <span
            className={cn(
              "text-title-small-medium tabular-nums",
              usdTotals.refundMinor > 0 || khrTotals.refundMinor > 0
                ? "text-red-emphasis"
                : "text-text-primary"
            )}
          >
            {refundDual.primary}
          </span>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
            {khrTotals.refundMinor > 0
              ? `${formatMinor(khrTotals.refundMinor, "KHR")} KHR refunded`
              : `≈ ${refundDual.secondary}`}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-xl border border-border-gray bg-bg-primary p-4 shadow-none">
          <span className="text-body-mini-medium text-text-secondary">
            Net payout
          </span>
          <span className="text-title-small-medium text-green-emphasis tabular-nums">
            {netDual.primary}
          </span>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
            {khrTotals.netMinor > 0
              ? `${formatMinor(khrTotals.netMinor, "KHR")} KHR net`
              : `≈ ${netDual.secondary}`}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-xl border border-border-gray bg-bg-primary p-4 shadow-none">
          <span className="text-body-mini-medium text-text-secondary">
            Pending COD
          </span>
          <span className="text-title-small-medium text-text-primary tabular-nums">
            {pendingCodFormatted.primary}
          </span>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
            {pendingCod.count === 1
              ? "1 unpaid COD order"
              : `${pendingCod.count} unpaid COD orders`}
          </span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="section"
            icon="chart"
            title="No settled transactions in this range"
            description="Paid ABA PayWay, KHQR, wallet, and collected COD settlements appear here as daily summaries."
          />
        </div>
      ) : (
        <>
          <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
            {rows.map((row) => (
              <div
                key={`${row.settlementDate}:${row.currency}:${row.paymentMethod}`}
                className="flex flex-col gap-2 p-3.5"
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

          <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
            <table className="w-full table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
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
        </>
      )}
    </div>
  )
}
