"use client"

import * as React from "react"
import Link from "next/link"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { formatMinor } from "@hangbong/contracts"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  ArrowRight01Icon,
  DownloadIcon,
  RepeatIcon,
} from "@hugeicons/core-free-icons"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@workspace/ui/components/ui/chart"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { useAdmin } from "@/components/admin/admin-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import { useAdminPlatformRevenue, useAdminSystemHealth } from "@/hooks"
import { getAuditActionMeta } from "@/lib/admin-audit-meta"
import { hasPlatformPermission } from "@/lib/admin-types"
import { formatMoney } from "@/lib/hangbong-types"

type RevenueRange = "7d" | "30d" | "90d"
type RevenueChartCurrency = "USD" | "KHR"

const REVENUE_RANGE_OPTIONS: { value: RevenueRange; label: string; days: number }[] = [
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

function getRevenueDateBounds(range: RevenueRange): { from: string; to: string } {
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

function checkTone(value: string | undefined): BadgeType {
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

  const revenueChartConfig = React.useMemo(
    () =>
      ({
        amount: {
          label:
            effectiveChartCurrency === "USD"
              ? "Collected (USD)"
              : "Collected (KHR)",
          color: "var(--chart-4)",
        },
      }) satisfies ChartConfig,
    [effectiveChartCurrency]
  )

  const chartSeries = React.useMemo(() => {
    if (!revenue) return []
    const byDate = new Map<string, { date: string; label: string; amount: number; invoices: number }>()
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
        <h1 className="text-title-mini-medium text-text-primary">
          Platform overview
        </h1>
        <Button
          mode="primary"
          size="small"
          href="/admin/stores"
          iconEnd={
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              strokeWidth={2}
              aria-hidden="true"
            />
          }
        >
          Manage stores
        </Button>
      </div>

      <section
        aria-label="Action-required queues"
        className={triageGridClass}
      >
        {triageCards.map((item) => {
          const needsAttention = item.count > 0
          return (
            <Link
              key={item.id}
              href={item.href}
              className="group block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Card
                padding="md"
                className="h-full border border-border-gray bg-bg-primary shadow-none transition-colors duration-150 ease-out group-hover:bg-brand-tint-subtle motion-reduce:transition-none"
              >
                <CardContent className="flex flex-col gap-2 p-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-body-mini-medium text-text-secondary">
                      {item.label}
                    </span>
                    <HugeiconsIcon
                      icon={ArrowRight01Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-text-tertiary"
                    />
                  </div>
                  {item.loading ? (
                    <>
                      <SkeletonText
                        variant="text-title-small-medium"
                        width="72px"
                      />
                      <SkeletonText
                        variant="text-body-mini-regular"
                        width="136px"
                      />
                    </>
                  ) : (
                    <>
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-[2ch] text-title-small-medium text-text-primary tabular-nums">
                          {item.count}
                        </span>
                        <Badge
                          title={needsAttention ? item.alertLabel : item.clearLabel}
                          type={needsAttention ? "amber" : "green"}
                          size="micro"
                        />
                      </div>
                      <span className="truncate text-body-mini-regular text-text-tertiary">
                        {item.subtitle}
                      </span>
                    </>
                  )}
                </CardContent>
              </Card>
            </Link>
          )
        })}
      </section>

      <Card
        padding="md"
        className="border border-border-gray bg-bg-primary shadow-none"
      >
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-body-regular-medium text-text-primary">
            Platform & worker health
          </CardTitle>
          <CardAction className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              mode="ghost"
              size="small"
              iconStart={
                <HugeiconsIcon
                  icon={RepeatIcon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              loading={{ isLoading: healthQuery.isFetching }}
              onClick={() => void healthQuery.refetch()}
            >
              Refresh
            </Button>
            <Button mode="secondary" size="small" href="/admin/system">
              System & outbox
            </Button>
            {canReadAudit ? (
              <Button mode="secondary" size="small" href="/admin/country-access">
                Country access
              </Button>
            ) : null}
          </CardAction>
        </CardHeader>

        <CardContent className="pt-4">
          <div className="grid gap-6 md:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  API service
                </span>
                {healthQuery.isPending ? (
                  <Skeleton width="64px" height="20px" className="rounded-full" />
                ) : healthQuery.isError ? (
                  <Badge title="Probe failed" type="red" size="micro" />
                ) : (
                  <Badge
                    title={
                      health?.api.ok
                        ? "Ready"
                        : health?.api.reachable
                          ? "Degraded"
                          : "Unreachable"
                    }
                    type={
                      health?.api.ok
                        ? "green"
                        : health?.api.reachable
                          ? "amber"
                          : "red"
                    }
                    size="micro"
                  />
                )}
              </div>
              <dl className="divide-y divide-border-gray text-body-mini-regular">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Database</dt>
                  <dd className="tabular-nums">
                    <Badge
                      title={health?.api.checks?.db ?? "—"}
                      type={checkTone(health?.api.checks?.db)}
                      size="micro"
                    />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Redis</dt>
                  <dd className="tabular-nums">
                    <Badge
                      title={health?.api.checks?.redis ?? "—"}
                      type={checkTone(health?.api.checks?.redis)}
                      size="micro"
                    />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Realtime subscriber</dt>
                  <dd className="tabular-nums">
                    <Badge
                      title={health?.api.checks?.realtimeSubscriber ?? "—"}
                      type={checkTone(health?.api.checks?.realtimeSubscriber)}
                      size="micro"
                    />
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex min-w-0 flex-col gap-2.5 md:border-s md:border-border-gray md:ps-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Background worker
                </span>
                {healthQuery.isPending ? (
                  <Skeleton width="64px" height="20px" className="rounded-full" />
                ) : healthQuery.isError ? (
                  <Badge title="Probe failed" type="red" size="micro" />
                ) : (
                  <Badge
                    title={
                      health?.worker.ok
                        ? "Ready"
                        : health?.worker.reachable
                          ? "Degraded"
                          : "Unreachable"
                    }
                    type={
                      health?.worker.ok
                        ? "green"
                        : health?.worker.reachable
                          ? "amber"
                          : "red"
                    }
                    size="micro"
                  />
                )}
              </div>
              <dl className="divide-y divide-border-gray text-body-mini-regular">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Reachability</dt>
                  <dd>
                    <Badge
                      title={
                        health
                          ? health.worker.reachable
                            ? "Online"
                            : "Unreachable"
                          : "—"
                      }
                      type={health?.worker.reachable ? "green" : "red"}
                      size="micro"
                    />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Database</dt>
                  <dd>
                    <Badge
                      title={health?.worker.checks?.db ?? "—"}
                      type={checkTone(health?.worker.checks?.db)}
                      size="micro"
                    />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Redis</dt>
                  <dd>
                    <Badge
                      title={health?.worker.checks?.redis ?? "—"}
                      type={checkTone(health?.worker.checks?.redis)}
                      size="micro"
                    />
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex min-w-0 flex-col gap-2.5 md:border-s md:border-border-gray md:ps-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Geo-access & fleet
                </span>
                {overview?.geoPolicy ? (
                  <Badge
                    title={
                      overview.geoPolicy.mode === "enforce"
                        ? "Enforce"
                        : overview.geoPolicy.mode === "monitor"
                          ? "Monitor"
                          : "Off"
                    }
                    type={
                      overview.geoPolicy.mode === "enforce"
                        ? "green"
                        : overview.geoPolicy.mode === "monitor"
                          ? "amber"
                          : "gray"
                    }
                    size="micro"
                  />
                ) : (
                  <Badge
                    title={overviewStatus.loading ? "Loading" : "Unavailable"}
                    type="gray"
                    size="micro"
                  />
                )}
              </div>
              <dl className="divide-y divide-border-gray text-body-mini-regular">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <dt className="text-text-secondary">Allowed countries</dt>
                  <dd className="truncate font-mono text-text-primary">
                    {overview?.geoPolicy
                      ? overview.geoPolicy.allowedCountries.includes("*")
                        ? "All (*)"
                        : overview.geoPolicy.allowedCountries.join(", ") || "None"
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
                    {formatMoney(totalGmvMinor, "USD")} · {totalOrders24h} orders
                    {unhealthyWebhooksCount > 0 ? (
                      <span className="text-amber-emphasis">
                        {" "}
                        · {unhealthyWebhooksCount} degraded
                      </span>
                    ) : null}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </CardContent>
      </Card>

      {canReadBilling ? (
        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-body-regular-medium text-text-primary">
              Subscription revenue
            </CardTitle>
            <CardAction className="flex flex-wrap items-center gap-2">
              <Dropdown.Root>
                <Dropdown.Trigger
                  mode="secondary"
                  size="small"
                  buttonWithChevron
                  aria-label={`${activeRangeLabel} — revenue range`}
                  className="min-w-32"
                >
                  {activeRangeLabel}
                </Dropdown.Trigger>
                <Dropdown.Content align="end" className="min-w-36">
                  <Dropdown.RadioGroup
                    value={revenueRange}
                    onValueChange={(next) =>
                      setRevenueRange(next as RevenueRange)
                    }
                  >
                    {REVENUE_RANGE_OPTIONS.map((option) => (
                      <Dropdown.RadioItem
                        key={option.value}
                        value={option.value}
                        className="transition-none"
                      >
                        {option.label}
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>

              <Dropdown.Root>
                <Dropdown.Trigger
                  mode="secondary"
                  size="small"
                  buttonWithChevron
                  aria-label={`${effectiveChartCurrency} — chart currency`}
                  className="min-w-20"
                >
                  {effectiveChartCurrency}
                </Dropdown.Trigger>
                <Dropdown.Content align="end" className="min-w-24">
                  <Dropdown.RadioGroup
                    value={effectiveChartCurrency}
                    onValueChange={(next) =>
                      setChartCurrency(next as RevenueChartCurrency)
                    }
                  >
                    <Dropdown.RadioItem value="USD" className="transition-none">
                      USD
                    </Dropdown.RadioItem>
                    <Dropdown.RadioItem value="KHR" className="transition-none">
                      KHR
                    </Dropdown.RadioItem>
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>

              <Button
                mode="secondary"
                size="small"
                iconStart={
                  <HugeiconsIcon
                    icon={DownloadIcon}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                }
                asChild
              >
                <a href={exportHref} download>
                  Export CSV
                </a>
              </Button>
            </CardAction>
          </CardHeader>

          <CardContent className="flex flex-col gap-5 pt-4">
            {revenueQuery.loading ? (
              <SkeletonGroup
                label="Loading subscription revenue"
                className="flex flex-col gap-4"
              >
                <div className="grid gap-4 sm:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="flex flex-col gap-1">
                      <SkeletonText
                        variant="text-body-mini-regular"
                        width="96px"
                      />
                      <SkeletonText
                        variant="text-title-mini-medium"
                        width="112px"
                      />
                    </div>
                  ))}
                </div>
                <Skeleton height="256px" className="w-full rounded-lg" />
              </SkeletonGroup>
            ) : revenueQuery.error && !revenue ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-muted-fill px-3.5 py-2.5">
                <span className="text-body-small-regular text-red-emphasis">
                  {revenueQuery.error.message}
                </span>
                <Button
                  type="button"
                  mode="secondary"
                  secondarySurface="page"
                  size="small"
                  iconStart="refresh"
                  loading={{ isLoading: revenueQuery.refreshing }}
                  onClick={() => void revenueQuery.refresh()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              <>
                <div className="grid gap-4 border-b border-border-gray pb-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-medium text-text-secondary">
                      Collected (USD)
                    </span>
                    <span className="text-title-mini-medium text-text-primary tabular-nums">
                      {formatMinor(
                        revenue?.totalsByCurrency.USD.collectedMinor ?? 0,
                        "USD"
                      )}
                    </span>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      {revenue?.totalsByCurrency.USD.invoiceCount ?? 0} paid
                      invoices
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-medium text-text-secondary">
                      Collected (KHR)
                    </span>
                    <span className="text-title-mini-medium text-text-primary tabular-nums">
                      {formatMinor(
                        revenue?.totalsByCurrency.KHR.collectedMinor ?? 0,
                        "KHR"
                      )}
                    </span>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      {revenue?.totalsByCurrency.KHR.invoiceCount ?? 0} paid
                      invoices
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-medium text-text-secondary">
                      Estimated MRR (USD)
                    </span>
                    <span className="text-title-mini-medium text-text-primary tabular-nums">
                      {formatMinor(revenue?.mrrEstimatedUsdMinor ?? 0, "USD")}
                    </span>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      Starter {revenue?.activeSubscriptionsByPlan.starter ?? 0}{" "}
                      · Growth {revenue?.activeSubscriptionsByPlan.growth ?? 0}{" "}
                      · Pro {revenue?.activeSubscriptionsByPlan.pro ?? 0}
                    </span>
                  </div>
                </div>

                {chartSeries.length === 0 ? (
                  <EmptyState
                    size="inline"
                    icon="receipt"
                    title="No collected invoices in this period"
                    description="Approved subscription payments will appear here by date."
                  />
                ) : (
                  <ChartContainer
                    config={revenueChartConfig}
                    className="aspect-auto h-64 w-full"
                  >
                    <BarChart
                      data={chartSeries}
                      margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                    >
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={56}
                        tickFormatter={(val: number) =>
                          effectiveChartCurrency === "USD"
                            ? `$${val}`
                            : `${Math.round(val / 1000)}k`
                        }
                      />
                      <ChartTooltip
                        cursor={false}
                        content={<ChartTooltipContent />}
                      />
                      <Bar
                        dataKey="amount"
                        fill="var(--color-amount)"
                        radius={4}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ChartContainer>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      <section className="grid gap-6 lg:grid-cols-2">
        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardHeader>
            <CardTitle className="text-body-regular-medium text-text-primary">
              Stores needing attention
            </CardTitle>
            <CardAction>
              <Button mode="ghost" size="small" href="/admin/stores">
                {attentionStores.length > 5
                  ? `Directory (${attentionStores.length})`
                  : "Directory"}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="min-h-40 pt-3">
            {storesStatus.loading ? (
              <SkeletonGroup
                label="Loading stores needing attention"
                className="flex flex-col divide-y divide-border-gray"
              >
                {Array.from({ length: 3 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Skeleton
                        width="36px"
                        height="36px"
                        className="shrink-0 rounded-full"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <SkeletonText
                          variant="text-body-small-medium"
                          width="130px"
                        />
                        <SkeletonText
                          variant="text-body-mini-regular"
                          width="170px"
                        />
                      </div>
                    </div>
                    <Skeleton
                      width="72px"
                      height="22px"
                      className="shrink-0 rounded-full"
                    />
                  </div>
                ))}
              </SkeletonGroup>
            ) : storesStatus.error && stores.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-muted-fill px-3.5 py-2.5">
                <span className="text-body-small-regular text-red-emphasis">
                  {storesStatus.error}
                </span>
                <Button
                  type="button"
                  mode="secondary"
                  secondarySurface="page"
                  size="small"
                  iconStart="refresh"
                  loading={{ isLoading: storesStatus.refreshing }}
                  onClick={() => void storesStatus.retry()}
                >
                  Retry
                </Button>
              </div>
            ) : attentionStores.length === 0 ? (
              <EmptyState
                size="inline"
                icon="thumbs-up"
                title="All stores healthy"
                description="No suspended stores, webhook failures, or pending KYC checks."
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                {attentionStores.slice(0, 5).map((store) => (
                  <Link
                    key={store.id}
                    href={`/admin/stores?store=${store.id}`}
                    className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2 transition-none hover:bg-brand-tint-subtle"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <StoreLogo
                        src={store.logoUrl}
                        name={store.name}
                        size="md"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {store.name}
                          </span>
                          <span className="hidden truncate font-mono text-body-mini-regular text-text-tertiary sm:inline">
                            {store.botUsername}
                          </span>
                        </div>
                        <span className="truncate text-body-mini-regular text-text-secondary">
                          {store.suspendedReason ??
                            (!store.webhookHealthy
                              ? "Telegram webhook disconnected"
                              : "KYC documents awaiting review")}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge
                        title={
                          store.status === "suspended"
                            ? "Suspended"
                            : !store.webhookHealthy
                              ? "Webhook issue"
                              : "KYC pending"
                        }
                        type={store.status === "suspended" ? "red" : "amber"}
                        size="small"
                      />
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="size-3.5 text-text-tertiary"
                      />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardHeader>
            <CardTitle className="text-body-regular-medium text-text-primary">
              Recent audit trail
            </CardTitle>
            <CardAction>
              <Button mode="ghost" size="small" href="/admin/audit-logs">
                View all
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="min-h-40 pt-3">
            {auditLogsStatus.loading ? (
              <SkeletonGroup
                label="Loading recent audit log"
                className="flex flex-col divide-y divide-border-gray"
              >
                {Array.from({ length: 3 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <SkeletonText
                        variant="text-body-small-medium"
                        width="150px"
                      />
                      <SkeletonText
                        variant="text-body-mini-regular"
                        width="200px"
                      />
                    </div>
                    <Skeleton
                      width="72px"
                      height="16px"
                      className="hidden shrink-0 sm:block"
                    />
                  </div>
                ))}
              </SkeletonGroup>
            ) : auditLogsStatus.error && auditLogs.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-muted-fill px-3.5 py-2.5">
                <span className="text-body-small-regular text-red-emphasis">
                  {auditLogsStatus.error}
                </span>
                <Button
                  type="button"
                  mode="secondary"
                  secondarySurface="page"
                  size="small"
                  iconStart="refresh"
                  loading={{ isLoading: auditLogsStatus.refreshing }}
                  onClick={() => void auditLogsStatus.retry()}
                >
                  Retry
                </Button>
              </div>
            ) : auditLogs.length === 0 ? (
              <EmptyState
                size="inline"
                icon="timeline"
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
                      className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2 transition-none hover:bg-brand-tint-subtle"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {entry.storeName}
                          </span>
                          <Badge
                            title={meta.shortLabel}
                            type={meta.type}
                            size="micro"
                          />
                        </div>
                        <span className="truncate text-body-mini-regular text-text-tertiary">
                          {entry.actorEmail} · {entry.createdAt}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="hidden font-mono text-body-mini-regular text-text-tertiary sm:inline">
                          {entry.requestId}
                        </span>
                        <HugeiconsIcon
                          icon={ArrowRight01Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="size-3.5 text-text-tertiary"
                        />
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
