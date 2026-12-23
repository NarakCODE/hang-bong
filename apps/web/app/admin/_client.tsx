"use client"

import * as React from "react"
import Link from "next/link"
import { formatMinor } from "@hangbong/contracts"
import {
  RiArrowRightSLine,
  RiDownloadLine,
  RiRefreshLine,
} from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { ButtonLink } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { useAdmin } from "@/components/admin/admin-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import { useAdminPlatformRevenue, useAdminSystemHealth } from "@/hooks"
import { getAuditActionMeta } from "@/lib/admin-audit-meta"
import { hasPlatformPermission } from "@/lib/admin-types"
import { formatMoney } from "@/lib/hangbong-types"
import { ButtonNextLink } from "@/components/ui/links"
import { ValueBarChart } from "@/components/ui/value-bar-chart"
import { chipColor, type ChipTone } from "@/lib/chip-color"

type RevenueRange = "7d" | "30d" | "90d"
type RevenueChartCurrency = "USD" | "KHR"

const REVENUE_RANGE_OPTIONS: {
  value: RevenueRange
  label: string
  days: number
}[] = [
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "90d", label: "Last 90 days", days: 90 },
]

function formatIsoDate(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function getRevenueDateBounds(range: RevenueRange): {
  from: string
  to: string
} {
  const option =
    REVENUE_RANGE_OPTIONS.find((item) => item.value === range) ??
    REVENUE_RANGE_OPTIONS[1]!
  const end = new Date()
  const start = new Date(end.getTime() - (option.days - 1) * 86_400_000)
  return { from: formatIsoDate(start), to: formatIsoDate(end) }
}

function formatShortChartDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
}

function checkTone(value: string | undefined): ChipTone {
  if (!value) return "gray"
  if (value === "ok" || value === "ready" || value === "idle") return "green"
  if (value === "connecting" || value === "skipped") return "amber"
  return "red"
}

export default function AdminOverviewPage() {
  const {
    principalId,
    adminRole,
    impersonation,
    overview,
    overviewStatus,
    stores,
    storesStatus,
    auditLogs,
    auditLogsStatus,
    pendingApprovalsCount,
    pendingBillingCount,
    pendingKycCount,
    deadLetterCount,
    kycStatus,
  } = useAdmin()

  const canReadBilling = hasPlatformPermission(adminRole, "billing:read")
  const canReadAudit = hasPlatformPermission(adminRole, "audit:read")
  const canManageUsers = hasPlatformPermission(adminRole, "users:manage")

  const [revenueRange, setRevenueRange] = React.useState<RevenueRange>("30d")
  const [chartCurrency, setChartCurrency] =
    React.useState<RevenueChartCurrency>("USD")
  const dateBounds = React.useMemo(
    () => getRevenueDateBounds(revenueRange),
    [revenueRange]
  )

  const healthQuery = useAdminSystemHealth({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
  })
  const revenueQuery = useAdminPlatformRevenue({
    enabled: canReadBilling,
    principalId,
    impersonationSessionId: impersonation?.id,
    from: dateBounds.from,
    to: dateBounds.to,
  })

  const revenue = revenueQuery.data ?? null

  const effectiveChartCurrency: RevenueChartCurrency = React.useMemo(() => {
    if (!revenue) return chartCurrency
    const usdTotal = revenue.totalsByCurrency.USD.collectedMinor
    const khrTotal = revenue.totalsByCurrency.KHR.collectedMinor
    if (chartCurrency === "USD" && usdTotal === 0 && khrTotal > 0) return "KHR"
    return chartCurrency
  }, [chartCurrency, revenue])

  const chartSeries = React.useMemo(() => {
    if (!revenue) return []
    const byDate = new Map<
      string,
      { date: string; label: string; amount: number; invoices: number }
    >()
    for (const point of revenue.dailySeries) {
      if (point.currency !== effectiveChartCurrency) continue
      const existing = byDate.get(point.date) ?? {
        date: point.date,
        label: formatShortChartDate(point.date),
        amount: 0,
        invoices: 0,
      }
      const normalized =
        effectiveChartCurrency === "USD"
          ? Number((point.collectedMinor / 100).toFixed(2))
          : point.collectedMinor
      existing.amount += normalized
      existing.invoices += point.invoiceCount
      byDate.set(point.date, existing)
    }
    return Array.from(byDate.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    )
  }, [effectiveChartCurrency, revenue])

  const activeCount =
    overview?.stores.active ??
    stores.filter((s) => s.status === "active").length
  const totalStoresCount = overview?.stores.total ?? stores.length
  const draftCount =
    overview?.stores.draft ?? stores.filter((s) => s.status === "draft").length
  const suspendedCount =
    overview?.stores.suspended ??
    stores.filter((s) => s.status === "suspended").length
  const unhealthyWebhooksCount =
    overview?.stores.unhealthyWebhooks ??
    stores.filter((s) => s.status !== "suspended" && !s.webhookHealthy).length
  const totalGmvMinor =
    overview?.activity24h.gmv24hMinorUsd ??
    stores.reduce((sum, s) => sum + s.gmv24hMinorUsd, 0)
  const totalOrders24h =
    overview?.activity24h.orders24h ??
    stores.reduce((sum, s) => sum + s.orders24h, 0)

  const attentionStores = React.useMemo(
    () =>
      stores.filter(
        (store) =>
          store.status !== "active" ||
          !store.webhookHealthy ||
          store.kycStatus === "pending"
      ),
    [stores]
  )

  const triageCards = [
    ...(canManageUsers
      ? [
          {
            id: "signups",
            label: "Pending signups",
            href: "/admin/approvals",
            count: pendingApprovalsCount,
            loading: overviewStatus.loading && !overview,
            subtitle: "Merchant authorization requests",
            alertLabel: "Needs review",
            clearLabel: "Queue clear",
          },
        ]
      : []),
    ...(canReadBilling
      ? [
          {
            id: "billing",
            label: "Pending billing slips",
            href: "/admin/billing",
            count: pendingBillingCount,
            loading: overviewStatus.loading && !overview,
            subtitle: "Subscription transfers awaiting review",
            alertLabel: "Needs review",
            clearLabel: "Queue clear",
          },
        ]
      : []),
    {
      id: "kyc",
      label: "Pending KYC",
      href: "/admin/kyc",
      count: pendingKycCount,
      loading: overviewStatus.loading && kycStatus.loading && !overview,
      subtitle: "Dynamic Tier-2 Bakong upgrades",
      alertLabel: "Needs review",
      clearLabel: "Queue clear",
    },
    {
      id: "dead-letter",
      label: "Dead-letter outbox",
      href: "/admin/system",
      count: deadLetterCount,
      loading: overviewStatus.loading && !overview,
      subtitle: "Failed outbound events awaiting requeue",
      alertLabel: "Action needed",
      clearLabel: "Queue clear",
    },
  ]

  const triageGridClass =
    triageCards.length === 2
      ? "grid gap-4 sm:grid-cols-2"
      : triageCards.length === 3
        ? "grid gap-4 sm:grid-cols-3"
        : "grid gap-4 sm:grid-cols-2 lg:grid-cols-4"

  const exportHref = `/api/admin/billing/export?from=${encodeURIComponent(dateBounds.from)}&to=${encodeURIComponent(dateBounds.to)}`
  const activeRangeLabel =
    REVENUE_RANGE_OPTIONS.find((item) => item.value === revenueRange)?.label ??
    "Last 30 days"

  const health = healthQuery.data ?? null

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-title-1-medium text-text-primary">
          Platform overview
        </h1>
        <ButtonNextLink
          size="small"
          trailingIcon={RiArrowRightSLine}
          href="/admin/stores"
        >
          Manage stores
        </ButtonNextLink>
      </div>

      <section aria-label="Action-required queues" className={triageGridClass}>
        {triageCards.map((item) => {
          const needsAttention = item.count > 0
          return (
            <Link
              key={item.id}
              href={item.href}
              className="group block rounded-xl focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
            >
              <div className="h-full rounded-3xl border border-border-button-default bg-background-full p-5 transition-colors duration-150 ease-out group-hover:bg-background-secondary-default motion-reduce:transition-none">
                <div className="flex flex-col gap-2 p-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-body-2-medium text-text-secondary">
                      {item.label}
                    </span>
                    <RiArrowRightSLine
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-text-tertiary"
                    />
                  </div>
                  {item.loading ? (
                    <>
                      <Skeleton
                        shape="text"
                        className="h-3.5"
                        style={{ width: "72px" }}
                      />
                      <Skeleton
                        shape="text"
                        className="h-3.5"
                        style={{ width: "136px" }}
                      />
                    </>
                  ) : (
                    <>
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-[2ch] text-title-1-medium text-text-primary tabular-nums">
                          {item.count}
                        </span>
                        <Chip
                          variant="caption"
                          color={needsAttention ? "yellow" : "lime"}
                        >
                          {needsAttention ? item.alertLabel : item.clearLabel}
                        </Chip>
                      </div>
                      <span className="truncate text-body-2-regular text-text-tertiary">
                        {item.subtitle}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </Link>
          )
        })}
      </section>

      <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-headline-medium text-text-primary">
            Platform & worker health
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <LoadingButton
              variant="secondary"
              size="small"
              leadingIcon={RiRefreshLine}
              isLoading={healthQuery.isFetching}
              type="button"
              onClick={() => void healthQuery.refetch()}
            >
              Refresh
            </LoadingButton>
            <ButtonNextLink
              variant="secondary"
              size="small"
              href="/admin/system"
            >
              System & outbox
            </ButtonNextLink>
            {canReadAudit ? (
              <ButtonNextLink
                variant="secondary"
                size="small"
                href="/admin/country-access"
              >
                Country access
              </ButtonNextLink>
            ) : null}
          </div>
        </div>

        <div className="pt-4">
          <div className="grid gap-6 md:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-medium text-text-primary">
                  API service
                </span>
                {healthQuery.isPending ? (
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "64px", height: "20px" }}
                  />
                ) : healthQuery.isError ? (
                  <Chip variant="caption" color="rose">
                    Probe failed
                  </Chip>
                ) : (
                  <Chip
                    variant="caption"
                    color={
                      health?.api.ok
                        ? "lime"
                        : health?.api.reachable
                          ? "yellow"
                          : "rose"
                    }
                  >
                    {health?.api.ok
                      ? "Ready"
                      : health?.api.reachable
                        ? "Degraded"
                        : "Unreachable"}
                  </Chip>
                )}
              </div>
              <dl className="divide-y divide-separator-border text-body-2-regular">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Database</dt>
                  <dd className="tabular-nums">
                    <Chip
                      variant="caption"
                      color={chipColor(checkTone(health?.api.checks?.db))}
                    >
                      {health?.api.checks?.db ?? "—"}
                    </Chip>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Redis</dt>
                  <dd className="tabular-nums">
                    <Chip
                      variant="caption"
                      color={chipColor(checkTone(health?.api.checks?.redis))}
                    >
                      {health?.api.checks?.redis ?? "—"}
                    </Chip>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Realtime subscriber</dt>
                  <dd className="tabular-nums">
                    <Chip
                      variant="caption"
                      color={chipColor(
                        checkTone(health?.api.checks?.realtimeSubscriber)
                      )}
                    >
                      {health?.api.checks?.realtimeSubscriber ?? "—"}
                    </Chip>
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex min-w-0 flex-col gap-2.5 md:border-s md:border-border-button-default md:ps-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-medium text-text-primary">
                  Background worker
                </span>
                {healthQuery.isPending ? (
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "64px", height: "20px" }}
                  />
                ) : healthQuery.isError ? (
                  <Chip variant="caption" color="rose">
                    Probe failed
                  </Chip>
                ) : (
                  <Chip
                    variant="caption"
                    color={
                      health?.worker.ok
                        ? "lime"
                        : health?.worker.reachable
                          ? "yellow"
                          : "rose"
                    }
                  >
                    {health?.worker.ok
                      ? "Ready"
                      : health?.worker.reachable
                        ? "Degraded"
                        : "Unreachable"}
                  </Chip>
                )}
              </div>
              <dl className="divide-y divide-separator-border text-body-2-regular">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Reachability</dt>
                  <dd>
                    <Chip
                      variant="caption"
                      color={health?.worker.reachable ? "lime" : "rose"}
                    >
                      {health
                        ? health.worker.reachable
                          ? "Online"
                          : "Unreachable"
                        : "—"}
                    </Chip>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Database</dt>
                  <dd>
                    <Chip
                      variant="caption"
                      color={chipColor(checkTone(health?.worker.checks?.db))}
                    >
                      {health?.worker.checks?.db ?? "—"}
                    </Chip>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Redis</dt>
                  <dd>
                    <Chip
                      variant="caption"
                      color={chipColor(checkTone(health?.worker.checks?.redis))}
                    >
                      {health?.worker.checks?.redis ?? "—"}
                    </Chip>
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex min-w-0 flex-col gap-2.5 md:border-s md:border-border-button-default md:ps-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-medium text-text-primary">
                  Geo-access & fleet
                </span>
                {overview?.geoPolicy ? (
                  <Chip
                    variant="caption"
                    color={
                      overview.geoPolicy.mode === "enforce"
                        ? "lime"
                        : overview.geoPolicy.mode === "monitor"
                          ? "yellow"
                          : "soft"
                    }
                  >
                    {overview.geoPolicy.mode === "enforce"
                      ? "Enforce"
                      : overview.geoPolicy.mode === "monitor"
                        ? "Monitor"
                        : "Off"}
                  </Chip>
                ) : (
                  <Chip variant="caption" color="soft">
                    {overviewStatus.loading ? "Loading" : "Unavailable"}
                  </Chip>
                )}
              </div>
              <dl className="divide-y divide-separator-border text-body-2-regular">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Allowed countries</dt>
                  <dd className="truncate font-mono text-text-primary">
                    {overview?.geoPolicy
                      ? overview.geoPolicy.allowedCountries.includes("*")
                        ? "All (*)"
                        : overview.geoPolicy.allowedCountries.join(", ") ||
                          "None"
                      : "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Active stores</dt>
                  <dd className="text-text-primary tabular-nums">
                    {activeCount} / {totalStoresCount}
                    <span className="text-text-tertiary">
                      {" "}
                      ({draftCount} draft · {suspendedCount} susp.)
                    </span>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">24h GMV & webhooks</dt>
                  <dd className="text-text-primary tabular-nums">
                    {formatMoney(totalGmvMinor, "USD")} · {totalOrders24h}{" "}
                    orders
                    {unhealthyWebhooksCount > 0 ? (
                      <span className="text-status-yellow-text">
                        {" "}
                        · {unhealthyWebhooksCount} degraded
                      </span>
                    ) : null}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>

      {canReadBilling ? (
        <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="text-headline-medium text-text-primary">
              Subscription revenue
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                size="sm"
                aria-label={`${activeRangeLabel} — revenue range`}
                className="min-w-32"
                selectedKey={revenueRange}
                onSelectionChange={(key) => {
                  const next = String(key)
                  setRevenueRange(next as RevenueRange)
                }}
              >
                {REVENUE_RANGE_OPTIONS.map((option) => (
                  <SelectItem
                    id={option.value}
                    key={option.value}
                    textValue={option.label}
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </Select>

              <Select
                size="sm"
                aria-label={`${effectiveChartCurrency} — chart currency`}
                className="min-w-20"
                selectedKey={effectiveChartCurrency}
                onSelectionChange={(key) => {
                  const next = String(key)
                  setChartCurrency(next as RevenueChartCurrency)
                }}
              >
                <SelectItem id="USD">USD</SelectItem>
                <SelectItem id="KHR">KHR</SelectItem>
              </Select>

              <ButtonLink
                variant="secondary"
                size="small"
                leadingIcon={RiDownloadLine}
                href={exportHref}
                download
              >
                Export CSV
              </ButtonLink>
            </div>
          </div>

          <div className="flex flex-col gap-5 pt-4">
            {revenueQuery.loading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="Loading subscription revenue"
                className="flex flex-col gap-4"
              >
                <div className="grid gap-4 sm:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="flex flex-col gap-1">
                      <Skeleton
                        shape="text"
                        className="h-3.5"
                        style={{ width: "96px" }}
                      />
                      <Skeleton
                        shape="text"
                        className="h-3.5"
                        style={{ width: "112px" }}
                      />
                    </div>
                  ))}
                </div>
                <Skeleton
                  className="w-full rounded-lg"
                  style={{ height: "256px" }}
                />
              </div>
            ) : revenueQuery.error && !revenue ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-status-rose-background px-3.5 py-2.5">
                <span className="text-body-regular text-text-error-primary">
                  {revenueQuery.error.message}
                </span>
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={revenueQuery.refreshing}
                  type="button"
                  onClick={() => void revenueQuery.refresh()}
                >
                  Retry
                </LoadingButton>
              </div>
            ) : (
              <>
                <div className="grid gap-4 border-b border-border-button-default pb-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-2-medium text-text-secondary">
                      Collected (USD)
                    </span>
                    <span className="text-title-3-medium text-text-primary tabular-nums">
                      {formatMinor(
                        revenue?.totalsByCurrency.USD.collectedMinor ?? 0,
                        "USD"
                      )}
                    </span>
                    <span className="text-body-2-regular text-text-tertiary tabular-nums">
                      {revenue?.totalsByCurrency.USD.invoiceCount ?? 0} paid
                      invoices
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-2-medium text-text-secondary">
                      Collected (KHR)
                    </span>
                    <span className="text-title-3-medium text-text-primary tabular-nums">
                      {formatMinor(
                        revenue?.totalsByCurrency.KHR.collectedMinor ?? 0,
                        "KHR"
                      )}
                    </span>
                    <span className="text-body-2-regular text-text-tertiary tabular-nums">
                      {revenue?.totalsByCurrency.KHR.invoiceCount ?? 0} paid
                      invoices
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-2-medium text-text-secondary">
                      Estimated MRR (USD)
                    </span>
                    <span className="text-title-3-medium text-text-primary tabular-nums">
                      {formatMinor(revenue?.mrrEstimatedUsdMinor ?? 0, "USD")}
                    </span>
                    <span className="text-body-2-regular text-text-tertiary tabular-nums">
                      Starter {revenue?.activeSubscriptionsByPlan.starter ?? 0}{" "}
                      · Growth {revenue?.activeSubscriptionsByPlan.growth ?? 0}{" "}
                      · Pro {revenue?.activeSubscriptionsByPlan.pro ?? 0}
                    </span>
                  </div>
                </div>

                {chartSeries.length === 0 ? (
                  <EmptyState
                    figure="no-usage"
                    size="inline"
                    title="No collected invoices in this period"
                    description="Approved subscription payments will appear here by date."
                  />
                ) : (
                  <ValueBarChart
                    aria-label={`Collected invoices by day (${effectiveChartCurrency})`}
                    data={chartSeries.map((point) => ({
                      label: point.label,
                      value: point.amount,
                    }))}
                    seriesLabel={`Collected (${effectiveChartCurrency})`}
                    formatValue={(value) =>
                      effectiveChartCurrency === "USD"
                        ? `$${value.toLocaleString("en-US")}`
                        : `${value.toLocaleString("en-US")}៛`
                    }
                    formatTick={(value) =>
                      effectiveChartCurrency === "USD"
                        ? `$${value}`
                        : `${Math.round(value / 1000)}k`
                    }
                    className="h-64"
                  />
                )}
              </>
            )}
          </div>
        </div>
      ) : null}

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-3xl border border-border-button-default bg-background-full p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-headline-medium text-text-primary">
              Stores needing attention
            </h2>
            <div className="shrink-0">
              <ButtonNextLink
                variant="secondary"
                size="small"
                href="/admin/stores"
              >
                {attentionStores.length > 5
                  ? `Directory (${attentionStores.length})`
                  : "Directory"}
              </ButtonNextLink>
            </div>
          </div>
          <div className="min-h-40 pt-3">
            {storesStatus.loading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="Loading stores needing attention"
                className="flex flex-col divide-y divide-separator-border"
              >
                {Array.from({ length: 3 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Skeleton
                        className="shrink-0 rounded-full"
                        style={{ width: "36px", height: "36px" }}
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <Skeleton
                          shape="text"
                          className="h-3.5"
                          style={{ width: "130px" }}
                        />
                        <Skeleton
                          shape="text"
                          className="h-3.5"
                          style={{ width: "170px" }}
                        />
                      </div>
                    </div>
                    <Skeleton
                      className="shrink-0 rounded-full"
                      style={{ width: "72px", height: "22px" }}
                    />
                  </div>
                ))}
              </div>
            ) : storesStatus.error && stores.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-status-rose-background px-3.5 py-2.5">
                <span className="text-body-regular text-text-error-primary">
                  {storesStatus.error}
                </span>
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={storesStatus.refreshing}
                  type="button"
                  onClick={() => void storesStatus.retry()}
                >
                  Retry
                </LoadingButton>
              </div>
            ) : attentionStores.length === 0 ? (
              <EmptyState
                figure="no-usage"
                size="inline"
                title="All stores healthy"
                description="No suspended stores, webhook failures, or pending KYC checks."
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                {attentionStores.slice(0, 5).map((store) => (
                  <Link
                    key={store.id}
                    href={`/admin/stores?store=${store.id}`}
                    className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2 transition-none hover:bg-background-secondary-default"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <StoreLogo
                        src={store.logoUrl}
                        name={store.name}
                        size="md"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-body-medium text-text-primary">
                            {store.name}
                          </span>
                          <span className="hidden truncate font-mono text-body-2-regular text-text-tertiary sm:inline">
                            {store.botUsername}
                          </span>
                        </div>
                        <span className="truncate text-body-2-regular text-text-secondary">
                          {store.suspendedReason ??
                            (!store.webhookHealthy
                              ? "Telegram webhook disconnected"
                              : "KYC documents awaiting review")}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Chip
                        variant="caption"
                        color={store.status === "suspended" ? "rose" : "yellow"}
                      >
                        {store.status === "suspended"
                          ? "Suspended"
                          : !store.webhookHealthy
                            ? "Webhook issue"
                            : "KYC pending"}
                      </Chip>
                      <RiArrowRightSLine
                        aria-hidden="true"
                        className="size-3.5 text-text-tertiary"
                      />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-3xl border border-border-button-default bg-background-full p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-headline-medium text-text-primary">
              Recent audit trail
            </h2>
            <div className="shrink-0">
              <ButtonNextLink
                variant="secondary"
                size="small"
                href="/admin/audit-logs"
              >
                View all
              </ButtonNextLink>
            </div>
          </div>
          <div className="min-h-40 pt-3">
            {auditLogsStatus.loading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="Loading recent audit log"
                className="flex flex-col divide-y divide-separator-border"
              >
                {Array.from({ length: 3 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <Skeleton
                        shape="text"
                        className="h-3.5"
                        style={{ width: "150px" }}
                      />
                      <Skeleton
                        shape="text"
                        className="h-3.5"
                        style={{ width: "200px" }}
                      />
                    </div>
                    <Skeleton
                      className="hidden shrink-0 sm:block"
                      style={{ width: "72px", height: "16px" }}
                    />
                  </div>
                ))}
              </div>
            ) : auditLogsStatus.error && auditLogs.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-status-rose-background px-3.5 py-2.5">
                <span className="text-body-regular text-text-error-primary">
                  {auditLogsStatus.error}
                </span>
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={auditLogsStatus.refreshing}
                  type="button"
                  onClick={() => void auditLogsStatus.retry()}
                >
                  Retry
                </LoadingButton>
              </div>
            ) : auditLogs.length === 0 ? (
              <EmptyState
                figure="no-usage"
                size="inline"
                title="No audit events"
                description="Platform actions will appear here chronologically."
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                {auditLogs.slice(0, 5).map((entry) => {
                  const meta = getAuditActionMeta(entry.action)
                  return (
                    <Link
                      key={entry.id}
                      href={`/admin/audit-logs?q=${encodeURIComponent(entry.requestId)}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2 transition-none hover:bg-background-secondary-default"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-body-medium text-text-primary">
                            {entry.storeName}
                          </span>
                          <Chip variant="caption" color={chipColor(meta.type)}>
                            {meta.shortLabel}
                          </Chip>
                        </div>
                        <span className="truncate text-body-2-regular text-text-tertiary">
                          {entry.actorEmail} · {entry.createdAt}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="hidden font-mono text-body-2-regular text-text-tertiary sm:inline">
                          {entry.requestId}
                        </span>
                        <RiArrowRightSLine
                          aria-hidden="true"
                          className="size-3.5 text-text-tertiary"
                        />
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
