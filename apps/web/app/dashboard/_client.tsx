"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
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
import { SkeletonText } from "@workspace/ui/components/ui/skeleton"
import {
  DashboardInlineListSkeleton,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import {
  SegmentedBreakdownBar,
  SummarySparkline,
  type SegmentedBreakdownItem,
} from "@/components/dashboard/summary-primitives"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useCustomerAcquisition, useStoreAnalytics, useStoreChannels } from "@/hooks"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  hasActiveChannelConnection,
  shouldRedirectDashboardToInbox,
} from "@/lib/inbox-state"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";

type Timeframe = "today" | "7d" | "30d"

export default function DashboardOverviewPage() {
  return (
    <React.Suspense
      fallback={<DashboardRouteSkeleton label="Loading dashboard" />}
    >
      <DashboardOverviewContent />
    </React.Suspense>
  )
}

function DashboardOverviewContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const impersonation = useImpersonationSession()
  const {
    activeStore,
    role,
    locale,
    currency,
    orders,
    ordersStatus,
    ordersRevision,
    products,
    productsStatus,
  } = useHangBong()

  const viewParam = searchParams.get("view")
  const hasInboxView =
    Boolean(impersonation) || hasStorePermission(role, "inbox:view")
  const channelsQuery = useStoreChannels(activeStore.id, {
    enabled:
      Boolean(activeStore.id) && hasInboxView && !activeStore.botConnected,
    impersonationSessionId: impersonation?.id,
  })
  const hasConnectedChannel = activeStore.botConnected
    ? true
    : hasActiveChannelConnection(
        channelsQuery.data?.connections ?? [],
        activeStore.botConnected
      )

  const redirectToInbox = shouldRedirectDashboardToInbox({
    botConnected: activeStore.botConnected,
    hasConnectedChannel: activeStore.botConnected || hasConnectedChannel,
    hasInboxView,
    viewParam,
  })

  React.useEffect(() => {
    if (redirectToInbox) {
      router.replace("/dashboard/inbox")
    }
  }, [redirectToInbox, router])

  const [timeframe, setTimeframe] = React.useState<Timeframe>("today")

  const canViewAnalytics = hasStorePermission(role, "analytics:view")
  const canViewCustomers = hasStorePermission(role, "customers:view")

  const analyticsQuery = useStoreAnalytics(activeStore.id, timeframe, {
    enabled: Boolean(activeStore.id) && canViewAnalytics && !redirectToInbox,
    impersonationSessionId: impersonation?.id,
  })
  const acquisitionQuery = useCustomerAcquisition(activeStore.id, {
    enabled: Boolean(activeStore.id) && canViewCustomers && !redirectToInbox,
    impersonationSessionId: impersonation?.id,
  })
  const refreshAnalytics = analyticsQuery.refresh

  const visibleAnalytics = analyticsQuery.data
  const analyticsInitialLoading =
    analyticsQuery.loading && visibleAnalytics === undefined
  const analyticsSwitching = analyticsQuery.isPlaceholderData

  React.useEffect(() => {
    if (ordersRevision === 0) return
    void refreshAnalytics()
  }, [ordersRevision, refreshAnalytics])

  const pendingOrders = React.useMemo(
    () => orders.filter((o) => o.status === "awaiting_verification"),
    [orders]
  )

  const displayRevenueMinor = visibleAnalytics?.paidRevenueMinor ?? 0
  const displayPaidCount = visibleAnalytics?.paidOrderCount ?? 0

  const revenueSparkline = React.useMemo(() => {
    const paidStatuses = new Set([
      "paid",
      "preparing",
      "shipped",
      "completed",
    ])
    const byDay = new Map<string, number>()
    for (const order of orders) {
      if (!paidStatuses.has(order.status)) continue
      const ts = Date.parse(order.createdAt)
      if (Number.isNaN(ts)) continue
      const dayKey = new Date(ts).toISOString().slice(0, 10)
      byDay.set(dayKey, (byDay.get(dayKey) ?? 0) + order.totalMinor)
    }
    return [...byDay.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, total]) => total)
  }, [orders])

  const orderStatusSegments = React.useMemo<SegmentedBreakdownItem[]>(() => {
    let paidCount = 0
    let paidTotal = 0
    let awaitingCount = 0
    let awaitingTotal = 0
    let pendingCount = 0
    let pendingTotal = 0
    let closedCount = 0
    let closedTotal = 0

    for (const order of orders) {
      if (
        order.status === "paid" ||
        order.status === "preparing" ||
        order.status === "shipped" ||
        order.status === "completed"
      ) {
        paidCount += 1
        paidTotal += order.totalMinor
      } else if (order.status === "awaiting_verification") {
        awaitingCount += 1
        awaitingTotal += order.totalMinor
      } else if (
        order.status === "pending_payment" ||
        order.status === "partially_paid"
      ) {
        pendingCount += 1
        pendingTotal += order.totalMinor
      } else {
        closedCount += 1
        closedTotal += order.totalMinor
      }
    }

    return [
      {
        key: "paid",
        label: "Paid & fulfilled",
        value: paidCount,
        formattedValue: `${paidCount}`,
        sublabel: formatMoney(paidTotal, currency),
        dotClass: "bg-fill-green",
        colorVar: "var(--fill-green)",
        toneClass: "text-green-emphasis",
      },
      {
        key: "awaiting",
        label: "Awaiting slip",
        value: awaitingCount,
        formattedValue: `${awaitingCount}`,
        sublabel: formatMoney(awaitingTotal, currency),
        dotClass: "bg-fill-amber",
        colorVar: "var(--fill-amber)",
        toneClass: awaitingCount > 0 ? "text-amber-emphasis" : "text-text-primary",
      },
      {
        key: "pending",
        label: "Pending payment",
        value: pendingCount,
        formattedValue: `${pendingCount}`,
        sublabel: formatMoney(pendingTotal, currency),
        dotClass: "bg-fill-blue",
        colorVar: "var(--fill-blue)",
        toneClass: "text-blue-emphasis",
      },
      {
        key: "closed",
        label: "Refunded / closed",
        value: closedCount,
        formattedValue: `${closedCount}`,
        sublabel: formatMoney(closedTotal, currency),
        dotClass: "bg-fill-red",
        colorVar: "var(--fill-red)",
        toneClass: closedCount > 0 ? "text-red-emphasis" : "text-text-secondary",
      },
    ]
  }, [orders, currency])

  const lowStockVariants = React.useMemo(() => {
    const items: {
      productId: string
      productName: string
      variantTitle: string
      sku: string
      available: number
      threshold: number
    }[] = []
    for (const product of products) {
      for (const variant of product.variants) {
        const available = Math.max(0, variant.onHand - variant.reserved)
        if (available <= variant.lowStockThreshold) {
          items.push({
            productId: product.id,
            productName: locale === "km" ? product.nameKm : product.name,
            variantTitle: variant.title,
            sku: variant.sku,
            available,
            threshold: variant.lowStockThreshold,
          })
        }
      }
    }
    return items.sort((a, b) => a.available - b.available)
  }, [products, locale])

  if (redirectToInbox) {
    return <DashboardRouteSkeleton label="Opening inbox" showToolbar={false} />
  }

  if (!canViewAnalytics) {
    const fallbackHref = hasStorePermission(role, "orders:view")
      ? "/dashboard/orders"
      : "/dashboard/products"
    const fallbackLabel = hasStorePermission(role, "orders:view")
      ? "Go to orders"
      : "Go to products"

    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title="Analytics are limited to owner and manager roles"
          description="Your current role has direct access to your daily workspace."
          action={
            <Button mode="primary" href={fallbackHref}>
              {fallbackLabel}
            </Button>
          }
        />
      </div>
    )
  }

  return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1
            className={cn(
              "text-title-mini-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km" ? `សួស្តី, ${activeStore.name}` : activeStore.name}
          </h1>
          <div className="flex items-center gap-2">
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                iconStart="calendar"
                aria-label="Analytics timeframe"
                className="min-w-32 justify-between"
              >
                {timeframe === "today"
                  ? "Today"
                  : timeframe === "7d"
                    ? "Last 7 days"
                    : "Last 30 days"}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={160}>
                <Dropdown.RadioGroup
                  value={timeframe}
                  onValueChange={(next) => setTimeframe(next as Timeframe)}
                >
                  <Dropdown.RadioItem value="today">Today</Dropdown.RadioItem>
                  <Dropdown.RadioItem value="7d">Last 7 days</Dropdown.RadioItem>
                  <Dropdown.RadioItem value="30d">
                    Last 30 days
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
            <Button
              mode="primary"
              href={
                pendingOrders.length > 0
                  ? "/dashboard/orders"
                  : !activeStore.botConnected
                    ? "/settings/channels"
                    : "/dashboard/orders"
              }
              iconEnd={<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden="true" />}
            >
              {pendingOrders.length > 0
                ? locale === "km"
                  ? `ផ្ទៀងផ្ទាត់ (${pendingOrders.length})`
                  : `Verify slips (${pendingOrders.length})`
                : !activeStore.botConnected
                  ? locale === "km"
                    ? "ភ្ជាប់បូត"
                    : "Connect channel"
                  : locale === "km"
                    ? "មើលការបញ្ជាទិញ"
                    : "View orders"}
            </Button>
          </div>
        </div>

        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardHeader>
            <CardTitle className="text-body-regular-medium text-text-primary">
              Shift snapshot
            </CardTitle>
            <CardAction>
              <Button mode="ghost" href="/dashboard/finance">
                Finance
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="pt-3">
            <div
              aria-label="Key store metrics"
              className="grid gap-3 sm:grid-cols-3"
            >
              <div className="flex min-w-0 flex-col justify-between gap-2 rounded-lg bg-bg-secondary px-3.5 py-3">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-body-mini-medium text-text-secondary">
                    {timeframe === "today" ? "Today's revenue" : "Period revenue"}
                  </span>
                  <Button
                    mode="subtle"
                    size="micro"
                    href="/dashboard/finance"
                    aria-label="View revenue in finance"
                  >
                    View
                  </Button>
                </div>
                {analyticsInitialLoading ? (
                  <>
                    <SkeletonText variant="text-title-small-medium" width="55%" />
                    <SkeletonText variant="text-body-mini-regular" width="65%" />
                  </>
                ) : analyticsQuery.error && visibleAnalytics === undefined ? (
                  <>
                    <span className="text-title-small-medium text-text-tertiary tabular-nums">
                      —
                    </span>
                    <Button
                      type="button"
                      mode="secondary"
                      size="micro"
                      onClick={() => void analyticsQuery.refresh()}
                      className="w-fit"
                    >
                      Retry analytics
                    </Button>
                  </>
                ) : (
                  <div
                    className={cn(
                      "flex min-w-0 flex-col gap-1 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                      analyticsSwitching && "opacity-60"
                    )}
                  >
                    <div className="flex min-w-0 items-end justify-between gap-2">
                      <span className="truncate text-title-small-medium text-text-primary tabular-nums">
                        {formatMoney(displayRevenueMinor, currency)}
                      </span>
                      {revenueSparkline.length >= 2 ? (
                        <SummarySparkline
                          values={revenueSparkline}
                          label="Paid order revenue trend"
                          tone="primary"
                        />
                      ) : null}
                    </div>
                    <span className="truncate text-body-mini-regular text-text-tertiary">
                      {timeframe === "today" ? "Paid today" : "Paid in period"}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-col justify-between gap-2 rounded-lg bg-bg-secondary px-3.5 py-3">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-body-mini-medium text-text-secondary">
                    Paid orders
                  </span>
                  <Button
                    mode="subtle"
                    size="micro"
                    href="/dashboard/orders"
                    aria-label="View paid orders"
                  >
                    View
                  </Button>
                </div>
                {analyticsInitialLoading ? (
                  <>
                    <SkeletonText variant="text-title-small-medium" width="45%" />
                    <SkeletonText variant="text-body-mini-regular" width="60%" />
                  </>
                ) : analyticsQuery.error && visibleAnalytics === undefined ? (
                  <>
                    <span className="text-title-small-medium text-text-tertiary tabular-nums">
                      —
                    </span>
                    <span className="text-body-mini-regular text-text-tertiary">
                      Confirmed via KHQR
                    </span>
                  </>
                ) : (
                  <div
                    className={cn(
                      "flex min-w-0 flex-col gap-1 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                      analyticsSwitching && "opacity-60"
                    )}
                  >
                    <span className="truncate text-title-small-medium text-text-primary tabular-nums">
                      {displayPaidCount}
                    </span>
                    <span className="truncate text-body-mini-regular text-text-tertiary tabular-nums">
                      {visibleAnalytics
                        ? `${visibleAnalytics.totalOrderCount} total orders`
                        : "Confirmed via KHQR"}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-col justify-between gap-2 rounded-lg bg-bg-secondary px-3.5 py-3">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-body-mini-medium text-text-secondary">
                    Awaiting verification
                  </span>
                  <Button
                    mode="subtle"
                    size="micro"
                    href="/dashboard/orders"
                    aria-label="View orders awaiting verification"
                  >
                    View
                  </Button>
                </div>
                {ordersStatus.loading ? (
                  <>
                    <SkeletonText variant="text-title-small-medium" width="40%" />
                    <SkeletonText variant="text-body-mini-regular" width="65%" />
                  </>
                ) : (
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span
                        className={cn(
                          "truncate text-title-small-medium tabular-nums",
                          pendingOrders.length > 0
                            ? "text-amber-emphasis"
                            : "text-text-primary"
                        )}
                      >
                        {pendingOrders.length}
                      </span>
                      {pendingOrders.length > 0 ? (
                        <Badge title="Needs review" type="amber" size="small" />
                      ) : (
                        <Badge title="All clear" type="green" size="small" />
                      )}
                    </div>
                    <span className="truncate text-body-mini-regular text-text-tertiary">
                      Tier-1 KHQR bank slips
                    </span>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <section className="grid gap-6 lg:grid-cols-2">
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader>
              <CardTitle className="text-body-regular-medium text-text-primary">
                Awaiting KHQR slip verification
              </CardTitle>
              <CardAction>
                <Button mode="ghost" href="/dashboard/orders">
                  View all
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="min-h-40 pt-3">
              {ordersStatus.loading ? (
                <DashboardInlineListSkeleton
                  label="Loading pending orders"
                  rows={3}
                />
              ) : ordersStatus.error && orders.length === 0 ? (
                <DashboardQueryError
                  title="Could not load pending slips"
                  message={ordersStatus.error}
                  onRetry={() => void ordersStatus.retry()}
                  retrying={ordersStatus.refreshing}
                />
              ) : pendingOrders.length === 0 ? (
                <EmptyState
                  size="inline"
                  icon="wallet-content"
                  title="No pending slips"
                  description="All uploaded KHQR transfer slips have been verified."
                />
              ) : (
                <div className="flex flex-col divide-y divide-border-gray">
                  {pendingOrders.map((order) => (
                    <Link
                      key={order.id}
                      href={`/dashboard/orders?order=${order.id}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-none hover:bg-control-hover/60"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="size-1.5 shrink-0 rounded-full bg-amber-base"
                          aria-hidden="true"
                        />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                              #{order.orderNumber}
                            </span>
                            <span className="truncate text-body-small-regular text-text-secondary">
                              {order.customerName}
                            </span>
                          </div>
                          <span className="truncate text-body-mini-regular text-text-tertiary">
                            {order.slip?.bankName ?? "KHQR"} · {order.createdAt}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="min-w-20 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {formatMoney(order.totalMinor, currency)}
                        </span>
                        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 text-text-tertiary" />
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
                Low-stock alerts
              </CardTitle>
              <CardAction>
                <Button mode="ghost" href="/dashboard/products">
                  Manage stock
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="min-h-40 pt-3">
              {productsStatus.loading ? (
                <DashboardInlineListSkeleton
                  label="Loading low-stock alerts"
                  rows={3}
                />
              ) : productsStatus.error && products.length === 0 ? (
                <DashboardQueryError
                  title="Could not load inventory"
                  message={productsStatus.error}
                  onRetry={() => void productsStatus.retry()}
                  retrying={productsStatus.refreshing}
                />
              ) : lowStockVariants.length === 0 ? (
                <EmptyState
                  size="inline"
                  icon="box"
                  title="Inventory healthy"
                  description="Every active variant is above its low-stock threshold."
                />
              ) : (
                <div className="flex flex-col divide-y divide-border-gray">
                  {lowStockVariants.map((item) => (
                    <div
                      key={`${item.productId}-${item.sku}`}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            item.available === 0 ? "bg-red-base" : "bg-amber-base"
                          )}
                          aria-hidden="true"
                        />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span
                            className={cn(
                              "truncate text-body-small-medium text-text-primary",
                              locale === "km" && "leading-relaxed"
                            )}
                          >
                            {item.productName}
                          </span>
                          <span className="truncate text-body-mini-regular text-text-tertiary">
                            {item.variantTitle} · {item.sku}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge
                          title={
                            item.available === 0
                              ? "Out of stock"
                              : `${item.available} left`
                          }
                          type={item.available === 0 ? "red" : "amber"}
                          size="small"
                        />
                        <Button
                          mode="secondary"
                          href="/dashboard/products"
                        >
                          Restock
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {!ordersStatus.loading && orders.length > 0 ? (
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader>
              <CardTitle className="text-body-regular-medium text-text-primary">
                Order status mix
              </CardTitle>
              <CardAction>
                <Button mode="ghost" href="/dashboard/orders">
                  View orders
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="pt-3">
              <SegmentedBreakdownBar
                segments={orderStatusSegments}
                ariaLabel="Orders grouped by payment and fulfillment status"
              />
            </CardContent>
          </Card>
        ) : null}

        {canViewCustomers && acquisitionQuery.data ? (
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader>
              <CardTitle className="text-body-regular-medium text-text-primary">
                Customer acquisition
              </CardTitle>
              <CardAction>
                <Button mode="ghost" href="/dashboard/customers">
                  View CRM
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-4 pt-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-border-gray bg-bg-secondary/40 p-3">
                  <p className="text-body-mini-regular text-text-secondary">Total CRM</p>
                  <p className="mt-1 text-title-mini-medium text-text-primary tabular-nums">
                    {acquisitionQuery.data.totalCustomers}
                  </p>
                </div>
                <div className="rounded-lg border border-border-gray bg-bg-secondary/40 p-3">
                  <p className="text-body-mini-regular text-text-secondary">New (7d)</p>
                  <p className="mt-1 text-title-mini-medium text-text-primary tabular-nums">
                    {acquisitionQuery.data.newLast7Days}
                  </p>
                </div>
                <div className="rounded-lg border border-border-gray bg-bg-secondary/40 p-3">
                  <p className="text-body-mini-regular text-text-secondary">New (30d)</p>
                  <p className="mt-1 text-title-mini-medium text-text-primary tabular-nums">
                    {acquisitionQuery.data.newLast30Days}
                  </p>
                </div>
                <div className="rounded-lg border border-border-gray bg-bg-secondary/40 p-3">
                  <p className="text-body-mini-regular text-text-secondary">Repeat buyers</p>
                  <p className="mt-1 text-title-mini-medium text-text-primary tabular-nums">
                    {acquisitionQuery.data.repeatBuyers}
                  </p>
                </div>
              </div>
              {acquisitionQuery.data.byChannel.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-body-mini-medium text-text-secondary">
                    Channels:
                  </span>
                  {acquisitionQuery.data.byChannel.map((item) => (
                    <Badge
                      key={item.channel}
                      title={`${item.channel} · ${item.count}`}
                      type="blue"
                      size="small"
                    />
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>
  )
}
