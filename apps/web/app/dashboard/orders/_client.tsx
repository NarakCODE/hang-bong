"use client"

import * as React from "react"
import {
  AlertCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  DownloadIcon,
  EllipsisIcon,
  PackageIcon,
  RotateCcwIcon,
  TruckIcon,
  XIcon,
} from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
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
import {
  ResourceIndexEmptyFrame,
  ResourceIndexHeader,
  ResourceIndexKpiStrip,
  ResourceIndexPage,
  ResourceIndexTableFrame,
  ResourceIndexToolbar,
  type ResourceIndexKpiItemProps,
} from "@/components/dashboard/resource-index-layout"
import {
  formatMoney,
  hasStorePermission,
  type OrderRecord,
  type OrderStatus,
} from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

type StatusFilter =
  | "all"
  | "awaiting_verification"
  | "pending_payment"
  | "to_prepare"
  | "shipped"
  | "completed"
  | "closed"

type PaymentMethodFilter = "all" | OrderRecord["paymentMethod"]
type FulfillmentModeFilter = "all" | "delivery" | "pickup"

const STATUS_BADGE_MAP = ORDER_STATUS_BADGE

const REJECT_REASONS = [
  "Wrong amount",
  "Unclear screenshot",
  "Not received yet",
  "Duplicate slip",
] as const

const PAYMENT_METHOD_LABELS: Record<OrderRecord["paymentMethod"], string> = {
  khqr_slip: "KHQR slip",
  khqr_dynamic: "Dynamic KHQR",
  aba_payway: "ABA PayWay",
  cod: "Cash on delivery",
  wallet: "Wallet",
}

const STATUS_PILL_CLASSES: Record<OrderStatus, string> = {
  awaiting_verification:
    "border border-amber-border bg-amber-muted-fill text-amber-emphasis",
  pending_payment:
    "border border-border-gray bg-bg-secondary text-text-secondary",
  partially_paid:
    "border border-amber-border bg-amber-muted-fill text-amber-emphasis",
  paid: "border border-green-border bg-green-muted-fill text-green-emphasis",
  preparing:
    "border border-blue-border bg-blue-muted-fill text-blue-emphasis",
  shipped: "border border-cyan-border bg-cyan-muted-fill text-cyan-emphasis",
  completed:
    "border border-green-border bg-green-muted-fill text-green-emphasis",
  partially_refunded:
    "border border-purple-border bg-purple-muted-fill text-purple-emphasis",
  refunded:
    "border border-purple-border bg-purple-muted-fill text-purple-emphasis",
  rejected: "border border-red-border bg-red-muted-fill text-red-emphasis",
  expired: "border border-border-gray bg-bg-secondary text-text-tertiary",
}

const STATUS_FILTER_DOT_CLASSES: Record<StatusFilter, string> = {
  all: "border border-text-tertiary bg-transparent",
  awaiting_verification: "bg-amber-base",
  pending_payment: "bg-text-tertiary",
  to_prepare: "bg-blue-base",
  shipped: "bg-cyan-base",
  completed: "bg-green-base",
  closed: "bg-red-base",
}

function StatusFilterDot({ status }: { status: StatusFilter }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-2 shrink-0 rounded-full",
        STATUS_FILTER_DOT_CLASSES[status]
      )}
    />
  )
}

function OrderStatusIcon({ status }: { status: OrderStatus }) {
  switch (status) {
    case "awaiting_verification":
    case "partially_paid":
      return (
        <AlertCircleIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-amber-emphasis"
        />
      )
    case "pending_payment":
      return (
        <ClockIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-text-tertiary"
        />
      )
    case "paid":
    case "completed":
      return (
        <CheckIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-green-emphasis"
        />
      )
    case "preparing":
      return (
        <PackageIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-blue-emphasis"
        />
      )
    case "shipped":
      return (
        <TruckIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-cyan-emphasis"
        />
      )
    case "partially_refunded":
    case "refunded":
      return (
        <RotateCcwIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-purple-emphasis"
        />
      )
    case "rejected":
      return (
        <XIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-red-emphasis"
        />
      )
    case "expired":
      return (
        <ClockIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-text-tertiary"
        />
      )
  }
}

function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

function buildOrdersCsv(
  rows: readonly OrderRecord[],
  currency: "USD" | "KHR"
): string {
  const header = [
    "Order number",
    "Customer",
    "Handle",
    "Phone",
    "Status",
    "Payment method",
    "Fulfillment",
    "Items",
    "Total",
    "Created",
  ]
  const lines = rows.map((order) => {
    const itemSummary = order.items
      .map((item) => `${item.quantity}x ${item.name}`)
      .join("; ")
    return [
      `#${order.orderNumber}`,
      order.customerName,
      order.telegramHandle,
      order.phone,
      STATUS_BADGE_MAP[order.status].label,
      PAYMENT_METHOD_LABELS[order.paymentMethod],
      order.fulfillmentMode === "pickup" ? "Pickup" : "Delivery",
      itemSummary,
      formatMoney(order.totalMinor, currency),
      order.createdAt,
    ]
      .map((cell) => escapeCsvField(String(cell ?? "")))
      .join(",")
  })
  return [header.join(","), ...lines].join("\r\n")
}

function buildOrderSparkline(orders: readonly OrderRecord[]): number[] {
  if (orders.length < 2) return []
  const buckets = new Map<string, number>()
  for (const order of orders) {
    const key = order.createdAt.slice(0, 10)
    buckets.set(key, (buckets.get(key) ?? 0) + 1)
  }
  const series = Array.from(buckets.values()).reverse()
  return series.length >= 2 ? series : []
}

export default function OrdersPage() {
  const {
    role,
    locale,
    currency,
    orders,
    ordersStatus,
    approveOrderPayment,
    rejectOrderPayment,
    advanceOrderStatus,
    isActionPending,
  } = useHangBong()

  const [filter, setFilter] = React.useState<StatusFilter>("all")
  const [statusOpen, setStatusOpen] = React.useState(false)
  const [paymentFilter, setPaymentFilter] =
    React.useState<PaymentMethodFilter>("all")
  const [fulfillmentFilter, setFulfillmentFilter] =
    React.useState<FulfillmentModeFilter>("all")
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
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(
    null
  )

  const canViewOrders = hasStorePermission(role, "orders:view")
  const canViewAllOrders = hasStorePermission(role, "orders:view_all")
  const canVerifyPayment = hasStorePermission(role, "payment:verify")
  const canFulfillOrders = hasStorePermission(role, "orders:fulfill")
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

  const grossVolumeMinor = React.useMemo(
    () =>
      scopedOrders.reduce((sum, order) => {
        if (order.status === "rejected" || order.status === "expired") {
          return sum
        }
        return sum + order.totalMinor
      }, 0),
    [scopedOrders]
  )

  const orderSparkline = React.useMemo(
    () => buildOrderSparkline(scopedOrders),
    [scopedOrders]
  )

  const nextSlipOrder = React.useMemo(
    () =>
      scopedOrders.find((order) => order.status === "awaiting_verification") ??
      null,
    [scopedOrders]
  )

  const filteredOrders = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return scopedOrders.filter((order) => {
      const matchesStatus =
        filter === "all"
          ? true
          : filter === "to_prepare"
            ? order.status === "paid" || order.status === "preparing"
            : filter === "closed"
              ? order.status === "rejected" || order.status === "expired"
              : order.status === filter
      if (!matchesStatus) return false
      if (paymentFilter !== "all" && order.paymentMethod !== paymentFilter) {
        return false
      }
      if (fulfillmentFilter !== "all") {
        const mode = order.fulfillmentMode ?? "delivery"
        if (mode !== fulfillmentFilter) return false
      }
      if (!q) return true
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.telegramHandle.toLowerCase().includes(q) ||
        order.phone.toLowerCase().includes(q)
      )
    })
  }, [scopedOrders, filter, paymentFilter, fulfillmentFilter, search])

  const hasActiveFilters =
    Boolean(search.trim()) ||
    filter !== "all" ||
    paymentFilter !== "all" ||
    fulfillmentFilter !== "all"

  const openOrderDrawer = React.useCallback((orderId: string) => {
    setSelectedOrderId(orderId)
  }, [])

  const resetFilters = React.useCallback(() => {
    setSearch("")
    setFilter("all")
    setPaymentFilter("all")
    setFulfillmentFilter("all")
  }, [])

  const handleExportCsv = React.useCallback(() => {
    if (filteredOrders.length === 0) return
    const csv = buildOrdersCsv(filteredOrders, currency)
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `hangbong-orders-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success({
      heading: `Exported ${filteredOrders.length} ${filteredOrders.length === 1 ? "order" : "orders"}`,
    })
  }, [currency, filteredOrders])

  const handleCopyOrderNumber = React.useCallback((orderNumber: string) => {
    void navigator.clipboard.writeText(`#${orderNumber}`).then(() => {
      toast.success({ heading: `Copied #${orderNumber}` })
    })
  }, [])

  const handleCopyTrackingLink = React.useCallback((trackingToken: string) => {
    const url = `${window.location.origin}/track/${trackingToken}`
    void navigator.clipboard.writeText(url).then(() => {
      toast.success({ heading: "Tracking link copied" })
    })
  }, [])

  const statusOptions: { id: StatusFilter; label: string; count: number }[] = [
    { id: "all", label: "All statuses", count: counts.all },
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
    { id: "to_prepare", label: "To prepare", count: counts.to_prepare },
    { id: "shipped", label: "Shipped", count: counts.shipped },
    { id: "completed", label: "Completed", count: counts.completed },
    ...(canViewAllOrders
      ? [
          {
            id: "closed" as const,
            label: "Closed",
            count: counts.closed,
          },
        ]
      : []),
  ]
  const activeStatusOption =
    statusOptions.find((option) => option.id === filter) ?? statusOptions[0]!

  const kpiItems: ResourceIndexKpiItemProps[] = [
    {
      label: "Orders",
      value: counts.all,
      sparkline: orderSparkline,
      sparklineLabel: "Order volume trend",
      loading: ordersStatus.loading,
    },
    ...(canViewAllOrders
      ? [
          {
            label: "Awaiting verification",
            value: counts.awaiting_verification,
            tone: (counts.awaiting_verification > 0 ? "amber" : "primary") as
              | "amber"
              | "primary",
            loading: ordersStatus.loading,
          },
        ]
      : []),
    {
      label: "To prepare",
      value: counts.to_prepare,
      tone: counts.to_prepare > 0 ? "blue" : "primary",
      loading: ordersStatus.loading,
    },
    ...(!isFulfillmentOnly
      ? [
          {
            label: "Gross volume",
            value: formatMoney(grossVolumeMinor, currency),
            loading: ordersStatus.loading,
          },
        ]
      : []),
  ]

  const handleConfirmReject = async () => {
    if (
      !rejectTargetId ||
      rejectingRef.current ||
      isActionPending(`order:${rejectTargetId}`)
    ) {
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
      <ResourceIndexPage>
        <ResourceIndexHeader
          title={locale === "km" ? "ការបញ្ជាទិញ" : "Orders"}
          description={
            isFulfillmentOnly
              ? "Paid orders ready for packing and delivery."
              : undefined
          }
          khmer={locale === "km"}
          actions={
            <>
              <Button
                type="button"
                mode="secondary"
                size="icon-sm"
                iconStart="refresh"
                aria-label="Refresh orders"
                loading={{ isLoading: ordersStatus.refreshing }}
                disabled={ordersStatus.loading}
                onClick={() => void ordersStatus.retry()}
              />
              {canVerifyPayment && nextSlipOrder ? (
                <Button
                  type="button"
                  mode="primary"
                  onClick={() => openOrderDrawer(nextSlipOrder.id)}
                >
                  Verify next slip
                </Button>
              ) : null}
            </>
          }
        />

        <ResourceIndexKpiStrip items={kpiItems} ariaLabel="Order summary metrics" />

        <ResourceIndexToolbar
          search={
            <SearchField
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search order #, customer, @handle, phone"
              clearLabel="Clear order search"
            />
          }
          filters={
            <>
              <Combobox.Root open={statusOpen} onOpenChange={setStatusOpen}>
                <Combobox.Trigger
                  buttonWithChevron
                  mode="secondary"
                  iconStart={
                    filter === "all" ? undefined : (
                      <StatusFilterDot status={filter} />
                    )
                  }
                  aria-label="Filter orders by status"
                >
                  {filter === "all" ? "Status" : activeStatusOption.label}
                </Combobox.Trigger>
                <Combobox.Content align="end" sideOffset={6} size={240}>
                  <Combobox.Command>
                    <Combobox.Input placeholder="Filter status…" />
                    <Combobox.List>
                      <Combobox.Empty>No status found.</Combobox.Empty>
                      <Combobox.Group>
                        {statusOptions.map((option) => (
                          <Combobox.Item
                            key={option.id}
                            value={option.label}
                            start={<StatusFilterDot status={option.id} />}
                            onSelect={() => {
                              setFilter(option.id)
                              setStatusOpen(false)
                            }}
                            end={
                              <span className="inline-flex shrink-0 items-center gap-2">
                                <span className="min-w-4 text-end text-body-mini-regular text-text-tertiary tabular-nums">
                                  {option.count}
                                </span>
                                <CheckIcon
                                  aria-hidden="true"
                                  className={cn(
                                    "size-3.5 shrink-0",
                                    filter === option.id
                                      ? "text-text-primary opacity-100"
                                      : "opacity-0"
                                  )}
                                />
                              </span>
                            }
                          >
                            {option.label}
                          </Combobox.Item>
                        ))}
                      </Combobox.Group>
                    </Combobox.List>
                  </Combobox.Command>
                </Combobox.Content>
              </Combobox.Root>

              {!isFulfillmentOnly ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      mode="secondary"
                      className="gap-1.5"
                    >
                      <span>
                        {paymentFilter === "all"
                          ? "Payment"
                          : PAYMENT_METHOD_LABELS[paymentFilter]}
                      </span>
                      <ChevronDownIcon
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-text-tertiary"
                      />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    sideOffset={6}
                    size={208}
                    className="border border-border-gray"
                  >
                    <DropdownMenuLabel>Payment method</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={paymentFilter}
                      onValueChange={(value) =>
                        setPaymentFilter(value as PaymentMethodFilter)
                      }
                    >
                      <DropdownMenuRadioItem value="all">
                        All methods
                      </DropdownMenuRadioItem>
                      {(
                        Object.keys(
                          PAYMENT_METHOD_LABELS
                        ) as OrderRecord["paymentMethod"][]
                      ).map((method) => (
                        <DropdownMenuRadioItem key={method} value={method}>
                          {PAYMENT_METHOD_LABELS[method]}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    mode="secondary"
                    className="gap-1.5"
                  >
                    <span>
                      {fulfillmentFilter === "all"
                        ? "Fulfillment"
                        : fulfillmentFilter === "pickup"
                          ? "Pickup"
                          : "Delivery"}
                    </span>
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-text-tertiary"
                    />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={6}
                  size={180}
                  className="border border-border-gray"
                >
                  <DropdownMenuLabel>Fulfillment mode</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={fulfillmentFilter}
                    onValueChange={(value) =>
                      setFulfillmentFilter(value as FulfillmentModeFilter)
                    }
                  >
                    <DropdownMenuRadioItem value="all">
                      All modes
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="delivery">
                      Delivery
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="pickup">
                      Pickup
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              {hasActiveFilters ? (
                <Button
                  type="button"
                  mode="ghost"
                  onClick={resetFilters}
                >
                  Clear
                </Button>
              ) : null}
            </>
          }
          trailing={
            filteredOrders.length > 0 ? (
              <Button
                type="button"
                mode="secondary"
                size="icon-sm"
                aria-label="Export orders as CSV"
                onClick={handleExportCsv}
              >
                <DownloadIcon aria-hidden="true" className="size-4 shrink-0" />
              </Button>
            ) : undefined
          }
        />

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
          <ResourceIndexEmptyFrame>
            <EmptyState
              size="section"
              icon="clipboard"
              title={
                hasActiveFilters
                  ? "No matching orders"
                  : "No orders yet"
              }
              description={
                hasActiveFilters
                  ? "Try adjusting your status view, facet filters, or search query."
                  : "Orders from your Telegram bot and Mini App will appear here as shoppers check out."
              }
              action={
                hasActiveFilters ? (
                  <Button mode="primary" onClick={resetFilters}>
                    Reset filters
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button mode="primary" href="/dashboard/products">
                      Manage catalog
                    </Button>
                    <Button
                      type="button"
                      mode="secondary"
                      loading={{ isLoading: ordersStatus.refreshing }}
                      onClick={() => void ordersStatus.retry()}
                    >
                      Refresh
                    </Button>
                  </div>
                )
              }
            />
          </ResourceIndexEmptyFrame>
        ) : (
          <>
            {/* Compact mobile order list (< sm) */}
            <div
              key={`mobile:${filter}:${paymentFilter}:${fulfillmentFilter}:${search.trim()}`}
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
                    className="flex w-full flex-col gap-2 p-3.5 text-start transition-none hover:bg-brand-tint-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <OrderStatusIcon status={order.status} />
                        <span className="truncate font-mono text-body-small-medium text-text-primary tabular-nums">
                          #{order.orderNumber}
                        </span>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 text-body-small-medium whitespace-nowrap tabular-nums",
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
                      <Tag
                        className={cn(
                          "shrink-0 text-body-micro-medium whitespace-nowrap",
                          STATUS_PILL_CLASSES[order.status]
                        )}
                      >
                        {statusMeta.label}
                      </Tag>
                    </div>
                    <span className="truncate text-body-mini-regular text-text-tertiary">
                      {order.createdAt} · {itemCount}{" "}
                      {itemCount === 1 ? "item" : "items"} ·{" "}
                      {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Desktop Resend-style table (>= sm) */}
            <ResourceIndexTableFrame
              ariaLabel="Orders table"
              className="hidden sm:block"
            >
              <table
                key={`desktop:${filter}:${paymentFilter}:${fulfillmentFilter}:${search.trim()}`}
                className="w-full table-fixed border-separate border-spacing-0 text-start"
              >
                <thead>
                  <tr className="text-body-mini-medium text-text-secondary">
                    <th className="w-[17%] border-y border-s border-border-gray bg-bg-secondary/70 py-2.5 ps-3.5 pe-3 text-start font-medium first:rounded-s-lg">
                      Order
                    </th>
                    <th className="w-[23%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-start font-medium">
                      Customer
                    </th>
                    <th className="w-[16%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-start font-medium">
                      Status
                    </th>
                    <th className="hidden w-[20%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-start font-medium lg:table-cell">
                      Details
                    </th>
                    <th className="w-[11%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-end font-medium">
                      Total
                    </th>
                    <th className="w-[13%] border-y border-border-gray bg-bg-secondary/70 px-3 py-2.5 text-end font-medium">
                      Created
                    </th>
                    <th className="w-11 border-y border-e border-border-gray bg-bg-secondary/70 py-2.5 ps-2 pe-3 text-end font-medium last:rounded-e-lg">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((order) => {
                    const statusMeta = STATUS_BADGE_MAP[order.status]
                    const itemCount = order.items.reduce(
                      (sum, item) => sum + item.quantity,
                      0
                    )
                    const rowPending = isActionPending(`order:${order.id}`)
                    const nextFulfillment =
                      order.status === "paid"
                        ? { status: "preparing" as const, label: "Start preparing" }
                        : order.status === "preparing"
                          ? { status: "shipped" as const, label: "Mark shipped" }
                          : order.status === "shipped"
                            ? { status: "completed" as const, label: "Mark completed" }
                            : null

                    return (
                      <tr
                        key={order.id}
                        className="group relative transition-none hover:bg-brand-tint-subtle"
                      >
                        <td className="border-b border-border-gray py-3 ps-3.5 pe-3 whitespace-nowrap">
                          <div className="flex min-w-0 items-center gap-2">
                            <OrderStatusIcon status={order.status} />
                            <button
                              type="button"
                              onClick={() => openOrderDrawer(order.id)}
                              className="min-w-0 cursor-pointer truncate rounded-sm text-start font-mono text-body-small-medium text-text-primary tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:inset-0"
                            >
                              #{order.orderNumber}
                            </button>
                          </div>
                        </td>
                        <td className="border-b border-border-gray px-3 py-3">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {order.customerName}
                            </span>
                            <span className="truncate text-body-mini-regular text-text-tertiary">
                              {order.telegramHandle || order.phone}
                            </span>
                          </div>
                        </td>
                        <td className="border-b border-border-gray px-3 py-3 whitespace-nowrap">
                          <Tag
                            className={cn(
                              "text-body-micro-medium",
                              STATUS_PILL_CLASSES[order.status]
                            )}
                          >
                            {statusMeta.label}
                          </Tag>
                        </td>
                        <td className="hidden border-b border-border-gray px-3 py-3 lg:table-cell">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-small-regular text-text-secondary">
                              {itemCount} {itemCount === 1 ? "item" : "items"}
                              {order.items[0]?.name
                                ? ` · ${order.items[0].name}`
                                : ""}
                            </span>
                            <span className="truncate text-body-mini-regular text-text-tertiary">
                              {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                            </span>
                          </div>
                        </td>
                        <td className="border-b border-border-gray px-3 py-3 text-end whitespace-nowrap">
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
                        <td className="border-b border-border-gray px-3 py-3 text-end whitespace-nowrap">
                          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                            {order.createdAt}
                          </span>
                        </td>
                        <td className="border-b border-border-gray py-3 ps-2 pe-2 text-end whitespace-nowrap">
                          <div className="relative z-10 inline-flex">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  mode="ghost"
                                  size="icon-sm"
                                  loading={{ isLoading: rowPending }}
                                  aria-label={`Actions for order #${order.orderNumber}`}
                                  className="text-text-secondary hover:text-text-primary data-[state=open]:bg-control-selected data-[state=open]:text-text-primary"
                                >
                                  <EllipsisIcon
                                    aria-hidden="true"
                                    className="size-4 shrink-0"
                                  />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                sideOffset={6}
                                size={208}
                                className="border border-border-gray"
                              >
                                <DropdownMenuGroup>
                                  <DropdownMenuItem
                                    onSelect={() => openOrderDrawer(order.id)}
                                  >
                                    View details
                                  </DropdownMenuItem>
                                  {canVerifyPayment &&
                                  order.status === "awaiting_verification" ? (
                                    <>
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          void approveOrderPayment(order.id)
                                        }
                                      >
                                        Approve payment
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          setRejectTargetId(order.id)
                                        }
                                      >
                                        Reject payment slip
                                      </DropdownMenuItem>
                                    </>
                                  ) : null}
                                  {canFulfillOrders && nextFulfillment ? (
                                    <DropdownMenuItem
                                      onSelect={() =>
                                        void advanceOrderStatus(
                                          order.id,
                                          nextFulfillment.status
                                        )
                                      }
                                    >
                                      {nextFulfillment.label}
                                    </DropdownMenuItem>
                                  ) : null}
                                </DropdownMenuGroup>
                                <DropdownMenuSeparator />
                                <DropdownMenuGroup>
                                  <DropdownMenuItem
                                    onSelect={() =>
                                      handleCopyOrderNumber(order.orderNumber)
                                    }
                                  >
                                    Copy order number
                                  </DropdownMenuItem>
                                  {order.trackingToken ? (
                                    <DropdownMenuItem
                                      onSelect={() =>
                                        handleCopyTrackingLink(
                                          order.trackingToken!
                                        )
                                      }
                                    >
                                      Copy tracking link
                                    </DropdownMenuItem>
                                  ) : null}
                                </DropdownMenuGroup>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </ResourceIndexTableFrame>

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
      </ResourceIndexPage>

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
