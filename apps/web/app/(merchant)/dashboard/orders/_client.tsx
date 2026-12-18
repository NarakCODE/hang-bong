"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  CheckIcon,
  DownloadIcon,
  EllipsisIcon,
  PrinterIcon,
} from "lucide-react"
import type { ParcelLabelSize } from "@hangbong/contracts"

import { Button } from "@workspace/ui/components/ui/button"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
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
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import {
  DashboardInlineError,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  ORDER_STATUS_BADGE,
  OrderDetailsDrawer,
} from "@/components/dashboard/order-details-drawer"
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
type PrintStatusFilter = "all" | "unprinted" | "printed"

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
  ready_for_pickup:
    "border border-cyan-border bg-cyan-muted-fill text-cyan-emphasis",
  completed:
    "border border-green-border bg-green-muted-fill text-green-emphasis",
  partially_refunded:
    "border border-purple-border bg-purple-muted-fill text-purple-emphasis",
  refunded:
    "border border-purple-border bg-purple-muted-fill text-purple-emphasis",
  rejected: "border border-red-border bg-red-muted-fill text-red-emphasis",
  expired: "border border-border-gray bg-bg-secondary text-text-tertiary",
}

const STATUS_DOT_CLASSES: Record<OrderStatus, string> = {
  awaiting_verification: "bg-amber-base",
  partially_paid: "bg-amber-base",
  pending_payment: "bg-text-tertiary",
  expired: "bg-text-tertiary",
  paid: "bg-green-base",
  completed: "bg-green-base",
  preparing: "bg-blue-base",
  shipped: "bg-cyan-base",
  ready_for_pickup: "bg-cyan-base",
  partially_refunded: "bg-purple-base",
  refunded: "bg-purple-base",
  rejected: "bg-red-base",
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
    const key = order.createdAt.split(",")[0]?.trim() || order.createdAt.slice(0, 10)
    buckets.set(key, (buckets.get(key) ?? 0) + 1)
  }
  const series = Array.from(buckets.values()).reverse()
  return series.length >= 2 ? series : []
}

function OrdersTableSkeleton() {
  return (
    <SkeletonGroup label="Loading orders" className="flex flex-col">
      <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex flex-col gap-2 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <Skeleton width="76px" height="16px" />
              <Skeleton width="88px" height="20px" className="rounded-full" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton width="128px" height="16px" />
              <Skeleton width="56px" height="16px" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton width="152px" height="14px" />
              <Skeleton width="84px" height="14px" />
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:block">
        <div className="h-10 border-b border-border-gray bg-bg-secondary/60" />
        <div className="divide-y divide-border-gray">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="flex items-center gap-4 px-4 py-3.5">
              <Skeleton width="88px" height="16px" className="shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Skeleton width="144px" height="16px" />
                <Skeleton width="96px" height="14px" />
              </div>
              <Skeleton width="104px" height="22px" className="shrink-0 rounded-full" />
              <div className="hidden w-48 flex-col gap-1 lg:flex">
                <Skeleton width="136px" height="16px" />
                <Skeleton width="88px" height="14px" />
              </div>
              <Skeleton width="64px" height="16px" className="shrink-0" />
              <Skeleton width="96px" height="14px" className="shrink-0" />
              <Skeleton width="28px" height="28px" className="shrink-0 rounded-md" />
            </div>
          ))}
        </div>
      </div>
    </SkeletonGroup>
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
  const pathname = usePathname()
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
    rejectOrderPayment,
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
  const [printFilter, setPrintFilter] =
    React.useState<PrintStatusFilter>("all")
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
  const [rejectReason, setRejectReason] = React.useState<string>(
    REJECT_REASONS[0]
  )
  const [rejectNote, setRejectNote] = React.useState("")
  const [rejecting, setRejecting] = React.useState(false)
  const rejectingRef = React.useRef(false)

  const lastSyncedOrderParamRef = React.useRef<string | null>(orderParam)
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(
    orderParam
  )

  React.useEffect(() => {
    if (orderParam === lastSyncedOrderParamRef.current) return
    lastSyncedOrderParamRef.current = orderParam
    setSelectedOrderId(orderParam)
  }, [orderParam])

  const selectOrder = React.useCallback(
    (orderId: string | null) => {
      lastSyncedOrderParamRef.current = orderId
      setSelectedOrderId(orderId)
      const currentParam = searchParams.get("order")
      if (currentParam === orderId) return
      const params = new URLSearchParams(searchParams.toString())
      if (orderId) {
        params.set("order", orderId)
      } else {
        params.delete("order")
      }
      const nextQuery = params.toString()
      router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, {
        scroll: false,
      })
    },
    [pathname, router, searchParams]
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
        order.id !== selectedOrderId &&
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
        toast.info({
          heading: `Order #${order.orderNumber} paid`,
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
    selectedOrderId,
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
        toast.warning({
          heading: "Select up to 50 orders per batch",
        })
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
        toast.success({
          heading: `Sent ${orderIds.length} parcel ${orderIds.length === 1 ? "sticker" : "stickers"} to print`,
        })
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
      toast.warning({ heading: res.message })
      return
    }
    clearSelection()
    toast.success({
      heading: `Marked ${res.data.updatedCount} ${res.data.updatedCount === 1 ? "order" : "orders"} as printed`,
    })
  }, [canBulkPrint, clearSelection, markOrdersPrinted, selectedVisibleOrders])

  const hasActiveFilters =
    Boolean(search.trim()) ||
    filter !== "all" ||
    paymentFilter !== "all" ||
    fulfillmentFilter !== "all" ||
    printFilter !== "all"

  const openRejectDialog = React.useCallback((orderId: string) => {
    setRejectReason(REJECT_REASONS[0])
    setRejectNote("")
    setRejectTargetId(orderId)
  }, [])

  const closeRejectDialog = React.useCallback(() => {
    if (rejectingRef.current) return
    setRejectTargetId(null)
    setRejectReason(REJECT_REASONS[0])
    setRejectNote("")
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
              | "amber"
              | "primary",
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
      setRejectReason(REJECT_REASONS[0])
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
              <Tooltip content="Refresh orders" side="bottom">
                <Button
                  type="button"
                  mode="secondary"
                  size="icon"
                  iconStart="refresh"
                  aria-label="Refresh orders"
                  loading={{ isLoading: ordersStatus.refreshing }}
                  disabled={ordersStatus.loading}
                  onClick={() => void ordersStatus.retry()}
                />
              </Tooltip>
              {canVerifyPayment && nextSlipOrder ? (
                <Button
                  type="button"
                  mode="primary"
                  onClick={() => selectOrder(nextSlipOrder.id)}
                >
                  Verify next slip
                </Button>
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
              <Tabs.Root
                value={filter}
                onValueChange={(next) => setFilter(next as StatusFilter)}
              >
                <Tabs.List
                  variant="line"
                  size="small"
                  divider="bottom"
                  aria-label="Filter orders by status"
                  className="w-full"
                >
                  {statusOptions.map((option) => (
                    <Tabs.Trigger
                      key={option.id}
                      value={option.id}
                      className="gap-1.5"
                    >
                      <span>{option.label}</span>
                      {option.id === "awaiting_verification" &&
                      option.count > 0 ? (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-muted-fill px-1.5 py-0.5 text-body-micro-medium text-amber-emphasis tabular-nums">
                          {option.count}
                        </span>
                      ) : (
                        <span className="min-w-[2ch] text-center text-body-mini-regular text-text-tertiary tabular-nums">
                          {option.count}
                        </span>
                      )}
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
              </Tabs.Root>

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
                    {!isFulfillmentOnly ? (
                      <Dropdown.Root>
                        <Dropdown.Trigger
                          buttonWithChevron
                          mode="secondary"
                          iconStart={
                            paymentFilter !== "all" ? (
                              <span
                                aria-hidden="true"
                                className="size-1.5 shrink-0 rounded-full bg-blue-base"
                              />
                            ) : undefined
                          }
                          aria-label="Filter orders by payment method"
                        >
                          {paymentFilter === "all"
                            ? "Payment"
                            : PAYMENT_METHOD_LABELS[paymentFilter]}
                        </Dropdown.Trigger>
                        <Dropdown.Content align="end" sideOffset={6} size={208}>
                          <Dropdown.Label>Payment method</Dropdown.Label>
                          <Dropdown.RadioGroup
                            value={paymentFilter}
                            onValueChange={(value) =>
                              setPaymentFilter(value as PaymentMethodFilter)
                            }
                          >
                            <Dropdown.RadioItem value="all">
                              All methods
                            </Dropdown.RadioItem>
                            {(
                              Object.keys(
                                PAYMENT_METHOD_LABELS
                              ) as OrderRecord["paymentMethod"][]
                            ).map((method) => (
                              <Dropdown.RadioItem key={method} value={method}>
                                {PAYMENT_METHOD_LABELS[method]}
                              </Dropdown.RadioItem>
                            ))}
                          </Dropdown.RadioGroup>
                        </Dropdown.Content>
                      </Dropdown.Root>
                    ) : null}

                    <Dropdown.Root>
                      <Dropdown.Trigger
                        buttonWithChevron
                        mode="secondary"
                        iconStart={
                          fulfillmentFilter !== "all" ? (
                            <span
                              aria-hidden="true"
                              className="size-1.5 shrink-0 rounded-full bg-blue-base"
                            />
                          ) : undefined
                        }
                        aria-label="Filter orders by fulfillment mode"
                      >
                        {fulfillmentFilter === "all"
                          ? "Fulfillment"
                          : fulfillmentFilter === "pickup"
                            ? "Pickup"
                            : "Delivery"}
                      </Dropdown.Trigger>
                      <Dropdown.Content align="end" sideOffset={6} size={180}>
                        <Dropdown.Label>Fulfillment mode</Dropdown.Label>
                        <Dropdown.RadioGroup
                          value={fulfillmentFilter}
                          onValueChange={(value) =>
                            setFulfillmentFilter(
                              value as FulfillmentModeFilter
                            )
                          }
                        >
                          <Dropdown.RadioItem value="all">
                            All modes
                          </Dropdown.RadioItem>
                          <Dropdown.RadioItem value="delivery">
                            Delivery
                          </Dropdown.RadioItem>
                          <Dropdown.RadioItem value="pickup">
                            Pickup
                          </Dropdown.RadioItem>
                        </Dropdown.RadioGroup>
                      </Dropdown.Content>
                    </Dropdown.Root>

                    <Dropdown.Root>
                      <Dropdown.Trigger
                        buttonWithChevron
                        mode="secondary"
                        iconStart={
                          printFilter !== "all" ? (
                            <span
                              aria-hidden="true"
                              className="size-1.5 shrink-0 rounded-full bg-blue-base"
                            />
                          ) : undefined
                        }
                        aria-label="Filter orders by print status"
                      >
                        {printFilter === "all"
                          ? "Print status"
                          : printFilter === "unprinted"
                            ? "Unprinted"
                            : "Printed"}
                      </Dropdown.Trigger>
                      <Dropdown.Content align="end" sideOffset={6} size={180}>
                        <Dropdown.Label>Parcel label status</Dropdown.Label>
                        <Dropdown.RadioGroup
                          value={printFilter}
                          onValueChange={(value) =>
                            setPrintFilter(value as PrintStatusFilter)
                          }
                        >
                          <Dropdown.RadioItem value="all">
                            All orders
                          </Dropdown.RadioItem>
                          <Dropdown.RadioItem value="unprinted">
                            Unprinted
                          </Dropdown.RadioItem>
                          <Dropdown.RadioItem value="printed">
                            Printed
                          </Dropdown.RadioItem>
                        </Dropdown.RadioGroup>
                      </Dropdown.Content>
                    </Dropdown.Root>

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
                    <Tooltip content="Export CSV" side="bottom">
                      <Button
                        type="button"
                        mode="secondary"
                        size="icon"
                        aria-label="Export orders as CSV"
                        onClick={handleExportCsv}
                      >
                        <DownloadIcon
                          aria-hidden="true"
                          className="size-4 shrink-0"
                        />
                      </Button>
                    </Tooltip>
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
                icon="clipboard"
                title={
                  hasActiveFilters ? "No matching orders" : "No orders yet"
                }
                description={
                  hasActiveFilters
                    ? "Try adjusting your status tab, facet filters, or search query."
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
              {selectedVisibleOrders.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-gray bg-bg-secondary px-3.5 py-2.5">
                  <span className="text-body-small-medium text-text-primary tabular-nums">
                    {selectedVisibleOrders.length}{" "}
                    {selectedVisibleOrders.length === 1 ? "order" : "orders"}{" "}
                    selected
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Dropdown.Root>
                      <Dropdown.Trigger
                        buttonWithChevron
                        mode="primary"
                        size="small"
                        disabled={batchPrinting}
                        iconStart={<PrinterIcon aria-hidden="true" />}
                      >
                        {batchPrinting ? "Preparing..." : "Print parcel stickers"}
                      </Dropdown.Trigger>
                      <Dropdown.Content align="end" size={220}>
                        <Dropdown.Label>Label paper size</Dropdown.Label>
                        <Dropdown.Item
                          onSelect={() =>
                            void handleBatchPrintParcelStickers("100x150")
                          }
                        >
                          100×150mm sticker
                        </Dropdown.Item>
                        <Dropdown.Item
                          onSelect={() =>
                            void handleBatchPrintParcelStickers("80mm")
                          }
                        >
                          80mm thermal roll
                        </Dropdown.Item>
                        <Dropdown.Item
                          onSelect={() =>
                            void handleBatchPrintParcelStickers("a4_4up")
                          }
                        >
                          A4 sheet (4-up)
                        </Dropdown.Item>
                      </Dropdown.Content>
                    </Dropdown.Root>
                    {canBulkPrint ? (
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        iconStart={<CheckIcon aria-hidden="true" />}
                        loading={{ isLoading: markOrdersPrinted.pending }}
                        onClick={() => void handleBulkMarkPrinted()}
                      >
                        Mark as printed
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      mode="ghost"
                      size="small"
                      onClick={clearSelection}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
                {filteredOrders.map((order) => {
                  const statusMeta = STATUS_BADGE_MAP[order.status]
                  const itemCount = order.items.reduce(
                    (sum, item) => sum + item.quantity,
                    0
                  )
                  const isSelected = selectedOrderId === order.id
                  const isChecked = selectedIds.has(order.id)
                  const fulfillmentLabel =
                    order.fulfillmentMode === "pickup" ? "Pickup" : "Delivery"

                  return (
                    <div
                      key={order.id}
                      className={cn(
                        "flex items-start gap-2.5 px-3.5 py-3 transition-none hover:bg-brand-tint-subtle",
                        isSelected && "bg-brand-tint-hover"
                      )}
                    >
                      {canFulfillOrders ? (
                        <div className="pt-0.5">
                          <Checkbox
                            disablePadding
                            checked={isChecked}
                            onCheckedChange={() =>
                              toggleOrderSelection(order.id)
                            }
                            aria-label={`Select order #${order.orderNumber}`}
                          />
                        </div>
                      ) : null}
                      <button
                        type="button"
                        aria-current={isSelected ? "true" : undefined}
                        onClick={() => selectOrder(order.id)}
                        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate font-mono text-body-small-medium text-text-primary tabular-nums">
                            #{order.orderNumber}
                          </span>
                          <Tag
                            className={cn(
                              "shrink-0 gap-1.5 text-body-micro-medium whitespace-nowrap",
                              STATUS_PILL_CLASSES[order.status]
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                STATUS_DOT_CLASSES[order.status]
                              )}
                            />
                            {statusMeta.label}
                          </Tag>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-body-small-medium text-text-primary">
                            {order.customerName}
                          </span>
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
                        <div className="flex items-center justify-between gap-2 text-body-mini-regular text-text-tertiary">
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
                      </button>
                    </div>
                  )
                })}
              </div>

              <ResourceIndexTableFrame
                ariaLabel="Orders table"
                className="hidden rounded-xl border border-border-gray bg-bg-primary md:block"
              >
                <table className="w-full min-w-192 lg:min-w-256 table-fixed border-collapse text-start">
                  <thead>
                    <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                      {canFulfillOrders ? (
                        <th className="w-10 py-2.5 ps-4 pe-1 text-start font-medium">
                          <Checkbox
                            disablePadding
                            checked={allVisibleSelected}
                            indeterminate={someVisibleSelected}
                            onCheckedChange={toggleSelectAllVisible}
                            aria-label="Select all visible orders"
                          />
                        </th>
                      ) : null}
                      <th
                        className={cn(
                          "w-32 py-2.5 pe-3 text-start font-medium",
                          canFulfillOrders ? "ps-2" : "ps-4"
                        )}
                      >
                        Order
                      </th>
                      <th className="w-auto px-3 py-2.5 text-start font-medium">
                        Customer
                      </th>
                      <th className="w-44 px-3 py-2.5 text-start font-medium">
                        Status
                      </th>
                      <th className="hidden w-56 px-3 py-2.5 text-start font-medium lg:table-cell">
                        Details
                      </th>
                      <th className="w-28 px-3 py-2.5 text-end font-medium">
                        Total
                      </th>
                      <th className="w-36 px-3 py-2.5 text-end font-medium">
                        Created
                      </th>
                      <th className="w-12 py-2.5 ps-2 pe-3 text-end font-medium">
                        <span className="sr-only">Actions</span>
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
                      const secondaryContact = getSecondaryContact(order)
                      const fulfillmentLabel =
                        order.fulfillmentMode === "pickup"
                          ? "Pickup"
                          : "Delivery"
                      const isSelected = selectedOrderId === order.id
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
                        <tr
                          key={order.id}
                          onClick={() => selectOrder(order.id)}
                          className={cn(
                            "group cursor-pointer transition-none hover:bg-brand-tint-subtle",
                            isSelected && "bg-brand-tint-hover"
                          )}
                        >
                          {canFulfillOrders ? (
                            <td
                              className="py-3 ps-4 pe-1 whitespace-nowrap"
                              onClick={(event) => event.stopPropagation()}
                            >
                              <Checkbox
                                disablePadding
                                checked={selectedIds.has(order.id)}
                                onCheckedChange={() =>
                                  toggleOrderSelection(order.id)
                                }
                                aria-label={`Select order #${order.orderNumber}`}
                              />
                            </td>
                          ) : null}
                          <td
                            className={cn(
                              "py-3 pe-3 whitespace-nowrap",
                              canFulfillOrders ? "ps-2" : "ps-4"
                            )}
                          >
                            <button
                              type="button"
                              aria-current={isSelected ? "true" : undefined}
                              onClick={(event) => {
                                event.stopPropagation()
                                selectOrder(order.id)
                              }}
                              className="block max-w-full cursor-pointer truncate rounded-sm text-start font-mono text-body-small-medium text-text-primary tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              #{order.orderNumber}
                            </button>
                            {(order.parcelLabelPrintCount ?? 0) > 0 ? (
                              <span className="block text-body-micro-regular text-text-tertiary tabular-nums">
                                Printed ×{order.parcelLabelPrintCount}
                              </span>
                            ) : order.status === "paid" ||
                              order.status === "preparing" ? (
                              <span className="block text-body-micro-regular text-amber-emphasis">
                                Unprinted
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-body-small-medium text-text-primary">
                                {order.customerName}
                              </span>
                              {secondaryContact ? (
                                <span className="truncate text-body-mini-regular text-text-tertiary">
                                  {secondaryContact}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <Tag
                              className={cn(
                                "gap-1.5 text-body-micro-medium",
                                STATUS_PILL_CLASSES[order.status]
                              )}
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  STATUS_DOT_CLASSES[order.status]
                                )}
                              />
                              {statusMeta.label}
                            </Tag>
                          </td>
                          <td className="hidden px-3 py-3 lg:table-cell">
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-body-small-regular text-text-secondary">
                                {itemCount}{" "}
                                {itemCount === 1 ? "item" : "items"}
                                {order.items[0]?.name
                                  ? ` · ${order.items[0].name}`
                                  : ""}
                              </span>
                              <span className="truncate text-body-mini-regular text-text-tertiary">
                                {PAYMENT_METHOD_LABELS[order.paymentMethod]} ·{" "}
                                {fulfillmentLabel}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-end whitespace-nowrap">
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
                          <td className="px-3 py-3 text-end whitespace-nowrap">
                            <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                              {order.createdAt}
                            </span>
                          </td>
                          <td
                            className="py-3 ps-2 pe-3 text-end whitespace-nowrap"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <div className="inline-flex">
                              <Dropdown.Root>
                                <Dropdown.Trigger asChild>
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
                                </Dropdown.Trigger>
                                <Dropdown.Content
                                  align="end"
                                  sideOffset={6}
                                  size={208}
                                >
                                  <Dropdown.Group>
                                    <Dropdown.Item
                                      onSelect={() => selectOrder(order.id)}
                                    >
                                      View details
                                    </Dropdown.Item>
                                    {canVerifyPayment &&
                                    order.status === "awaiting_verification" ? (
                                      <>
                                        <Dropdown.Item
                                          onSelect={() =>
                                            void approveOrderPayment(order.id)
                                          }
                                        >
                                          Approve payment
                                        </Dropdown.Item>
                                        <Dropdown.Item
                                          destructive
                                          onSelect={() =>
                                            openRejectDialog(order.id)
                                          }
                                        >
                                          Reject payment slip
                                        </Dropdown.Item>
                                      </>
                                    ) : null}
                                    {canFulfillOrders && nextFulfillment ? (
                                      <Dropdown.Item
                                        onSelect={() =>
                                          void advanceOrderStatus(
                                            order.id,
                                            nextFulfillment.status
                                          )
                                        }
                                      >
                                        {nextFulfillment.label}
                                      </Dropdown.Item>
                                    ) : null}
                                  </Dropdown.Group>
                                  <Dropdown.Separator />
                                  <Dropdown.Group>
                                    <Dropdown.Item
                                      onSelect={() =>
                                        setQuickPrintTarget({
                                          order,
                                          template: "receipt_80mm",
                                        })
                                      }
                                    >
                                      Print receipt
                                    </Dropdown.Item>
                                    <Dropdown.Item
                                      onSelect={() =>
                                        setQuickPrintTarget({
                                          order,
                                          template: "parcel_100x150",
                                        })
                                      }
                                    >
                                      Print parcel sticker
                                    </Dropdown.Item>
                                    <Dropdown.Item
                                      onSelect={() =>
                                        setQuickPrintTarget({
                                          order,
                                          template: "invoice_80mm",
                                        })
                                      }
                                    >
                                      Print invoice
                                    </Dropdown.Item>
                                  </Dropdown.Group>
                                  <Dropdown.Separator />
                                  <Dropdown.Group>
                                    <Dropdown.Item
                                      onSelect={() =>
                                        handleCopyOrderNumber(order.orderNumber)
                                      }
                                    >
                                      Copy order number
                                    </Dropdown.Item>
                                    {order.trackingToken ? (
                                      <Dropdown.Item
                                        onSelect={() =>
                                          handleCopyTrackingLink(
                                            order.trackingToken!
                                          )
                                        }
                                      >
                                        Copy tracking link
                                      </Dropdown.Item>
                                    ) : null}
                                  </Dropdown.Group>
                                </Dropdown.Content>
                              </Dropdown.Root>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </ResourceIndexTableFrame>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-body-mini-regular text-text-tertiary tabular-nums">
                <span>
                  {hasActiveFilters
                    ? `Showing ${filteredOrders.length} of ${scopedOrders.length} ${scopedOrders.length === 1 ? "order" : "orders"}`
                    : `${scopedOrders.length} ${scopedOrders.length === 1 ? "order" : "orders"}${ordersStatus.hasMore ? " loaded" : ""}`}
                </span>
                {ordersStatus.hasMore ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart="refresh"
                    loading={{ isLoading: ordersStatus.loadingMore }}
                    onClick={() => void ordersStatus.loadMore()}
                  >
                    Load more
                  </Button>
                ) : null}
              </div>
            </>
          )}
        </section>
      </ResourceIndexPage>

      <Dialog
        open={Boolean(rejectTargetId)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeRejectDialog()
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
                      "min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-body-small-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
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
              onClick={closeRejectDialog}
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
        onSelectOrder={(id) => selectOrder(id)}
        onClose={() => selectOrder(null)}
        onRequestReject={openRejectDialog}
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
