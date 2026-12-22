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
import { Tabs } from "@workspace/ui/components/ui/tabs"
import {
  DashboardInlineListSkeleton,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import {
  FinanceHeaderControls,
  FinancePanel,
} from "@/components/dashboard/finance-panel"
import { ResourceIndexPage } from "@/components/dashboard/resource-index-layout"
import {
  SegmentedBreakdownBar,
  SummarySparkline,
  type SegmentedBreakdownItem,
} from "@/components/dashboard/summary-primitives"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useCustomerAcquisition, useStoreAnalytics, useStoreChannels } from "@/hooks"
import { formatBrowserTabTitle, isLocalRuntime } from "@/lib/browser-tab"
import {
  resolveDashboardTab,
  type DashboardOverviewTab,
  type FinanceDatePreset,
} from "@/lib/finance-helpers"
import { formatMoney, hasStorePermission, NAV_LABELS } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  hasActiveChannelConnection,
  shouldRedirectDashboardToInbox,
} from "@/lib/inbox-state"
import { getBrowserQueryClient } from "@/lib/query/client"
import { prefetchDashboardRoute } from "@/lib/query/prefetch"
import { createMerchantScope } from "@/lib/query/scope"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import welcomeWave from "wobli/icons/welcome-wave"
import { WobliSticker } from "@/components/brand/wobli-sticker"

type Timeframe = "today" | "7d" | "30d"
type GreetingPeriod = "welcome" | "morning" | "afternoon" | "evening"

const subscribeNoop = () => () => {}

function getGreetingPeriod(hour: number): GreetingPeriod {
  if (hour < 12) return "morning"
  if (hour < 18) return "afternoon"
  return "evening"
}

function getGreetingHeading(
  period: GreetingPeriod,
  name: string,
  isKm: boolean
): string {
  if (isKm) {
    const prefix =
      period === "morning"
        ? "អរុណសួស្តី"
        : period === "afternoon"
          ? "ទិវាសួស្តី"
          : period === "evening"
            ? "សាយណ្ហសួស្តី"
            : "ស្វាគមន៍មកវិញ"
    return name ? `${prefix}, ${name}` : prefix
  }
  const prefix =
    period === "morning"
      ? "Good morning"
      : period === "afternoon"
        ? "Good afternoon"
        : period === "evening"
          ? "Good evening"
          : "Welcome back"
  return name ? `${prefix}, ${name}` : prefix
}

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
    ownerProfile,
    role,
    locale,
    currency,
    orders,
    ordersStatus,
    ordersRevision,
    products,
    productsStatus,
    catalogScope,
  } = useHangBong()

  const viewParam = searchParams.get("view")
  const tabParam = searchParams.get("tab")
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
    tabParam,
  })

  React.useEffect(() => {
    if (redirectToInbox) {
      router.replace("/dashboard/inbox")
    }
  }, [redirectToInbox, router])

  const [timeframe, setTimeframe] = React.useState<Timeframe>("today")
  const [financePreset, setFinancePreset] =
    React.useState<FinanceDatePreset>("30d")
  const greetingPeriod = React.useSyncExternalStore(
    subscribeNoop,
    () => getGreetingPeriod(new Date().getHours()),
    () => "welcome" as GreetingPeriod
  )

  const canViewAnalytics = hasStorePermission(role, "analytics:view")
  const canViewFinance =
    Boolean(impersonation) || hasStorePermission(role, "finance:view")
  const canViewCustomers = hasStorePermission(role, "customers:view")
  const activeTab = resolveDashboardTab({
    tabParam,
    canViewAnalytics,
    canViewFinance,
  })
  const showTabs = canViewAnalytics && canViewFinance

  const handleTabChange = React.useCallback(
    (next: DashboardOverviewTab) => {
      const params = new URLSearchParams(searchParams.toString())
      if (next === "finance") {
        params.set("tab", "finance")
        params.delete("view")
      } else {
        params.delete("tab")
        params.set("view", "overview")
      }
      const query = params.toString()
      router.replace(query ? `/dashboard?${query}` : "/dashboard", {
        scroll: false,
      })
    },
    [router, searchParams]
  )

  const handlePrefetchFinance = React.useCallback(() => {
    if (!catalogScope.storeId || !catalogScope.principalId || !canViewFinance) {
      return
    }
    prefetchDashboardRoute({
      href: "/dashboard?tab=finance",
      queryClient: getBrowserQueryClient(),
      scope: createMerchantScope({
        principalId: catalogScope.principalId,
        storeId: catalogScope.storeId,
        impersonationSessionId: catalogScope.impersonationSessionId,
      }),
      role,
      hasImpersonation: Boolean(catalogScope.impersonationSessionId),
    })
  }, [
    canViewFinance,
    catalogScope.impersonationSessionId,
    catalogScope.principalId,
    catalogScope.storeId,
    role,
  ])

  React.useEffect(() => {
    if (!activeTab) return
    const isLocal = isLocalRuntime({ hostname: window.location.hostname })
    const pageTitle =
      activeTab === "finance"
        ? NAV_LABELS[locale].finance
        : NAV_LABELS[locale].overview
    document.title = formatBrowserTabTitle(pageTitle, {
      isLocal,
      storeName: activeStore.name,
    })
  }, [activeTab, locale, activeStore.name])

  const analyticsQuery = useStoreAnalytics(activeStore.id, timeframe, {
    enabled:
      Boolean(activeStore.id) &&
      canViewAnalytics &&
      activeTab === "overview" &&
      !redirectToInbox,
    impersonationSessionId: impersonation?.id,
  })
  const acquisitionQuery = useCustomerAcquisition(activeStore.id, {
    enabled:
      Boolean(activeStore.id) &&
      canViewCustomers &&
      activeTab === "overview" &&
      !redirectToInbox,
    impersonationSessionId: impersonation?.id,
  })
  const refreshAnalytics = analyticsQuery.refresh

  const visibleAnalytics = analyticsQuery.data
  const analyticsInitialLoading =
    analyticsQuery.loading && visibleAnalytics === undefined
  const analyticsSwitching = analyticsQuery.isPlaceholderData

  React.useEffect(() => {
    if (ordersRevision === 0 || activeTab !== "overview" || !canViewAnalytics) {
      return
    }
    void refreshAnalytics()
  }, [ordersRevision, refreshAnalytics, activeTab, canViewAnalytics])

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
        label: locale === "km" ? "បានបង់ និងដឹកជញ្ជូន" : "Paid & fulfilled",
        value: paidCount,
        formattedValue: `${paidCount}`,
        sublabel: formatMoney(paidTotal, currency),
        dotClass: "bg-fill-green",
        colorVar: "var(--fill-green)",
        toneClass: "text-green-emphasis",
      },
      {
        key: "awaiting",
        label: locale === "km" ? "រង់ចាំវិក្កយបត្រ" : "Awaiting slip",
        value: awaitingCount,
        formattedValue: `${awaitingCount}`,
        sublabel: formatMoney(awaitingTotal, currency),
        dotClass: "bg-fill-amber",
        colorVar: "var(--fill-amber)",
        toneClass: awaitingCount > 0 ? "text-amber-emphasis" : "text-text-primary",
      },
      {
        key: "pending",
        label: locale === "km" ? "រង់ចាំការទូទាត់" : "Pending payment",
        value: pendingCount,
        formattedValue: `${pendingCount}`,
        sublabel: formatMoney(pendingTotal, currency),
        dotClass: "bg-fill-blue",
        colorVar: "var(--fill-blue)",
        toneClass: "text-blue-emphasis",
      },
      {
        key: "closed",
        label: locale === "km" ? "បានសងប្រាក់ / បិទ" : "Refunded / closed",
        value: closedCount,
        formattedValue: `${closedCount}`,
        sublabel: formatMoney(closedTotal, currency),
        dotClass: "bg-fill-red",
        colorVar: "var(--fill-red)",
        toneClass: closedCount > 0 ? "text-red-emphasis" : "text-text-secondary",
      },
    ]
  }, [orders, currency, locale])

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

  if (!activeTab) {
    const fallbackHref = hasStorePermission(role, "orders:view")
      ? "/dashboard/orders"
      : "/dashboard/products"
    const isKm = locale === "km"
    const fallbackLabel = hasStorePermission(role, "orders:view")
      ? isKm
        ? "ទៅកាន់ការបញ្ជាទិញ"
        : "Go to orders"
      : isKm
        ? "ទៅកាន់ផលិតផល"
        : "Go to products"

    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title={
            isKm
              ? "របាយការណ៍វិភាគត្រូវបានកំណត់សម្រាប់ម្ចាស់ហាង និងអ្នកគ្រប់គ្រង"
              : "Analytics are limited to owner and manager roles"
          }
          description={
            isKm
              ? "តួនាទីបច្ចុប្បន្នរបស់អ្នកអាចចូលប្រើផ្នែកការងារប្រចាំថ្ងៃបានដោយផ្ទាល់។"
              : "Your current role has direct access to your daily workspace."
          }
          action={
            <Button mode="primary" href={fallbackHref}>
              {fallbackLabel}
            </Button>
          }
        />
      </div>
    )
  }

  const isKm = locale === "km"

  const headerActions =
    activeTab === "finance" ? (
      <FinanceHeaderControls
        preset={financePreset}
        onPresetChange={setFinancePreset}
      />
    ) : (
      <>
        <Dropdown.Root>
          <Dropdown.Trigger
            buttonWithChevron
            iconStart="calendar"
            aria-label={isKm ? "រយៈពេលវិភាគ" : "Analytics timeframe"}
            className="min-w-32 justify-between"
          >
            {timeframe === "today"
              ? isKm
                ? "ថ្ងៃនេះ"
                : "Today"
              : timeframe === "7d"
                ? isKm
                  ? "7 ថ្ងៃចុងក្រោយ"
                  : "Last 7 days"
                : isKm
                  ? "30 ថ្ងៃចុងក្រោយ"
                  : "Last 30 days"}
          </Dropdown.Trigger>
          <Dropdown.Content align="end" size={160}>
            <Dropdown.RadioGroup
              value={timeframe}
              onValueChange={(next) => setTimeframe(next as Timeframe)}
            >
              <Dropdown.RadioItem value="today">
                {isKm ? "ថ្ងៃនេះ" : "Today"}
              </Dropdown.RadioItem>
              <Dropdown.RadioItem value="7d">
                {isKm ? "7 ថ្ងៃចុងក្រោយ" : "Last 7 days"}
              </Dropdown.RadioItem>
              <Dropdown.RadioItem value="30d">
                {isKm ? "30 ថ្ងៃចុងក្រោយ" : "Last 30 days"}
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
          iconEnd={
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              strokeWidth={2}
              aria-hidden="true"
            />
          }
        >
          {pendingOrders.length > 0
            ? isKm
              ? `ផ្ទៀងផ្ទាត់ (${pendingOrders.length})`
              : `Verify slips (${pendingOrders.length})`
            : !activeStore.botConnected
              ? isKm
                ? "ភ្ជាប់បូត"
                : "Connect channel"
              : isKm
                ? "មើលការបញ្ជាទិញ"
                : "View orders"}
        </Button>
      </>
    )

  const firstName = ownerProfile.name.trim().split(/\s+/)[0] ?? ""
  const greetingSummary = (() => {
    if (ordersStatus.loading || productsStatus.loading) {
      return isKm
        ? `សូមពិនិត្យសកម្មភាពថ្ងៃនេះសម្រាប់ ${activeStore.name}។`
        : `Review today's activity for ${activeStore.name}.`
    }
    const slips = pendingOrders.length
    const lowStock = lowStockVariants.length
    if (slips > 0 && lowStock > 0) {
      return isKm
        ? `មានវិក្កយបត្រ ${slips} ត្រូវពិនិត្យ និងជម្រើសទំនិញ ${lowStock} មានស្តុកតិច។`
        : `${slips} ${slips === 1 ? "slip needs" : "slips need"} verification and ${lowStock} ${lowStock === 1 ? "variant is" : "variants are"} low on stock.`
    }
    if (slips > 0) {
      return isKm
        ? `មានវិក្កយបត្រ KHQR ចំនួន ${slips} កំពុងរង់ចាំការផ្ទៀងផ្ទាត់។`
        : `${slips} KHQR ${slips === 1 ? "slip is" : "slips are"} waiting for verification.`
    }
    if (lowStock > 0) {
      return isKm
        ? `មានជម្រើសទំនិញ ${lowStock} នៅត្រឹម ឬក្រោមកម្រិតស្តុកតិច។`
        : `${lowStock} ${lowStock === 1 ? "variant is" : "variants are"} at or below the low-stock threshold.`
    }
    if (!activeStore.botConnected) {
      return isKm
        ? "ភ្ជាប់ឆានែលដើម្បីចាប់ផ្តើមទទួលការបញ្ជាទិញតាមការជជែក។"
        : "Connect a channel to start receiving orders in chat."
    }
    return isKm
      ? "មិនមានវិក្កយបត្ររង់ចាំ ឬការជូនដំណឹងស្តុកតិចនៅពេលនេះទេ។"
      : "No pending slips or low-stock alerts right now."
  })()

  const overviewSection = (
    <div className="flex flex-col gap-6">
        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <div className="flex items-center justify-between gap-4 sm:gap-6">
            <div className="min-w-0 flex-1 space-y-1.5">
              <h2
                className={cn(
                  "min-w-0 wrap-anywhere text-title-mini-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {getGreetingHeading(
                  greetingPeriod,
                  firstName || activeStore.name,
                  isKm
                )}
              </h2>
              <p
                className={cn(
                  "max-w-prose text-body-small-regular text-text-secondary tabular-nums",
                  isKm && "leading-relaxed"
                )}
              >
                {greetingSummary}
              </p>
            </div>
            <WobliSticker
              icon={welcomeWave}
              label={isKm ? "រូបភាពស្វាគមន៍" : "Welcome illustration"}
              loop={false}
              replayOnHover
              className="size-20 sm:size-24"
            />
          </div>
        </Card>

        <section
          aria-labelledby="shift-snapshot-heading"
          className="flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="shift-snapshot-heading"
              className={cn(
                "min-w-0 wrap-anywhere text-body-regular-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "ទិដ្ឋភាពការងារវេននេះ" : "Shift snapshot"}
            </h2>
            {canViewFinance ? (
              <Button
                type="button"
                mode="ghost"
                size="small"
                onClick={() => handleTabChange("finance")}
              >
                {isKm ? "មើលហិរញ្ញវត្ថុ" : "View finance"}
              </Button>
            ) : null}
          </div>
          <div
            aria-label={isKm ? "សូចនាករសំខាន់ៗរបស់ហាង" : "Key store metrics"}
            className="grid gap-3 sm:grid-cols-3"
          >
            <div className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-border-gray bg-bg-primary p-4">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-body-mini-medium text-text-secondary">
                    {timeframe === "today"
                      ? isKm
                        ? "ចំណូលថ្ងៃនេះ"
                        : "Today's revenue"
                      : isKm
                        ? "ចំណូលក្នុងរយៈពេលនេះ"
                        : "Period revenue"}
                  </span>
                  {canViewFinance ? (
                    <Button
                      type="button"
                      mode="subtle"
                      size="micro"
                      onClick={() => handleTabChange("finance")}
                      aria-label={
                        isKm
                          ? "មើលចំណូលក្នុងហិរញ្ញវត្ថុ"
                          : "View revenue in finance"
                      }
                    >
                      {isKm ? "មើល" : "View"}
                    </Button>
                  ) : null}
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
                      {isKm ? "ព្យាយាមផ្ទុកម្តងទៀត" : "Retry analytics"}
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
                      {timeframe === "today"
                        ? isKm
                          ? "បានបង់ថ្ងៃនេះ"
                          : "Paid today"
                        : isKm
                          ? "បានបង់ក្នុងរយៈពេលនេះ"
                          : "Paid in period"}
                    </span>
                  </div>
                )}
              </div>

            <div className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-border-gray bg-bg-primary p-4">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-body-mini-medium text-text-secondary">
                    {isKm ? "ការបញ្ជាទិញបានបង់" : "Paid orders"}
                  </span>
                  <Button
                    mode="subtle"
                    size="micro"
                    href="/dashboard/orders"
                    aria-label={isKm ? "មើលការបញ្ជាទិញបានបង់" : "View paid orders"}
                  >
                    {isKm ? "មើល" : "View"}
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
                      {isKm ? "ផ្ទៀងផ្ទាត់តាម KHQR" : "Confirmed via KHQR"}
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
                        ? isKm
                          ? `${visibleAnalytics.totalOrderCount} ការបញ្ជាទិញសរុប`
                          : `${visibleAnalytics.totalOrderCount} total orders`
                        : isKm
                          ? "ផ្ទៀងផ្ទាត់តាម KHQR"
                          : "Confirmed via KHQR"}
                    </span>
                  </div>
                )}
              </div>

            <div className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-border-gray bg-bg-primary p-4">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-body-mini-medium text-text-secondary">
                    {isKm ? "រង់ចាំការផ្ទៀងផ្ទាត់" : "Awaiting verification"}
                  </span>
                  <Button
                    mode="subtle"
                    size="micro"
                    href="/dashboard/orders"
                    aria-label={isKm ? "មើលការបញ្ជាទិញរង់ចាំផ្ទៀងផ្ទាត់" : "View orders awaiting verification"}
                  >
                    {isKm ? "មើល" : "View"}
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
                        <Badge
                          title={isKm ? "ត្រូវពិនិត្យ" : "Needs review"}
                          type="amber"
                          size="small"
                        />
                      ) : (
                        <Badge
                          title={isKm ? "រួចរាល់ទាំងអស់" : "All clear"}
                          type="green"
                          size="small"
                        />
                      )}
                    </div>
                    <span className="truncate text-body-mini-regular text-text-tertiary">
                      {isKm ? "វិក្កយបត្រផ្ទេរប្រាក់ KHQR" : "Tier-1 KHQR bank slips"}
                    </span>
                  </div>
                )}
              </div>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader>
              <CardTitle
                className={cn(
                  "text-body-regular-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm ? "រង់ចាំផ្ទៀងផ្ទាត់វិក្កយបត្រ KHQR" : "Awaiting KHQR slip verification"}
              </CardTitle>
              <CardAction>
                <Button mode="ghost" href="/dashboard/orders">
                  {isKm ? "មើលទាំងអស់" : "View all"}
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="min-h-40 pt-3">
              {ordersStatus.loading ? (
                <DashboardInlineListSkeleton
                  label={isKm ? "កំពុងផ្ទុកការបញ្ជាទិញរង់ចាំ" : "Loading pending orders"}
                  rows={3}
                />
              ) : ordersStatus.error && orders.length === 0 ? (
                <DashboardQueryError
                  title={isKm ? "មិនអាចផ្ទុកវិក្កយបត្ររង់ចាំបានទេ" : "Could not load pending slips"}
                  message={ordersStatus.error}
                  onRetry={() => void ordersStatus.retry()}
                  retrying={ordersStatus.refreshing}
                />
              ) : pendingOrders.length === 0 ? (
                <EmptyState
                  size="inline"
                  icon="wallet-content"
                  title={isKm ? "គ្មានវិក្កយបត្ររង់ចាំទេ" : "No pending slips"}
                  description={
                    isKm
                      ? "វិក្កយបត្រផ្ទេរប្រាក់ KHQR ដែលបានបញ្ចូលទាំងអស់ត្រូវបានផ្ទៀងផ្ទាត់រួចហើយ។"
                      : "All uploaded KHQR transfer slips have been verified."
                  }
                />
              ) : (
                <div className="flex flex-col divide-y divide-border-gray">
                  {pendingOrders.map((order) => (
                    <Link
                      key={order.id}
                      href={`/dashboard/orders/${encodeURIComponent(order.id)}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-none hover:bg-brand-tint-subtle"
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
              <CardTitle
                className={cn(
                  "text-body-regular-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm ? "ការជូនដំណឹងស្តុកទំនិញតិច" : "Low-stock alerts"}
              </CardTitle>
              <CardAction>
                <Button mode="ghost" href="/dashboard/products">
                  {isKm ? "គ្រប់គ្រងស្តុក" : "Manage stock"}
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="min-h-40 pt-3">
              {productsStatus.loading ? (
                <DashboardInlineListSkeleton
                  label={isKm ? "កំពុងផ្ទុកស្តុកទំនិញតិច" : "Loading low-stock alerts"}
                  rows={3}
                />
              ) : productsStatus.error && products.length === 0 ? (
                <DashboardQueryError
                  title={isKm ? "មិនអាចផ្ទុកស្តុកទំនិញបានទេ" : "Could not load inventory"}
                  message={productsStatus.error}
                  onRetry={() => void productsStatus.retry()}
                  retrying={productsStatus.refreshing}
                />
              ) : lowStockVariants.length === 0 ? (
                <EmptyState
                  size="inline"
                  icon="no-usage"
                  title={isKm ? "ស្តុកទំនិញគ្រប់គ្រាន់" : "Inventory healthy"}
                  description={
                    isKm
                      ? "គ្រប់ជម្រើសទំនិញសកម្មទាំងអស់មានចំនួនលើសកម្រិតកំណត់។"
                      : "Every active variant is above its low-stock threshold."
                  }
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
                              ? isKm
                                ? "អស់ស្តុក"
                                : "Out of stock"
                              : isKm
                                ? `នៅសល់ ${item.available}`
                                : `${item.available} left`
                          }
                          type={item.available === 0 ? "red" : "amber"}
                          size="small"
                        />
                        <Button
                          mode="secondary"
                          href="/dashboard/products"
                        >
                          {isKm ? "បន្ថែមស្តុក" : "Restock"}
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
              <CardTitle
                className={cn(
                  "text-body-regular-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm ? "សមាមាត្រស្ថានភាពការបញ្ជាទិញ" : "Order status mix"}
              </CardTitle>
              <CardAction>
                <Button mode="ghost" href="/dashboard/orders">
                  {isKm ? "មើលការបញ្ជាទិញ" : "View orders"}
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="pt-3">
              <SegmentedBreakdownBar
                segments={orderStatusSegments}
                ariaLabel={
                  isKm
                    ? "ការបញ្ជាទិញបែងចែកតាមស្ថានភាពទូទាត់ និងការដឹកជញ្ជូន"
                    : "Orders grouped by payment and fulfillment status"
                }
              />
            </CardContent>
          </Card>
        ) : null}

        {canViewCustomers && acquisitionQuery.data ? (
          <section
            aria-labelledby="customer-acquisition-heading"
            className="flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="customer-acquisition-heading"
                className={cn(
                  "min-w-0 wrap-anywhere text-body-regular-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm ? "កំណើនអតិថិជន" : "Customer acquisition"}
              </h2>
              <Button mode="ghost" size="small" href="/dashboard/customers">
                {isKm ? "មើលអតិថិជន" : "View CRM"}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-border-gray bg-bg-primary p-4">
                <p className="truncate text-body-mini-regular text-text-secondary">
                  {isKm ? "អតិថិជនសរុប" : "Total CRM"}
                </p>
                <p className="text-title-mini-medium text-text-primary tabular-nums">
                  {acquisitionQuery.data.totalCustomers}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-border-gray bg-bg-primary p-4">
                <p className="truncate text-body-mini-regular text-text-secondary">
                  {isKm ? "ថ្មី (7 ថ្ងៃ)" : "New (7d)"}
                </p>
                <p className="text-title-mini-medium text-text-primary tabular-nums">
                  {acquisitionQuery.data.newLast7Days}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-border-gray bg-bg-primary p-4">
                <p className="truncate text-body-mini-regular text-text-secondary">
                  {isKm ? "ថ្មី (30 ថ្ងៃ)" : "New (30d)"}
                </p>
                <p className="text-title-mini-medium text-text-primary tabular-nums">
                  {acquisitionQuery.data.newLast30Days}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-border-gray bg-bg-primary p-4">
                <p className="truncate text-body-mini-regular text-text-secondary">
                  {isKm ? "អតិថិជនទិញម្តងទៀត" : "Repeat buyers"}
                </p>
                <p className="text-title-mini-medium text-text-primary tabular-nums">
                  {acquisitionQuery.data.repeatBuyers}
                </p>
              </div>
            </div>
            {acquisitionQuery.data.byChannel.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-body-mini-medium text-text-secondary">
                  {isKm ? "ឆានែល:" : "Channels:"}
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
          </section>
        ) : null}
    </div>
  )

  const header = (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h1
        className={cn(
          "min-w-0 wrap-anywhere text-title-mini-medium text-text-primary",
          isKm && "leading-relaxed"
        )}
      >
        {activeStore.name}
      </h1>
      <div className="flex flex-wrap items-center gap-2">{headerActions}</div>
    </header>
  )

  if (!showTabs) {
    return (
      <ResourceIndexPage>
        {header}
        {activeTab === "finance" ? (
          <FinancePanel preset={financePreset} />
        ) : (
          overviewSection
        )}
      </ResourceIndexPage>
    )
  }

  return (
    <ResourceIndexPage>
      {header}
      <Tabs.Root
        value={activeTab}
        onValueChange={(next) => handleTabChange(next as DashboardOverviewTab)}
        className="gap-5 md:gap-6"
      >
        <Tabs.List
          variant="line"
          size="regular"
          divider="bottom"
          aria-label={isKm ? "ផ្នែកទិដ្ឋភាពទូទៅ" : "Dashboard views"}
          className="w-full"
        >
          <Tabs.Trigger value="overview">
            {isKm ? "ទិដ្ឋភាពទូទៅ" : "Overview"}
          </Tabs.Trigger>
          <Tabs.Trigger
            value="finance"
            onMouseEnter={handlePrefetchFinance}
            onFocus={handlePrefetchFinance}
          >
            {isKm ? "ហិរញ្ញវត្ថុ" : "Finance"}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="overview">{overviewSection}</Tabs.Content>
        <Tabs.Content value="finance">
          <FinancePanel preset={financePreset} />
        </Tabs.Content>
      </Tabs.Root>
    </ResourceIndexPage>
  )
}
