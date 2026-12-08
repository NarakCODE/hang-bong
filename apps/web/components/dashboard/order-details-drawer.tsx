"use client"

import * as React from "react"
import { DEFAULT_USD_TO_KHR_RATE, formatMinor } from "@hangbong/contracts"
import { buildGoogleMapsUrl } from "@hangbong/location"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  MapPinIcon,
  PhoneIcon,
  PrinterIcon,
  QrCodeIcon,
  RotateCcwIcon
} from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  OrderPrintDialog,
  PRINT_TEMPLATE_OPTIONS,
  type PrintableOrderData,
  type PrintTemplateId,
} from "@/components/pos/order-print-dialog"
import { useOrderTransactions } from "@/hooks"
import {
  computeOrderPaymentProgress,
  formatFinanceMethodLabel,
} from "@/lib/finance-helpers"
import {
  formatMoney,
  getUserAvatarUrl,
  hasStorePermission,
  type Currency,
  type OrderRecord,
  type OrderStatus,
  type StoreWorkspace,
} from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { toSafeMediaUrl } from "@/lib/media-url"
import { generateQrMatrix } from "@/lib/qr-svg"
import type {
  InternalNoteRecord,
  OrderEditOverride,
} from "@/lib/static-mvp-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, Copy01Icon, LinkSquare02Icon, MinusSignIcon, EditIcon, Add01Icon, Delete02Icon, Wallet01Icon, ZoomInAreaIcon, ZoomOutAreaIcon } from "@hugeicons/core-free-icons";

export const ORDER_STATUS_BADGE: Record<
  OrderStatus,
  { label: string; type: BadgeType }
> = {
  awaiting_verification: { label: "Awaiting verification", type: "amber" },
  pending_payment: { label: "Pending payment", type: "gray" },
  partially_paid: { label: "Partially paid", type: "amber" },
  paid: { label: "Paid", type: "green" },
  preparing: { label: "Preparing", type: "blue" },
  shipped: { label: "Out for delivery", type: "cyan" },
  completed: { label: "Completed", type: "green" },
  partially_refunded: { label: "Partially refunded", type: "amber" },
  refunded: { label: "Refunded", type: "gray" },
  rejected: { label: "Rejected", type: "red" },
  expired: { label: "Cancelled", type: "gray" },
}

const FULFILLMENT_STAGES: { id: OrderStatus; label: string }[] = [
  { id: "paid", label: "Paid" },
  { id: "preparing", label: "Preparing" },
  { id: "shipped", label: "Shipped" },
  { id: "completed", label: "Completed" },
]

function stageIndex(status: OrderStatus): number {
  if (status === "paid") return 0
  if (status === "preparing") return 1
  if (status === "shipped") return 2
  if (status === "completed") return 3
  return -1
}

function nextFulfillmentStep(
  status: OrderStatus
): { next: OrderStatus; label: string } | null {
  if (status === "paid") return { next: "preparing", label: "Mark as preparing" }
  if (status === "preparing")
    return { next: "shipped", label: "Mark as out for delivery" }
  if (status === "shipped")
    return { next: "completed", label: "Mark as completed" }
  return null
}

function paymentMethodLabel(method: OrderRecord["paymentMethod"]): string {
  if (method === "wallet") return "Customer wallet"
  if (method === "aba_payway") return "ABA PayWay"
  if (method === "cod") return "Cash on delivery"
  if (method === "khqr_dynamic") return "Automated Bakong KHQR"
  return "KHQR transfer slip"
}

const NON_EDITABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "shipped",
  "completed",
  "rejected",
  "expired",
  "refunded",
])

function formatEditableCurrencyInput(minor: number, currency: Currency): string {
  return currency === "KHR" ? String(minor) : (minor / 100).toFixed(2)
}

function parseEditableCurrencyInput(raw: string, currency: Currency): number {
  const cleaned = raw.replace(/,/g, "").trim()
  const val = Number.parseFloat(cleaned)
  if (!Number.isFinite(val) || val < 0) return 0
  return currency === "KHR" ? Math.round(val) : Math.round(val * 100)
}

function formatShortTimestamp(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso
  return new Date(parsed).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function buildPrintableOrderData(
  order: OrderRecord,
  activeStore: StoreWorkspace,
  currency: Currency,
  orderEdit: OrderEditOverride | undefined,
  assigneeName: string | undefined
): PrintableOrderData {
  const items = orderEdit
    ? orderEdit.items.map((item) => ({
        id: item.id,
        name: item.name,
        variantTitle: item.variantTitle,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        modifierSummary: item.modifierSummary,
      }))
    : order.items.map((item) => ({
        id: item.id,
        name: item.name,
        variantTitle: item.variantTitle,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
      }))

  return {
    orderNumber: order.orderNumber,
    createdAt: order.createdAt,
    storeName: activeStore.name || "HangBong Store",
    storeLocation: activeStore.location,
    storePhoneOrHandle: activeStore.supportHandle,
    currency,
    exchangeRateKhr: order.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE,
    source: "telegram",
    statusLabel: ORDER_STATUS_BADGE[order.status].label,
    paymentMethodLabel: paymentMethodLabel(order.paymentMethod),
    customerName: order.customerName,
    customerPhone: order.phone,
    customerAddress: order.address,
    customerHandle: order.telegramHandle,
    orderNote: order.note,
    cashierName: assigneeName || undefined,
    subtotalMinor: orderEdit?.subtotalMinor ?? order.subtotalMinor,
    discountMinor: orderEdit?.discountMinor ?? 0,
    deliveryFeeMinor: orderEdit?.deliveryFeeMinor ?? order.deliveryFeeMinor,
    courierPayableFeeMinor: order.courierPayableFeeMinor ?? 0,
    fulfillmentMode: order.fulfillmentMode,
    deliveryProviderName: order.deliveryProviderName ?? null,
    deliveryRateName: order.deliveryRateName ?? null,
    trackingNumber: order.trackingNumber ?? null,
    totalMinor: orderEdit?.totalMinor ?? order.totalMinor,
    paidMinor: order.paidMinor,
    items,
  }
}

function PayWayQrGraphic({ payload, label }: { payload: string; label: string }) {
  const matrix = React.useMemo(() => generateQrMatrix(payload), [payload])
  const quiet = 2
  const viewSize = matrix.size + quiet * 2

  return (
    <div className="inline-flex flex-col items-center gap-2 rounded-xl border border-border-gray bg-text-white p-3.5 text-text-black">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        className="size-40 shrink-0"
        shapeRendering="crispEdges"
      >
        <rect
          x={0}
          y={0}
          width={viewSize}
          height={viewSize}
          className="fill-text-white"
        />
        {matrix.modules.map((dark, index) => {
          if (!dark) return null
          const x = index % matrix.size
          const y = Math.floor(index / matrix.size)
          return (
            <rect
              key={index}
              x={x + quiet}
              y={y + quiet}
              width={1}
              height={1}
              className="fill-text-black"
            />
          )
        })}
      </svg>
      <span className="font-mono text-body-micro-medium text-text-black">
        ABA PayWay KHQR
      </span>
    </div>
  )
}

const ORDER_DETAILS_DRAWER_ID = "dashboard-order-details"

export function OrderDetailsDrawer({
  orderId,
  orderIds,
  onSelectOrder,
  onClose,
  onRequestReject,
}: {
  orderId: string | null
  orderIds: string[]
  onSelectOrder: (id: string) => void
  onClose: () => void
  onRequestReject: (id: string) => void
}) {
  const { activeStore, orders, currency } = useHangBong()
  const [orderEdits, setOrderEdits] = React.useState<
    Record<string, OrderEditOverride>
  >({})
  const [assignments, setAssignments] = React.useState<Record<string, string>>(
    {}
  )
  const [printOpen, setPrintOpen] = React.useState(false)
  const [printTemplate, setPrintTemplate] =
    React.useState<PrintTemplateId>("receipt_80mm")

  const order = orderId ? (orders.find((o) => o.id === orderId) ?? null) : null
  const currentIndex = orderId ? orderIds.indexOf(orderId) : -1
  const hasPrev = currentIndex > 0
  const hasNext = currentIndex >= 0 && currentIndex < orderIds.length - 1

  const printableOrder = React.useMemo(() => {
    if (!order) return null
    return buildPrintableOrderData(
      order,
      activeStore,
      currency,
      orderEdits[order.id],
      assignments[`order:${order.id}`]
    )
  }, [activeStore, assignments, currency, order, orderEdits])

  const onCloseRef = React.useRef(onClose)
  const onSelectOrderRef = React.useRef(onSelectOrder)
  const onRequestRejectRef = React.useRef(onRequestReject)
  const wasOpenRef = React.useRef(false)
  const programmaticCloseRef = React.useRef(false)

  React.useEffect(() => {
    onCloseRef.current = onClose
    onSelectOrderRef.current = onSelectOrder
    onRequestRejectRef.current = onRequestReject
  }, [onClose, onSelectOrder, onRequestReject])

  React.useEffect(() => {
    if (!order) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(ORDER_DETAILS_DRAWER_ID)
        programmaticCloseRef.current = false
      }
      return
    }

    const drawerHeader = {
      title: (
        <span className="font-mono tabular-nums">
          Order #{order.orderNumber}
        </span>
      ),
      headerEnd: (
        <div className="flex items-center gap-2">
          <OrderDrawerStatusBadge orderId={order.id} />
          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              size="micro"
              iconStart={<PrinterIcon aria-hidden="true" />}
              aria-label="Print order"
            >
              Print
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={220}>
              {PRINT_TEMPLATE_OPTIONS.map((tpl) => (
                <Dropdown.Item
                  key={tpl.id}
                  onSelect={() => {
                    setPrintTemplate(tpl.id)
                    setPrintOpen(true)
                  }}
                >
                  {tpl.label}
                </Dropdown.Item>
              ))}
            </Dropdown.Content>
          </Dropdown.Root>
        </div>
      ),
      showNavigation: orderIds.length > 1 && currentIndex >= 0,
      currentIndex: currentIndex >= 0 ? currentIndex : undefined,
      totalItems: orderIds.length > 1 ? orderIds.length : undefined,
      onPrevious: hasPrev
        ? () => {
            const prevId = orderIds[currentIndex - 1]
            if (prevId) onSelectOrderRef.current(prevId)
          }
        : undefined,
      onNext: hasNext
        ? () => {
            const nextId = orderIds[currentIndex + 1]
            if (nextId) onSelectOrderRef.current(nextId)
          }
        : undefined,
      showCloseButton: true,
    }

    const drawerContent = (
      <OrderDrawerBody
        key={order.id}
        orderId={order.id}
        orderEdits={orderEdits}
        assignments={assignments}
        onSaveOrderEdit={(next) =>
          setOrderEdits((prev) => ({ ...prev, [next.orderId]: next }))
        }
        onAssignEntity={(entityKey, assigneeName) =>
          setAssignments((prev) => ({ ...prev, [entityKey]: assigneeName }))
        }
      />
    )
    const drawerFooter = {
      customRenderer: () => (
        <div className="border-t border-fill-quaternary p-4">
          <OrderDrawerFooter
            key={order.id}
            orderId={order.id}
            onRequestReject={(id) => onRequestRejectRef.current(id)}
          />
        </div>
      ),
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true
      useDrawerStore.getState().openDrawer({
        id: ORDER_DETAILS_DRAWER_ID,
        placement: "right",
        width: 800,
        header: drawerHeader,
        content: drawerContent,
        footer: drawerFooter,
        onClose: () => {
          wasOpenRef.current = false
          if (!programmaticCloseRef.current) {
            onCloseRef.current()
          }
        },
      })
    } else {
      useDrawerStore.getState().updateDrawer(ORDER_DETAILS_DRAWER_ID, {
        width: 800,
        header: drawerHeader,
        content: drawerContent,
        footer: drawerFooter,
      })
    }
  }, [assignments, currentIndex, hasNext, hasPrev, order, orderEdits, orderIds])

  React.useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(ORDER_DETAILS_DRAWER_ID)
        programmaticCloseRef.current = false
      }
    }
  }, [])

  return (
    <OrderPrintDialog
      open={printOpen}
      onOpenChange={setPrintOpen}
      order={printableOrder}
      defaultTemplate={printTemplate}
      overlayZIndex="drawer"
    />
  )
}

export function OrderDrawerStatusBadge({ orderId }: { orderId: string }) {
  const { orders } = useHangBong()
  const order = orders.find((o) => o.id === orderId)
  if (!order) return null
  const meta = ORDER_STATUS_BADGE[order.status]
  return <Badge title={meta.label} type={meta.type} size="small" />
}

export function OrderDrawerBody({
  orderId,
  orderEdits: externalOrderEdits,
  assignments: externalAssignments,
  onSaveOrderEdit,
  onAssignEntity,
}: {
  orderId: string
  orderEdits?: Record<string, OrderEditOverride>
  assignments?: Record<string, string>
  onSaveOrderEdit?: (override: OrderEditOverride) => void
  onAssignEntity?: (entityKey: string, assigneeName: string) => void
}) {
  const { activeStore, ownerProfile, staff, orders, products, currency } =
    useHangBong()
  const [localOrderEdits, setLocalOrderEdits] = React.useState<
    Record<string, OrderEditOverride>
  >({})
  const [localAssignments, setLocalAssignments] = React.useState<
    Record<string, string>
  >({})
  const [internalNotes, setInternalNotes] = React.useState<
    InternalNoteRecord[]
  >([])
  const orderEdits = externalOrderEdits ?? localOrderEdits
  const assignments = externalAssignments ?? localAssignments

  const getVariantCostMinor = React.useCallback(
    (_productId: string, _variantId: string, fallbackPriceMinor: number) =>
      Math.round(fallbackPriceMinor * 0.48),
    []
  )

  const saveOrderEdit = React.useCallback(
    (input: {
      orderId: string
      items: OrderEditOverride["items"]
      discountMinor: number
      deliveryFeeMinor: number
      previousTotalMinor: number
      reason: string
    }) => {
      const subtotalMinor = input.items.reduce(
        (sum, item) => sum + item.unitPriceMinor * item.quantity,
        0
      )
      const totalMinor = Math.max(
        0,
        subtotalMinor - input.discountMinor + input.deliveryFeeMinor
      )
      const existing = orderEdits[input.orderId]
      const revisionNo = (existing?.revisions.length ?? 0) + 1
      const actorName = ownerProfile.name || "Store Owner"
      const revision = {
        id: `rev_${Date.now().toString(36)}`,
        orderId: input.orderId,
        revisionNo,
        actorName,
        reason: input.reason || "Order updated before fulfillment",
        previousTotalMinor: input.previousTotalMinor,
        nextTotalMinor: totalMinor,
        totalDeltaMinor: totalMinor - input.previousTotalMinor,
        summary: `${input.items.length} line items · discount $${(input.discountMinor / 100).toFixed(2)}`,
        createdAt: new Date().toISOString(),
      }
      const nextOverride: OrderEditOverride = {
        orderId: input.orderId,
        items: input.items,
        discountMinor: input.discountMinor,
        deliveryFeeMinor: input.deliveryFeeMinor,
        subtotalMinor,
        totalMinor,
        revisions: [revision, ...(existing?.revisions ?? [])],
      }
      if (onSaveOrderEdit) {
        onSaveOrderEdit(nextOverride)
      } else {
        setLocalOrderEdits((prev) => ({
          ...prev,
          [input.orderId]: nextOverride,
        }))
      }
    },
    [onSaveOrderEdit, orderEdits, ownerProfile.name]
  )

  const assignEntity = React.useCallback(
    (entityKey: string, assigneeName: string) => {
      if (onAssignEntity) {
        onAssignEntity(entityKey, assigneeName)
      } else {
        setLocalAssignments((prev) => ({ ...prev, [entityKey]: assigneeName }))
      }
    },
    [onAssignEntity]
  )

  const addInternalNote = React.useCallback(
    (entityType: "order" | "conversation", entityId: string, body: string) => {
      const clean = body.trim()
      if (!clean) return
      setInternalNotes((prev) => [
        {
          id: `note_${Date.now().toString(36)}`,
          entityType,
          entityId,
          authorName: ownerProfile.name || "Store Owner",
          body: clean,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ])
    },
    [ownerProfile.name]
  )
  const impersonation = useImpersonationSession()
  const [copiedRef, setCopiedRef] = React.useState(false)
  const [slipExpanded, setSlipExpanded] = React.useState(false)
  const copyTimerRef = React.useRef<number | null>(null)

  const [editingOrder, setEditingOrder] = React.useState(false)
  const [editItems, setEditItems] = React.useState<OrderEditOverride["items"]>(
    []
  )
  const [editDiscountInput, setEditDiscountInput] = React.useState("0")
  const [editDeliveryInput, setEditDeliveryInput] = React.useState("0")
  const [editReason, setEditReason] = React.useState("")

  const [collectDialogOpen, setCollectDialogOpen] = React.useState(false)
  const [collectMode, setCollectMode] = React.useState<
    "deposit_pct" | "deposit_custom" | "remaining_balance"
  >("deposit_pct")
  const [depositPercent, setDepositPercent] = React.useState("50")
  const [customCollectInput, setCustomCollectInput] = React.useState("")

  const [noteInput, setNoteInput] = React.useState("")

  const txQuery = useOrderTransactions(activeStore.id, orderId, {
    enabled: Boolean(activeStore.id && orderId),
    impersonationSessionId: impersonation?.id,
  })

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const order = orders.find((o) => o.id === orderId)
  const productImageById = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const product of products) {
      const safe = toSafeMediaUrl(product.imageUrl)
      if (safe) map.set(product.id, safe)
    }
    return map
  }, [products])

  const rawSlipUrl = order?.slipImageUrl ?? null
  const safeSlipImageUrl = React.useMemo(() => {
    if (!rawSlipUrl) return null
    if (rawSlipUrl.startsWith("/api/stores/")) {
      return impersonation?.id
        ? `${rawSlipUrl}?impersonationSessionId=${encodeURIComponent(impersonation.id)}`
        : rawSlipUrl
    }
    return toSafeMediaUrl(rawSlipUrl)
  }, [impersonation?.id, rawSlipUrl])
  const safeCustomerAvatarUrl = toSafeMediaUrl(order?.customerAvatarUrl)
  const [failedAvatarUrl, setFailedAvatarUrl] = React.useState<string | null>(
    null
  )

  const catalogVariantOptions = React.useMemo(
    () =>
      products.flatMap((product) =>
        product.variants.map((variant) => ({ product, variant }))
      ),
    [products]
  )

  const staffOptions = React.useMemo(() => {
    const names = new Set<string>()
    if (ownerProfile.name) names.add(ownerProfile.name)
    for (const member of staff) {
      if (member.name) names.add(member.name)
    }
    if (names.size < 2) {
      names.add("Sopheak Chann")
      names.add("Dara Sok")
    }
    return [...names]
  }, [ownerProfile.name, staff])

  if (!order) return null

  const orderEdit = orderEdits[order.id]
  const effectiveItems: OrderEditOverride["items"] = orderEdit
    ? orderEdit.items
    : order.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        variantId: item.variantId,
        name: item.name,
        variantTitle: item.variantTitle,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        unitCostMinor:
          item.productId && item.variantId
            ? getVariantCostMinor(
                item.productId,
                item.variantId,
                item.unitPriceMinor
              )
            : Math.round(item.unitPriceMinor * 0.48),
      }))
  const effectiveSubtotalMinor = orderEdit?.subtotalMinor ?? order.subtotalMinor
  const effectiveDiscountMinor = orderEdit?.discountMinor ?? 0
  const effectiveDeliveryFeeMinor =
    orderEdit?.deliveryFeeMinor ?? order.deliveryFeeMinor
  const effectiveTotalMinor = orderEdit?.totalMinor ?? order.totalMinor

  const inferredPaidMinor =
    order.paidMinor ??
    (["paid", "preparing", "shipped", "completed"].includes(order.status)
      ? effectiveTotalMinor
      : 0)
  const remainingBalanceMinor = Math.max(
    0,
    effectiveTotalMinor - inferredPaidMinor
  )

  const canEditOrder = !NON_EDITABLE_STATUSES.has(order.status)
  const canCollectPayWay =
    !["rejected", "expired", "refunded"].includes(order.status) &&
    (order.status === "partially_paid" ||
      order.status === "pending_payment" ||
      order.status === "awaiting_verification" ||
      remainingBalanceMinor > 0)

  const totalUnits = effectiveItems.reduce((sum, item) => sum + item.quantity, 0)
  const activeStage = stageIndex(order.status)
  const hasCustomerContact = Boolean(
    order.telegramHandle || order.phone || order.address || order.note
  )

  const storeCurrency = activeStore.currency

  const startEditingOrder = () => {
    setEditItems(effectiveItems.map((item) => ({ ...item })))
    setEditDiscountInput(
      formatEditableCurrencyInput(effectiveDiscountMinor, storeCurrency)
    )
    setEditDeliveryInput(
      formatEditableCurrencyInput(effectiveDeliveryFeeMinor, storeCurrency)
    )
    setEditReason("")
    setEditingOrder(true)
  }

  const draftSubtotalMinor = editItems.reduce(
    (sum, item) => sum + item.unitPriceMinor * item.quantity,
    0
  )
  const draftDiscountMinor = parseEditableCurrencyInput(
    editDiscountInput,
    storeCurrency
  )
  const draftDeliveryMinor = parseEditableCurrencyInput(
    editDeliveryInput,
    storeCurrency
  )
  const draftTotalMinor = Math.max(
    0,
    draftSubtotalMinor - draftDiscountMinor + draftDeliveryMinor
  )
  const draftTotalDeltaMinor = draftTotalMinor - effectiveTotalMinor
  const draftBalanceAfterEditMinor = Math.max(
    0,
    draftTotalMinor - inferredPaidMinor
  )

  const handleSaveOrderEdit = () => {
    if (editItems.length === 0) {
      toast.warning({ heading: "Order must keep at least one item" })
      return
    }
    saveOrderEdit({
      orderId: order.id,
      items: editItems,
      discountMinor: draftDiscountMinor,
      deliveryFeeMinor: draftDeliveryMinor,
      previousTotalMinor: effectiveTotalMinor,
      reason: editReason.trim() || "Order adjusted before fulfillment",
    })
    setEditingOrder(false)
    toast.success({
      heading: `Saved revision for #${order.orderNumber}`,
    })
  }

  const openCollectDialog = () => {
    const baseRemaining =
      remainingBalanceMinor > 0 ? remainingBalanceMinor : effectiveTotalMinor
    setCollectMode(
      order.status === "partially_paid" ? "remaining_balance" : "deposit_pct"
    )
    setDepositPercent("50")
    setCustomCollectInput(
      formatEditableCurrencyInput(baseRemaining, storeCurrency)
    )
    setCollectDialogOpen(true)
  }

  const collectBaseMinor =
    remainingBalanceMinor > 0 ? remainingBalanceMinor : effectiveTotalMinor
  const parsedPct = Math.min(
    100,
    Math.max(1, Number.parseFloat(depositPercent) || 50)
  )
  const collectAmountMinor =
    collectMode === "remaining_balance"
      ? collectBaseMinor
      : collectMode === "deposit_pct"
        ? Math.max(1, Math.round((collectBaseMinor * parsedPct) / 100))
        : Math.min(
            collectBaseMinor,
            Math.max(
              0,
              parseEditableCurrencyInput(customCollectInput, storeCurrency)
            )
          )

  const collectRate = order.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE
  const collectKhrEquivalent =
    storeCurrency === "KHR"
      ? collectAmountMinor
      : Math.round((collectAmountMinor / 100) * collectRate)
  const payWayLink = `https://payway.hangbong.app/pay/${encodeURIComponent(order.orderNumber)}?type=${collectMode === "remaining_balance" ? "balance" : "deposit"}&amount=${collectAmountMinor}`
  const collectQrPayload = `00020101021229340016abaakhpp@abaa0110${(activeStore.slug || "hangbong").slice(0, 18)}520459995303${storeCurrency === "KHR" ? "116" : "840"}54${String(collectAmountMinor).length.toString().padStart(2, "0")}${collectAmountMinor}5802KH62${order.orderNumber}6304CD18`

  const assignedStaff = assignments[`order:${order.id}`] ?? ""
  const orderNotes = internalNotes.filter(
    (note) => note.entityType === "order" && note.entityId === order.id
  )

  const handleCopyOrderNumber = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(order.orderNumber)
    }
    setCopiedRef(true)
    toast.success({ heading: `Copied ${order.orderNumber}` })
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null
      setCopiedRef(false)
    }, 1600)
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Compact KPI summary surface (flat borderless tint per DESIGN.md) */}
      <section className="flex flex-col gap-3 rounded-xl bg-bg-secondary p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="text-body-mini-regular text-text-secondary">
                {totalUnits} {totalUnits === 1 ? "item" : "items"} ·{" "}
                {paymentMethodLabel(order.paymentMethod)}
              </span>
              {orderEdit ? (
                <Badge
                  title={`Edited v${orderEdit.revisions.length}`}
                  type="blue"
                  size="micro"
                />
              ) : null}
            </div>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {formatMoney(effectiveTotalMinor, currency)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopyOrderNumber}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-bg-primary px-2.5 font-mono text-body-mini-medium text-text-secondary transition-[background-color,color] duration-150 ease-out hover:bg-control-hover hover:text-text-primary active:bg-control-selected motion-reduce:transition-none"
          >
            <span
              key={copiedRef ? "copied" : "copy"}
              className="inline-flex items-center starting:scale-95 starting:opacity-0 starting:blur-[2px] transition-[opacity,transform,filter] duration-150 ease-out motion-reduce:transition-none"
            >
              {copiedRef ? (
                <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 text-green-emphasis" />
              ) : (
                <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
              )}
            </span>
            <span>{order.orderNumber}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-mini-regular text-text-tertiary">
          <span>Placed {order.createdAt}</span>
          {order.paidAt ? <span>Paid {order.paidAt}</span> : null}
          {order.exchangeRateKhr ? (
            <span className="tabular-nums">
              FX {order.exchangeRateKhr.toLocaleString("en-US")}៛
            </span>
          ) : null}
        </div>

        {(order.paidMinor !== undefined && order.paidMinor > 0) ||
        (order.refundedMinor !== undefined && order.refundedMinor > 0) ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-mini-medium tabular-nums">
            {order.paidMinor !== undefined ? (
              <span className="text-green-emphasis">
                Paid {formatMoney(order.paidMinor, currency)}
              </span>
            ) : null}
            {order.refundedMinor !== undefined && order.refundedMinor > 0 ? (
              <span className="text-red-emphasis">
                Refunded {formatMoney(order.refundedMinor, currency)}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Fulfillment progress track (shown for active paid lifecycle) */}
        {activeStage >= 0 ? (
          <div className="mt-1 grid grid-cols-4 gap-1.5" aria-label="Fulfillment progress">
            {FULFILLMENT_STAGES.map((stage, idx) => {
              const reached = idx <= activeStage
              const isCurrent = idx === activeStage
              return (
                <div key={stage.id} className="flex flex-col gap-1.5">
                  <div
                    className={cn(
                      "h-1 w-full rounded-full transition-colors duration-200 ease-out motion-reduce:transition-none",
                      reached
                        ? order.status === "completed"
                          ? "bg-green-base"
                          : "bg-blue-base"
                        : "bg-border-gray"
                    )}
                  />
                  <span
                    className={cn(
                      "text-body-micro-medium",
                      isCurrent
                        ? "text-text-primary"
                        : reached
                          ? "text-text-secondary"
                          : "text-text-tertiary"
                    )}
                  >
                    {stage.label}
                  </span>
                </div>
              )
            })}
          </div>
        ) : null}
      </section>

      {/* Order line items & pre-fulfillment editing */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-body-mini-medium text-text-secondary">Items</h2>
          {canEditOrder && !editingOrder ? (
            <Button
              type="button"
              mode="secondary"
              size="micro"
              iconStart={<HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" />}
              onClick={startEditingOrder}
            >
              Edit order
            </Button>
          ) : null}
        </div>

        {editingOrder ? (
          <div className="flex flex-col gap-3 rounded-xl bg-bg-secondary p-4">
            <div className="divide-y divide-border-gray">
              {editItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-small-medium text-text-primary">
                      {item.name}
                    </p>
                    <p className="text-body-micro-regular text-text-tertiary tabular-nums">
                      {item.variantTitle} ·{" "}
                      {formatMoney(item.unitPriceMinor, currency)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      mode="secondary"
                      size="micro"
                      aria-label={`Decrease quantity for ${item.name}`}
                      onClick={() =>
                        setEditItems((prev) =>
                          prev
                            .map((entry) =>
                              entry.id === item.id
                                ? { ...entry, quantity: entry.quantity - 1 }
                                : entry
                            )
                            .filter((entry) => entry.quantity > 0)
                        )
                      }
                    >
                      <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden="true" className="size-3" />
                    </Button>
                    <span className="min-w-6 text-center text-body-small-medium text-text-primary tabular-nums">
                      {item.quantity}
                    </span>
                    <Button
                      type="button"
                      mode="secondary"
                      size="micro"
                      aria-label={`Increase quantity for ${item.name}`}
                      onClick={() =>
                        setEditItems((prev) =>
                          prev.map((entry) =>
                            entry.id === item.id
                              ? { ...entry, quantity: entry.quantity + 1 }
                              : entry
                          )
                        )
                      }
                    >
                      <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                    </Button>
                    <Button
                      type="button"
                      mode="ghost"
                      size="micro"
                      aria-label={`Remove ${item.name}`}
                      onClick={() =>
                        setEditItems((prev) =>
                          prev.filter((entry) => entry.id !== item.id)
                        )
                      }
                    >
                      <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {catalogVariantOptions.length > 0 ? (
              <Dropdown.Root>
                <Dropdown.Trigger
                  buttonWithChevron
                  size="micro"
                  iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                  className="w-fit"
                >
                  Add catalog item
                </Dropdown.Trigger>
                <Dropdown.Content align="start" size={260}>
                  {catalogVariantOptions.map(({ product, variant }) => (
                    <Dropdown.Item
                      key={variant.id}
                      onSelect={() => {
                        setEditItems((prev) => {
                          const existing = prev.find(
                            (entry) => entry.variantId === variant.id
                          )
                          if (existing) {
                            return prev.map((entry) =>
                              entry.variantId === variant.id
                                ? { ...entry, quantity: entry.quantity + 1 }
                                : entry
                            )
                          }
                          return [
                            ...prev,
                            {
                              id: `edit_${Date.now()}_${variant.id}`,
                              productId: product.id,
                              variantId: variant.id,
                              name: product.name,
                              variantTitle: variant.title,
                              quantity: 1,
                              unitPriceMinor: variant.priceMinor,
                              unitCostMinor: getVariantCostMinor(
                                product.id,
                                variant.id,
                                variant.priceMinor
                              ),
                            },
                          ]
                        })
                      }}
                    >
                      {product.name} ({variant.title}) ·{" "}
                      {formatMoney(variant.priceMinor, currency)}
                    </Dropdown.Item>
                  ))}
                </Dropdown.Content>
              </Dropdown.Root>
            ) : null}

            <div className="grid items-start gap-2.5 sm:grid-cols-2">
              <Input
                size="small"
                label={`Discount (${storeCurrency})`}
                type="number"
                min="0"
                step={storeCurrency === "KHR" ? "100" : "0.01"}
                value={editDiscountInput}
                onChange={(event) => setEditDiscountInput(event.target.value)}
                inputClassName="font-mono tabular-nums"
              />
              <Input
                size="small"
                label={`Delivery fee (${storeCurrency})`}
                type="number"
                min="0"
                step={storeCurrency === "KHR" ? "100" : "0.01"}
                value={editDeliveryInput}
                onChange={(event) => setEditDeliveryInput(event.target.value)}
                inputClassName="font-mono tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1 border-t border-border-gray pt-2.5 text-body-mini-regular">
              <div className="flex items-baseline justify-between text-text-secondary">
                <span>Previous total</span>
                <span className="tabular-nums">
                  {formatMoney(effectiveTotalMinor, currency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between font-medium text-text-primary">
                <span>Updated total</span>
                <span className="tabular-nums">
                  {formatMoney(draftTotalMinor, currency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-text-secondary">Total delta</span>
                <span
                  className={cn(
                    "font-medium tabular-nums",
                    draftTotalDeltaMinor > 0
                      ? "text-amber-emphasis"
                      : draftTotalDeltaMinor < 0
                        ? "text-green-emphasis"
                        : "text-text-tertiary"
                  )}
                >
                  {draftTotalDeltaMinor >= 0 ? "+" : "-"}
                  {formatMoney(Math.abs(draftTotalDeltaMinor), currency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between text-text-secondary">
                <span>Balance due after edit</span>
                <span className="font-medium text-text-primary tabular-nums">
                  {formatMoney(draftBalanceAfterEditMinor, currency)}
                </span>
              </div>
            </div>

            <Input
              size="small"
              label="Revision reason"
              placeholder="Customer swapped item before packing"
              value={editReason}
              onChange={(event) => setEditReason(event.target.value)}
            />

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                mode="ghost"
                size="small"
                onClick={() => setEditingOrder(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                mode="secondary"
                size="small"
                disabled={editItems.length === 0}
                onClick={handleSaveOrderEdit}
              >
                Save revision
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="divide-y divide-border-gray">
              {effectiveItems.map((item) => {
                const thumb = item.productId
                  ? productImageById.get(item.productId)
                  : undefined
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    {thumb ? (
                      <LightboxImage
                        src={thumb}
                        alt={item.name}
                        width={40}
                        height={40}
                        overDrawer
                        buttonClassName="size-10 shrink-0 rounded-lg bg-bg-secondary ring-1 ring-inset ring-border"
                        className="size-full object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body-small-medium text-text-primary">
                        {item.name}
                      </p>
                      <p className="text-body-mini-regular text-text-tertiary tabular-nums">
                        {item.variantTitle} · {item.quantity} ×{" "}
                        {formatMoney(item.unitPriceMinor, currency)}
                      </p>
                    </div>
                    <span className="shrink-0 text-right text-body-small-medium text-text-primary tabular-nums">
                      {formatMoney(item.unitPriceMinor * item.quantity, currency)}
                    </span>
                  </div>
                )
              })}
            </div>

            <div className="flex flex-col gap-1.5 border-t border-border-gray pt-3">
              <div className="flex items-baseline justify-between text-body-mini-regular text-text-secondary">
                <span>Subtotal</span>
                <span className="tabular-nums">
                  {formatMoney(effectiveSubtotalMinor, currency)}
                </span>
              </div>
              {effectiveDiscountMinor > 0 ? (
                <div className="flex items-baseline justify-between text-body-mini-regular text-green-emphasis">
                  <span>Discount</span>
                  <span className="tabular-nums">
                    -{formatMoney(effectiveDiscountMinor, currency)}
                  </span>
                </div>
              ) : null}
              {order.fulfillmentMode ||
              order.deliveryProviderName ||
              order.deliveryZoneName ? (
                <div className="flex items-baseline justify-between gap-2 text-body-mini-regular text-text-secondary">
                  <span>Shipping method</span>
                  <span className="truncate text-right">
                    {order.fulfillmentMode === "pickup"
                      ? "Store pickup"
                      : order.deliveryProviderName
                        ? `${order.deliveryProviderName}${order.deliveryRateName ? ` — ${order.deliveryRateName}` : ""}`
                        : order.deliveryZoneName
                          ? `Zone: ${order.deliveryZoneName}`
                          : "Standard delivery"}
                  </span>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between text-body-mini-regular text-text-secondary">
                <span>Delivery</span>
                <span className="tabular-nums">
                  {order.deliveryFeeCollectionMode === "pay_to_courier" &&
                  (order.courierPayableFeeMinor ?? 0) > 0
                    ? "Pay to courier"
                    : effectiveDeliveryFeeMinor === 0
                      ? "Free"
                      : formatMoney(effectiveDeliveryFeeMinor, currency)}
                </span>
              </div>
              {(order.courierPayableFeeMinor ?? 0) > 0 ? (
                <div className="flex items-baseline justify-between text-body-mini-regular text-text-secondary">
                  <span>Courier-payable fee</span>
                  <span className="tabular-nums">
                    {formatMoney(order.courierPayableFeeMinor ?? 0, currency)}
                  </span>
                </div>
              ) : null}
              <div className="mt-1 flex items-baseline justify-between text-body-regular-medium text-text-primary">
                <span>Total</span>
                <span className="tabular-nums">
                  {formatMoney(effectiveTotalMinor, currency)}
                </span>
              </div>
            </div>

            {orderEdit && orderEdit.revisions.length > 0 ? (
              <div className="mt-1 flex flex-col gap-2 rounded-xl bg-bg-secondary p-3">
                <span className="text-body-mini-medium text-text-secondary">
                  Revision history ({orderEdit.revisions.length})
                </span>
                <div className="divide-y divide-border-gray">
                  {orderEdit.revisions.map((rev) => (
                    <div
                      key={rev.id}
                      className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-body-mini-medium text-text-primary">
                          v{rev.revisionNo} · {rev.reason}
                        </p>
                        <p className="text-body-micro-regular text-text-tertiary">
                          {rev.actorName} · {formatShortTimestamp(rev.createdAt)} ·{" "}
                          {rev.summary}
                        </p>
                      </div>
                      <Badge
                        title={`${rev.totalDeltaMinor >= 0 ? "+" : "-"}${formatMoney(
                          Math.abs(rev.totalDeltaMinor),
                          currency
                        )}`}
                        type={
                          rev.totalDeltaMinor > 0
                            ? "amber"
                            : rev.totalDeltaMinor < 0
                              ? "green"
                              : "gray"
                        }
                        size="micro"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      <Separator />

      {/* Customer & delivery */}
      <section className="flex flex-col gap-2.5">
        <h2 className="text-body-mini-medium text-text-secondary">
          Customer and delivery
        </h2>
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            {safeCustomerAvatarUrl &&
            failedAvatarUrl !== safeCustomerAvatarUrl ? (
              <LightboxImage
                src={safeCustomerAvatarUrl}
                alt={order.customerName}
                width={36}
                height={36}
                overDrawer
                onError={() => setFailedAvatarUrl(safeCustomerAvatarUrl)}
                buttonClassName="size-9 shrink-0 rounded-full bg-bg-secondary ring-1 ring-inset ring-border"
                className="size-full object-cover"
              />
            ) : (
              <Avatar
                src={getUserAvatarUrl(
                  order.telegramUserId ||
                    order.telegramHandle ||
                    order.customerName
                )}
                fallbackText={order.customerName}
                imageAlt={order.customerName}
                size={36}
                textSize="small"
                className="shrink-0 rounded-full"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-body-small-medium text-text-primary">
                  {order.customerName}
                </span>
                {order.telegramHandle ? (
                  <a
                    href={`https://t.me/${order.telegramHandle.replace(/^@/, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-body-mini-medium text-blue-emphasis hover:underline"
                  >
                    <span>{order.telegramHandle}</span>
                    <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                  </a>
                ) : order.telegramUserId ? (
                  <a
                    href={`tg://user?id=${order.telegramUserId}`}
                    className="inline-flex shrink-0 items-center gap-1 text-body-mini-medium text-blue-emphasis hover:underline"
                  >
                    <span>Message on Telegram</span>
                    <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                  </a>
                ) : null}
              </div>

              {order.telegramUserId ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-body-mini-regular text-text-tertiary">
                  <span className="font-mono tabular-nums">
                    Telegram ID {order.telegramUserId}
                  </span>
                  {order.customerLanguage ? (
                    <span>· {order.customerLanguage.toLowerCase()}</span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {order.phone ? (
            <a
              href={`tel:${order.phone.replace(/\s+/g, "")}`}
              className="inline-flex w-fit items-center gap-1.5 text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
            >
              <PhoneIcon aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="tabular-nums">{order.phone}</span>
            </a>
          ) : null}

          {order.address || order.deliveryLocation ? (
            <div className="flex flex-col gap-1 text-body-small-regular text-text-secondary">
              <div className="flex items-start gap-1.5">
                <MapPinIcon
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0 text-text-tertiary"
                />
                <span className="leading-relaxed">
                  {order.address || order.deliveryLocation?.formattedEn}
                </span>
              </div>
              {order.deliveryLocation?.coordinates ? (
                <a
                  href={buildGoogleMapsUrl(order.deliveryLocation.coordinates)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-5 inline-flex w-fit items-center gap-1 font-mono text-body-mini-regular text-blue-emphasis tabular-nums hover:underline"
                >
                  {`${order.deliveryLocation.coordinates.lat.toFixed(5)}, ${order.deliveryLocation.coordinates.lng.toFixed(5)}`}
                </a>
              ) : null}
            </div>
          ) : null}

          {order.note ? (
            <p className="rounded-lg bg-bg-secondary px-3 py-2 text-body-mini-regular text-text-secondary">
              {order.note}
            </p>
          ) : null}

          {order.trackingNumber ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3 py-2 text-body-mini-regular">
              <span className="text-text-secondary">Tracking number</span>
              {order.trackingUrl ? (
                <a
                  href={order.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-blue-emphasis hover:underline"
                >
                  <span>{order.trackingNumber}</span>
                  <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                </a>
              ) : (
                <span className="font-mono text-text-primary">
                  {order.trackingNumber}
                </span>
              )}
            </div>
          ) : null}

          {!hasCustomerContact ? (
            <p className="text-body-mini-regular text-text-tertiary">
              Ordered directly in Telegram chat — no separate delivery address
              submitted.
            </p>
          ) : null}
        </div>
      </section>

      <Separator />

      {/* Payment settlement / slip verification */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-body-mini-medium text-text-secondary">Payment</h2>
          <div className="flex items-center gap-1.5">
            {canCollectPayWay ? (
              <Button
                type="button"
                mode="secondary"
                size="micro"
                iconStart={<QrCodeIcon aria-hidden="true" />}
                onClick={openCollectDialog}
              >
                Collect PayWay
              </Button>
            ) : null}
            {safeSlipImageUrl ? (
              <Button
                type="button"
                mode="ghost"
                size="micro"
                iconStart={
                  slipExpanded ? (
                    <HugeiconsIcon icon={ZoomOutAreaIcon} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <HugeiconsIcon icon={ZoomInAreaIcon} strokeWidth={2} aria-hidden="true" />
                  )
                }
                className="w-32 justify-center"
                onClick={() => setSlipExpanded((prev) => !prev)}
              >
                {slipExpanded ? "Compact view" : "Expand slip"}
              </Button>
            ) : null}
          </div>
        </div>

        {order.paymentMethod === "wallet" ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-green-muted-fill px-4 py-3 text-green-emphasis">
            <div className="flex items-center gap-2">
              <HugeiconsIcon icon={Wallet01Icon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0" />
              <span className="text-body-small-medium">
                Settled instantly from customer wallet
              </span>
            </div>
            <span className="text-body-small-medium tabular-nums">
              {formatMoney(order.totalMinor, currency)}
            </span>
          </div>
        ) : order.slip ? (
          <div className="flex flex-col gap-3 rounded-xl bg-bg-secondary p-4">
            {safeSlipImageUrl ? (
              <div
                className={cn(
                  "overflow-hidden rounded-lg bg-bg-primary ring-1 ring-inset ring-border transition-none",
                  slipExpanded ? "h-96" : "h-48"
                )}
              >
                <LightboxImage
                  src={safeSlipImageUrl}
                  alt={`Transfer slip for ${order.orderNumber}`}
                  width={440}
                  height={380}
                  overDrawer
                  buttonClassName="size-full"
                  className="size-full object-contain"
                />
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <span className="text-body-small-medium text-text-primary">
                {order.slip.bankName}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(order.slip.duplicateSlipCount ?? 0) > 0 ? (
                  <Badge
                    title={`Duplicate slip (${order.slip.duplicateSlipCount})`}
                    type="amber"
                    size="small"
                  />
                ) : null}
                <Badge
                  title={
                    order.slip.transferredMinor === order.totalMinor
                      ? "Exact match"
                      : "Amount mismatch"
                  }
                  type={
                    order.slip.transferredMinor === order.totalMinor
                      ? "green"
                      : "red"
                  }
                  size="small"
                />
              </div>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-title-mini-medium text-text-primary tabular-nums">
                {formatMoney(order.slip.transferredMinor, currency)}
              </span>
              <span className="font-mono text-body-mini-regular text-text-tertiary">
                {order.slip.reference} · {order.slip.transferredAt}
              </span>
              {order.qrBankName || order.qrAccountName ? (
                <span className="text-body-micro-regular text-text-secondary">
                  Store QR:{" "}
                  {[order.qrBankName, order.qrAccountName]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              ) : null}
            </div>
            {order.slip.verifiedAt ? (
              <p className="text-body-mini-medium text-green-emphasis">
                Verified · {order.slip.verifiedAt}
              </p>
            ) : null}
            {order.slip.rejectionReason ? (
              <p className="text-body-mini-medium text-red-emphasis">
                Rejected: {order.slip.rejectionReason}
              </p>
            ) : null}
          </div>
        ) : order.status === "expired" ? (
          <div className="rounded-xl bg-bg-secondary px-4 py-3 text-body-small-regular text-text-secondary">
            Order was cancelled before payment completed.
          </div>
        ) : order.paymentMethod === "cod" ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-bg-secondary px-4 py-3">
            <span className="text-body-small-regular text-text-secondary">
              Cash on delivery
            </span>
            <Badge
              title={
                order.codStatus === "collected"
                  ? "Collected"
                  : order.codStatus === "failed"
                    ? "Failed"
                    : "Unpaid"
              }
              type={
                order.codStatus === "collected"
                  ? "green"
                  : order.codStatus === "failed"
                    ? "red"
                    : "amber"
              }
              size="small"
            />
          </div>
        ) : order.paymentMethod === "aba_payway" ? (
          <div className="rounded-xl bg-bg-secondary px-4 py-3 text-body-small-regular text-text-secondary">
            {order.status === "paid" ||
            order.status === "preparing" ||
            order.status === "shipped" ||
            order.status === "completed"
              ? "Paid via ABA PayWay."
              : order.status === "partially_paid"
                ? "Partial deposit settled via ABA PayWay."
                : order.status === "refunded" ||
                    order.status === "partially_refunded"
                  ? "Refund recorded against ABA PayWay payment."
                  : "Waiting for customer to complete ABA PayWay checkout."}
          </div>
        ) : (
          <div className="rounded-xl bg-bg-secondary px-4 py-3 text-body-small-regular text-text-secondary">
            Waiting for customer to scan KHQR and upload a transfer slip.
          </div>
        )}

        {txQuery.error ? (
          <div className="mt-1 flex items-center justify-between gap-3 rounded-xl border border-border-gray bg-bg-secondary px-3 py-2.5">
            <span className="text-body-mini-regular text-text-secondary">
              Could not load payment timeline.
            </span>
            <Button
              type="button"
              mode="secondary"
              size="micro"
              onClick={() => void txQuery.refresh()}
            >
              Retry
            </Button>
          </div>
        ) : (txQuery.data?.length ?? 0) > 0 ? (
          <div className="mt-1 flex flex-col gap-2 rounded-xl border border-border-gray bg-bg-primary p-3">
            <span className="text-body-mini-medium text-text-secondary">
              Payment timeline
            </span>
            <div className="divide-y divide-border-gray">
              {(txQuery.data ?? []).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-body-mini-medium text-text-primary">
                      {formatFinanceMethodLabel(
                        tx.paymentOption ?? tx.provider ?? "aba_payway"
                      )}{" "}
                      · {tx.txType ?? "full"}
                    </span>
                    <span className="truncate font-mono text-body-micro-regular text-text-tertiary">
                      {tx.tranId || tx.status}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge
                      title={tx.status}
                      type={
                        tx.status === "succeeded"
                          ? "green"
                          : tx.status === "failed" || tx.status === "rejected"
                            ? "red"
                            : "amber"
                      }
                      size="micro"
                    />
                    <span className="text-body-mini-medium text-text-primary tabular-nums">
                      {formatMinor(tx.amountMinor, tx.currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <Separator />

      {/* Team assignment & internal staff notes */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <h2 className="text-body-mini-medium text-text-secondary">
            Assigned staff
          </h2>
          <Dropdown.Root>
            <Dropdown.Trigger
              fullSizeAndButtonWithChevronToTheRight
              size="small"
              aria-label="Assign staff member"
              className="w-full"
            >
              {assignedStaff || "Unassigned"}
            </Dropdown.Trigger>
            <Dropdown.Content align="start" fullWidth>
              <Dropdown.RadioGroup
                value={assignedStaff}
                onValueChange={(next) => {
                  assignEntity(`order:${order.id}`, next)
                  toast.success({
                    heading: next
                      ? `Assigned to ${next}`
                      : "Order unassigned",
                  })
                }}
              >
                <Dropdown.RadioItem value="">Unassigned</Dropdown.RadioItem>
                {staffOptions.map((memberName) => (
                  <Dropdown.RadioItem key={memberName} value={memberName}>
                    {memberName}
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-body-mini-medium text-text-secondary">
              Internal staff notes
            </h2>
            <span className="text-body-micro-regular text-text-tertiary">
              Staff-only · never sent to customer
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <Textarea
              rows={2}
              value={noteInput}
              onChange={(event) => setNoteInput(event.target.value)}
              placeholder="Add packing note, VIP request, or courier handoff detail..."
            />
            <div className="flex justify-end">
              <Button
                type="button"
                mode="secondary"
                size="micro"
                disabled={!noteInput.trim()}
                onClick={() => {
                  addInternalNote("order", order.id, noteInput)
                  setNoteInput("")
                  toast.success({ heading: "Internal note added" })
                }}
              >
                Add note
              </Button>
            </div>
          </div>

          {orderNotes.length > 0 ? (
            <div className="divide-y divide-border-gray rounded-xl bg-bg-secondary px-3.5 py-2">
              {orderNotes.map((note) => (
                <div key={note.id} className="flex flex-col gap-1 py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-body-mini-medium text-text-primary">
                      {note.authorName}
                    </span>
                    <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                      {formatShortTimestamp(note.createdAt)}
                    </span>
                  </div>
                  <p className="text-body-mini-regular text-text-secondary">
                    {note.body}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {/* Deposit / balance ABA PayWay collection dialog */}
      <Dialog open={collectDialogOpen} onOpenChange={setCollectDialogOpen}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
          overlayZIndex="drawer"
        >
          <DialogHeader divider>
            <DialogTitle className="text-title-mini-medium text-text-primary">
              Collect via ABA PayWay
            </DialogTitle>
            <DialogDescription className="text-body-mini-regular text-text-secondary">
              Generate a scannable KHQR and payment link for order #
              {order.orderNumber}.
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-body-small-medium text-text-primary">
                  Collection type
                </span>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    fullSizeAndButtonWithChevronToTheRight
                    size="small"
                    aria-label="Collection type"
                    className="w-full"
                  >
                    {collectMode === "deposit_pct"
                      ? "Deposit (%)"
                      : collectMode === "deposit_custom"
                        ? "Deposit (custom amount)"
                        : "Remaining balance"}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="start" fullWidth>
                    <Dropdown.RadioGroup
                      value={collectMode}
                      onValueChange={(next) => {
                        if (
                          next === "deposit_pct" ||
                          next === "deposit_custom" ||
                          next === "remaining_balance"
                        ) {
                          setCollectMode(next)
                        }
                      }}
                    >
                      <Dropdown.RadioItem value="deposit_pct">
                        Deposit (%)
                      </Dropdown.RadioItem>
                      <Dropdown.RadioItem value="deposit_custom">
                        Deposit (custom amount)
                      </Dropdown.RadioItem>
                      <Dropdown.RadioItem value="remaining_balance">
                        Remaining balance
                      </Dropdown.RadioItem>
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              </div>

              {collectMode === "deposit_pct" ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-1.5">
                    {["30", "50", "70"].map((pct) => (
                      <Button
                        key={pct}
                        type="button"
                        mode="secondary"
                        size="micro"
                        className={cn(
                          depositPercent === pct &&
                            "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                        )}
                        onClick={() => setDepositPercent(pct)}
                      >
                        {pct}%
                      </Button>
                    ))}
                  </div>
                  <Input
                    size="small"
                    label="Deposit percentage (%)"
                    type="number"
                    min="1"
                    max="100"
                    value={depositPercent}
                    onChange={(event) => setDepositPercent(event.target.value)}
                    inputClassName="font-mono tabular-nums"
                  />
                </div>
              ) : collectMode === "deposit_custom" ? (
                <Input
                  size="small"
                  label={`Deposit amount (${storeCurrency})`}
                  type="number"
                  min={storeCurrency === "KHR" ? "100" : "0.01"}
                  step={storeCurrency === "KHR" ? "100" : "0.01"}
                  value={customCollectInput}
                  onChange={(event) => setCustomCollectInput(event.target.value)}
                  hint={`Max remaining: ${formatMoney(collectBaseMinor, storeCurrency)}`}
                  inputClassName="font-mono tabular-nums"
                />
              ) : null}

              <div className="flex flex-col items-center gap-2.5 rounded-xl bg-bg-secondary p-4 text-center">
                <PayWayQrGraphic
                  payload={collectQrPayload}
                  label={`ABA PayWay KHQR for ${formatMoney(collectAmountMinor, currency)}`}
                />
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-regular-medium text-text-primary tabular-nums">
                    {formatMoney(collectAmountMinor, currency)}
                  </span>
                  <span className="text-body-micro-regular text-text-secondary tabular-nums">
                    {collectKhrEquivalent.toLocaleString("en-US")}៛ · Balance{" "}
                    {formatMoney(collectBaseMinor, currency)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-body-mini-medium text-text-secondary">
                  Payment link
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    size="small"
                    value={payWayLink}
                    aria-label="ABA PayWay payment link"
                    inputClassName="font-mono text-body-mini-regular"
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart={<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />}
                    onClick={() => {
                      if (typeof navigator !== "undefined" && navigator.clipboard) {
                        void navigator.clipboard.writeText(payWayLink)
                      }
                      toast.success({ heading: "PayWay link copied" })
                    }}
                  >
                    Copy
                  </Button>
                </div>
              </div>
            </div>
          </DialogBody>

          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              size="small"
              onClick={() => setCollectDialogOpen(false)}
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function OrderDrawerFooter({
  orderId,
  onRequestReject,
}: {
  orderId: string
  onRequestReject: (id: string) => void
}) {
  const {
    activeStore,
    role,
    orders,
    approveOrderPayment,
    advanceOrderStatus,
    refundOrder,
    updateOrderCodStatus,
    isActionPending,
  } = useHangBong()
  const [confirmingCancel, setConfirmingCancel] = React.useState(false)
  const [refundOpen, setRefundOpen] = React.useState(false)
  const [refundAmountInput, setRefundAmountInput] = React.useState("")
  const [refundReason, setRefundReason] = React.useState("")
  const [pendingAction, setPendingAction] = React.useState<
    | "approve"
    | "fulfill"
    | "cancel"
    | "cod_collected"
    | "cod_failed"
    | "refund"
    | null
  >(null)
  const [trackingInput, setTrackingInput] = React.useState("")
  const actionRef = React.useRef(false)

  const order = orders.find((o) => o.id === orderId)
  React.useEffect(() => {
    setTrackingInput(order?.trackingNumber ?? "")
  }, [order?.id, order?.trackingNumber])
  if (!order) return null

  const canVerifyPayment = hasStorePermission(role, "orders:verify_payment")
  const canFulfill = hasStorePermission(role, "orders:fulfill")
  const canCancel = hasStorePermission(role, "orders:cancel")
  const canRefund = hasStorePermission(role, "finance:refund")
  const nextStep = nextFulfillmentStep(order.status)
  const cancellable =
    canCancel &&
    !["completed", "rejected", "expired", "refunded"].includes(order.status)

  const inferredPaidMinor =
    order.paidMinor ??
    (["paid", "preparing", "shipped", "completed"].includes(order.status)
      ? order.totalMinor
      : 0)
  const progress = computeOrderPaymentProgress(
    order.totalMinor,
    inferredPaidMinor,
    order.refundedMinor ?? 0
  )
  const showCodControls =
    order.paymentMethod === "cod" &&
    (order.codStatus ?? "unpaid") === "unpaid" &&
    canVerifyPayment &&
    !["rejected", "expired", "refunded"].includes(order.status)
  const showRefundTrigger = canRefund && progress.refundableMinor > 0

  const isOrderBusy =
    pendingAction !== null || isActionPending(`order:${order.id}`)

  const runFooterAction = async (
    action:
      | "approve"
      | "fulfill"
      | "cancel"
      | "cod_collected"
      | "cod_failed"
      | "refund",
    work: () => Promise<boolean>
  ) => {
    if (actionRef.current || isActionPending(`order:${order.id}`)) return
    actionRef.current = true
    setPendingAction(action)
    try {
      const ok = await work()
      if (ok && action === "cancel") {
        setConfirmingCancel(false)
      }
      if (ok && action === "refund") {
        setRefundOpen(false)
      }
    } finally {
      actionRef.current = false
      setPendingAction(null)
    }
  }

  const openRefundDialog = () => {
    setRefundAmountInput(
      activeStore.currency === "KHR"
        ? String(progress.refundableMinor)
        : (progress.refundableMinor / 100).toFixed(2)
    )
    setRefundReason("")
    setRefundOpen(true)
  }

  const handleConfirmRefund = async () => {
    const raw = refundAmountInput.trim()
    const num = Number(raw)
    if (!Number.isFinite(num) || num <= 0) {
      toast.warning({ heading: "Enter a valid refund amount" })
      return
    }
    const amountMinor =
      activeStore.currency === "KHR" ? Math.round(num) : Math.round(num * 100)
    if (amountMinor <= 0 || amountMinor > progress.refundableMinor) {
      toast.warning({
        heading: "Refund amount exceeds refundable balance",
      })
      return
    }
    await runFooterAction("refund", () =>
      refundOrder(order.id, {
        amountMinor:
          amountMinor === progress.refundableMinor ? undefined : amountMinor,
        reason: refundReason.trim() || undefined,
      })
    )
  }

  return (
    <div className="flex w-full flex-col gap-2">
      {showCodControls ? (
        <div className="flex w-full items-center gap-2">
          <Button
            type="button"
            mode="secondary"
            size="small"
            iconStart="x"
            className="flex-1"
            disabled={isOrderBusy && pendingAction !== "cod_failed"}
            loading={{ isLoading: pendingAction === "cod_failed" }}
            onClick={() =>
              void runFooterAction("cod_failed", () =>
                updateOrderCodStatus(order.id, { codStatus: "failed" })
              )
            }
          >
            Mark COD failed
          </Button>
          <Button
            type="button"
            mode="primary"
            size="small"
            iconStart="check"
            className="flex-1"
            disabled={isOrderBusy && pendingAction !== "cod_collected"}
            loading={{ isLoading: pendingAction === "cod_collected" }}
            onClick={() =>
              void runFooterAction("cod_collected", () =>
                updateOrderCodStatus(order.id, { codStatus: "collected" })
              )
            }
          >
            Mark cash collected
          </Button>
        </div>
      ) : null}

      {order.status === "awaiting_verification" && canVerifyPayment ? (
        <div className="flex w-full items-center gap-2">
          <Button
            type="button"
            mode="secondary"
            className="flex-1"
            disabled={isOrderBusy}
            onClick={() => onRequestReject(order.id)}
          >
            Reject slip
          </Button>
          <Button
            type="button"
            mode="primary"
            iconStart="check"
            className="flex-1"
            disabled={isOrderBusy && pendingAction !== "approve"}
            loading={{ isLoading: pendingAction === "approve" }}
            onClick={() =>
              void runFooterAction("approve", () =>
                approveOrderPayment(order.id)
              )
            }
          >
            Approve payment
          </Button>
        </div>
      ) : null}

      {canFulfill && nextStep ? (
        <div className="flex w-full flex-col gap-2">
          {nextStep.next === "shipped" ? (
            <Input
              size="small"
              aria-label="Tracking number (optional)"
              placeholder="Tracking # (optional, e.g. VET12345)"
              value={trackingInput}
              onChange={(event) => setTrackingInput(event.target.value)}
              inputClassName="font-mono"
            />
          ) : null}
          <Button
            type="button"
            mode="primary"
            iconStart="arrow-right"
            className="w-full"
            disabled={isOrderBusy && pendingAction !== "fulfill"}
            loading={{ isLoading: pendingAction === "fulfill" }}
            onClick={() =>
              void runFooterAction("fulfill", () =>
                advanceOrderStatus(
                  order.id,
                  nextStep.next,
                  nextStep.next === "shipped" && trackingInput.trim()
                    ? {
                        deliveryProviderId:
                          order.deliveryProviderId ?? undefined,
                        trackingNumber: trackingInput.trim(),
                      }
                    : undefined
                )
              )
            }
          >
            {nextStep.label}
          </Button>
        </div>
      ) : null}

      {showRefundTrigger ? (
        <Button
          type="button"
          mode="secondary"
          size="small"
          iconStart={<RotateCcwIcon aria-hidden="true" />}
          className="w-full"
          disabled={isOrderBusy}
          onClick={openRefundDialog}
        >
          Refund
        </Button>
      ) : null}

      {cancellable ? (
        confirmingCancel ? (
          <div className="flex w-full items-center gap-2 starting:scale-[0.98] starting:opacity-0 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none">
            <Button
              type="button"
              mode="secondary"
              size="small"
              className="flex-1"
              disabled={isOrderBusy}
              onClick={() => setConfirmingCancel(false)}
            >
              Keep order
            </Button>
            <Button
              type="button"
              mode="destructive"
              size="small"
              iconStart="x"
              className="flex-1"
              disabled={isOrderBusy && pendingAction !== "cancel"}
              loading={{ isLoading: pendingAction === "cancel" }}
              onClick={() =>
                void runFooterAction("cancel", () =>
                  advanceOrderStatus(order.id, "expired")
                )
              }
            >
              Confirm cancel
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            mode="ghost"
            size="small"
            className="w-full text-text-secondary"
            disabled={isOrderBusy}
            onClick={() => setConfirmingCancel(true)}
          >
            Cancel order
          </Button>
        )
      ) : null}

      <ConfirmDialog
        open={refundOpen}
        onOpenChange={(nextOpen) => {
          if (pendingAction !== "refund") setRefundOpen(nextOpen)
        }}
        variant="destructive"
        overlayZIndex="drawer"
        isLoading={pendingAction === "refund"}
        title={`Refund order #${order.orderNumber}?`}
        description={`Remaining refundable balance: ${formatMoney(progress.refundableMinor, activeStore.currency)}.`}
        confirmText="Confirm refund"
        cancelText="Cancel"
        onConfirm={() => void handleConfirmRefund()}
      >
        <div className="flex flex-col gap-3">
          <Input
            id="refund-amount"
            label={`Refund amount (${activeStore.currency})`}
            type="number"
            min={activeStore.currency === "KHR" ? 1 : 0.01}
            step={activeStore.currency === "KHR" ? "100" : "0.01"}
            value={refundAmountInput}
            onChange={(event) => setRefundAmountInput(event.target.value)}
            inputClassName="font-mono tabular-nums"
          />
          <Input
            id="refund-reason"
            label="Reason"
            endLabel="Optional"
            placeholder="Customer requested cancellation"
            value={refundReason}
            onChange={(event) => setRefundReason(event.target.value)}
          />
        </div>
      </ConfirmDialog>
    </div>
  )
}
