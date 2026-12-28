"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import welcomeWave from "wobli/icons/welcome-wave"
import {
  RiArrowRightSLine,
  RiBox3Fill,
  RiCalendarCheckFill,
  RiCoinsFill,
  RiGroupFill,
  RiRepeatFill,
  RiShoppingBasket2Fill,
  RiTimeFill,
  RiUserAddFill,
} from "@remixicon/react"

import {
  StatCards,
  type Stat,
} from "@workspace/ui/components/application/dashboard/stat-cards"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { cx } from "@workspace/ui/utils/cx"
import {
  DashboardInlineListSkeleton,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { ChannelPostsSection } from "@/components/dashboard/channel-posts-section"
import {
  FinanceHeaderControls,
  FinancePanel,
} from "@/components/dashboard/finance-panel"
import { ResourceIndexPage } from "@/components/dashboard/resource-index-layout"
import {
  SegmentedBreakdownBar,
  type SegmentedBreakdownItem,
} from "@/components/dashboard/summary-primitives"
import {
  KhqrHiddenNotice,
  useKhqrHidden,
} from "@/components/dashboard/khqr-hidden-notice"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  useCustomerAcquisition,
  useStoreAnalytics,
  useStoreChannels,
} from "@/hooks"
import { formatBrowserTabTitle, isLocalRuntime } from "@/lib/browser-tab"
import {
  resolveDashboardTab,
  type DashboardOverviewTab,
  type FinanceDatePreset,
} from "@/lib/finance-helpers"
import {
  convertDisplayMinor,
  formatMoney,
  hasStorePermission,
  NAV_LABELS,
} from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  hasActiveChannelConnection,
  shouldRedirectDashboardToInbox,
} from "@/lib/inbox-state"
import { getBrowserQueryClient } from "@/lib/query/client"
import { prefetchDashboardRoute } from "@/lib/query/prefetch"
import { createMerchantScope } from "@/lib/query/scope"
import { WobliSticker } from "@/components/brand/wobli-sticker"
import { ButtonNextLink } from "@/components/ui/links"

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
  const khqrHidden = useKhqrHidden()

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
        paidTotal += convertDisplayMinor(
          order.totalMinor,
          currency,
          order.currency
        )
      } else if (order.status === "awaiting_verification") {
        awaitingCount += 1
        awaitingTotal += convertDisplayMinor(
          order.totalMinor,
          currency,
          order.currency
        )
      } else if (
        order.status === "pending_payment" ||
        order.status === "partially_paid"
      ) {
        pendingCount += 1
        pendingTotal += convertDisplayMinor(
          order.totalMinor,
          currency,
          order.currency
        )
      } else {
        closedCount += 1
        closedTotal += convertDisplayMinor(
          order.totalMinor,
          currency,
          order.currency
        )
      }
    }

    return [
      {
        key: "paid",
        label: locale === "km" ? "បានបង់ និងដឹកជញ្ជូន" : "Paid & fulfilled",
        value: paidCount,
        formattedValue: `${paidCount}`,
        sublabel: formatMoney(paidTotal, currency),
        colorVar: "var(--color-chart-7)",
        toneClass: "text-status-lime-text",
      },
      {
        key: "awaiting",
        label: locale === "km" ? "រង់ចាំវិក្កយបត្រ" : "Awaiting slip",
        value: awaitingCount,
        formattedValue: `${awaitingCount}`,
        sublabel: formatMoney(awaitingTotal, currency),
        colorVar: "var(--color-chart-8)",
        toneClass:
          awaitingCount > 0 ? "text-status-yellow-text" : "text-text-primary",
      },
      {
        key: "pending",
        label: locale === "km" ? "រង់ចាំការទូទាត់" : "Pending payment",
        value: pendingCount,
        formattedValue: `${pendingCount}`,
        sublabel: formatMoney(pendingTotal, currency),
        colorVar: "var(--color-chart-6)",
        toneClass: "text-accent-600",
      },
      {
        key: "closed",
        label: locale === "km" ? "បានសងប្រាក់ / បិទ" : "Refunded / closed",
        value: closedCount,
        formattedValue: `${closedCount}`,
        sublabel: formatMoney(closedTotal, currency),
        colorVar: "var(--color-chart-3)",
        toneClass:
          closedCount > 0 ? "text-text-error-primary" : "text-text-secondary",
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
          figure="no-files"
          size="page"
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
          actions={
            <ButtonNextLink size="small" href={fallbackHref}>
              {fallbackLabel}
            </ButtonNextLink>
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
        <Select
          aria-label={isKm ? "រយៈពេលវិភាគ" : "Analytics timeframe"}
          size="sm"
          className="min-w-32"
          selectedKey={timeframe}
          onSelectionChange={(key) => {
            const next = String(key)
            setTimeframe(next as Timeframe)
          }}
        >
          <SelectItem id="today" textValue={isKm ? "ថ្ងៃនេះ" : "Today"}>
            {isKm ? "ថ្ងៃនេះ" : "Today"}
          </SelectItem>
          <SelectItem id="7d" textValue={isKm ? "7 ថ្ងៃចុងក្រោយ" : "Last 7 days"}>
            {isKm ? "7 ថ្ងៃចុងក្រោយ" : "Last 7 days"}
          </SelectItem>
          <SelectItem
            id="30d"
            textValue={isKm ? "30 ថ្ងៃចុងក្រោយ" : "Last 30 days"}
          >
            {isKm ? "30 ថ្ងៃចុងក្រោយ" : "Last 30 days"}
          </SelectItem>
        </Select>
        <ButtonNextLink
          size="small"
          trailingIcon={RiArrowRightSLine}
          href={
            pendingOrders.length > 0
              ? "/dashboard/orders"
              : !activeStore.botConnected
                ? "/settings/channels"
                : "/dashboard/orders"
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
        </ButtonNextLink>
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
      {/* Wider screens show it in the sidebar. */}
      {khqrHidden ? <KhqrHiddenNotice className="md:hidden" /> : null}
      <div className="min-w-0 rounded-2xl surface-card p-5">
        <div className="flex items-center justify-between gap-4 sm:gap-6">
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2
              className={cx(
                "min-w-0 text-title-3-medium wrap-anywhere text-text-primary",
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
              className={cx(
                "max-w-prose text-body-regular text-text-secondary tabular-nums",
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
      </div>

      <section
        aria-labelledby="shift-snapshot-heading"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="shift-snapshot-heading"
            className={cx(
              "min-w-0 text-headline-medium wrap-anywhere text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "ទិដ្ឋភាពការងារវេននេះ" : "Shift snapshot"}
          </h2>
          {canViewFinance ? (
            <Button
              variant="ghost"
              size="small"
              type="button"
              onClick={() => handleTabChange("finance")}
            >
              {isKm ? "មើលហិរញ្ញវត្ថុ" : "View finance"}
            </Button>
          ) : null}
        </div>
        <div
          aria-label={isKm ? "សូចនាករសំខាន់ៗរបស់ហាង" : "Key store metrics"}
          aria-busy={analyticsSwitching || undefined}
          className={cx(
            "flex flex-col gap-3 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            analyticsSwitching && "opacity-60"
          )}
        >
          {analyticsInitialLoading ||
          ordersStatus.loading ||
          productsStatus.loading ? (
            <div
              role="status"
              aria-busy="true"
              aria-label={isKm ? "កំពុងផ្ទុកសូចនាករ" : "Loading metrics"}
              className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="flex min-w-0 flex-col rounded-2xl bg-background-secondary-default p-2"
                >
                  <div className="p-2">
                    <Skeleton shape="rect" className="size-10 rounded-2lg" />
                  </div>
                  <div className="flex flex-col gap-2 px-2 pt-2.5 pb-3.5">
                    <Skeleton shape="text" className="h-4 w-24" />
                    <Skeleton shape="text" className="h-8 w-32" />
                  </div>
                  <Skeleton shape="rect" className="h-9 w-full rounded-2lg" />
                </div>
              ))}
            </div>
          ) : (
            <StatCards
              variant="footer"
              stats={
                [
                  {
                    icon: RiCoinsFill,
                    label:
                      timeframe === "today"
                        ? isKm
                          ? "ចំណូលថ្ងៃនេះ"
                          : "Today's revenue"
                        : isKm
                          ? "ចំណូលក្នុងរយៈពេលនេះ"
                          : "Period revenue",
                    value:
                      analyticsQuery.error && visibleAnalytics === undefined
                        ? "—"
                        : formatMoney(
                            displayRevenueMinor,
                            currency,
                            activeStore.currency
                          ),
                    delta: isKm
                      ? `${displayPaidCount} បានបង់`
                      : `${displayPaidCount} paid`,
                    deltaColor: displayPaidCount > 0 ? "lime" : "neutral",
                    tone: "blue",
                    caption:
                      timeframe === "today"
                        ? isKm
                          ? "បានបង់ថ្ងៃនេះ"
                          : "Paid today"
                        : isKm
                          ? "បានបង់ក្នុងរយៈពេលនេះ"
                          : "Paid in period",
                    hint: isKm
                      ? "ចំណូលសរុបពីការបញ្ជាទិញដែលបានបង់ក្នុងរយៈពេលនេះ។"
                      : "Gross paid revenue for the selected timeframe.",
                  },
                  {
                    icon: RiShoppingBasket2Fill,
                    label: isKm ? "ការបញ្ជាទិញបានបង់" : "Paid orders",
                    value:
                      analyticsQuery.error && visibleAnalytics === undefined
                        ? "—"
                        : displayPaidCount.toLocaleString("en-US"),
                    delta: visibleAnalytics
                      ? `${visibleAnalytics.conversionRate}%`
                      : "—",
                    deltaColor:
                      visibleAnalytics && visibleAnalytics.conversionRate > 0
                        ? "lime"
                        : "neutral",
                    tone: "orange",
                    caption: visibleAnalytics
                      ? isKm
                        ? `${visibleAnalytics.totalOrderCount} ការបញ្ជាទិញសរុប`
                        : `${visibleAnalytics.totalOrderCount} total orders`
                      : isKm
                        ? "ផ្ទៀងផ្ទាត់តាម KHQR"
                        : "Confirmed via KHQR",
                    hint: isKm
                      ? "ការបញ្ជាទិញដែលបានបញ្ជាក់ការទូទាត់ក្នុងរយៈពេលនេះ។"
                      : "Orders confirmed as paid in the selected timeframe.",
                  },
                  {
                    icon: RiTimeFill,
                    label: isKm ? "រង់ចាំការផ្ទៀងផ្ទាត់" : "Awaiting verification",
                    value:
                      analyticsQuery.error && visibleAnalytics === undefined
                        ? "—"
                        : (
                            visibleAnalytics?.awaitingVerificationCount ??
                            pendingOrders.length
                          ).toLocaleString("en-US"),
                    delta:
                      analyticsQuery.error && visibleAnalytics === undefined
                        ? "—"
                        : (visibleAnalytics?.awaitingVerificationCount ??
                              pendingOrders.length) > 0
                          ? isKm
                            ? "ត្រូវពិនិត្យ"
                            : "Needs review"
                          : isKm
                            ? "រួចរាល់"
                            : "All clear",
                    deltaColor:
                      analyticsQuery.error && visibleAnalytics === undefined
                        ? "neutral"
                        : (visibleAnalytics?.awaitingVerificationCount ??
                              pendingOrders.length) > 0
                          ? "rose"
                          : "lime",
                    trend:
                      analyticsQuery.error && visibleAnalytics === undefined
                        ? undefined
                        : (visibleAnalytics?.awaitingVerificationCount ??
                              pendingOrders.length) > 0
                          ? "up"
                          : undefined,
                    tone: "purple",
                    caption: isKm
                      ? "វិក្កយបត្រផ្ទេរប្រាក់ KHQR"
                      : "Tier-1 KHQR bank slips",
                    hint: isKm
                      ? "វិក្កយបត្រផ្ទេរប្រាក់ដែលកំពុងរង់ចាំបុគ្គលិកពិនិត្យ។"
                      : "Manual transfer slips waiting for staff approval.",
                  },
                  {
                    icon: RiBox3Fill,
                    label: isKm ? "ស្តុកជិតអស់" : "Low stock",
                    value: lowStockVariants.length.toLocaleString("en-US"),
                    delta:
                      lowStockVariants.length > 0
                        ? isKm
                          ? "គួរបន្ថែម"
                          : "Restock soon"
                        : isKm
                          ? "គ្រប់គ្រាន់"
                          : "Healthy",
                    deltaColor: lowStockVariants.length > 0 ? "rose" : "lime",
                    trend: lowStockVariants.length > 0 ? "up" : undefined,
                    tone: "emerald",
                    caption: isKm
                      ? "ត្រឹម ឬក្រោមកម្រិតកំណត់"
                      : "At or below threshold",
                    hint: isKm
                      ? "ចំនួនជម្រើសទំនិញដែលស្តុកនៅត្រឹម ឬក្រោមកម្រិតប្រកាសអាសន្ន។"
                      : "Variants at or below their low-stock alert threshold.",
                  },
                ] satisfies Stat[]
              }
            />
          )}
          {analyticsQuery.error && visibleAnalytics === undefined ? (
            <div className="flex justify-end">
              <Button
                variant="secondary"
                size="small"
                type="button"
                onClick={() => void analyticsQuery.refresh()}
              >
                {isKm ? "ព្យាយាមផ្ទុកម្តងទៀត" : "Retry analytics"}
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col overflow-clip rounded-2xl surface-card">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2
              className={cx(
                "min-w-0 truncate text-headline-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm
                ? "រង់ចាំផ្ទៀងផ្ទាត់វិក្កយបត្រ KHQR"
                : "Awaiting KHQR slip verification"}
            </h2>
            <ButtonNextLink
              variant="ghost"
              size="small"
              href="/dashboard/orders"
              className="shrink-0"
            >
              {isKm ? "មើលទាំងអស់" : "View all"}
            </ButtonNextLink>
          </div>
          <div className="min-h-40 flex-1 border-t border-separator-border px-5 py-3">
            {ordersStatus.loading ? (
              <DashboardInlineListSkeleton
                label={isKm ? "កំពុងផ្ទុកការបញ្ជាទិញរង់ចាំ" : "Loading pending orders"}
                rows={3}
              />
            ) : ordersStatus.error && orders.length === 0 ? (
              <DashboardQueryError
                title={
                  isKm
                    ? "មិនអាចផ្ទុកវិក្កយបត្ររង់ចាំបានទេ"
                    : "Could not load pending slips"
                }
                message={ordersStatus.error}
                onRetry={() => void ordersStatus.retry()}
                retrying={ordersStatus.refreshing}
              />
            ) : pendingOrders.length === 0 ? (
              <EmptyState
                figure="no-usage"
                size="inline"
                title={isKm ? "គ្មានវិក្កយបត្ររង់ចាំទេ" : "No pending slips"}
                description={
                  isKm
                    ? "វិក្កយបត្រផ្ទេរប្រាក់ KHQR ដែលបានបញ្ចូលទាំងអស់ត្រូវបានផ្ទៀងផ្ទាត់រួចហើយ។"
                    : "All uploaded KHQR transfer slips have been verified."
                }
              />
            ) : (
              <div className="flex flex-col divide-y divide-separator-border">
                {pendingOrders.map((order) => (
                  <Link
                    key={order.id}
                    href={`/dashboard/orders/${encodeURIComponent(order.id)}`}
                    className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition-colors duration-150 ease-out hover:bg-background-secondary-default focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="size-1.5 shrink-0 rounded-full bg-yellow-500"
                        aria-hidden="true"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-body-medium whitespace-nowrap text-text-primary tabular-nums">
                            #{order.orderNumber}
                          </span>
                          <span className="truncate text-body-regular text-text-secondary">
                            {order.customerName}
                          </span>
                        </div>
                        <span className="truncate text-body-2-regular text-text-tertiary">
                          {order.slip?.bankName ?? "KHQR"} · {order.createdAt}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Chip
                        variant="subtle"
                        color="gray"
                        className="tabular-nums"
                      >
                        {formatMoney(
                          order.totalMinor,
                          currency,
                          order.currency
                        )}
                      </Chip>
                      <RiArrowRightSLine
                        aria-hidden="true"
                        className="size-4 text-foreground-icon-tertiary"
                      />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col overflow-clip rounded-2xl surface-card">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2
              className={cx(
                "min-w-0 truncate text-headline-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "ការជូនដំណឹងស្តុកទំនិញតិច" : "Low-stock alerts"}
            </h2>
            <ButtonNextLink
              variant="ghost"
              size="small"
              href="/dashboard/products"
              className="shrink-0"
            >
              {isKm ? "គ្រប់គ្រងស្តុក" : "Manage stock"}
            </ButtonNextLink>
          </div>
          <div className="min-h-40 flex-1 border-t border-separator-border px-5 py-3">
            {productsStatus.loading ? (
              <DashboardInlineListSkeleton
                label={isKm ? "កំពុងផ្ទុកស្តុកទំនិញតិច" : "Loading low-stock alerts"}
                rows={3}
              />
            ) : productsStatus.error && products.length === 0 ? (
              <DashboardQueryError
                title={
                  isKm ? "មិនអាចផ្ទុកស្តុកទំនិញបានទេ" : "Could not load inventory"
                }
                message={productsStatus.error}
                onRetry={() => void productsStatus.retry()}
                retrying={productsStatus.refreshing}
              />
            ) : lowStockVariants.length === 0 ? (
              <EmptyState
                figure="no-usage"
                size="inline"
                title={isKm ? "ស្តុកទំនិញគ្រប់គ្រាន់" : "Inventory healthy"}
                description={
                  isKm
                    ? "គ្រប់ជម្រើសទំនិញសកម្មទាំងអស់មានចំនួនលើសកម្រិតកំណត់។"
                    : "Every active variant is above its low-stock threshold."
                }
              />
            ) : (
              <div className="flex flex-col divide-y divide-separator-border">
                {lowStockVariants.map((item) => (
                  <div
                    key={`${item.productId}-${item.sku}`}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cx(
                          "size-1.5 shrink-0 rounded-full",
                          item.available === 0 ? "bg-red-500" : "bg-yellow-500"
                        )}
                        aria-hidden="true"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span
                          className={cx(
                            "truncate text-body-medium text-text-primary",
                            locale === "km" && "leading-relaxed"
                          )}
                        >
                          {item.productName}
                        </span>
                        <span className="truncate text-body-2-regular text-text-tertiary">
                          {item.variantTitle} · {item.sku}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Chip
                        variant="caption"
                        color={item.available === 0 ? "rose" : "yellow"}
                      >
                        {item.available === 0
                          ? isKm
                            ? "អស់ស្តុក"
                            : "Out of stock"
                          : isKm
                            ? `នៅសល់ ${item.available}`
                            : `${item.available} left`}
                      </Chip>
                      <ButtonNextLink
                        variant="secondary"
                        size="small"
                        href="/dashboard/products"
                      >
                        {isKm ? "បន្ថែមស្តុក" : "Restock"}
                      </ButtonNextLink>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {!ordersStatus.loading && orders.length > 0 ? (
        <div className="min-w-0 rounded-2xl surface-card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2
              className={cx(
                "min-w-0 truncate text-headline-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "សមាមាត្រស្ថានភាពការបញ្ជាទិញ" : "Order status mix"}
            </h2>
            <ButtonNextLink
              variant="ghost"
              size="small"
              href="/dashboard/orders"
              className="shrink-0"
            >
              {isKm ? "មើលការបញ្ជាទិញ" : "View orders"}
            </ButtonNextLink>
          </div>
          <div className="pt-3">
            <SegmentedBreakdownBar
              segments={orderStatusSegments}
              ariaLabel={
                isKm
                  ? "ការបញ្ជាទិញបែងចែកតាមស្ថានភាពទូទាត់ និងការដឹកជញ្ជូន"
                  : "Orders grouped by payment and fulfillment status"
              }
            />
          </div>
        </div>
      ) : null}

      {canViewAnalytics && activeTab === "overview" && !redirectToInbox ? (
        <ChannelPostsSection
          key={activeStore.id}
          storeId={activeStore.id}
          currency={activeStore.currency}
          isKm={isKm}
          impersonationSessionId={impersonation?.id}
        />
      ) : null}

      {canViewCustomers && acquisitionQuery.data ? (
        <section
          aria-labelledby="customer-acquisition-heading"
          className="flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="customer-acquisition-heading"
              className={cx(
                "min-w-0 text-headline-medium wrap-anywhere text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "កំណើនអតិថិជន" : "Customer acquisition"}
            </h2>
            <ButtonNextLink
              variant="ghost"
              size="small"
              href="/dashboard/customers"
            >
              {isKm ? "មើលអតិថិជន" : "View CRM"}
            </ButtonNextLink>
          </div>
          <StatCards
            variant="plain"
            columns={4}
            stats={
              [
                {
                  icon: RiGroupFill,
                  label: isKm ? "អតិថិជនសរុប" : "Total CRM",
                  value:
                    acquisitionQuery.data.totalCustomers.toLocaleString(
                      "en-US"
                    ),
                  delta: isKm
                    ? `${acquisitionQuery.data.byChannel.length} ឆានែល`
                    : `${acquisitionQuery.data.byChannel.length} ch`,
                  deltaColor: "neutral",
                },
                {
                  icon: RiUserAddFill,
                  label: isKm ? "ថ្មី (7 ថ្ងៃ)" : "New (7d)",
                  value:
                    acquisitionQuery.data.newLast7Days.toLocaleString("en-US"),
                  delta:
                    acquisitionQuery.data.totalCustomers > 0
                      ? `${Math.round((acquisitionQuery.data.newLast7Days / acquisitionQuery.data.totalCustomers) * 100)}%`
                      : "0%",
                  deltaColor:
                    acquisitionQuery.data.newLast7Days > 0 ? "lime" : "neutral",
                },
                {
                  icon: RiCalendarCheckFill,
                  label: isKm ? "ថ្មី (30 ថ្ងៃ)" : "New (30d)",
                  value:
                    acquisitionQuery.data.newLast30Days.toLocaleString("en-US"),
                  delta:
                    acquisitionQuery.data.totalCustomers > 0
                      ? `${Math.round((acquisitionQuery.data.newLast30Days / acquisitionQuery.data.totalCustomers) * 100)}%`
                      : "0%",
                  deltaColor:
                    acquisitionQuery.data.newLast30Days > 0
                      ? "lime"
                      : "neutral",
                },
                {
                  icon: RiRepeatFill,
                  label: isKm ? "អតិថិជនទិញម្តងទៀត" : "Repeat buyers",
                  value:
                    acquisitionQuery.data.repeatBuyers.toLocaleString("en-US"),
                  delta:
                    acquisitionQuery.data.totalCustomers > 0
                      ? `${Math.round((acquisitionQuery.data.repeatBuyers / acquisitionQuery.data.totalCustomers) * 100)}%`
                      : "0%",
                  deltaColor:
                    acquisitionQuery.data.repeatBuyers > 0 ? "lime" : "neutral",
                },
              ] satisfies Stat[]
            }
          />
          {acquisitionQuery.data.byChannel.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-body-2-medium text-text-secondary">
                {isKm ? "ឆានែល:" : "Channels:"}
              </span>
              {acquisitionQuery.data.byChannel.map((item) => (
                <Chip
                  variant="caption"
                  color="blue"
                  key={item.channel}
                >{`${item.channel} · ${item.count}`}</Chip>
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
        className={cx(
          "min-w-0 text-title-1-medium wrap-anywhere text-text-primary",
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
      <ResourceIndexPage className="max-w-none">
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
    <ResourceIndexPage className="max-w-none">
      {header}
      <Tabs
        selectedKey={activeTab}
        className="gap-5 md:gap-6"
        onSelectionChange={(next) =>
          handleTabChange(next as DashboardOverviewTab)
        }
      >
        <TabList aria-label={isKm ? "ផ្នែកទិដ្ឋភាពទូទៅ" : "Dashboard views"}>
          <Tab id="overview">{isKm ? "ទិដ្ឋភាពទូទៅ" : "Overview"}</Tab>
          <Tab
            id="finance"
            onMouseEnter={handlePrefetchFinance}
            onFocus={handlePrefetchFinance}
          >
            {isKm ? "ហិរញ្ញវត្ថុ" : "Finance"}
          </Tab>
        </TabList>
        <TabPanel id="overview">{overviewSection}</TabPanel>
        <TabPanel id="finance">
          <FinancePanel preset={financePreset} />
        </TabPanel>
      </Tabs>
    </ResourceIndexPage>
  )
}
