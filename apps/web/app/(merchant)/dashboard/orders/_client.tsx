"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import type { ParcelLabelSize } from "@hangbong/contracts"
import {
  RiArrowDownSLine,
  RiCheckLine,
  RiDownloadLine,
  RiMoreLine,
  RiPrinterLine,
  RiRefreshLine,
} from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Hint } from "@workspace/ui/components/base/tooltip/hint"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Tab, TabList, Tabs } from "@workspace/ui/components/base/tabs/tabs"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSection,
  ActionMenuSeparator,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { Checkbox } from "@workspace/ui/components/base/checkbox/checkbox"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import {
  DashboardInlineError,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ORDER_STATUS_BADGE } from "@/components/dashboard/order-detail-view"
import { RejectPaymentSlipDialog } from "@/components/dashboard/reject-payment-slip-dialog"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import {
  OrderPrintDialog,
  type PrintTemplateId,
} from "@/components/pos/order-print-dialog"
import {
  useBatchOrderDocumentContext,
  useMarkOrdersPrinted,
  usePrintSettings,
} from "@/hooks"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  buildBatchParcelLabelsHtml,
  buildPrintableOrderData,
  claimAutoPrintOrder,
  isDeviceAutoPrintEnabled,
  printHtmlInHiddenIframe,
} from "@/lib/order-documents"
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
import { ButtonNextLink } from "@/components/ui/links"
import { chipColor } from "@/lib/chip-color"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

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
type PrintStatusFilter = "all" | "unprinted" | "printed"

const STATUS_BADGE_MAP = ORDER_STATUS_BADGE

const PAYMENT_METHOD_LABELS: Record<OrderRecord["paymentMethod"], string> = {
  khqr_slip: "KHQR slip",
  khqr_dynamic: "Dynamic KHQR",
  aba_payway: "ABA PayWay",
  cod: "Cash on delivery",
  wallet: "Wallet",
}

function getSecondaryContact(order: OrderRecord): string | null {
  if (order.telegramHandle && order.telegramHandle !== order.customerName) {
    return order.telegramHandle
  }
  if (order.phone && order.phone !== order.customerName) {
    return order.phone
  }
  return null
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
    const key =
      order.createdAt.split(",")[0]?.trim() || order.createdAt.slice(0, 10)
    buckets.set(key, (buckets.get(key) ?? 0) + 1)
  }
  const series = Array.from(buckets.values()).reverse()
  return series.length >= 2 ? series : []
}

function OrdersTableSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading orders"
      className="flex flex-col"
    >
      <div className="divide-y divide-separator-border overflow-hidden rounded-3xl border border-border-button-default bg-background-full md:hidden">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex flex-col gap-2 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <Skeleton style={{ width: "76px", height: "16px" }} />
              <Skeleton
                className="rounded-full"
                style={{ width: "88px", height: "20px" }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton style={{ width: "128px", height: "16px" }} />
              <Skeleton style={{ width: "56px", height: "16px" }} />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton style={{ width: "152px", height: "14px" }} />
              <Skeleton style={{ width: "84px", height: "14px" }} />
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-hidden rounded-3xl border border-border-button-default bg-background-full md:block">
        <div className="h-10 border-b border-border-button-default bg-background-secondary-default/60" />
        <div className="divide-y divide-separator-border">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="flex items-center gap-4 px-4 py-3.5">
              <Skeleton
                className="shrink-0"
                style={{ width: "88px", height: "16px" }}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Skeleton style={{ width: "144px", height: "16px" }} />
                <Skeleton style={{ width: "96px", height: "14px" }} />
              </div>
              <Skeleton
                className="shrink-0 rounded-full"
                style={{ width: "104px", height: "22px" }}
              />
              <div className="hidden w-48 flex-col gap-1 lg:flex">
                <Skeleton style={{ width: "136px", height: "16px" }} />
                <Skeleton style={{ width: "88px", height: "14px" }} />
              </div>
              <Skeleton
                className="shrink-0"
                style={{ width: "64px", height: "16px" }}
              />
              <Skeleton
                className="shrink-0"
                style={{ width: "96px", height: "14px" }}
              />
              <Skeleton
                className="shrink-0 rounded-md"
                style={{ width: "28px", height: "28px" }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function OrdersPage() {
  return (
    <React.Suspense
      fallback={<DashboardRouteSkeleton label="Loading orders" />}
    >
      <OrdersPageContent />
    </React.Suspense>
  )
}

function OrdersPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const orderParam = searchParams.get("order")

  const {
    activeStore,
    role,
    locale,
    currency,
    orders,
    ordersStatus,
    approveOrderPayment,
    advanceOrderStatus,
    isActionPending,
  } = useHangBong()
  const impersonation = useImpersonationSession()
  const printSettingsQuery = usePrintSettings(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })
  const markOrdersPrinted = useMarkOrdersPrinted(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })
  const batchContextMutation = useBatchOrderDocumentContext(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })

  const [filter, setFilter] = React.useState<StatusFilter>("all")
  const [paymentFilter, setPaymentFilter] =
    React.useState<PaymentMethodFilter>("all")
  const [fulfillmentFilter, setFulfillmentFilter] =
    React.useState<FulfillmentModeFilter>("all")
  const [printFilter, setPrintFilter] = React.useState<PrintStatusFilter>("all")
  const [search, setSearch] = React.useState("")
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [batchPrinting, setBatchPrinting] = React.useState(false)
  const [quickPrintTarget, setQuickPrintTarget] = React.useState<{
    order: OrderRecord
    template: PrintTemplateId
  } | null>(null)
  const [rejectTargetId, setRejectTargetId] = React.useState<string | null>(
    null
  )

  React.useEffect(() => {
    if (!orderParam) return
    router.replace(`/dashboard/orders/${encodeURIComponent(orderParam)}`)
  }, [orderParam, router])

  const openOrder = React.useCallback(
    (orderId: string) => {
      const href = `/dashboard/orders/${encodeURIComponent(orderId)}`
      notifyNavigationStart(href)
      router.push(href)
    },
    [router]
  )

  const canViewOrders = hasStorePermission(role, "orders:view")
  const canViewAllOrders = hasStorePermission(role, "orders:view_all")
  const canVerifyPayment = hasStorePermission(role, "orders:verify_payment")
  const canFulfillOrders = hasStorePermission(role, "orders:fulfill")
  const canSendToChat =
    hasStorePermission(role, "inbox:reply") && !impersonation
  const canBulkPrint = canFulfillOrders && !impersonation
  const isFulfillmentOnly = role === "fulfillment"

  const prevOrderPaymentMapRef = React.useRef<Map<string, string> | null>(null)
  React.useEffect(() => {
    const prev = prevOrderPaymentMapRef.current
    const next = new Map<string, string>()
    for (const order of orders) {
      next.set(order.id, order.paymentStatus ?? order.status)
    }
    prevOrderPaymentMapRef.current = next
    if (
      !prev ||
      !printSettingsQuery.data?.autoPrint80mmOnPaid ||
      !isDeviceAutoPrintEnabled(activeStore.id)
    ) {
      return
    }
    for (const order of orders) {
      const before = prev.get(order.id)
      const after = next.get(order.id)
      if (
        before &&
        before !== "paid" &&
        after === "paid" &&
        claimAutoPrintOrder(activeStore.id, order.id)
      ) {
        const defaultDoc = printSettingsQuery.data.defaultDocumentType
        const template: PrintTemplateId =
          defaultDoc === "parcel_label"
            ? "parcel_100x150"
            : defaultDoc === "invoice"
              ? "invoice_80mm"
              : "receipt_80mm"
        setQuickPrintTarget({ order, template })
        toast.info(`Order #${order.orderNumber} paid`, {
          description: "Opened print preview automatically.",
        })
        break
      }
    }
  }, [
    activeStore.id,
    orders,
    printSettingsQuery.data?.autoPrint80mmOnPaid,
    printSettingsQuery.data?.defaultDocumentType,
  ])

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

  const awaitingVolumeMinor = React.useMemo(
    () =>
      scopedOrders.reduce((sum, order) => {
        if (order.status !== "awaiting_verification") return sum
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
      if (printFilter !== "all") {
        const isPrinted = (order.parcelLabelPrintCount ?? 0) > 0
        if (printFilter === "unprinted" && isPrinted) return false
        if (printFilter === "printed" && !isPrinted) return false
      }
      if (!q) return true
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.telegramHandle.toLowerCase().includes(q) ||
        order.phone.toLowerCase().includes(q)
      )
    })
  }, [
    scopedOrders,
    filter,
    paymentFilter,
    fulfillmentFilter,
    printFilter,
    search,
  ])

  const selectedVisibleOrders = React.useMemo(
    () => filteredOrders.filter((order) => selectedIds.has(order.id)),
    [filteredOrders, selectedIds]
  )
  const allVisibleSelected =
    filteredOrders.length > 0 &&
    selectedVisibleOrders.length === filteredOrders.length
  const someVisibleSelected =
    selectedVisibleOrders.length > 0 &&
    selectedVisibleOrders.length < filteredOrders.length

  const toggleOrderSelection = React.useCallback((orderId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(orderId)) {
        next.delete(orderId)
      } else {
        next.add(orderId)
      }
      return next
    })
  }, [])

  const toggleSelectAllVisible = React.useCallback(() => {
    setSelectedIds((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev)
        for (const order of filteredOrders) next.delete(order.id)
        return next
      }
      const next = new Set(prev)
      for (const order of filteredOrders.slice(0, 50)) next.add(order.id)
      return next
    })
  }, [allVisibleSelected, filteredOrders])

  const clearSelection = React.useCallback(() => {
    setSelectedIds(new Set())
  }, [])

  const handleBatchPrintParcelStickers = React.useCallback(
    async (size: ParcelLabelSize) => {
      if (selectedVisibleOrders.length === 0 || batchPrinting) return
      if (selectedVisibleOrders.length > 50) {
        toast.warning("Select up to 50 orders per batch")
        return
      }
      setBatchPrinting(true)
      try {
        const orderIds = selectedVisibleOrders.map((o) => o.id)
        const qrMap = new Map<string, string | null>()
        const ctxRes = await batchContextMutation.mutate({ orderIds })
        if (ctxRes.ok) {
          for (const item of ctxRes.data.items) {
            qrMap.set(item.orderId, item.trackingQrSvg)
          }
        }
        const printableList = selectedVisibleOrders.map((o) =>
          buildPrintableOrderData(o, activeStore, currency)
        )
        const html = buildBatchParcelLabelsHtml(
          printableList,
          qrMap,
          size,
          printSettingsQuery.data
        )
        await printHtmlInHiddenIframe(html)
        if (canBulkPrint) {
          await markOrdersPrinted.mutate({
            orderIds,
            documentType: "parcel_label",
          })
        }
        clearSelection()
        toast.success(
          `Sent ${orderIds.length} parcel ${orderIds.length === 1 ? "sticker" : "stickers"} to print`
        )
      } finally {
        setBatchPrinting(false)
      }
    },
    [
      activeStore,
      batchContextMutation,
      batchPrinting,
      canBulkPrint,
      clearSelection,
      currency,
      markOrdersPrinted,
      printSettingsQuery.data,
      selectedVisibleOrders,
    ]
  )

  const handleBulkMarkPrinted = React.useCallback(async () => {
    if (selectedVisibleOrders.length === 0 || !canBulkPrint) return
    const orderIds = selectedVisibleOrders.slice(0, 50).map((o) => o.id)
    const res = await markOrdersPrinted.mutate({
      orderIds,
      documentType: "parcel_label",
    })
    if (!res.ok) {
      toast.warning(res.message)
      return
    }
    clearSelection()
    toast.success(
      `Marked ${res.data.updatedCount} ${res.data.updatedCount === 1 ? "order" : "orders"} as printed`
    )
  }, [canBulkPrint, clearSelection, markOrdersPrinted, selectedVisibleOrders])

  const hasActiveFilters =
    Boolean(search.trim()) ||
    filter !== "all" ||
    paymentFilter !== "all" ||
    fulfillmentFilter !== "all" ||
    printFilter !== "all"

  const openRejectDialog = React.useCallback((orderId: string) => {
    setRejectTargetId(orderId)
  }, [])

  const resetFilters = React.useCallback(() => {
    setSearch("")
    setFilter("all")
    setPaymentFilter("all")
    setFulfillmentFilter("all")
    setPrintFilter("all")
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
    toast.success(
      `Exported ${filteredOrders.length} ${filteredOrders.length === 1 ? "order" : "orders"}`
    )
  }, [currency, filteredOrders])

  const handleCopyOrderNumber = React.useCallback((orderNumber: string) => {
    void navigator.clipboard.writeText(`#${orderNumber}`).then(() => {
      toast.success(`Copied #${orderNumber}`)
    })
  }, [])

  const handleCopyTrackingLink = React.useCallback((trackingToken: string) => {
    const url = `${window.location.origin}/track/${trackingToken}`
    void navigator.clipboard.writeText(url).then(() => {
      toast.success("Tracking link copied")
    })
  }, [])

  const statusOptions: { id: StatusFilter; label: string; count: number }[] = [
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

  const kpiItems: ResourceIndexKpiItemProps[] = [
    {
      label: "Orders",
      value: counts.all,
      detail:
        counts.completed > 0 ? `${counts.completed} completed` : undefined,
      sparkline: orderSparkline,
      sparklineLabel: "Order volume trend",
      loading: ordersStatus.loading,
    },
    ...(canViewAllOrders
      ? [
          {
            label: "Awaiting verification",
            value: counts.awaiting_verification,
            detail:
              awaitingVolumeMinor > 0
                ? formatMoney(awaitingVolumeMinor, currency)
                : undefined,
            tone: (counts.awaiting_verification > 0 ? "amber" : "primary") as
              "amber" | "primary",
            loading: ordersStatus.loading,
          },
        ]
      : []),
    {
      label: "To prepare",
      value: counts.to_prepare,
      detail: counts.shipped > 0 ? `${counts.shipped} shipped` : undefined,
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

  if (!canViewOrders) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          figure="no-files"
          size="page"
          title="Orders are hidden for catalog editors"
          description="Switch to owner, manager, cashier, or fulfillment to view and process orders."
          actions={
            <ButtonNextLink size="small" href="/dashboard/products">
              Open catalog
            </ButtonNextLink>
          }
        />
      </div>
    )
  }

  const showQueueChrome = ordersStatus.loading || scopedOrders.length > 0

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
              <Hint label="Refresh orders" placement="bottom">
                <LoadingButton
                  variant="secondary"
                  iconOnly
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={ordersStatus.refreshing}
                  type="button"
                  aria-label="Refresh orders"
                  disabled={ordersStatus.loading}
                  onClick={() => void ordersStatus.retry()}
                />
              </Hint>
              {canVerifyPayment && nextSlipOrder ? (
                <ButtonNextLink
                  size="small"
                  href={`/dashboard/orders/${encodeURIComponent(nextSlipOrder.id)}`}
                  onClick={() =>
                    notifyNavigationStart(
                      `/dashboard/orders/${encodeURIComponent(nextSlipOrder.id)}`
                    )
                  }
                >
                  Verify next slip
                </ButtonNextLink>
              ) : null}
            </>
          }
        />

        {showQueueChrome ? (
          <ResourceIndexKpiStrip
            items={kpiItems}
            ariaLabel="Order summary metrics"
          />
        ) : null}

        <section className="flex flex-col gap-3">
          {showQueueChrome ? (
            <>
              <Tabs
                selectedKey={filter}
                onSelectionChange={(next) => setFilter(next as StatusFilter)}
              >
                <TabList aria-label="Filter orders by status">
                  {statusOptions.map((option) => (
                    <Tab key={option.id} id={option.id}>
                      <span>{option.label}</span>
                      {option.id === "awaiting_verification" &&
                      option.count > 0 ? (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-status-yellow-background px-1.5 py-0.5 text-caption-1-medium text-status-yellow-text tabular-nums">
                          {option.count}
                        </span>
                      ) : (
                        <span className="min-w-[2ch] text-center text-body-2-regular text-text-tertiary tabular-nums">
                          {option.count}
                        </span>
                      )}
                    </Tab>
                  ))}
                </TabList>
              </Tabs>

              <ResourceIndexToolbar
                search={
                  <SearchField
                    value={search}
                    placeholder="Search order #, customer, @handle, phone"
                    clearLabel="Clear order search"
                    onChange={(value) => setSearch(value)}
                  />
                }
                filters={
                  <>
                    {!isFulfillmentOnly ? (
                      <Select
                        size="sm"
                        renderValue={
                          paymentFilter === "all"
                            ? "Payment"
                            : PAYMENT_METHOD_LABELS[paymentFilter]
                        }
                        aria-label="Filter orders by payment method"
                        selectedKey={paymentFilter}
                        onSelectionChange={(key) => {
                          const value = String(key)
                          setPaymentFilter(value as PaymentMethodFilter)
                        }}
                      >
                        <SelectItem id="all">All methods</SelectItem>
                        {(
                          Object.keys(
                            PAYMENT_METHOD_LABELS
                          ) as OrderRecord["paymentMethod"][]
                        ).map((method) => (
                          <SelectItem
                            id={method}
                            key={method}
                            textValue={PAYMENT_METHOD_LABELS[method]}
                          >
                            {PAYMENT_METHOD_LABELS[method]}
                          </SelectItem>
                        ))}
                      </Select>
                    ) : null}

                    <Select
                      size="sm"
                      renderValue={
                        fulfillmentFilter === "all"
                          ? "Fulfillment"
                          : fulfillmentFilter === "pickup"
                            ? "Pickup"
                            : "Delivery"
                      }
                      aria-label="Filter orders by fulfillment mode"
                      selectedKey={fulfillmentFilter}
                      onSelectionChange={(key) => {
                        const value = String(key)
                        setFulfillmentFilter(value as FulfillmentModeFilter)
                      }}
                    >
                      <SelectItem id="all">All modes</SelectItem>
                      <SelectItem id="delivery">Delivery</SelectItem>
                      <SelectItem id="pickup">Pickup</SelectItem>
                    </Select>

                    <Select
                      size="sm"
                      renderValue={
                        printFilter === "all"
                          ? "Print status"
                          : printFilter === "unprinted"
                            ? "Unprinted"
                            : "Printed"
                      }
                      aria-label="Filter orders by print status"
                      selectedKey={printFilter}
                      onSelectionChange={(key) => {
                        const value = String(key)
                        setPrintFilter(value as PrintStatusFilter)
                      }}
                    >
                      <SelectItem id="all">All orders</SelectItem>
                      <SelectItem id="unprinted">Unprinted</SelectItem>
                      <SelectItem id="printed">Printed</SelectItem>
                    </Select>

                    {hasActiveFilters ? (
                      <Button
                        variant="secondary"
                        size="small"
                        type="button"
                        onClick={resetFilters}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </>
                }
                trailing={
                  filteredOrders.length > 0 ? (
                    <Hint label="Export CSV" placement="bottom">
                      <Button
                        variant="secondary"
                        iconOnly
                        size="small"
                        leadingIcon={RiDownloadLine}
                        type="button"
                        aria-label="Export orders as CSV"
                        onClick={handleExportCsv}
                      />
                    </Hint>
                  ) : undefined
                }
              />
            </>
          ) : null}

          {ordersStatus.error && orders.length > 0 ? (
            <DashboardInlineError
              message={ordersStatus.error}
              onRetry={() => void ordersStatus.retry()}
              retrying={ordersStatus.refreshing}
            />
          ) : null}

          {ordersStatus.loading ? (
            <OrdersTableSkeleton />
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
                figure={hasActiveFilters ? "no-results" : "no-files"}
                title={
                  hasActiveFilters ? "No matching orders" : "No orders yet"
                }
                description={
                  hasActiveFilters
                    ? "Try adjusting your status tab, facet filters, or search query."
                    : "Orders from your Telegram bot and Mini App will appear here as shoppers check out."
                }
                actions={
                  hasActiveFilters ? (
                    <Button size="small" onClick={resetFilters}>
                      Reset filters
                    </Button>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <ButtonNextLink size="small" href="/dashboard/products">
                        Manage catalog
                      </ButtonNextLink>
                      <LoadingButton
                        variant="secondary"
                        size="small"
                        isLoading={ordersStatus.refreshing}
                        type="button"
                        onClick={() => void ordersStatus.retry()}
                      >
                        Refresh
                      </LoadingButton>
                    </div>
                  )
                }
              />
            </ResourceIndexEmptyFrame>
          ) : (
            <>
              {selectedVisibleOrders.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-button-default bg-background-secondary-default px-3.5 py-2.5">
                  <span className="text-body-medium text-text-primary tabular-nums">
                    {selectedVisibleOrders.length}{" "}
                    {selectedVisibleOrders.length === 1 ? "order" : "orders"}{" "}
                    selected
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <ActionMenu
                      aria-label="Label paper size"
                      trigger={
                        <Button
                          size="small"
                          leadingIcon={RiPrinterLine}
                          trailingIcon={RiArrowDownSLine}
                          disabled={batchPrinting}
                        >
                          {batchPrinting
                            ? "Preparing..."
                            : "Print parcel stickers"}
                        </Button>
                      }
                    >
                      <ActionMenuSection title="Label paper size">
                        <ActionMenuItem
                          onAction={() =>
                            void handleBatchPrintParcelStickers("100x150")
                          }
                        >
                          100×150mm sticker
                        </ActionMenuItem>
                        <ActionMenuItem
                          onAction={() =>
                            void handleBatchPrintParcelStickers("80mm")
                          }
                        >
                          80mm thermal roll
                        </ActionMenuItem>
                        <ActionMenuItem
                          onAction={() =>
                            void handleBatchPrintParcelStickers("a4_4up")
                          }
                        >
                          A4 sheet (4-up)
                        </ActionMenuItem>
                      </ActionMenuSection>
                    </ActionMenu>
                    {canBulkPrint ? (
                      <LoadingButton
                        variant="secondary"
                        size="small"
                        leadingIcon={RiCheckLine}
                        isLoading={markOrdersPrinted.pending}
                        type="button"
                        onClick={() => void handleBulkMarkPrinted()}
                      >
                        Mark as printed
                      </LoadingButton>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="small"
                      type="button"
                      onClick={clearSelection}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="divide-y divide-separator-border overflow-hidden rounded-3xl border border-border-button-default bg-background-full md:hidden">
                {filteredOrders.map((order) => {
                  const statusMeta = STATUS_BADGE_MAP[order.status]
                  const itemCount = order.items.reduce(
                    (sum, item) => sum + item.quantity,
                    0
                  )
                  const orderHref = `/dashboard/orders/${encodeURIComponent(order.id)}`
                  const isChecked = selectedIds.has(order.id)
                  const fulfillmentLabel =
                    order.fulfillmentMode === "pickup" ? "Pickup" : "Delivery"

                  return (
                    <div
                      key={order.id}
                      className="flex items-start gap-2.5 px-3.5 py-3 transition-none hover:bg-background-secondary-default"
                    >
                      {canFulfillOrders ? (
                        <div className="pt-0.5">
                          <Checkbox
                            isSelected={isChecked}
                            aria-label={`Select order #${order.orderNumber}`}
                            onChange={() => toggleOrderSelection(order.id)}
                          />
                        </div>
                      ) : null}
                      <Link
                        href={orderHref}
                        onClick={() => notifyNavigationStart(orderHref)}
                        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 text-start focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate font-mono text-body-medium text-text-primary tabular-nums">
                            #{order.orderNumber}
                          </span>
                          <Chip
                            variant="caption"
                            color={chipColor(statusMeta.type)}
                            className="shrink-0"
                          >
                            {statusMeta.label}
                          </Chip>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-body-medium text-text-primary">
                            {order.customerName}
                          </span>
                          <span
                            className={cx(
                              "shrink-0 text-body-medium whitespace-nowrap tabular-nums",
                              isFulfillmentOnly
                                ? "text-text-tertiary"
                                : "text-text-primary"
                            )}
                          >
                            {formatMoney(order.totalMinor, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-body-2-regular text-text-tertiary">
                          <span className="min-w-0 truncate">
                            {itemCount} {itemCount === 1 ? "item" : "items"} ·{" "}
                            {PAYMENT_METHOD_LABELS[order.paymentMethod]} ·{" "}
                            {fulfillmentLabel}
                            {(order.parcelLabelPrintCount ?? 0) > 0
                              ? ` · Printed ×${order.parcelLabelPrintCount}`
                              : ""}
                          </span>
                          <span className="shrink-0 whitespace-nowrap tabular-nums">
                            {order.createdAt}
                          </span>
                        </div>
                      </Link>
                    </div>
                  )
                })}
              </div>

              <ResourceIndexTableFrame
                ariaLabel="Orders table"
                className="hidden rounded-3xl border border-border-button-default bg-background-full md:block"
              >
                <Table
                  aria-label="Orders table"
                  className="w-full min-w-184 table-fixed 2xl:min-w-256"
                >
                  <TableHeader>
                    {canFulfillOrders ? (
                      <TableColumn className="w-10">
                        <Checkbox
                          isSelected={allVisibleSelected}
                          isIndeterminate={someVisibleSelected}
                          aria-label="Select all visible orders"
                          onChange={toggleSelectAllVisible}
                          slot={null}
                        />
                      </TableColumn>
                    ) : null}
                    <TableColumn isRowHeader className="w-28">
                      Order
                    </TableColumn>
                    <TableColumn className="w-auto">Customer</TableColumn>
                    <TableColumn className="w-44">Status</TableColumn>
                    <TableColumn className="hidden w-56 2xl:table-cell">
                      Details
                    </TableColumn>
                    <TableColumn className="w-28 text-end">Total</TableColumn>
                    <TableColumn className="w-36 text-end">Created</TableColumn>
                    <TableColumn className="w-12 text-end">
                      <span className="sr-only">Actions</span>
                    </TableColumn>
                  </TableHeader>
                  <TableBody>
                    {filteredOrders.map((order) => {
                      const statusMeta = STATUS_BADGE_MAP[order.status]
                      const itemCount = order.items.reduce(
                        (sum, item) => sum + item.quantity,
                        0
                      )
                      const secondaryContact = getSecondaryContact(order)
                      const fulfillmentLabel =
                        order.fulfillmentMode === "pickup"
                          ? "Pickup"
                          : "Delivery"
                      const orderHref = `/dashboard/orders/${encodeURIComponent(order.id)}`
                      const rowPending = isActionPending(`order:${order.id}`)
                      const nextFulfillment =
                        order.status === "paid"
                          ? {
                              status: "preparing" as const,
                              label: "Start preparing",
                            }
                          : order.status === "preparing"
                            ? {
                                status: "shipped" as const,
                                label: "Mark shipped",
                              }
                            : order.status === "shipped"
                              ? {
                                  status: "completed" as const,
                                  label: "Mark completed",
                                }
                              : null

                      return (
                        <TableRow
                          key={order.id}
                          id={order.id}
                          onAction={() => openOrder(order.id)}
                          className="cursor-pointer hover:bg-background-secondary-default"
                        >
                          {canFulfillOrders ? (
                            <TableCell className="whitespace-nowrap">
                              <Checkbox
                                isSelected={selectedIds.has(order.id)}
                                aria-label={`Select order #${order.orderNumber}`}
                                onChange={() => toggleOrderSelection(order.id)}
                                slot={null}
                              />
                            </TableCell>
                          ) : null}
                          <TableCell className="whitespace-nowrap">
                            <Link
                              href={orderHref}
                              onClick={(event) => {
                                event.stopPropagation()
                                notifyNavigationStart(orderHref)
                              }}
                              className="block max-w-full cursor-pointer truncate rounded-sm text-start font-mono text-body-medium text-text-primary tabular-nums focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                            >
                              #{order.orderNumber}
                            </Link>
                            {(order.parcelLabelPrintCount ?? 0) > 0 ? (
                              <span className="block text-caption-1-regular text-text-tertiary tabular-nums">
                                Printed ×{order.parcelLabelPrintCount}
                              </span>
                            ) : order.status === "paid" ||
                              order.status === "preparing" ? (
                              <span className="block text-caption-1-regular text-status-yellow-text">
                                Unprinted
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-body-medium text-text-primary">
                                {order.customerName}
                              </span>
                              {secondaryContact ? (
                                <span className="truncate text-body-2-regular text-text-tertiary">
                                  {secondaryContact}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Chip
                              variant="caption"
                              color={chipColor(statusMeta.type)}
                              className="shrink-0"
                            >
                              {statusMeta.label}
                            </Chip>
                          </TableCell>
                          <TableCell className="hidden 2xl:table-cell">
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-body-regular text-text-secondary">
                                {itemCount} {itemCount === 1 ? "item" : "items"}
                                {order.items[0]?.name
                                  ? ` · ${order.items[0].name}`
                                  : ""}
                              </span>
                              <span className="truncate text-body-2-regular text-text-tertiary">
                                {PAYMENT_METHOD_LABELS[order.paymentMethod]} ·{" "}
                                {fulfillmentLabel}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap">
                            <span
                              className={cx(
                                "text-body-medium tabular-nums",
                                isFulfillmentOnly
                                  ? "text-text-tertiary"
                                  : "text-text-primary"
                              )}
                            >
                              {formatMoney(order.totalMinor, currency)}
                            </span>
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap">
                            <span className="text-body-2-regular text-text-tertiary tabular-nums">
                              {order.createdAt}
                            </span>
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap">
                            <div className="inline-flex">
                              <ActionMenu
                                aria-label={`Actions for order #${order.orderNumber}`}
                                trigger={
                                  <IconButton
                                    icon={RiMoreLine}
                                    isLoading={rowPending}
                                    type="button"
                                    aria-label={`Actions for order #${order.orderNumber}`}
                                  />
                                }
                              >
                                <ActionMenuSection>
                                  <ActionMenuItem
                                    onAction={() => openOrder(order.id)}
                                  >
                                    View details
                                  </ActionMenuItem>
                                  {canVerifyPayment &&
                                  order.status === "awaiting_verification" ? (
                                    <>
                                      <ActionMenuItem
                                        onAction={() =>
                                          void approveOrderPayment(order.id)
                                        }
                                      >
                                        Approve payment
                                      </ActionMenuItem>
                                      <ActionMenuItem
                                        variant="danger"
                                        onAction={() =>
                                          openRejectDialog(order.id)
                                        }
                                      >
                                        Reject payment slip
                                      </ActionMenuItem>
                                    </>
                                  ) : null}
                                  {canFulfillOrders && nextFulfillment ? (
                                    <ActionMenuItem
                                      onAction={() =>
                                        void advanceOrderStatus(
                                          order.id,
                                          nextFulfillment.status
                                        )
                                      }
                                      textValue={nextFulfillment.label}
                                    >
                                      {nextFulfillment.label}
                                    </ActionMenuItem>
                                  ) : null}
                                </ActionMenuSection>
                                <ActionMenuSeparator />
                                <ActionMenuSection>
                                  <ActionMenuItem
                                    onAction={() =>
                                      setQuickPrintTarget({
                                        order,
                                        template: "receipt_80mm",
                                      })
                                    }
                                  >
                                    Print receipt
                                  </ActionMenuItem>
                                  <ActionMenuItem
                                    onAction={() =>
                                      setQuickPrintTarget({
                                        order,
                                        template: "parcel_100x150",
                                      })
                                    }
                                  >
                                    Print parcel sticker
                                  </ActionMenuItem>
                                  <ActionMenuItem
                                    onAction={() =>
                                      setQuickPrintTarget({
                                        order,
                                        template: "invoice_80mm",
                                      })
                                    }
                                  >
                                    Print invoice
                                  </ActionMenuItem>
                                </ActionMenuSection>
                                <ActionMenuSeparator />
                                <ActionMenuSection>
                                  <ActionMenuItem
                                    onAction={() =>
                                      handleCopyOrderNumber(order.orderNumber)
                                    }
                                  >
                                    Copy order number
                                  </ActionMenuItem>
                                  {order.trackingToken ? (
                                    <ActionMenuItem
                                      onAction={() =>
                                        handleCopyTrackingLink(
                                          order.trackingToken!
                                        )
                                      }
                                    >
                                      Copy tracking link
                                    </ActionMenuItem>
                                  ) : null}
                                </ActionMenuSection>
                              </ActionMenu>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </ResourceIndexTableFrame>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-body-2-regular text-text-tertiary tabular-nums">
                <span>
                  {hasActiveFilters
                    ? `Showing ${filteredOrders.length} of ${scopedOrders.length} ${scopedOrders.length === 1 ? "order" : "orders"}`
                    : `${scopedOrders.length} ${scopedOrders.length === 1 ? "order" : "orders"}${ordersStatus.hasMore ? " loaded" : ""}`}
                </span>
                {ordersStatus.hasMore ? (
                  <LoadingButton
                    variant="secondary"
                    size="small"
                    leadingIcon={RiRefreshLine}
                    isLoading={ordersStatus.loadingMore}
                    type="button"
                    onClick={() => void ordersStatus.loadMore()}
                  >
                    Load more
                  </LoadingButton>
                ) : null}
              </div>
            </>
          )}
        </section>
      </ResourceIndexPage>

      <RejectPaymentSlipDialog
        orderId={rejectTargetId}
        orderNumber={
          rejectTargetId
            ? orders.find((item) => item.id === rejectTargetId)?.orderNumber
            : undefined
        }
        onClose={() => setRejectTargetId(null)}
      />

      <OrderPrintDialog
        open={Boolean(quickPrintTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setQuickPrintTarget(null)
        }}
        order={
          quickPrintTarget
            ? buildPrintableOrderData(
                quickPrintTarget.order,
                activeStore,
                currency
              )
            : null
        }
        storeId={activeStore.id}
        printConfig={printSettingsQuery.data}
        defaultTemplate={quickPrintTarget?.template ?? "receipt_80mm"}
        canMarkPrinted={canBulkPrint}
        canSendToChat={canSendToChat}
      />
    </>
  )
}
