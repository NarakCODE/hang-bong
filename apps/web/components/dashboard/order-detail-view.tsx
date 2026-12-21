"use client"

import * as React from "react"
import { formatMinor } from "@hangbong/contracts"
import { buildGoogleMapsUrl } from "@hangbong/location"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MapPinIcon,
  PhoneIcon,
  PrinterIcon,
  RotateCcwIcon,
} from "lucide-react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Copy01Icon,
  LinkSquare02Icon,
  Tick02Icon,
  Wallet01Icon,
  ZoomInAreaIcon,
  ZoomOutAreaIcon,
} from "@hugeicons/core-free-icons"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  OrderPrintDialog,
  PRINT_TEMPLATE_OPTIONS,
  type PrintTemplateId,
} from "@/components/pos/order-print-dialog"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { useOrderTransactions, usePrintSettings } from "@/hooks"
import {
  computeOrderPaymentProgress,
  formatFinanceMethodLabel,
} from "@/lib/finance-helpers"
import {
  formatMoney,
  getUserAvatarUrl,
  hasStorePermission,
  type OrderRecord,
  type OrderStatus,
} from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  buildPrintableOrderData,
  claimAutoPrintOrder,
  isDeviceAutoPrintEnabled,
} from "@/lib/order-documents"
import { cn } from "@/lib/utils"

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
  ready_for_pickup: { label: "Ready for pickup", type: "cyan" },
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
  if (status === "shipped" || status === "ready_for_pickup") return 2
  if (status === "completed") return 3
  return -1
}

function nextFulfillmentStep(
  status: OrderStatus,
  fulfillmentMode?: "delivery" | "pickup",
  paymentMethod?: OrderRecord["paymentMethod"]
): { next: OrderStatus; label: string } | null {
  if (
    status === "paid" ||
    (paymentMethod === "cod" && status === "pending_payment")
  ) {
    return { next: "preparing", label: "Mark as preparing" }
  }
  if (status === "preparing") {
    return fulfillmentMode === "pickup"
      ? { next: "ready_for_pickup", label: "Mark as ready for pickup" }
      : { next: "shipped", label: "Mark as out for delivery" }
  }
  if (status === "shipped" || status === "ready_for_pickup") {
    return { next: "completed", label: "Mark as completed" }
  }
  return null
}

function paymentMethodLabel(method: OrderRecord["paymentMethod"]): string {
  if (method === "wallet") return "Customer wallet"
  if (method === "aba_payway") return "ABA PayWay"
  if (method === "cod") return "Cash on delivery"
  if (method === "khqr_dynamic") return "Automated Bakong KHQR"
  return "KHQR transfer slip"
}

export function OrderDetailSkeleton() {
  return (
    <SkeletonGroup
      label="Loading order details"
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-12 sm:px-6 md:pt-8"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            <Skeleton width="180px" height="28px" />
            <Skeleton width="96px" height="22px" className="rounded-full" />
          </div>
          <Skeleton width="280px" height="14px" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton width="68px" height="32px" className="rounded-md" />
          <Skeleton width="84px" height="32px" className="rounded-md" />
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <div className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
            <Skeleton width="64px" height="16px" />
            {[0, 1].map((row) => (
              <div key={row} className="flex items-center gap-3 py-1">
                <Skeleton width="48px" height="48px" className="shrink-0 rounded-lg" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton width="55%" height="14px" />
                  <Skeleton width="35%" height="12px" />
                </div>
                <Skeleton width="64px" height="14px" className="shrink-0" />
              </div>
            ))}
            <div className="flex flex-col gap-2 border-t border-border-gray pt-3">
              <div className="flex justify-between">
                <Skeleton width="64px" height="13px" />
                <Skeleton width="56px" height="13px" />
              </div>
              <div className="flex justify-between">
                <Skeleton width="48px" height="15px" />
                <Skeleton width="72px" height="15px" />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
            <Skeleton width="72px" height="16px" />
            <Skeleton width="100%" height="180px" className="rounded-xl" />
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-4">
          <div className="flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-5">
            <Skeleton width="72px" height="16px" />
            <Skeleton width="100%" height="36px" className="rounded-md" />
            <Skeleton width="100%" height="36px" className="rounded-md" />
          </div>
          <div className="flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-5">
            <Skeleton width="128px" height="16px" />
            <div className="flex items-center gap-3">
              <Skeleton width="36px" height="36px" className="shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton width="60%" height="14px" />
                <Skeleton width="45%" height="12px" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </SkeletonGroup>
  )
}

export interface OrderDetailViewProps {
  order: OrderRecord
  prevOrder?: { id: string; orderNumber: string } | null
  nextOrder?: { id: string; orderNumber: string } | null
  onRequestReject: (orderId: string) => void
}

export function OrderDetailView({
  order,
  prevOrder = null,
  nextOrder = null,
  onRequestReject,
}: OrderDetailViewProps) {
  const {
    activeStore,
    products,
    currency,
    role,
    approveOrderPayment,
    advanceOrderStatus,
    refundOrder,
    updateOrderCodStatus,
    isActionPending,
  } = useHangBong()
  const impersonation = useImpersonationSession()
  const printSettingsQuery = usePrintSettings(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })
  const txQuery = useOrderTransactions(activeStore.id, order.id, {
    enabled: Boolean(activeStore.id && order.id),
    impersonationSessionId: impersonation?.id,
  })

  const [printOpen, setPrintOpen] = React.useState(false)
  const [printTemplate, setPrintTemplate] =
    React.useState<PrintTemplateId>("receipt_80mm")
  const [copiedRef, setCopiedRef] = React.useState(false)
  const [copiedTracking, setCopiedTracking] = React.useState(false)
  const [slipExpanded, setSlipExpanded] = React.useState(false)
  const [failedAvatarUrl, setFailedAvatarUrl] = React.useState<string | null>(
    null
  )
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
  const [trackingInput, setTrackingInput] = React.useState(
    order.trackingNumber ?? ""
  )

  const copyTimerRef = React.useRef<number | null>(null)
  const trackingCopyTimerRef = React.useRef<number | null>(null)
  const actionRef = React.useRef(false)
  const prevPaymentStatusRef = React.useRef<{ id: string; status: string } | null>(
    null
  )
  const trackingSyncKey = `${order.id}:${order.trackingNumber ?? ""}`
  const [prevTrackingSyncKey, setPrevTrackingSyncKey] = React.useState(
    trackingSyncKey
  )
  if (trackingSyncKey !== prevTrackingSyncKey) {
    setPrevTrackingSyncKey(trackingSyncKey)
    setTrackingInput(order.trackingNumber ?? "")
  }

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      if (trackingCopyTimerRef.current !== null) {
        window.clearTimeout(trackingCopyTimerRef.current)
      }
    }
  }, [])

  React.useEffect(() => {
    const nextStatus = order.paymentStatus ?? order.status
    const prev = prevPaymentStatusRef.current
    prevPaymentStatusRef.current = { id: order.id, status: nextStatus }
    if (
      prev &&
      prev.id === order.id &&
      prev.status !== "paid" &&
      nextStatus === "paid" &&
      printSettingsQuery.data?.autoPrint80mmOnPaid &&
      isDeviceAutoPrintEnabled(activeStore.id) &&
      claimAutoPrintOrder(activeStore.id, order.id)
    ) {
      setPrintTemplate("receipt_80mm")
      setPrintOpen(true)
    }
  }, [activeStore.id, order.id, order.paymentStatus, order.status, printSettingsQuery.data?.autoPrint80mmOnPaid])

  const printableOrder = React.useMemo(
    () => buildPrintableOrderData(order, activeStore, currency),
    [activeStore, currency, order]
  )

  const productImageById = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const product of products) {
      const safe = toSafeMediaUrl(product.imageUrl)
      if (safe) map.set(product.id, safe)
    }
    return map
  }, [products])

  const rawSlipUrl = order.slipImageUrl ?? null
  const safeSlipImageUrl = !rawSlipUrl
    ? null
    : rawSlipUrl.startsWith("/api/stores/")
      ? impersonation?.id
        ? `${rawSlipUrl}?impersonationSessionId=${encodeURIComponent(impersonation.id)}`
        : rawSlipUrl
      : toSafeMediaUrl(rawSlipUrl)
  const safeCustomerAvatarUrl = toSafeMediaUrl(order.customerAvatarUrl)

  const totalUnits = order.items.reduce((sum, item) => sum + item.quantity, 0)
  const activeStage = stageIndex(order.status)
  const statusMeta = ORDER_STATUS_BADGE[order.status]
  const hasCustomerContact = Boolean(
    order.telegramHandle ||
      order.phone ||
      order.address ||
      order.deliveryLocation ||
      order.note ||
      order.trackingNumber ||
      order.trackingToken
  )

  const canVerifyPayment = hasStorePermission(role, "orders:verify_payment")
  const canFulfill = hasStorePermission(role, "orders:fulfill")
  const canCancel = hasStorePermission(role, "orders:cancel")
  const canRefund = hasStorePermission(role, "finance:refund")
  const canMarkPrinted = canFulfill && !impersonation
  const canSendToChat =
    hasStorePermission(role, "inbox:reply") && !impersonation

  const nextStep = nextFulfillmentStep(
    order.status,
    order.fulfillmentMode,
    order.paymentMethod
  )
  const showApproveActions =
    order.status === "awaiting_verification" && canVerifyPayment
  const showCodControls =
    order.paymentMethod === "cod" &&
    (order.codStatus ?? "unpaid") === "unpaid" &&
    canVerifyPayment &&
    !["rejected", "expired", "refunded"].includes(order.status)
  const showFulfillAction = canFulfill && Boolean(nextStep)
  const cancellable =
    canCancel &&
    !["completed", "rejected", "expired", "refunded"].includes(order.status)

  const inferredPaidMinor =
    order.paidMinor ??
    (["paid", "preparing", "shipped", "ready_for_pickup", "completed"].includes(
      order.status
    )
      ? order.totalMinor
      : 0)
  const progress = computeOrderPaymentProgress(
    order.totalMinor,
    inferredPaidMinor,
    order.refundedMinor ?? 0
  )
  const showRefundTrigger = canRefund && progress.refundableMinor > 0
  const hasAnyAction =
    showApproveActions ||
    showCodControls ||
    showFulfillAction ||
    showRefundTrigger ||
    cancellable
  const isOrderBusy =
    pendingAction !== null || isActionPending(`order:${order.id}`)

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

  const handleCopyTrackingLink = () => {
    if (!order.trackingToken) return
    const url = `${window.location.origin}/track/${order.trackingToken}`
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url)
    }
    setCopiedTracking(true)
    toast.success({ heading: "Copied order tracking link" })
    if (trackingCopyTimerRef.current !== null) {
      window.clearTimeout(trackingCopyTimerRef.current)
    }
    trackingCopyTimerRef.current = window.setTimeout(() => {
      trackingCopyTimerRef.current = null
      setCopiedTracking(false)
    }, 1600)
  }

  const runAction = async (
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
      if (ok && action === "cancel") setConfirmingCancel(false)
      if (ok && action === "refund") setRefundOpen(false)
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
    await runAction("refund", () =>
      refundOrder(order.id, {
        amountMinor:
          amountMinor === progress.refundableMinor ? undefined : amountMinor,
        reason: refundReason.trim() || undefined,
      })
    )
  }

  const showStepper = Boolean(prevOrder || nextOrder)

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-12 sm:px-6 md:pt-8">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 font-mono text-title-small-medium wrap-anywhere text-text-primary tabular-nums">
                Order #{order.orderNumber}
              </h1>
              <Tooltip content="Copy order number" side="bottom">
                <Button
                  type="button"
                  mode="ghost"
                  size="icon-sm"
                  aria-label="Copy order number"
                  onClick={handleCopyOrderNumber}
                  className="text-text-secondary hover:text-text-primary"
                >
                  <span
                    key={copiedRef ? "copied" : "copy"}
                    className="inline-flex items-center starting:scale-95 starting:opacity-0 starting:blur-xs transition-[opacity,transform,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
                  >
                    {copiedRef ? (
                      <HugeiconsIcon
                        icon={Tick02Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="size-3.5 text-green-emphasis"
                      />
                    ) : (
                      <HugeiconsIcon
                        icon={Copy01Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="size-3.5"
                      />
                    )}
                  </span>
                </Button>
              </Tooltip>
              <Badge title={statusMeta.label} type={statusMeta.type} size="small" />
              {(order.printCount ?? 0) > 0 ? (
                <Badge
                  title={`Printed ×${order.printCount}`}
                  type="gray"
                  size="small"
                />
              ) : order.status === "paid" || order.status === "preparing" ? (
                <Badge title="Unprinted" type="amber" size="small" />
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-body-mini-regular text-text-secondary tabular-nums">
              <span>Placed {order.createdAt}</span>
              {order.paidAt ? (
                <>
                  <span aria-hidden="true" className="text-text-tertiary">
                    ·
                  </span>
                  <span>Paid {order.paidAt}</span>
                </>
              ) : null}
              <span aria-hidden="true" className="text-text-tertiary">
                ·
              </span>
              <span>
                {new Intl.PluralRules("en-US").select(totalUnits) === "one"
                  ? `${totalUnits} item`
                  : `${totalUnits} items`}
              </span>
              <span aria-hidden="true" className="text-text-tertiary">
                ·
              </span>
              <span>{paymentMethodLabel(order.paymentMethod)}</span>
              {order.exchangeRateKhr ? (
                <>
                  <span aria-hidden="true" className="text-text-tertiary">
                    ·
                  </span>
                  <span>FX {order.exchangeRateKhr.toLocaleString("en-US")}៛</span>
                </>
              ) : null}
            </div>
          </div>

          <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 sm:justify-end sm:pt-0.5">
            {showStepper ? (
              <div
                className="inline-flex items-center gap-0.5"
                role="group"
                aria-label="Adjacent orders"
              >
                <Tooltip
                  content={
                    prevOrder
                      ? `Previous (#${prevOrder.orderNumber})`
                      : "First order"
                  }
                  side="bottom"
                >
                  <Button
                    mode="ghost"
                    size="icon-sm"
                    disabled={!prevOrder}
                    href={
                      prevOrder
                        ? `/dashboard/orders/${encodeURIComponent(prevOrder.id)}`
                        : undefined
                    }
                    aria-label={
                      prevOrder
                        ? `Previous order #${prevOrder.orderNumber}`
                        : "Previous order"
                    }
                  >
                    <ChevronLeftIcon aria-hidden="true" className="size-4" />
                  </Button>
                </Tooltip>
                <Tooltip
                  content={
                    nextOrder ? `Next (#${nextOrder.orderNumber})` : "Last order"
                  }
                  side="bottom"
                >
                  <Button
                    mode="ghost"
                    size="icon-sm"
                    disabled={!nextOrder}
                    href={
                      nextOrder
                        ? `/dashboard/orders/${encodeURIComponent(nextOrder.id)}`
                        : undefined
                    }
                    aria-label={
                      nextOrder
                        ? `Next order #${nextOrder.orderNumber}`
                        : "Next order"
                    }
                  >
                    <ChevronRightIcon aria-hidden="true" className="size-4" />
                  </Button>
                </Tooltip>
              </div>
            ) : null}

            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                mode="secondary"
                size="small"
                iconStart={<PrinterIcon aria-hidden="true" />}
                aria-label="Print order"
              >
                Print
              </Dropdown.Trigger>
              <Dropdown.Content align="end" sideOffset={6} size={220}>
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
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
            {activeStage >= 0 ? (
              <section
                aria-label="Fulfillment progress"
                className="rounded-xl bg-bg-secondary px-5 py-4"
              >
                <div className="grid grid-cols-4 gap-2">
                  {FULFILLMENT_STAGES.map((stage, idx) => {
                    const reached = idx <= activeStage
                    const isCurrent = idx === activeStage
                    return (
                      <div key={stage.id} className="flex min-w-0 flex-col gap-1.5">
                        <div
                          className={cn(
                            "h-1.5 w-full rounded-full transition-colors duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                            reached
                              ? order.status === "completed"
                                ? "bg-green-base"
                                : "bg-blue-base"
                              : "bg-border-gray"
                          )}
                        />
                        <span
                          className={cn(
                            "truncate text-body-micro-medium",
                            isCurrent
                              ? "text-text-primary"
                              : reached
                                ? "text-text-secondary"
                                : "text-text-tertiary"
                          )}
                        >
                          {stage.id === "shipped" &&
                          order.fulfillmentMode === "pickup"
                            ? "Ready"
                            : stage.label}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </section>
            ) : null}

            <section className="flex flex-col rounded-xl border border-border-gray bg-bg-primary">
              <div className="flex items-baseline justify-between gap-2 px-5 pt-4 pb-3">
                <h2 className="text-body-regular-medium text-text-primary">
                  Items
                </h2>
                <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                  {new Intl.PluralRules("en-US").select(totalUnits) === "one"
                    ? `${totalUnits} unit`
                    : `${totalUnits} units`}
                </span>
              </div>

              <div className="divide-y divide-border-gray px-5">
                {order.items.map((item) => {
                  const thumb = item.productId
                    ? productImageById.get(item.productId)
                    : undefined
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-3.5 py-3 first:pt-1 last:pb-4"
                    >
                      {thumb ? (
                        <LightboxImage
                          src={thumb}
                          alt={item.name}
                          width={48}
                          height={48}
                          buttonClassName="size-12 shrink-0 rounded-lg bg-bg-secondary ring-1 ring-inset ring-border"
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
                        {item.itemNote?.trim() ? (
                          <p className="mt-0.5 text-body-mini-medium text-amber-emphasis">
                            Note: {item.itemNote.trim()}
                          </p>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-end text-body-small-medium text-text-primary tabular-nums">
                        {formatMoney(
                          item.unitPriceMinor * item.quantity,
                          currency
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>

              <div className="flex flex-col gap-1.5 border-t border-border-gray px-5 py-4">
                <div className="flex items-baseline justify-between gap-2 text-body-small-regular text-text-secondary">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {formatMoney(order.subtotalMinor, currency)}
                  </span>
                </div>
                {order.fulfillmentMode ||
                order.deliveryProviderName ||
                order.deliveryZoneName ? (
                  <div className="flex items-baseline justify-between gap-3 text-body-small-regular text-text-secondary">
                    <span className="shrink-0">Shipping method</span>
                    <span className="truncate text-end">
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
                <div className="flex items-baseline justify-between gap-2 text-body-small-regular text-text-secondary">
                  <span>Delivery</span>
                  <span className="tabular-nums">
                    {order.deliveryFeeCollectionMode === "pay_to_courier" &&
                    (order.courierPayableFeeMinor ?? 0) > 0
                      ? "Pay to courier"
                      : order.deliveryFeeMinor === 0
                        ? "Free"
                        : formatMoney(order.deliveryFeeMinor, currency)}
                  </span>
                </div>
                {(order.courierPayableFeeMinor ?? 0) > 0 ? (
                  <div className="flex items-baseline justify-between gap-2 text-body-small-regular text-text-secondary">
                    <span>Courier-payable fee</span>
                    <span className="tabular-nums">
                      {formatMoney(order.courierPayableFeeMinor ?? 0, currency)}
                    </span>
                  </div>
                ) : null}
                <div className="mt-1.5 flex items-baseline justify-between gap-2 border-t border-border-subtle pt-2.5 text-body-regular-medium text-text-primary">
                  <span>Total</span>
                  <span className="text-title-mini-medium tabular-nums">
                    {formatMoney(order.totalMinor, currency)}
                  </span>
                </div>
                {(order.paidMinor !== undefined && order.paidMinor > 0) ||
                (order.refundedMinor !== undefined && order.refundedMinor > 0) ? (
                  <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 pt-0.5 text-body-mini-medium tabular-nums">
                    {order.paidMinor !== undefined && order.paidMinor > 0 ? (
                      <span className="text-green-emphasis">
                        Paid {formatMoney(order.paidMinor, currency)}
                      </span>
                    ) : null}
                    {order.refundedMinor !== undefined &&
                    order.refundedMinor > 0 ? (
                      <span className="text-red-emphasis">
                        Refunded {formatMoney(order.refundedMinor, currency)}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </section>

            <section className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-body-regular-medium text-text-primary">
                  Payment
                </h2>
                {safeSlipImageUrl ? (
                  <Button
                    type="button"
                    mode="ghost"
                    size="micro"
                    iconStart={
                      slipExpanded ? (
                        <HugeiconsIcon
                          icon={ZoomOutAreaIcon}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      ) : (
                        <HugeiconsIcon
                          icon={ZoomInAreaIcon}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      )
                    }
                    className="w-32 justify-center"
                    onClick={() => setSlipExpanded((prev) => !prev)}
                  >
                    {slipExpanded ? "Compact view" : "Expand slip"}
                  </Button>
                ) : null}
              </div>

              {order.paymentMethod === "wallet" ? (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-green-muted-fill px-4 py-3 text-green-emphasis">
                  <div className="flex items-center gap-2">
                    <HugeiconsIcon
                      icon={Wallet01Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="size-4 shrink-0"
                    />
                    <span className="text-body-small-medium">
                      Settled instantly from customer wallet
                    </span>
                  </div>
                  <span className="text-body-small-medium tabular-nums">
                    {formatMoney(order.totalMinor, currency)}
                  </span>
                </div>
              ) : order.slip ? (
                <div
                  className={cn(
                    "flex flex-col gap-4 rounded-xl bg-bg-secondary p-4",
                    !slipExpanded && "sm:flex-row sm:items-start"
                  )}
                >
                  {safeSlipImageUrl ? (
                    <div
                      className={cn(
                        "shrink-0 overflow-hidden rounded-lg bg-bg-primary ring-1 ring-inset ring-border transition-none",
                        slipExpanded ? "h-96 w-full sm:h-128" : "h-56 w-full sm:w-52"
                      )}
                    >
                      <LightboxImage
                        src={safeSlipImageUrl}
                        alt={`Transfer slip for ${order.orderNumber}`}
                        width={440}
                        height={380}
                        buttonClassName="size-full"
                        className="size-full object-contain"
                      />
                    </div>
                  ) : null}
                  <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-body-regular-medium text-text-primary">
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
                    <div className="flex flex-col gap-1">
                      <span className="text-title-small-medium text-text-primary tabular-nums">
                        {formatMoney(order.slip.transferredMinor, currency)}
                      </span>
                      <span className="font-mono text-body-mini-regular wrap-anywhere text-text-tertiary">
                        {order.slip.reference} · {order.slip.transferredAt}
                      </span>
                      {order.qrBankName || order.qrAccountName ? (
                        <span className="text-body-mini-regular text-text-secondary">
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
                <>
                  <Separator />
                  <div className="flex items-center justify-between gap-3">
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
                </>
              ) : (txQuery.data?.length ?? 0) > 0 ? (
                <>
                  <Separator />
                  <div className="flex flex-col gap-2">
                    <span className="text-body-mini-medium text-text-secondary">
                      Payment timeline
                    </span>
                    <div className="divide-y divide-border-gray">
                      {(txQuery.data ?? []).map((tx) => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {formatFinanceMethodLabel(
                                tx.paymentOption ?? tx.provider ?? "aba_payway"
                              )}{" "}
                              · {tx.txType ?? "full"}
                            </span>
                            <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                              {tx.tranId || tx.status}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5">
                            <Badge
                              title={tx.status}
                              type={
                                tx.status === "succeeded"
                                  ? "green"
                                  : tx.status === "failed" ||
                                      tx.status === "rejected"
                                    ? "red"
                                    : "amber"
                              }
                              size="micro"
                            />
                            <span className="text-body-small-medium text-text-primary tabular-nums">
                              {formatMinor(tx.amountMinor, tx.currency)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </section>
          </div>

          <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-18 lg:col-span-4 lg:self-start">
            {hasAnyAction ? (
              <section className="flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-5">
                <h2 className="text-body-regular-medium text-text-primary">
                  Actions
                </h2>

                <div className="flex flex-col gap-2">
                  {showApproveActions ? (
                    <div className="flex flex-col gap-2">
                      <Button
                        type="button"
                        mode="primary"
                        iconStart="check"
                        className="w-full"
                        disabled={isOrderBusy && pendingAction !== "approve"}
                        loading={{ isLoading: pendingAction === "approve" }}
                        onClick={() =>
                          void runAction("approve", () =>
                            approveOrderPayment(order.id)
                          )
                        }
                      >
                        Approve payment
                      </Button>
                      <Button
                        type="button"
                        mode="secondary"
                        className="w-full"
                        disabled={isOrderBusy}
                        onClick={() => onRequestReject(order.id)}
                      >
                        Reject slip
                      </Button>
                    </div>
                  ) : null}

                  {showCodControls ? (
                    <div className="flex flex-col gap-2">
                      <Button
                        type="button"
                        mode={showApproveActions ? "secondary" : "primary"}
                        iconStart="check"
                        className="w-full"
                        disabled={
                          isOrderBusy && pendingAction !== "cod_collected"
                        }
                        loading={{
                          isLoading: pendingAction === "cod_collected",
                        }}
                        onClick={() =>
                          void runAction("cod_collected", () =>
                            updateOrderCodStatus(order.id, {
                              codStatus: "collected",
                            })
                          )
                        }
                      >
                        Mark cash collected
                      </Button>
                      <Button
                        type="button"
                        mode="secondary"
                        iconStart="x"
                        className="w-full"
                        disabled={isOrderBusy && pendingAction !== "cod_failed"}
                        loading={{ isLoading: pendingAction === "cod_failed" }}
                        onClick={() =>
                          void runAction("cod_failed", () =>
                            updateOrderCodStatus(order.id, {
                              codStatus: "failed",
                            })
                          )
                        }
                      >
                        Mark COD failed
                      </Button>
                    </div>
                  ) : null}

                  {showFulfillAction && nextStep ? (
                    <div className="flex flex-col gap-2">
                      {nextStep.next === "shipped" ? (
                        <Input
                          aria-label="Tracking number (optional)"
                          placeholder="Tracking # (optional, e.g. VET12345)"
                          value={trackingInput}
                          onChange={(event) =>
                            setTrackingInput(event.target.value)
                          }
                          inputClassName="font-mono"
                        />
                      ) : null}
                      <Button
                        type="button"
                        mode={
                          showApproveActions || showCodControls
                            ? "secondary"
                            : "primary"
                        }
                        iconStart="arrow-right"
                        className="w-full"
                        disabled={isOrderBusy && pendingAction !== "fulfill"}
                        loading={{ isLoading: pendingAction === "fulfill" }}
                        onClick={() =>
                          void runAction("fulfill", () =>
                            advanceOrderStatus(
                              order.id,
                              nextStep.next,
                              nextStep.next === "shipped" &&
                                trackingInput.trim()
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
                      <div className="flex items-center gap-2 pt-1 starting:scale-[0.98] starting:opacity-0 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none">
                        <Button
                          type="button"
                          mode="secondary"
                          className="flex-1"
                          disabled={isOrderBusy}
                          onClick={() => setConfirmingCancel(false)}
                        >
                          Keep order
                        </Button>
                        <Button
                          type="button"
                          mode="destructive"
                          iconStart="x"
                          className="flex-1"
                          disabled={isOrderBusy && pendingAction !== "cancel"}
                          loading={{ isLoading: pendingAction === "cancel" }}
                          onClick={() =>
                            void runAction("cancel", () =>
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
                        className="w-full text-text-secondary"
                        disabled={isOrderBusy}
                        onClick={() => setConfirmingCancel(true)}
                      >
                        Cancel order
                      </Button>
                    )
                  ) : null}
                </div>
              </section>
            ) : null}

            <section className="flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-5">
              <h2 className="text-body-regular-medium text-text-primary">
                Customer and delivery
              </h2>

              <div className="flex items-center gap-3">
                {safeCustomerAvatarUrl &&
                failedAvatarUrl !== safeCustomerAvatarUrl ? (
                  <LightboxImage
                    src={safeCustomerAvatarUrl}
                    alt={order.customerName}
                    width={36}
                    height={36}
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
                        <span>
                          {order.customerName === order.telegramHandle
                            ? "Open Telegram"
                            : order.telegramHandle}
                        </span>
                        <HugeiconsIcon
                          icon={LinkSquare02Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="size-3"
                        />
                      </a>
                    ) : order.telegramUserId ? (
                      <a
                        href={`tg://user?id=${order.telegramUserId}`}
                        className="inline-flex shrink-0 items-center gap-1 text-body-mini-medium text-blue-emphasis hover:underline"
                      >
                        <span>Message on Telegram</span>
                        <HugeiconsIcon
                          icon={LinkSquare02Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="size-3"
                        />
                      </a>
                    ) : null}
                  </div>
                  {order.telegramUserId ? (
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-body-mini-regular text-text-tertiary">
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

              <Separator />

              <div className="flex flex-col gap-2.5">
                {order.phone ? (
                  <a
                    href={`tel:${order.phone.replace(/\s+/g, "")}`}
                    className="inline-flex w-fit items-center gap-1.5 text-body-small-regular text-text-secondary transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:text-text-primary motion-reduce:transition-none"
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
                      <span className="wrap-anywhere leading-relaxed">
                        {order.address || order.deliveryLocation?.formattedEn}
                      </span>
                    </div>
                    {order.deliveryLocation?.coordinates ? (
                      <a
                        href={buildGoogleMapsUrl(
                          order.deliveryLocation.coordinates
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ms-5 inline-flex w-fit items-center gap-1 font-mono text-body-mini-regular text-blue-emphasis tabular-nums hover:underline"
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
                        className="inline-flex min-w-0 items-center gap-1 truncate font-mono text-blue-emphasis hover:underline"
                      >
                        <span className="truncate">{order.trackingNumber}</span>
                        <HugeiconsIcon
                          icon={LinkSquare02Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="size-3 shrink-0"
                        />
                      </a>
                    ) : (
                      <span className="truncate font-mono text-text-primary">
                        {order.trackingNumber}
                      </span>
                    )}
                  </div>
                ) : null}

                {order.trackingToken ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3 py-2 text-body-mini-regular">
                    <span className="text-text-secondary">Tracking link</span>
                    <button
                      type="button"
                      onClick={handleCopyTrackingLink}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-body-mini-medium text-blue-emphasis hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        key={copiedTracking ? "copied" : "copy"}
                        className="inline-flex items-center starting:scale-95 starting:opacity-0 starting:blur-xs transition-[opacity,transform,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
                      >
                        {copiedTracking ? (
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                            className="size-3 text-green-emphasis"
                          />
                        ) : (
                          <HugeiconsIcon
                            icon={Copy01Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                            className="size-3"
                          />
                        )}
                      </span>
                      <span>{copiedTracking ? "Copied" : "Copy link"}</span>
                    </button>
                  </div>
                ) : null}

                {!hasCustomerContact ? (
                  <p className="text-body-mini-regular text-text-tertiary">
                    Ordered directly in Telegram chat — no separate delivery
                    address submitted.
                  </p>
                ) : null}
              </div>
            </section>
          </aside>
        </div>
      </div>

      <OrderPrintDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        order={printableOrder}
        storeId={activeStore.id}
        printConfig={printSettingsQuery.data}
        defaultTemplate={printTemplate}
        canMarkPrinted={canMarkPrinted}
        canSendToChat={canSendToChat}
      />

      <ConfirmDialog
        open={refundOpen}
        onOpenChange={(nextOpen) => {
          if (pendingAction !== "refund") setRefundOpen(nextOpen)
        }}
        variant="destructive"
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
    </>
  )
}
