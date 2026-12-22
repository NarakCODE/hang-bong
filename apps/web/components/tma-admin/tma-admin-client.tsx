"use client"

import * as React from "react"
import { CheckIcon, PackageCheckIcon, RefreshCwIcon, XIcon } from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { toast } from "@workspace/ui/components/ui/toast"
import { StoreLogo } from "@/components/brand/store-logo"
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
import { toSafeMediaUrl } from "@/lib/media-url"

type SectionTab = "orders" | "stock"
type OrderFilter = "awaiting_verification" | "to_fulfill" | "all"

const ORDER_BADGE: Record<string, { label: string; type: BadgeType }> = {
  awaiting_verification: { label: "Verify slip", type: "amber" },
  paid: { label: "To fulfill", type: "blue" },
  completed: { label: "Completed", type: "green" },
  shipped: { label: "Shipped", type: "blue" },
  preparing: { label: "Preparing", type: "blue" },
  pending_payment: { label: "Unpaid", type: "gray" },
  rejected: { label: "Rejected", type: "red" },
}

export function TmaAdminClient({ meta }: { meta: TmaAdminMeta }) {
  const tg = useTelegramWebApp()
  const [section, setSection] = React.useState<SectionTab>("orders")
  const [filter, setFilter] = React.useState<OrderFilter>("awaiting_verification")
  const [overview, setOverview] = React.useState<TmaAdminOverview | null>(null)
  const [orders, setOrders] = React.useState<TmaAdminOrderItem[]>([])
  const [lowStock, setLowStock] = React.useState<TmaAdminLowStockItem[]>([])
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = React.useState<TmaAdminOrderItem | null>(
    null
  )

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
        toast.warning({ heading: res.message })
        return
      }
      toast.success({ heading: `Approved ${order.orderNumber}` })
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
        toast.warning({ heading: res.message })
        return
      }
      toast.info({ heading: `Rejected ${rejectTarget.orderNumber}` })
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
        toast.warning({ heading: res.message })
        return
      }
      toast.success({ heading: `Marked ${order.orderNumber} completed` })
      await refreshAll()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-bg-base px-4 py-4">
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border-gray bg-bg-primary p-4">
        <div className="flex min-w-0 items-center gap-3">
          <StoreLogo name={meta.name} src={meta.logoUrl} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-body-regular-medium text-text-primary">
              {meta.name}
            </p>
            <p className="text-body-mini-regular text-text-secondary">
              {overview
                ? `${overview.staff.displayName} · ${overview.staff.role}`
                : "Staff Telegram Mini App"}
            </p>
          </div>
        </div>
        {tg.initData ? (
          <Button
            type="button"
            mode="secondary"
            loading={{ isLoading: loading }}
            onClick={() => void refreshAll()}
            iconStart={<RefreshCwIcon className="size-3.5" aria-hidden="true" />}
          >
            Refresh
          </Button>
        ) : null}
      </div>

      {!tg.initData ? (
        <div className="mt-4 rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="section"
            icon="lock"
            title="Open inside Telegram"
            description="Launch this staff console from your store Telegram bot menu. Only linked store owners, managers, cashiers, or fulfillment staff can access order verification."
          />
        </div>
      ) : error ? (
        <div className="mt-4 rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="section"
            icon="warning"
            title="Access denied"
            description={error}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {overview ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-border-gray bg-bg-primary p-3.5">
                <p className="text-body-mini-regular text-text-secondary">
                  Today paid
                </p>
                <p className="mt-1 text-title-mini-medium text-text-primary tabular-nums">
                  {overview.metrics.todayPaidRevenueLabel}
                </p>
                <p className="text-body-mini-regular text-text-secondary tabular-nums">
                  {overview.metrics.todayPaidOrders} orders
                </p>
              </div>
              <div className="rounded-xl border border-border-gray bg-bg-primary p-3.5">
                <p className="text-body-mini-regular text-text-secondary">
                  Action queue
                </p>
                <p className="mt-1 text-title-mini-medium text-text-primary tabular-nums">
                  {overview.metrics.awaitingVerificationCount} slips ·{" "}
                  {overview.metrics.pendingFulfillmentCount} pack
                </p>
                <p className="text-body-mini-regular text-text-secondary tabular-nums">
                  {overview.metrics.lowStockCount} low-stock alerts
                </p>
              </div>
            </div>
          ) : null}

          <SegmentedToggleGroup.Root
            value={section}
            onValueChange={(next) => {
              if (next === "orders" || next === "stock") setSection(next)
            }}
            size="regular"
          >
            <SegmentedToggleGroup.Item value="orders">
              Orders
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="stock">
              Low stock ({overview?.metrics.lowStockCount ?? lowStock.length})
            </SegmentedToggleGroup.Item>
          </SegmentedToggleGroup.Root>

          {section === "orders" ? (
            <div className="space-y-3">
              <SegmentedToggleGroup.Root
                value={filter}
                onValueChange={(next) => {
                  if (
                    next === "awaiting_verification" ||
                    next === "to_fulfill" ||
                    next === "all"
                  ) {
                    setFilter(next)
                  }
                }}
                size="regular"
              >
                <SegmentedToggleGroup.Item value="awaiting_verification">
                  Verify slip
                </SegmentedToggleGroup.Item>
                <SegmentedToggleGroup.Item value="to_fulfill">
                  Fulfill
                </SegmentedToggleGroup.Item>
                <SegmentedToggleGroup.Item value="all">
                  All
                </SegmentedToggleGroup.Item>
              </SegmentedToggleGroup.Root>

              {orders.length === 0 ? (
                <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
                  <EmptyState
                    size="section"
                    icon="inbox"
                    title="No orders in this queue"
                    description="Everything in this status filter is caught up."
                  />
                </div>
              ) : (
                orders.map((order) => {
                  const badge = ORDER_BADGE[order.status] ?? {
                    label: order.status.replaceAll("_", " "),
                    type: "gray" as BadgeType,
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
                    <div
                      key={order.id}
                      className="space-y-3 rounded-xl border border-border-gray bg-bg-primary p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-body-regular-medium text-text-primary tabular-nums">
                            {order.orderNumber} · {order.totalLabel}
                          </p>
                          <p className="text-body-mini-regular text-text-secondary">
                            {order.customerName} · {order.itemCount} items
                          </p>
                        </div>
                        <Badge title={badge.label} type={badge.type} size="small" />
                      </div>

                      <div className="space-y-1 text-body-mini-regular text-text-secondary">
                        {order.items.slice(0, 3).map((item, idx) => (
                          <p key={idx} className="truncate">
                            {item.quantity}× {item.name} ({item.variantTitle})
                          </p>
                        ))}
                      </div>

                      {slipUrl ? (
                        <a
                          href={slipUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="block overflow-hidden rounded-lg border border-border-gray bg-bg-secondary"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={slipUrl}
                            alt={`Slip for ${order.orderNumber}`}
                            className="max-h-48 w-full object-contain"
                          />
                        </a>
                      ) : null}

                      {canVerify || canFulfill ? <Separator /> : null}

                      <div className="flex flex-wrap gap-2">
                        {canVerify ? (
                          <>
                            <Button
                              type="button"
                              mode="primary"
                              loading={{ isLoading: busyId === order.id }}
                              onClick={() => void handleApproveSlip(order)}
                              iconStart={<CheckIcon className="size-3.5" aria-hidden="true" />}
                            >
                              Approve paid
                            </Button>
                            <Button
                              type="button"
                              mode="secondary"
                              disabled={busyId === order.id}
                              onClick={() => setRejectTarget(order)}
                              iconStart={<XIcon className="size-3.5" aria-hidden="true" />}
                            >
                              Reject
                            </Button>
                          </>
                        ) : null}
                        {canFulfill ? (
                          <Button
                            type="button"
                            mode="primary"
                            loading={{ isLoading: busyId === order.id }}
                            onClick={() => void handleFulfill(order)}
                            iconStart={
                              <PackageCheckIcon className="size-3.5" aria-hidden="true" />
                            }
                          >
                            Mark completed
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          ) : lowStock.length === 0 ? (
            <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
              <EmptyState
                size="section"
                icon="no-usage"
                title="Stock looks healthy"
                description="No variants are currently at or below their low-stock alert threshold."
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              {lowStock.map((item) => (
                <div
                  key={item.variantId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border-gray bg-bg-primary p-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-body-small-medium text-text-primary">
                      {item.productName} · {item.variantTitle}
                    </p>
                    <p className="text-body-mini-regular text-text-secondary">
                      SKU {item.sku}
                      {item.liveCode ? ` · Live ${item.liveCode}` : ""}
                    </p>
                  </div>
                  <Badge
                    title={`${item.availableQty} left`}
                    type={item.availableQty <= 0 ? "red" : "amber"}
                    size="small"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        variant="destructive"
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null)
        }}
        title="Reject payment slip?"
        description={`Reject payment slip for ${rejectTarget?.orderNumber ?? "order"} and release reserved stock?`}
        confirmText="Reject slip"
        cancelText="Keep"
        isLoading={busyId !== null}
        onConfirm={() => void handleConfirmReject()}
      />
    </main>
  )
}
