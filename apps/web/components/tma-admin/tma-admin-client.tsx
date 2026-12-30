"use client"

import * as React from "react"
import {
  RiArrowRightSLine,
  RiBox3Fill,
  RiBox3Line,
  RiCheckLine,
  RiFileList3Fill,
  RiFileList3Line,
  RiHome5Fill,
  RiHome5Line,
  RiQrCodeLine,
  RiRefreshLine,
  RiTelegram2Line,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  EmptyState,
  type EmptyStateProps,
} from "@workspace/ui/components/base/empty-state/empty-state"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { StoreLogo } from "@/components/brand/store-logo"
import { TelegramAppShell } from "@/components/storefront/telegram-app-shell"
import {
  triggerHaptic,
  useTelegramWebApp,
} from "@/components/storefront/telegram-webapp"
import { buildTodayActivityBuckets } from "@/components/tma-admin/tma-admin-activity"
import {
  fulfillTmaAdminOrderAction,
  loadTmaAdminLowStockAction,
  loadTmaAdminOrdersAction,
  loadTmaAdminOverviewAction,
  verifyTmaAdminSlipAction,
  type TmaAdminLowStockItem,
  type TmaAdminMeta,
  type TmaAdminOrderItem,
  type TmaAdminOverview,
} from "@/lib/api/tma-admin"
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { toSafeMediaUrl } from "@/lib/media-url"
import { formatOrderStatusLabel } from "@/lib/storefront-helpers"
import { toast } from "@/lib/toast"

type StaffTab = "overview" | "orders" | "stock"
type OrderFilter = "awaiting_verification" | "to_fulfill" | "all"

const ORDER_BADGE: Record<string, { label: string; tone: ChipTone }> = {
  awaiting_verification: { label: "Verify slip", tone: "amber" },
  paid: { label: "To fulfill", tone: "blue" },
  completed: { label: "Completed", tone: "green" },
  shipped: { label: "Shipped", tone: "blue" },
  preparing: { label: "Preparing", tone: "blue" },
  pending_payment: { label: "Unpaid", tone: "gray" },
  rejected: { label: "Rejected", tone: "red" },
}

const DOCK_TABS = [
  {
    id: "overview",
    label: "Home",
    icon: RiHome5Line,
    activeIcon: RiHome5Fill,
  },
  {
    id: "orders",
    label: "Orders",
    icon: RiFileList3Line,
    activeIcon: RiFileList3Fill,
  },
  {
    id: "stock",
    label: "Stock",
    icon: RiBox3Line,
    activeIcon: RiBox3Fill,
  },
] as const

const ORDER_FILTERS: readonly { id: OrderFilter; label: string }[] = [
  { id: "awaiting_verification", label: "Verify slip" },
  { id: "to_fulfill", label: "Fulfill" },
  { id: "all", label: "All" },
]

function MessageCard(props: EmptyStateProps) {
  return (
    <div className="tma-glass-card rounded-3xl">
      <EmptyState size="section" {...props} />
    </div>
  )
}

export function TmaAdminClient({ meta }: { meta: TmaAdminMeta }) {
  const tg = useTelegramWebApp()
  const [tab, setTab] = React.useState<StaffTab>("overview")
  const [filter, setFilter] = React.useState<OrderFilter>(
    "awaiting_verification"
  )
  const [overview, setOverview] = React.useState<TmaAdminOverview | null>(null)
  const [orders, setOrders] = React.useState<TmaAdminOrderItem[]>([])
  const [allOrders, setAllOrders] = React.useState<TmaAdminOrderItem[]>([])
  const [lowStock, setLowStock] = React.useState<TmaAdminLowStockItem[]>([])
  const [selectedSlot, setSelectedSlot] = React.useState<number | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [rejectTarget, setRejectTarget] =
    React.useState<TmaAdminOrderItem | null>(null)

  const refreshAll = React.useCallback(async () => {
    if (!tg.initData) return
    setLoading(true)
    setError(null)
    try {
      const ov = await loadTmaAdminOverviewAction(meta.slug, tg.initData)
      if (!ov.ok) {
        setError(ov.message)
        return
      }
      setOverview(ov.data)
      const [ordRes, allRes, stockRes] = await Promise.all([
        loadTmaAdminOrdersAction(meta.slug, tg.initData, filter),
        filter === "all"
          ? Promise.resolve(null)
          : loadTmaAdminOrdersAction(meta.slug, tg.initData, "all"),
        ov.data.staff.permissions.canViewCatalog
          ? loadTmaAdminLowStockAction(meta.slug, tg.initData)
          : Promise.resolve({
              ok: true as const,
              data: [] as TmaAdminLowStockItem[],
            }),
      ])
      if (ordRes.ok) setOrders(ordRes.data)
      if (filter === "all") {
        if (ordRes.ok) setAllOrders(ordRes.data)
      } else if (allRes?.ok) {
        setAllOrders(allRes.data)
      }
      if (stockRes.ok) setLowStock(stockRes.data)
    } finally {
      setLoading(false)
    }
  }, [filter, meta.slug, tg.initData])

  React.useEffect(() => {
    if (!tg.initData) return
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) void refreshAll()
    })
    return () => {
      cancelled = true
    }
  }, [refreshAll, tg.initData])

  const activity = React.useMemo(
    () => buildTodayActivityBuckets(allOrders, meta.currency),
    [allOrders, meta.currency]
  )
  const activeSlotIndex = selectedSlot ?? activity.defaultIndex
  const activeBucket = activity.buckets[activeSlotIndex] ?? activity.buckets[0]

  const switchTab = (next: StaffTab, nextFilter?: OrderFilter) => {
    triggerHaptic("selection")
    setTab(next)
    if (nextFilter) setFilter(nextFilter)
  }

  const handleApproveSlip = async (order: TmaAdminOrderItem) => {
    if (!tg.initData || busyId) return
    setBusyId(order.id)
    try {
      const res = await verifyTmaAdminSlipAction(
        meta.slug,
        tg.initData,
        order.id,
        { decision: "approve" }
      )
      if (!res.ok) {
        triggerHaptic("warning")
        toast.warning(res.message)
        return
      }
      triggerHaptic("success")
      toast.success(`Approved ${order.orderNumber}`)
      await refreshAll()
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmReject = async () => {
    if (!tg.initData || !rejectTarget) return
    setBusyId(rejectTarget.id)
    try {
      const res = await verifyTmaAdminSlipAction(
        meta.slug,
        tg.initData,
        rejectTarget.id,
        { decision: "reject", reason: "Slip could not be verified" }
      )
      if (!res.ok) {
        triggerHaptic("warning")
        toast.warning(res.message)
        return
      }
      triggerHaptic("warning")
      toast.info(`Rejected ${rejectTarget.orderNumber}`)
      setRejectTarget(null)
      await refreshAll()
    } finally {
      setBusyId(null)
    }
  }

  const handleFulfill = async (order: TmaAdminOrderItem) => {
    if (!tg.initData || busyId) return
    setBusyId(order.id)
    try {
      const res = await fulfillTmaAdminOrderAction(
        meta.slug,
        tg.initData,
        order.id,
        {}
      )
      if (!res.ok) {
        triggerHaptic("warning")
        toast.warning(res.message)
        return
      }
      triggerHaptic("success")
      toast.success(`Marked ${order.orderNumber} completed`)
      await refreshAll()
    } finally {
      setBusyId(null)
    }
  }

  const verifyCount = overview?.metrics.awaitingVerificationCount ?? 0
  const fulfillCount = overview?.metrics.pendingFulfillmentCount ?? 0
  const lowStockCount = overview?.metrics.lowStockCount ?? lowStock.length
  const paidOrdersToday = overview?.metrics.todayPaidOrders ?? 0
  const canViewCatalog = overview?.staff.permissions.canViewCatalog ?? true

  const quickPills: readonly {
    id: string
    label: string
    active: boolean
    onPress: () => void
  }[] = [
    {
      id: "overview",
      label: meta.name,
      active: tab === "overview",
      onPress: () => switchTab("overview"),
    },
    {
      id: "verify",
      label: `Verify slips (${verifyCount})`,
      active: tab === "orders" && filter === "awaiting_verification",
      onPress: () => switchTab("orders", "awaiting_verification"),
    },
    {
      id: "fulfill",
      label: `Fulfill (${fulfillCount})`,
      active: tab === "orders" && filter === "to_fulfill",
      onPress: () => switchTab("orders", "to_fulfill"),
    },
    ...(canViewCatalog
      ? [
          {
            id: "stock",
            label: `Low stock (${lowStockCount})`,
            active: tab === "stock",
            onPress: () => switchTab("stock"),
          },
        ]
      : []),
  ]

  return (
    <TelegramAppShell className="tma-ambient-shell pb-[calc(6.5rem+var(--tma-safe-bottom))]">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="tma-hero-pill flex min-w-0 items-center gap-2.5 rounded-full py-1 ps-1 pe-3.5">
          <StoreLogo
            name={meta.name}
            src={meta.logoUrl}
            size="md"
            className="rounded-full"
          />
          <div className="min-w-0">
            <h1 className="truncate text-body-medium leading-tight">
              {meta.name}
            </h1>
            <p className="tma-hero-muted truncate text-caption-1-medium leading-tight">
              {overview
                ? `${overview.staff.displayName} · ${overview.staff.role}`
                : "Staff Console"}
            </p>
          </div>
        </div>
        {tg.initData ? (
          <button
            type="button"
            disabled={loading}
            aria-label="Refresh console"
            onClick={() => {
              triggerHaptic("selection")
              void refreshAll()
            }}
            className="tma-hero-pill flex size-10 shrink-0 items-center justify-center rounded-full transition-transform duration-150 ease-out outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:opacity-60"
          >
            <RiRefreshLine
              aria-hidden="true"
              className={cx("size-5", loading && "animate-spin")}
            />
          </button>
        ) : null}
      </header>

      <main className="flex flex-col gap-5 pt-4">
        {!tg.initData ? (
          <div className="px-4">
            <MessageCard
              title="Open inside Telegram"
              description="Launch this staff console from your store Telegram bot menu. Only linked store owners, managers, cashiers, or fulfillment staff can access order verification."
            />
          </div>
        ) : error ? (
          <div className="px-4">
            <MessageCard title="Access denied" description={error} />
          </div>
        ) : (
          <>
            {/* Horizontal Quick Switcher Pills with natural scroll peek */}
            <div
              role="tablist"
              aria-label="Quick views"
              className="tma-rail items-center gap-2 px-4 pb-1"
            >
              {quickPills.map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  role="tab"
                  aria-selected={pill.active}
                  data-active={pill.active}
                  onClick={pill.onPress}
                  className="tma-hero-pill shrink-0 rounded-full px-3.5 py-2 text-caption-1-medium whitespace-nowrap tabular-nums transition-transform duration-150 ease-out outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {tab === "overview" ? (
              <div className="flex flex-col gap-5 px-4">
                {/* Group 1: Hero Revenue + Interactive 2-Hour Activity Bars */}
                <section aria-label="Today's paid sales">
                  <div className="flex items-center justify-between gap-2">
                    <p className="tma-hero-muted text-caption-1-medium tracking-[0.06em] uppercase">
                      Today&apos;s paid sales
                    </p>
                    <span className="tma-hero-pill rounded-full px-2.5 py-0.5 text-caption-1-medium tabular-nums">
                      {paidOrdersToday.toLocaleString("en-US")}{" "}
                      {paidOrdersToday === 1 ? "order" : "orders"}
                    </span>
                  </div>

                  <div className="mt-1 flex items-baseline gap-2">
                    <p className="tma-hero-ink text-display-2-semibold tracking-[-0.03em] tabular-nums">
                      {overview?.metrics.todayPaidRevenueLabel ?? "—"}
                    </p>
                    <span className="tma-hero-muted text-body-medium">
                      {meta.currency}
                    </span>
                  </div>

                  {/* Interactive 12-slot real order activity chart */}
                  <div className="mt-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="tma-hero-ink text-caption-1-medium tabular-nums">
                        {activeBucket
                          ? activeBucket.orderCount > 0
                            ? `${activeBucket.rangeLabel} · ${activeBucket.totalLabel} · ${activeBucket.orderCount} ${activeBucket.orderCount === 1 ? "order" : "orders"}`
                            : `${activeBucket.rangeLabel} · No orders`
                          : "Today's activity"}
                      </span>
                      <span className="tma-hero-muted text-caption-1-medium">
                        Tap a bar
                      </span>
                    </div>

                    <div
                      role="group"
                      aria-label="Order activity by 2-hour window today"
                      className="grid h-20 grid-cols-12 items-end gap-1.5"
                    >
                      {activity.buckets.map((bucket) => {
                        const isSelected = bucket.index === activeSlotIndex
                        return (
                          <button
                            key={bucket.index}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={`${bucket.rangeLabel}: ${bucket.orderCount} orders, ${bucket.totalLabel}`}
                            onClick={() => {
                              triggerHaptic("selection")
                              setSelectedSlot(bucket.index)
                            }}
                            className="flex h-full flex-col items-center justify-end py-0.5 outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                          >
                            <span
                              data-active={isSelected}
                              style={{ height: `${bucket.heightPercent}%` }}
                              className="tma-hero-bar w-2.5 rounded-full transition-[height,background-color] duration-200 ease-out"
                            />
                          </button>
                        )
                      })}
                    </div>

                    <div className="tma-hero-muted mt-1.5 flex items-center justify-between text-caption-1-medium tabular-nums">
                      <span>12a</span>
                      <span>6a</span>
                      <span>12p</span>
                      <span>6p</span>
                      <span>10p</span>
                    </div>

                    <p className="tma-hero-muted mt-2 text-center text-body-2-regular">
                      {verifyCount + fulfillCount > 0
                        ? `${verifyCount.toLocaleString("en-US")} ${verifyCount === 1 ? "slip" : "slips"} to verify · ${fulfillCount.toLocaleString("en-US")} ready to pack`
                        : "All order queues are caught up"}
                    </p>
                  </div>
                </section>

                {/* Group 2: 2-Column Actionable Frosted Stat Widgets */}
                <section
                  aria-label="Order queues"
                  className="grid grid-cols-2 gap-3"
                >
                  <button
                    type="button"
                    onClick={() =>
                      switchTab("orders", "awaiting_verification")
                    }
                    className="tma-glass-card flex min-h-29 flex-col justify-between rounded-3xl p-4 text-start transition-transform duration-150 ease-out outline-none active:scale-97 focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-body-2-regular text-text-secondary">
                        <RiQrCodeLine
                          aria-hidden="true"
                          className="size-4.5 shrink-0 text-button-ghost-foreground"
                        />
                        KHQR slips
                      </span>
                      <span
                        aria-hidden="true"
                        className={cx(
                          "size-2 shrink-0 rounded-full",
                          verifyCount > 0
                            ? "bg-status-yellow-text"
                            : "bg-status-lime-text"
                        )}
                      />
                    </div>
                    <div className="mt-3">
                      <p className="text-title-1-semibold text-text-primary tabular-nums">
                        {verifyCount.toLocaleString("en-US")}
                      </p>
                      <p className="text-caption-1-medium text-text-secondary">
                        {verifyCount > 0 ? "Needs review" : "All caught up"}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchTab("orders", "to_fulfill")}
                    className="tma-glass-card flex min-h-29 flex-col justify-between rounded-3xl p-4 text-start transition-transform duration-150 ease-out outline-none active:scale-97 focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-body-2-regular text-text-secondary">
                        <RiBox3Line
                          aria-hidden="true"
                          className="size-4.5 shrink-0 text-button-ghost-foreground"
                        />
                        To fulfill
                      </span>
                      <RiArrowRightSLine
                        aria-hidden="true"
                        className="size-4 shrink-0 text-text-secondary"
                      />
                    </div>
                    <div className="mt-3">
                      <p className="text-title-1-semibold text-text-primary tabular-nums">
                        {fulfillCount.toLocaleString("en-US")}
                      </p>
                      <p className="text-caption-1-medium text-text-secondary">
                        {fulfillCount > 0 ? "Paid · ready" : "None pending"}
                      </p>
                    </div>
                  </button>
                </section>

                {/* Group 3: Live Store Bot & Stock Health Card (concentric padding) */}
                <section aria-label="Store status">
                  <div className="tma-glass-card flex items-center gap-3.5 rounded-3xl p-3.5">
                    <div className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-badge-new-background text-badge-new-text">
                      <RiTelegram2Line
                        aria-hidden="true"
                        className="size-6"
                      />
                      <span
                        aria-hidden="true"
                        className={cx(
                          "absolute -top-0.5 -end-0.5 size-3 rounded-full ring-2 ring-background-full",
                          meta.botConnected
                            ? "bg-status-lime-text"
                            : "bg-status-yellow-text"
                        )}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body-medium text-text-primary">
                        Telegram Shop Bot
                      </p>
                      <p className="truncate text-body-2-regular text-text-secondary tabular-nums">
                        <span className="text-button-ghost-foreground">
                          {meta.botConnected ? "Connected" : "Disconnected"}
                        </span>
                        {canViewCatalog
                          ? ` · ${lowStockCount.toLocaleString("en-US")} low-stock`
                          : ""}
                      </p>
                    </div>

                    {canViewCatalog ? (
                      <Button
                        size="small"
                        variant="secondary"
                        onClick={() => switchTab("stock")}
                      >
                        Stock
                      </Button>
                    ) : null}
                  </div>
                </section>
              </div>
            ) : tab === "orders" ? (
              <section
                aria-label="Order queue"
                className="flex flex-col gap-3 px-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="tma-hero-ink text-title-3-medium">Orders</h2>
                  <div className="flex items-center gap-1.5">
                    {ORDER_FILTERS.map((opt) => {
                      const active = filter === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          data-active={active}
                          onClick={() => {
                            triggerHaptic("selection")
                            setFilter(opt.id)
                          }}
                          className="tma-hero-pill rounded-full px-3 py-1.5 text-caption-1-medium transition-transform duration-150 ease-out outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {orders.length === 0 ? (
                  <MessageCard
                    figure="no-files"
                    title="No orders in this queue"
                    description="Everything in this status filter is caught up."
                  />
                ) : (
                  orders.map((order) => {
                    const badge = ORDER_BADGE[order.status] ?? {
                      label: formatOrderStatusLabel(order.status),
                      tone: "gray" as const,
                    }
                    const slipUrl = toSafeMediaUrl(order.slipImageUrl)
                    const canVerify =
                      overview?.staff.permissions.canVerifyPayment &&
                      order.paymentStatus === "awaiting_verification"
                    const canFulfill =
                      overview?.staff.permissions.canFulfill &&
                      order.paymentStatus === "paid" &&
                      order.fulfillmentStatus === "pending"

                    return (
                      <article
                        key={order.id}
                        className="tma-glass-card flex flex-col gap-3 rounded-3xl p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-body-medium text-text-primary tabular-nums">
                              {order.orderNumber} · {order.totalLabel}
                            </h3>
                            <p className="truncate text-body-2-regular leading-relaxed text-text-secondary">
                              {order.customerName} · {order.itemCount}{" "}
                              {order.itemCount === 1 ? "item" : "items"}
                            </p>
                          </div>
                          <Chip
                            variant="caption"
                            color={chipColor(badge.tone)}
                            className="shrink-0"
                          >
                            {badge.label}
                          </Chip>
                        </div>

                        <ul className="flex flex-col gap-0.5 text-body-regular leading-relaxed text-text-secondary">
                          {order.items.slice(0, 3).map((item, idx) => (
                            <li key={idx} className="truncate">
                              {item.quantity}× {item.name} ({item.variantTitle})
                            </li>
                          ))}
                        </ul>

                        {slipUrl ? (
                          <a
                            href={slipUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="block h-48 w-full overflow-hidden rounded-2xl bg-background-secondary-default outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={slipUrl}
                              alt={`Slip for ${order.orderNumber}`}
                              width={360}
                              height={192}
                              loading="lazy"
                              decoding="async"
                              className="size-full object-contain"
                            />
                          </a>
                        ) : null}

                        {canVerify ? (
                          <div className="grid grid-cols-2 gap-2">
                            <Button
                              variant="secondary"
                              disabled={busyId === order.id}
                              onClick={() => setRejectTarget(order)}
                            >
                              Reject
                            </Button>
                            <LoadingButton
                              isLoading={busyId === order.id}
                              leadingIcon={RiCheckLine}
                              onClick={() => void handleApproveSlip(order)}
                            >
                              Approve paid
                            </LoadingButton>
                          </div>
                        ) : null}
                        {canFulfill ? (
                          <LoadingButton
                            className="w-full"
                            isLoading={busyId === order.id}
                            leadingIcon={RiCheckLine}
                            onClick={() => void handleFulfill(order)}
                          >
                            Mark completed
                          </LoadingButton>
                        ) : null}
                      </article>
                    )
                  })
                )}
              </section>
            ) : (
              <section
                aria-label="Low stock alerts"
                className="flex flex-col gap-3 px-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="tma-hero-ink text-title-3-medium">
                    Low stock
                  </h2>
                  <span className="tma-hero-pill rounded-full px-2.5 py-0.5 text-caption-1-medium tabular-nums">
                    {lowStockCount.toLocaleString("en-US")}{" "}
                    {lowStockCount === 1 ? "item" : "items"}
                  </span>
                </div>

                {lowStock.length === 0 ? (
                  <MessageCard
                    figure="no-usage"
                    title="Stock looks healthy"
                    description="No variants are currently at or below their low-stock alert threshold."
                  />
                ) : (
                  <ul className="tma-glass-card divide-y divide-separator-border rounded-3xl">
                    {lowStock.map((item) => (
                      <li
                        key={item.variantId}
                        className="flex items-center justify-between gap-3 px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-body-medium leading-relaxed text-text-primary">
                            {item.productName} · {item.variantTitle}
                          </p>
                          <p className="truncate text-body-2-regular text-text-secondary">
                            SKU {item.sku}
                            {item.liveCode ? ` · Live ${item.liveCode}` : ""}
                          </p>
                        </div>
                        <Chip
                          variant="caption"
                          color={item.availableQty <= 0 ? "rose" : "yellow"}
                          className="shrink-0 tabular-nums"
                        >
                          {item.availableQty <= 0
                            ? "Out of stock"
                            : `${item.availableQty} in stock`}
                        </Chip>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Floating iOS Glass Bottom Navigation Pill */}
      {tg.initData && !error ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[calc(0.75rem+var(--tma-safe-bottom))]">
          <nav
            aria-label="Staff console navigation"
            className="tma-glass-dock pointer-events-auto mx-auto grid w-full max-w-lg grid-cols-3 gap-1 rounded-full p-1.5"
          >
            {DOCK_TABS.map((item) => {
              const selected = tab === item.id
              const Icon = selected ? item.activeIcon : item.icon
              const disabled = item.id === "stock" && !canViewCatalog
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  aria-current={selected ? "page" : undefined}
                  onClick={() => switchTab(item.id)}
                  className={cx(
                    "relative flex flex-col items-center justify-center gap-0.5 rounded-full py-2 text-caption-1-medium transition-colors duration-150 ease-out outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:opacity-40",
                    selected
                      ? "bg-badge-new-background text-badge-new-text"
                      : "text-text-secondary"
                  )}
                >
                  <span className="relative">
                    <Icon aria-hidden="true" className="size-5" />
                    {item.id === "orders" && verifyCount > 0 ? (
                      <span className="absolute -top-1.5 start-3.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-yellow-background px-1 text-caption-1-medium text-status-yellow-text tabular-nums ring-2 ring-background-full">
                        {verifyCount}
                      </span>
                    ) : null}
                    {item.id === "stock" && lowStockCount > 0 ? (
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 start-4 size-2 rounded-full bg-status-yellow-text ring-2 ring-background-full"
                      />
                    ) : null}
                  </span>
                  <span>{item.label}</span>
                </button>
              )
            })}
          </nav>
        </div>
      ) : null}

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null)
        }}
        title="Reject payment slip?"
        description={`Reject payment slip for ${rejectTarget?.orderNumber ?? "order"} and release reserved stock?`}
        confirmLabel="Reject slip"
        cancelLabel="Keep"
        isLoading={busyId !== null}
        onConfirm={() => void handleConfirmReject()}
      />
    </TelegramAppShell>
  )
}
