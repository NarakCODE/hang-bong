"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  ArrowRightIcon,
  CheckIcon,
  XIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { SkeletonText } from "@workspace/ui/components/ui/skeleton"
import {
  DashboardInlineListSkeleton,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { KhqrCard } from "@/components/dashboard/khqr-card"
import { useStoreAnalytics } from "@/hooks"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { shouldRedirectDashboardToInbox } from "@/lib/inbox-state"
import { cn } from "@/lib/utils"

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
    dismissOnboarding,
  } = useHangBong()

  const viewParam = searchParams.get("view")
  const hasInboxView =
    Boolean(impersonation) || hasStorePermission(role, "inbox:view")
  const redirectToInbox = shouldRedirectDashboardToInbox({
    botConnected: activeStore.botConnected,
    hasInboxView,
    viewParam,
  })

  React.useEffect(() => {
    if (redirectToInbox) {
      router.replace("/dashboard/inbox")
    }
  }, [redirectToInbox, router])

  const [timeframe, setTimeframe] = React.useState<Timeframe>("today")
  const [khqrPreviewOpen, setKhqrPreviewOpen] = React.useState(false)

  const canViewAnalytics = hasStorePermission(role, "analytics:view")

  const analyticsQuery = useStoreAnalytics(activeStore.id, timeframe, {
    enabled: Boolean(activeStore.id) && canViewAnalytics && !redirectToInbox,
    impersonationSessionId: impersonation?.id,
  })
  const refreshAnalytics = analyticsQuery.refresh

  const [heldAnalytics, setHeldAnalytics] = React.useState<{
    storeId: string
    data: NonNullable<typeof analyticsQuery.data>
  } | null>(null)
  if (
    analyticsQuery.data &&
    (heldAnalytics === null ||
      heldAnalytics.storeId !== activeStore.id ||
      heldAnalytics.data !== analyticsQuery.data)
  ) {
    setHeldAnalytics({ storeId: activeStore.id, data: analyticsQuery.data })
  }
  const visibleAnalytics =
    analyticsQuery.data ??
    (heldAnalytics?.storeId === activeStore.id ? heldAnalytics.data : undefined)
  const analyticsInitialLoading =
    analyticsQuery.loading && visibleAnalytics === undefined
  const analyticsSwitching =
    analyticsQuery.loading && visibleAnalytics !== undefined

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
  const conversionRate = `${(visibleAnalytics?.conversionRate ?? 0).toFixed(1)}%`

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

  const onboardingSteps = [
    {
      key: "basicsDone" as const,
      stepParam: "basics" as const,
      title: "Store basics",
      detail: `shop.hangbong.app/${activeStore.slug} · ${activeStore.currency}`,
      done: activeStore.onboarding.basicsDone,
    },
    {
      key: "botDone" as const,
      stepParam: "bot" as const,
      title: "Connect Telegram bot",
      detail: activeStore.botConnected
        ? `Connected to ${activeStore.botUsername}`
        : "Paste token from @BotFather to launch your Mini App",
      done: activeStore.onboarding.botDone,
    },
    {
      key: "khqrDone" as const,
      stepParam: "khqr" as const,
      title: "Link Telegram alerts & KHQR",
      detail: `Bakong ID ${activeStore.bakongAccountId}`,
      done: activeStore.onboarding.khqrDone,
    },
  ]

  const completedStepCount = onboardingSteps.filter((s) => s.done).length
  const showOnboarding =
    !activeStore.onboarding.dismissed && completedStepCount < 3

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
    <>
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
                size="small"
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
              size="small"
              href="/dashboard/orders"
              iconEnd={<ArrowRightIcon aria-hidden="true" />}
            >
              Verify slips
            </Button>
          </div>
        </div>

        {showOnboarding ? (
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader>
              <CardTitle className="text-body-regular-medium text-text-primary">
                Finish store setup ({completedStepCount}/3)
              </CardTitle>
              <CardAction>
                <Button
                  mode="ghost"
                  size="icon-sm"
                  aria-label="Dismiss setup checklist"
                  onClick={dismissOnboarding}
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 pt-3">
              <LinearProgress
                value={(completedStepCount / 3) * 100}
                size="sm"
                aria-label="Setup completion progress"
              />
              <div className="grid divide-y divide-border-gray md:grid-cols-3 md:divide-x md:divide-y-0">
                {onboardingSteps.map((step) => (
                  <div
                    key={step.key}
                    className="flex flex-col justify-between gap-3 py-3 first:pt-0 last:pb-0 md:px-4 md:py-0 md:first:pl-0 md:last:pr-0"
                  >
                    <div className="flex items-start gap-2.5">
                      {step.done ? (
                        <CheckIcon
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-green-emphasis"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="mt-2 size-1.5 shrink-0 rounded-full bg-text-tertiary"
                        />
                      )}
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-body-small-medium text-text-primary">
                          {step.title}
                        </span>
                        <span className="text-body-mini-regular text-text-secondary">
                          {step.detail}
                        </span>
                      </div>
                    </div>
                    {!step.done ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {step.key === "khqrDone" ? (
                          <Button
                            mode="secondary"
                            size="small"
                            onClick={() => setKhqrPreviewOpen(true)}
                          >
                            Test $1.00 QR
                          </Button>
                        ) : (
                          <Button
                            mode="secondary"
                            size="small"
                            href={`/onboarding?store=${activeStore.id}&step=${step.stepParam}`}
                          >
                            Open setup
                          </Button>
                        )}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}

        <section
          aria-label="Key store metrics"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardContent
              className={cn(
                "flex flex-col gap-1.5 p-0 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                analyticsSwitching && "opacity-60"
              )}
            >
              <span className="text-body-mini-medium text-text-secondary">
                {timeframe === "today" ? "Today's revenue" : "Period revenue"}
              </span>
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
                  <button
                    type="button"
                    onClick={() => void analyticsQuery.refresh()}
                    className="w-fit cursor-pointer text-left text-body-mini-medium text-blue-emphasis hover:underline"
                  >
                    Retry analytics
                  </button>
                </>
              ) : (
                <>
                  <span className="text-title-small-medium text-text-primary tabular-nums">
                    {formatMoney(displayRevenueMinor, currency)}
                  </span>
                  <span className="text-body-mini-regular text-text-tertiary">
                    {timeframe === "today" ? "Paid today" : "Paid in period"}
                  </span>
                </>
              )}
            </CardContent>
          </Card>

          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardContent
              className={cn(
                "flex flex-col gap-1.5 p-0 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                analyticsSwitching && "opacity-60"
              )}
            >
              <span className="text-body-mini-medium text-text-secondary">
                Paid orders
              </span>
              {analyticsInitialLoading ? (
                <SkeletonText variant="text-title-small-medium" width="35%" />
              ) : analyticsQuery.error && visibleAnalytics === undefined ? (
                <span className="text-title-small-medium text-text-tertiary tabular-nums">
                  —
                </span>
              ) : (
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  {displayPaidCount}
                </span>
              )}
              <span className="text-body-mini-regular text-text-tertiary">
                Confirmed via KHQR
              </span>
            </CardContent>
          </Card>

          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardContent className="flex flex-col gap-1.5 p-0">
              <span className="text-body-mini-medium text-text-secondary">
                Awaiting verification
              </span>
              {ordersStatus.loading ? (
                <SkeletonText variant="text-title-small-medium" width="88px" />
              ) : (
                <div className="flex items-baseline gap-2">
                  <span className="text-title-small-medium text-text-primary tabular-nums">
                    {pendingOrders.length}
                  </span>
                  {pendingOrders.length > 0 ? (
                    <Badge title="Needs review" type="amber" size="small" />
                  ) : (
                    <Badge title="All clear" type="green" size="small" />
                  )}
                </div>
              )}
              <span className="text-body-mini-regular text-text-tertiary">
                Tier-1 KHQR bank slips
              </span>
            </CardContent>
          </Card>

          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardContent
              className={cn(
                "flex flex-col gap-1.5 p-0 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                analyticsSwitching && "opacity-60"
              )}
            >
              <span className="text-body-mini-medium text-text-secondary">
                Checkout conversion
              </span>
              {analyticsInitialLoading ? (
                <SkeletonText variant="text-title-small-medium" width="42%" />
              ) : analyticsQuery.error && visibleAnalytics === undefined ? (
                <span className="text-title-small-medium text-text-tertiary tabular-nums">
                  —
                </span>
              ) : (
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  {conversionRate}
                </span>
              )}
              <span className="text-body-mini-regular text-text-tertiary">
                Mini App cart to paid
              </span>
            </CardContent>
          </Card>
        </section>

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
                <Button mode="ghost" size="small" href="/dashboard/orders">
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
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="min-w-20 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {formatMoney(order.totalMinor, currency)}
                        </span>
                        <ArrowRightIcon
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
                Low-stock alerts
              </CardTitle>
              <CardAction>
                <Button mode="ghost" size="small" href="/dashboard/products">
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
                          size="small"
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
      </div>

      <Dialog open={khqrPreviewOpen} onOpenChange={setKhqrPreviewOpen}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Sample $1.00 KHQR card</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Test scanning this card in ABA Mobile, ACLEDA, Wing, or Bakong to
              confirm your Bakong ID before going live.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex justify-center">
            <KhqrCard
              merchantName={activeStore.name}
              bakongAccountId={activeStore.bakongAccountId}
              amountMinorUsd={100}
              currency={currency}
              compact
            />
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setKhqrPreviewOpen(false)}
            >
              Close
            </Button>
            <Button
              type="button"
              mode="primary"
              onClick={() => setKhqrPreviewOpen(false)}
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
