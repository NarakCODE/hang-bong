"use client"

import * as React from "react"
import { RiCheckLine, RiRefreshLine } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  EmptyState,
  type EmptyStateProps,
} from "@workspace/ui/components/base/empty-state/empty-state"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { cx } from "@workspace/ui/utils/cx"
import { StoreLogo } from "@/components/brand/store-logo"
import { TelegramAppShell } from "@/components/storefront/telegram-app-shell"
import { useTelegramWebApp } from "@/components/storefront/telegram-webapp"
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

type SectionTab = "orders" | "stock"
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

const CARD =
  "rounded-3xl border border-border-button-default bg-background-full"

function MessageCard(props: EmptyStateProps) {
  return (
    <div className={CARD}>
      <EmptyState size="section" {...props} />
    </div>
  )
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string
  value: string
  hint: string
}) {
  return (
    <div className="flex flex-col gap-0.5 rounded-2xl border border-border-button-default p-4 tabular-nums">
      <p className="text-body-regular text-text-secondary">{label}</p>
      <p className="text-headline-semibold text-text-primary">{value}</p>
      <p className="text-body-2-regular text-text-secondary">{hint}</p>
    </div>
  )
}

function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
}) {
  return (
    <SegmentedControl
      aria-label={label}
      className="w-full"
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const next = options.find((option) => keys.has(option.id))
        if (next) onChange(next.id)
      }}
    >
      {options.map((option) => (
        <SegmentedControlItem key={option.id} id={option.id} className="flex-1">
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  )
}

export function TmaAdminClient({ meta }: { meta: TmaAdminMeta }) {
  const tg = useTelegramWebApp()
  const [section, setSection] = React.useState<SectionTab>("orders")
  const [filter, setFilter] = React.useState<OrderFilter>(
    "awaiting_verification"
  )
  const [overview, setOverview] = React.useState<TmaAdminOverview | null>(null)
  const [orders, setOrders] = React.useState<TmaAdminOrderItem[]>([])
  const [lowStock, setLowStock] = React.useState<TmaAdminLowStockItem[]>([])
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
      const [ordRes, stockRes] = await Promise.all([
        loadTmaAdminOrdersAction(meta.slug, tg.initData, filter),
        ov.data.staff.permissions.canViewCatalog
          ? loadTmaAdminLowStockAction(meta.slug, tg.initData)
          : Promise.resolve({
              ok: true as const,
              data: [] as TmaAdminLowStockItem[],
            }),
      ])
      if (ordRes.ok) setOrders(ordRes.data)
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
        toast.warning(res.message)
        return
      }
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
        toast.warning(res.message)
        return
      }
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
        toast.warning(res.message)
        return
      }
      toast.success(`Marked ${order.orderNumber} completed`)
      await refreshAll()
    } finally {
      setBusyId(null)
    }
  }

  const lowStockCount = overview?.metrics.lowStockCount ?? lowStock.length

  return (
    <TelegramAppShell className="pb-[calc(1.5rem+var(--tma-safe-bottom))]">
      <header className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="flex min-w-0 items-center gap-3">
          <StoreLogo name={meta.name} src={meta.logoUrl} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate text-title-3-medium text-text-primary">
              {meta.name}
            </h1>
            <p className="truncate text-body-2-regular text-text-secondary">
              {overview
                ? `${overview.staff.displayName} · ${overview.staff.role}`
                : "Staff Telegram Mini App"}
            </p>
          </div>
        </div>
        {tg.initData ? (
          <IconButton
            size="medium"
            icon={RiRefreshLine}
            aria-label="Refresh"
            isLoading={loading}
            onClick={() => void refreshAll()}
          />
        ) : null}
      </header>

      <main className="flex flex-col gap-4 px-4 pt-4">
        {!tg.initData ? (
          <MessageCard
            title="Open inside Telegram"
            description="Launch this staff console from your store Telegram bot menu. Only linked store owners, managers, cashiers, or fulfillment staff can access order verification."
          />
        ) : error ? (
          <MessageCard title="Access denied" description={error} />
        ) : (
          <>
            {overview ? (
              <div className="grid grid-cols-2 gap-3">
                <Metric
                  label="Today paid"
                  value={overview.metrics.todayPaidRevenueLabel}
                  hint={`${overview.metrics.todayPaidOrders.toLocaleString("en-US")} ${overview.metrics.todayPaidOrders === 1 ? "order" : "orders"}`}
                />
                <Metric
                  label="Action queue"
                  value={`${overview.metrics.awaitingVerificationCount.toLocaleString("en-US")} ${overview.metrics.awaitingVerificationCount === 1 ? "slip" : "slips"} · ${overview.metrics.pendingFulfillmentCount.toLocaleString("en-US")} pack`}
                  hint={`${overview.metrics.lowStockCount.toLocaleString("en-US")} ${overview.metrics.lowStockCount === 1 ? "low-stock alert" : "low-stock alerts"}`}
                />
              </div>
            ) : null}

            <Tabs
              label="Section"
              options={[
                { id: "orders", label: "Orders" },
                { id: "stock", label: `Low stock (${lowStockCount})` },
              ]}
              value={section}
              onChange={setSection}
            />

            {section === "orders" ? (
              <>
                <Tabs
                  label="Order status"
                  options={[
                    { id: "awaiting_verification", label: "Verify slip" },
                    { id: "to_fulfill", label: "Fulfill" },
                    { id: "all", label: "All" },
                  ]}
                  value={filter}
                  onChange={setFilter}
                />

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
                        className={cx("flex flex-col gap-3 p-4", CARD)}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="text-body-medium text-text-primary tabular-nums">
                              {order.orderNumber} · {order.totalLabel}
                            </h2>
                            <p className="truncate text-body-2-regular leading-relaxed text-text-secondary">
                              {order.customerName} · {order.itemCount} items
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
                            className="block h-48 w-full overflow-hidden rounded-xl bg-background-secondary-default outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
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
              </>
            ) : lowStock.length === 0 ? (
              <MessageCard
                figure="no-usage"
                title="Stock looks healthy"
                description="No variants are currently at or below their low-stock alert threshold."
              />
            ) : (
              <ul className={cx("divide-y divide-separator-border", CARD)}>
                {lowStock.map((item) => (
                  <li
                    key={item.variantId}
                    className="flex items-center justify-between gap-3 px-4 py-3"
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
                      {item.availableQty} left
                    </Chip>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>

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
