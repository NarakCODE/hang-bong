"use client"

import * as React from "react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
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
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import {
  DashboardInlineError,
  DashboardListSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  ORDER_STATUS_BADGE,
  OrderDetailsDrawer,
} from "@/components/dashboard/order-details-drawer"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

type StatusFilter =
  | "all"
  | "awaiting_verification"
  | "pending_payment"
  | "to_prepare"
  | "shipped"
  | "completed"
  | "closed"

const STATUS_BADGE_MAP = ORDER_STATUS_BADGE

const REJECT_REASONS = [
  "Wrong amount",
  "Unclear screenshot",
  "Not received yet",
  "Duplicate slip",
] as const

export default function OrdersPage() {
  const {
    role,
    locale,
    currency,
    orders,
    ordersStatus,
    rejectOrderPayment,
    isActionPending,
  } = useHangBong()

  const [filter, setFilter] = React.useState<StatusFilter>("all")
  const [search, setSearch] = React.useState("")
  const [rejectTargetId, setRejectTargetId] = React.useState<string | null>(
    null
  )
  const [rejectReason, setRejectReason] = React.useState<string>(
    REJECT_REASONS[0]
  )
  const [rejectNote, setRejectNote] = React.useState("")
  const [rejecting, setRejecting] = React.useState(false)
  const rejectingRef = React.useRef(false)

  const canViewOrders = hasStorePermission(role, "orders:view")
  const canViewAllOrders = hasStorePermission(role, "orders:view_all")
  const isFulfillmentOnly = role === "fulfillment"

  const scopedOrders = React.useMemo(() => {
    if (canViewAllOrders) return orders
    return orders.filter((order) =>
      ["paid", "preparing", "shipped", "completed"].includes(order.status)
    )
  }, [orders, canViewAllOrders])

  const counts = React.useMemo(
    () => ({
      all: scopedOrders.length,
      awaiting_verification: scopedOrders.filter(
        (o) => o.status === "awaiting_verification"
      ).length,
      pending_payment: scopedOrders.filter(
        (o) => o.status === "pending_payment"
      ).length,
      to_prepare: scopedOrders.filter(
        (o) => o.status === "paid" || o.status === "preparing"
      ).length,
      shipped: scopedOrders.filter((o) => o.status === "shipped").length,
      completed: scopedOrders.filter((o) => o.status === "completed").length,
      closed: scopedOrders.filter(
        (o) => o.status === "rejected" || o.status === "expired"
      ).length,
    }),
    [scopedOrders]
  )

  const filteredOrders = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return scopedOrders.filter((order) => {
      const matchesFilter =
        filter === "all"
          ? true
          : filter === "to_prepare"
            ? order.status === "paid" || order.status === "preparing"
            : filter === "closed"
              ? order.status === "rejected" || order.status === "expired"
              : order.status === filter

      if (!matchesFilter) return false
      if (!q) return true
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.telegramHandle.toLowerCase().includes(q) ||
        order.phone.toLowerCase().includes(q)
      )
    })
  }, [scopedOrders, filter, search])

  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(
    null
  )

  const openOrderDrawer = React.useCallback((orderId: string) => {
    setSelectedOrderId(orderId)
  }, [])

  const filterTabs: { id: StatusFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    ...(canViewAllOrders
      ? [
          {
            id: "awaiting_verification" as const,
            label: "Awaiting verification",
            count: counts.awaiting_verification,
          },
          {
            id: "pending_payment" as const,
            label: "Pending payment",
            count: counts.pending_payment,
          },
        ]
      : []),
    { id: "to_prepare", label: "Paid / to prepare", count: counts.to_prepare },
    { id: "shipped", label: "Shipped", count: counts.shipped },
    { id: "completed", label: "Completed", count: counts.completed },
    ...(canViewAllOrders
      ? [
          {
            id: "closed" as const,
            label: "Rejected / expired",
            count: counts.closed,
          },
        ]
      : []),
  ]

  const handleConfirmReject = async () => {
    if (!rejectTargetId || rejectingRef.current || isActionPending(`order:${rejectTargetId}`)) {
      return
    }
    const reasonText = rejectNote.trim()
      ? `${rejectReason} — ${rejectNote.trim()}`
      : rejectReason
    rejectingRef.current = true
    setRejecting(true)
    try {
      const ok = await rejectOrderPayment(rejectTargetId, reasonText)
      if (!ok) return
      setRejectTargetId(null)
      setRejectNote("")
    } finally {
      rejectingRef.current = false
      setRejecting(false)
    }
  }

  if (!canViewOrders) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title="Orders are hidden for catalog editors"
          description="Switch to owner, manager, cashier, or fulfillment to view and process orders."
          action={
            <Button mode="primary" href="/dashboard/products">
              Open catalog
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1
              className={cn(
                "text-title-mini-medium text-text-primary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {locale === "km"
                ? "ការបញ្ជាទិញ និងផ្ទៀងផ្ទាត់ KHQR"
                : "Orders & KHQR verification"}
            </h1>
            {isFulfillmentOnly ? (
              <p className="text-body-small-regular text-text-secondary">
                Showing paid orders ready for packing and delivery.
              </p>
            ) : (
              <p className="text-body-small-regular text-text-secondary">
                {locale === "km"
                  ? "ការបញ្ជាទិញតាម Telegram និង Mini App។"
                  : "Online orders from Telegram and your Mini App. Walk-in sales live in Counter POS."}
              </p>
            )}
          </div>
          <Button
            type="button"
            mode="secondary"
            iconStart="refresh"
            loading={{ isLoading: ordersStatus.refreshing }}
            disabled={ordersStatus.loading}
            onClick={() => void ordersStatus.retry()}
            className="self-start sm:self-auto"
          >
            Refresh
          </Button>
        </div>

        <div className="flex flex-col gap-3">
          <div className="w-full sm:max-w-sm">
            <SearchField
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search order #, customer, @handle"
              clearLabel="Clear order search"
            />
          </div>

          <SegmentedToggleGroup.Root
            size="regular"
            value={filter}
            onValueChange={(next) => setFilter(next as StatusFilter)}
            aria-label="Order status filters"
            className="w-full border-b border-border-gray pb-2"
          >
            {filterTabs.map((tab) => (
              <SegmentedToggleGroup.Item
                key={tab.id}
                value={tab.id}
                className="gap-1.5"
              >
                <span>{tab.label}</span>
                <span className="min-w-4 text-center text-body-mini-regular text-text-tertiary tabular-nums">
                  {tab.count}
                </span>
              </SegmentedToggleGroup.Item>
            ))}
          </SegmentedToggleGroup.Root>
        </div>

        {ordersStatus.error && orders.length > 0 ? (
          <DashboardInlineError
            message={ordersStatus.error}
            onRetry={() => void ordersStatus.retry()}
            retrying={ordersStatus.refreshing}
          />
        ) : null}

        {ordersStatus.loading ? (
          <DashboardListSkeleton label="Loading orders" rows={6} />
        ) : ordersStatus.error && orders.length === 0 ? (
          <DashboardQueryError
            title="Could not load orders"
            message={ordersStatus.error}
            onRetry={() => void ordersStatus.retry()}
            retrying={ordersStatus.refreshing}
          />
        ) : filteredOrders.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            <EmptyState
              size="section"
              icon="clipboard"
              title="No matching orders"
              description="Try switching the status filter or clearing your search query."
              action={
                search || filter !== "all" ? (
                  <Button
                    mode="secondary"
                    onClick={() => {
                      setSearch("")
                      setFilter("all")
                    }}
                  >
                    Reset filters
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            {/* Compact mobile order list (< sm) */}
            <div
              key={`${filter}:${search.trim()}`}
              className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden"
            >
              {filteredOrders.map((order) => {
                const statusMeta = STATUS_BADGE_MAP[order.status]
                const itemCount = order.items.reduce(
                  (sum, item) => sum + item.quantity,
                  0
                )
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => openOrderDrawer(order.id)}
                    className="flex w-full flex-col gap-2 p-3.5 text-left transition-none hover:bg-control-hover/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                        #{order.orderNumber}
                      </span>
                      <span
                        className={cn(
                          "text-body-small-medium whitespace-nowrap tabular-nums",
                          isFulfillmentOnly
                            ? "text-text-tertiary"
                            : "text-text-primary"
                        )}
                      >
                        {formatMoney(order.totalMinor, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-body-small-regular text-text-secondary">
                        {order.customerName}
                      </span>
                      <Badge
                        title={statusMeta.label}
                        type={statusMeta.type}
                        size="small"
                      />
                    </div>
                    <span className="text-body-mini-regular text-text-tertiary">
                      {order.createdAt} · {itemCount}{" "}
                      {itemCount === 1 ? "item" : "items"}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Desktop table (>= sm) */}
            <div
              key={`${filter}:${search.trim()}`}
              tabIndex={0}
              role="region"
              aria-label="Orders table"
              className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:block"
            >
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="w-[18%] px-4 py-2.5 font-medium">Order</th>
                    <th className="w-[26%] px-4 py-2.5 font-medium">
                      Customer
                    </th>
                    <th className="hidden w-[28%] px-4 py-2.5 font-medium md:table-cell">
                      Items
                    </th>
                    <th className="w-[15%] px-4 py-2.5 font-medium">Status</th>
                    <th className="w-[13%] px-4 py-2.5 text-right font-medium">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {filteredOrders.map((order) => {
                    const statusMeta = STATUS_BADGE_MAP[order.status]
                    const itemCount = order.items.reduce(
                      (sum, item) => sum + item.quantity,
                      0
                    )
                    return (
                      <tr
                        key={order.id}
                        className="relative transition-none hover:bg-control-hover/60"
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => openOrderDrawer(order.id)}
                              className="w-fit cursor-pointer rounded-sm text-left font-mono text-body-small-medium whitespace-nowrap text-text-primary tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:inset-0"
                            >
                              #{order.orderNumber}
                            </button>
                            <span className="text-body-mini-regular text-text-tertiary">
                              {order.createdAt}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {order.customerName}
                            </span>
                            <span className="truncate text-body-mini-regular text-text-tertiary">
                              {order.telegramHandle} · {order.phone}
                            </span>
                          </div>
                        </td>
                        <td className="hidden px-4 py-3 md:table-cell">
                          <span className="block truncate text-body-small-regular text-text-secondary">
                            {new Intl.PluralRules("en-US").select(itemCount) === "one"
                              ? `${itemCount} item`
                              : `${itemCount} items`}{" "}
                            · {order.items[0]?.name}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            title={statusMeta.label}
                            type={statusMeta.type}
                            size="small"
                          />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span
                            className={cn(
                              "text-body-small-medium tabular-nums",
                              isFulfillmentOnly
                                ? "text-text-tertiary"
                                : "text-text-primary"
                            )}
                          >
                            {formatMoney(order.totalMinor, currency)}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {ordersStatus.hasMore ? (
              <div className="flex justify-center pt-1">
                <Button
                  type="button"
                  mode="secondary"
                  iconStart="refresh"
                  loading={{ isLoading: ordersStatus.loadingMore }}
                  onClick={() => void ordersStatus.loadMore()}
                >
                  Load more orders
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>

      <Dialog
        open={Boolean(rejectTargetId)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !rejectingRef.current) setRejectTargetId(null)
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          overlayZIndex="drawer"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Reject payment slip</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              The shopper will receive this reason in Telegram with a one-tap
              button to re-upload a valid slip.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {REJECT_REASONS.map((reason) => {
                const active = rejectReason === reason
                return (
                  <button
                    key={reason}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRejectReason(reason)}
                    className={cn(
                      "min-h-9 rounded-lg border px-3 py-1.5 text-body-small-medium transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                        : "border-border-gray bg-bg-primary text-text-secondary hover:bg-control-hover"
                    )}
                  >
                    {reason}
                  </button>
                )
              })}
            </div>
            <Textarea
              label="Rejection note"
              endLabel="Optional"
              value={rejectNote}
              onChange={(event) => setRejectNote(event.target.value)}
              placeholder="Optional details (e.g. transferred $5.50 instead of $6.50)"
              rows={3}
            />
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              disabled={rejecting}
              onClick={() => setRejectTargetId(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              mode="destructive"
              iconStart="x"
              loading={{ isLoading: rejecting }}
              onClick={() => void handleConfirmReject()}
            >
              Confirm rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OrderDetailsDrawer
        orderId={selectedOrderId}
        orderIds={filteredOrders.map((o) => o.id)}
        onSelectOrder={(id) => setSelectedOrderId(id)}
        onClose={() => setSelectedOrderId(null)}
        onRequestReject={(id) => setRejectTargetId(id)}
      />
    </>
  )
}
