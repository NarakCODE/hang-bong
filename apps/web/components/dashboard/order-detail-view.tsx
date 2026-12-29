"use client"

import * as React from "react"
import { formatMinor } from "@hangbong/contracts"
import { buildGoogleMapsUrl } from "@hangbong/location"
import {
  RiAnticlockwiseLine,
  RiArrowDownSLine,
  RiArrowLeftLine,
  RiArrowLeftSLine,
  RiArrowRightLine,
  RiArrowRightSLine,
  RiCheckLine,
  RiCloseLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiMapPinLine,
  RiPhoneLine,
  RiPrinterLine,
  RiWallet3Line,
  RiZoomInLine,
  RiZoomOutLine,
} from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Hint } from "@workspace/ui/components/base/tooltip/hint"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  ActionMenu,
  ActionMenuItem,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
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
  NAV_LABELS,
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
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { NETWORK_LABELS } from "@/lib/content-calendar"
import { ButtonNextLink } from "@/components/ui/links"
import { PersonAvatar } from "@/components/ui/person-avatar"

export const ORDER_STATUS_BADGE: Record<
  OrderStatus,
  { label: string; type: ChipTone }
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
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading order details"
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-12 sm:px-6 md:pt-8"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            <Skeleton style={{ width: "180px", height: "28px" }} />
            <Skeleton
              className="rounded-full"
              style={{ width: "96px", height: "22px" }}
            />
          </div>
          <Skeleton style={{ width: "280px", height: "14px" }} />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton
            className="rounded-md"
            style={{ width: "68px", height: "32px" }}
          />
          <Skeleton
            className="rounded-md"
            style={{ width: "84px", height: "32px" }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <div className="flex flex-col gap-4 rounded-2xl surface-card p-5">
            <Skeleton style={{ width: "64px", height: "16px" }} />
            {[0, 1].map((row) => (
              <div key={row} className="flex items-center gap-3 py-1">
                <Skeleton
                  className="shrink-0 rounded-lg"
                  style={{ width: "48px", height: "48px" }}
                />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton style={{ width: "55%", height: "14px" }} />
                  <Skeleton style={{ width: "35%", height: "12px" }} />
                </div>
                <Skeleton
                  className="shrink-0"
                  style={{ width: "64px", height: "14px" }}
                />
              </div>
            ))}
            <div className="flex flex-col gap-2 border-t border-border-button-default pt-3">
              <div className="flex justify-between">
                <Skeleton style={{ width: "64px", height: "13px" }} />
                <Skeleton style={{ width: "56px", height: "13px" }} />
              </div>
              <div className="flex justify-between">
                <Skeleton style={{ width: "48px", height: "15px" }} />
                <Skeleton style={{ width: "72px", height: "15px" }} />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl surface-card p-5">
            <Skeleton style={{ width: "72px", height: "16px" }} />
            <Skeleton
              className="rounded-xl"
              style={{ width: "100%", height: "180px" }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-4">
          <div className="flex flex-col gap-3 rounded-2xl surface-card p-5">
            <Skeleton style={{ width: "72px", height: "16px" }} />
            <Skeleton
              className="rounded-md"
              style={{ width: "100%", height: "36px" }}
            />
            <Skeleton
              className="rounded-md"
              style={{ width: "100%", height: "36px" }}
            />
          </div>
          <div className="flex flex-col gap-3 rounded-2xl surface-card p-5">
            <Skeleton style={{ width: "128px", height: "16px" }} />
            <div className="flex items-center gap-3">
              <Skeleton
                className="shrink-0 rounded-full"
                style={{ width: "36px", height: "36px" }}
              />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton style={{ width: "60%", height: "14px" }} />
                <Skeleton style={{ width: "45%", height: "12px" }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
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
    locale,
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
  const prevPaymentStatusRef = React.useRef<{
    id: string
    status: string
  } | null>(null)
  const trackingSyncKey = `${order.id}:${order.trackingNumber ?? ""}`
  const [prevTrackingSyncKey, setPrevTrackingSyncKey] =
    React.useState(trackingSyncKey)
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
  }, [
    activeStore.id,
    order.id,
    order.paymentStatus,
    order.status,
    printSettingsQuery.data?.autoPrint80mmOnPaid,
  ])

  const printableOrder = React.useMemo(
    () => buildPrintableOrderData(order, activeStore),
    [activeStore, order]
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
    toast.success(`Copied ${order.orderNumber}`)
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
    toast.success("Copied order tracking link")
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
      order.currency === "KHR"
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
      toast.warning("Enter a valid refund amount")
      return
    }
    const amountMinor =
      order.currency === "KHR" ? Math.round(num) : Math.round(num * 100)
    if (amountMinor <= 0 || amountMinor > progress.refundableMinor) {
      toast.warning("Refund amount exceeds refundable balance")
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
        <div className="flex flex-col gap-2">
          <ButtonNextLink
            variant="ghost"
            size="small"
            leadingIcon={RiArrowLeftLine}
            href="/dashboard/orders"
            className={cx(
              "-ml-2 self-start",
              locale === "km" && "leading-relaxed"
            )}
          >
            {NAV_LABELS[locale].orders}
          </ButtonNextLink>
          <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 text-title-1-medium wrap-anywhere text-text-primary tabular-nums">
                  Order #{order.orderNumber}
                </h1>
                <Hint label="Copy order number" placement="bottom">
                  <Button
                    variant="secondary"
                    size="small"
                    type="button"
                    aria-label="Copy order number"
                    onClick={handleCopyOrderNumber}
                    className="text-text-secondary hover:text-text-primary"
                  >
                    <span
                      key={copiedRef ? "copied" : "copy"}
                      className="inline-flex items-center transition-[opacity,transform,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:scale-95 starting:opacity-0 starting:blur-xs"
                    >
                      {copiedRef ? (
                        <RiCheckLine
                          aria-hidden="true"
                          className="size-3.5 text-status-lime-text"
                        />
                      ) : (
                        <RiFileCopyLine
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      )}
                    </span>
                  </Button>
                </Hint>
                <Chip variant="caption" color={chipColor(statusMeta.type)}>
                  {statusMeta.label}
                </Chip>
                {(order.printCount ?? 0) > 0 ? (
                  <Chip
                    variant="caption"
                    color="soft"
                  >{`Printed ×${order.printCount}`}</Chip>
                ) : order.status === "paid" || order.status === "preparing" ? (
                  <Chip variant="caption" color="yellow">
                    Unprinted
                  </Chip>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-body-2-regular text-text-secondary tabular-nums">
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
                    <span>
                      FX {order.exchangeRateKhr.toLocaleString("en-US")}៛
                    </span>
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
                  <Hint
                    label={
                      prevOrder
                        ? `Previous (#${prevOrder.orderNumber})`
                        : "First order"
                    }
                    placement="bottom"
                  >
                    <ButtonNextLink
                      variant="secondary"
                      size="small"
                      iconOnly
                      leadingIcon={RiArrowLeftSLine}
                      disabled={!prevOrder}
                      href={
                        prevOrder
                          ? `/dashboard/orders/${encodeURIComponent(prevOrder.id)}`
                          : "/dashboard/orders"
                      }
                      aria-label={
                        prevOrder
                          ? `Previous order #${prevOrder.orderNumber}`
                          : "Previous order"
                      }
                    />
                  </Hint>
                  <Hint
                    label={
                      nextOrder
                        ? `Next (#${nextOrder.orderNumber})`
                        : "Last order"
                    }
                    placement="bottom"
                  >
                    <ButtonNextLink
                      variant="secondary"
                      size="small"
                      iconOnly
                      leadingIcon={RiArrowRightSLine}
                      disabled={!nextOrder}
                      href={
                        nextOrder
                          ? `/dashboard/orders/${encodeURIComponent(nextOrder.id)}`
                          : "/dashboard/orders"
                      }
                      aria-label={
                        nextOrder
                          ? `Next order #${nextOrder.orderNumber}`
                          : "Next order"
                      }
                    />
                  </Hint>
                </div>
              ) : null}

              <ActionMenu
                aria-label="Print order"
                trigger={
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiPrinterLine}
                    trailingIcon={RiArrowDownSLine}
                    aria-label="Print order"
                  >
                    Print
                  </Button>
                }
              >
                {PRINT_TEMPLATE_OPTIONS.map((tpl) => (
                  <ActionMenuItem
                    key={tpl.id}
                    onAction={() => {
                      setPrintTemplate(tpl.id)
                      setPrintOpen(true)
                    }}
                    textValue={tpl.label}
                  >
                    {tpl.label}
                  </ActionMenuItem>
                ))}
              </ActionMenu>
            </div>
          </header>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
            {activeStage >= 0 ? (
              <section
                aria-label="Fulfillment progress"
                className="rounded-xl bg-background-secondary-default px-5 py-4"
              >
                <div className="grid grid-cols-4 gap-2">
                  {FULFILLMENT_STAGES.map((stage, idx) => {
                    const reached = idx <= activeStage
                    const isCurrent = idx === activeStage
                    return (
                      <div
                        key={stage.id}
                        className="flex min-w-0 flex-col gap-1.5"
                      >
                        <div
                          className={cx(
                            "h-1.5 w-full rounded-full transition-colors duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                            reached
                              ? order.status === "completed"
                                ? "bg-green-500"
                                : "bg-accent-500"
                              : "bg-separator-border"
                          )}
                        />
                        <span
                          className={cx(
                            "truncate text-caption-1-medium",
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

            <section className="flex flex-col rounded-2xl surface-card">
              <div className="flex items-baseline justify-between gap-2 px-5 pt-4 pb-3">
                <h2 className="text-headline-medium text-text-primary">
                  Items
                </h2>
                <span className="text-body-2-regular text-text-tertiary tabular-nums">
                  {new Intl.PluralRules("en-US").select(totalUnits) === "one"
                    ? `${totalUnits} unit`
                    : `${totalUnits} units`}
                </span>
              </div>

              <div className="divide-y divide-separator-border px-5">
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
                          buttonClassName="size-12 shrink-0 rounded-lg bg-background-secondary-default ring-1 ring-inset ring-border-button-default"
                          className="size-full object-cover"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-body-medium text-text-primary">
                          {item.name}
                        </p>
                        <p className="text-body-2-regular text-text-tertiary tabular-nums">
                          {item.variantTitle} · {item.quantity} ×{" "}
                          {formatMoney(
                            item.unitPriceMinor,
                            currency,
                            order.currency
                          )}
                        </p>
                        {item.itemNote?.trim() ? (
                          <p className="mt-0.5 text-body-2-medium text-status-yellow-text">
                            Note: {item.itemNote.trim()}
                          </p>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-end text-body-medium text-text-primary tabular-nums">
                        {formatMoney(
                          item.unitPriceMinor * item.quantity,
                          currency,
                          order.currency
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>

              <div className="flex flex-col gap-1.5 border-t border-border-button-default px-5 py-4">
                <div className="flex items-baseline justify-between gap-2 text-body-regular text-text-secondary">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {formatMoney(order.subtotalMinor, currency, order.currency)}
                  </span>
                </div>
                {order.fulfillmentMode ||
                order.deliveryProviderName ||
                order.deliveryZoneName ? (
                  <div className="flex items-baseline justify-between gap-3 text-body-regular text-text-secondary">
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
                <div className="flex items-baseline justify-between gap-2 text-body-regular text-text-secondary">
                  <span>Delivery</span>
                  <span className="tabular-nums">
                    {order.deliveryFeeCollectionMode === "pay_to_courier" &&
                    (order.courierPayableFeeMinor ?? 0) > 0
                      ? "Pay to courier"
                      : order.deliveryFeeMinor === 0
                        ? "Free"
                        : formatMoney(
                            order.deliveryFeeMinor,
                            currency,
                            order.currency
                          )}
                  </span>
                </div>
                {(order.courierPayableFeeMinor ?? 0) > 0 ? (
                  <div className="flex items-baseline justify-between gap-2 text-body-regular text-text-secondary">
                    <span>Courier-payable fee</span>
                    <span className="tabular-nums">
                      {formatMoney(
                        order.courierPayableFeeMinor ?? 0,
                        currency,
                        order.currency
                      )}
                    </span>
                  </div>
                ) : null}
                <div className="mt-1.5 flex items-baseline justify-between gap-2 border-t border-separator-border pt-2.5 text-headline-medium text-text-primary">
                  <span>Total</span>
                  <span className="text-title-3-medium tabular-nums">
                    {formatMoney(order.totalMinor, currency, order.currency)}
                  </span>
                </div>
                {(order.paidMinor !== undefined && order.paidMinor > 0) ||
                (order.refundedMinor !== undefined &&
                  order.refundedMinor > 0) ? (
                  <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 pt-0.5 text-body-2-medium tabular-nums">
                    {order.paidMinor !== undefined && order.paidMinor > 0 ? (
                      <span className="text-status-lime-text">
                        Paid{" "}
                        {formatMoney(order.paidMinor, currency, order.currency)}
                      </span>
                    ) : null}
                    {order.refundedMinor !== undefined &&
                    order.refundedMinor > 0 ? (
                      <span className="text-text-error-primary">
                        Refunded{" "}
                        {formatMoney(
                          order.refundedMinor,
                          currency,
                          order.currency
                        )}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </section>

            <section className="flex flex-col gap-4 rounded-2xl surface-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-headline-medium text-text-primary">
                  Payment
                </h2>
                {safeSlipImageUrl ? (
                  <Button
                    variant="secondary"
                    size="xs"
                    leadingIcon={slipExpanded ? RiZoomOutLine : RiZoomInLine}
                    type="button"
                    onClick={() => setSlipExpanded((prev) => !prev)}
                    className="w-32 justify-center"
                  >
                    {slipExpanded ? "Compact view" : "Expand slip"}
                  </Button>
                ) : null}
              </div>

              {order.paymentMethod === "wallet" ? (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-status-lime-background px-4 py-3 text-status-lime-text">
                  <div className="flex items-center gap-2">
                    <RiWallet3Line
                      aria-hidden="true"
                      className="size-4 shrink-0"
                    />
                    <span className="text-body-medium">
                      Settled instantly from customer wallet
                    </span>
                  </div>
                  <span className="text-body-medium tabular-nums">
                    {formatMoney(order.totalMinor, currency, order.currency)}
                  </span>
                </div>
              ) : order.slip ? (
                <div
                  className={cx(
                    "flex flex-col gap-4 rounded-xl bg-background-secondary-default p-4",
                    !slipExpanded && "sm:flex-row sm:items-start"
                  )}
                >
                  {safeSlipImageUrl ? (
                    <div
                      className={cx(
                        "shrink-0 overflow-hidden rounded-lg bg-background-full ring-1 ring-border-button-default transition-none ring-inset",
                        slipExpanded
                          ? "h-96 w-full sm:h-128"
                          : "h-56 w-full sm:w-52"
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
                      <span className="text-headline-medium text-text-primary">
                        {order.slip.bankName}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(order.slip.duplicateSlipCount ?? 0) > 0 ? (
                          <Chip
                            variant="caption"
                            color="yellow"
                          >{`Duplicate slip (${order.slip.duplicateSlipCount})`}</Chip>
                        ) : null}
                        <Chip
                          variant="caption"
                          color={
                            order.slip.transferredMinor === order.totalMinor
                              ? "lime"
                              : "rose"
                          }
                        >
                          {order.slip.transferredMinor === order.totalMinor
                            ? "Exact match"
                            : "Amount mismatch"}
                        </Chip>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-title-1-medium text-text-primary tabular-nums">
                        {formatMoney(
                          order.slip.transferredMinor,
                          currency,
                          order.currency
                        )}
                      </span>
                      <span className="font-mono text-body-2-regular wrap-anywhere text-text-tertiary">
                        {order.slip.reference} · {order.slip.transferredAt}
                      </span>
                      {order.qrBankName || order.qrAccountName ? (
                        <span className="text-body-2-regular text-text-secondary">
                          Store QR:{" "}
                          {[order.qrBankName, order.qrAccountName]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      ) : null}
                    </div>
                    {order.slip.verifiedAt ? (
                      <p className="text-body-2-medium text-status-lime-text">
                        Verified · {order.slip.verifiedAt}
                      </p>
                    ) : null}
                    {order.slip.rejectionReason ? (
                      <p className="text-body-2-medium text-text-error-primary">
                        Rejected: {order.slip.rejectionReason}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : order.status === "expired" ? (
                <div className="rounded-xl bg-background-secondary-default px-4 py-3 text-body-regular text-text-secondary">
                  Order was cancelled before payment completed.
                </div>
              ) : order.paymentMethod === "cod" ? (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-background-secondary-default px-4 py-3">
                  <span className="text-body-regular text-text-secondary">
                    Cash on delivery
                  </span>
                  <Chip
                    variant="caption"
                    color={
                      order.codStatus === "collected"
                        ? "lime"
                        : order.codStatus === "failed"
                          ? "rose"
                          : "yellow"
                    }
                  >
                    {order.codStatus === "collected"
                      ? "Collected"
                      : order.codStatus === "failed"
                        ? "Failed"
                        : "Unpaid"}
                  </Chip>
                </div>
              ) : order.paymentMethod === "aba_payway" ? (
                <div className="rounded-xl bg-background-secondary-default px-4 py-3 text-body-regular text-text-secondary">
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
                <div className="rounded-xl bg-background-secondary-default px-4 py-3 text-body-regular text-text-secondary">
                  Waiting for customer to scan KHQR and upload a transfer slip.
                </div>
              )}

              {txQuery.error ? (
                <>
                  <div
                    role="separator"
                    className="h-px w-full shrink-0 bg-separator-border"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-body-2-regular text-text-secondary">
                      Could not load payment timeline.
                    </span>
                    <Button
                      variant="secondary"
                      size="xs"
                      type="button"
                      onClick={() => void txQuery.refresh()}
                    >
                      Retry
                    </Button>
                  </div>
                </>
              ) : (txQuery.data?.length ?? 0) > 0 ? (
                <>
                  <div
                    role="separator"
                    className="h-px w-full shrink-0 bg-separator-border"
                  />
                  <div className="flex flex-col gap-2">
                    <span className="text-body-2-medium text-text-secondary">
                      Payment timeline
                    </span>
                    <div className="divide-y divide-separator-border">
                      {(txQuery.data ?? []).map((tx) => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-medium text-text-primary">
                              {formatFinanceMethodLabel(
                                tx.paymentOption ?? tx.provider ?? "aba_payway"
                              )}{" "}
                              · {tx.txType ?? "full"}
                            </span>
                            <span className="truncate font-mono text-body-2-regular text-text-tertiary">
                              {tx.tranId || tx.status}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5">
                            <Chip
                              variant="caption"
                              color={
                                tx.status === "succeeded"
                                  ? "lime"
                                  : tx.status === "failed" ||
                                      tx.status === "rejected"
                                    ? "rose"
                                    : "yellow"
                              }
                            >
                              {tx.status}
                            </Chip>
                            <span className="text-body-medium text-text-primary tabular-nums">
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
              <section className="flex flex-col gap-3 rounded-2xl surface-card p-5">
                <h2 className="text-headline-medium text-text-primary">
                  Actions
                </h2>

                <div className="flex flex-col gap-2">
                  {showApproveActions ? (
                    <div className="flex flex-col gap-2">
                      <LoadingButton
                        size="small"
                        leadingIcon={RiCheckLine}
                        isLoading={pendingAction === "approve"}
                        type="button"
                        disabled={isOrderBusy && pendingAction !== "approve"}
                        onClick={() =>
                          void runAction("approve", () =>
                            approveOrderPayment(order.id)
                          )
                        }
                        className="w-full"
                      >
                        Approve payment
                      </LoadingButton>
                      <Button
                        variant="secondary"
                        size="small"
                        type="button"
                        disabled={isOrderBusy}
                        onClick={() => onRequestReject(order.id)}
                        className="w-full"
                      >
                        Reject slip
                      </Button>
                    </div>
                  ) : null}

                  {showCodControls ? (
                    <div className="flex flex-col gap-2">
                      <LoadingButton
                        variant={showApproveActions ? "secondary" : "primary"}
                        size="small"
                        leadingIcon={RiCheckLine}
                        isLoading={pendingAction === "cod_collected"}
                        type="button"
                        disabled={
                          isOrderBusy && pendingAction !== "cod_collected"
                        }
                        onClick={() =>
                          void runAction("cod_collected", () =>
                            updateOrderCodStatus(order.id, {
                              codStatus: "collected",
                            })
                          )
                        }
                        className="w-full"
                      >
                        Mark cash collected
                      </LoadingButton>
                      <LoadingButton
                        variant="secondary"
                        size="small"
                        leadingIcon={RiCloseLine}
                        isLoading={pendingAction === "cod_failed"}
                        type="button"
                        disabled={isOrderBusy && pendingAction !== "cod_failed"}
                        onClick={() =>
                          void runAction("cod_failed", () =>
                            updateOrderCodStatus(order.id, {
                              codStatus: "failed",
                            })
                          )
                        }
                        className="w-full"
                      >
                        Mark COD failed
                      </LoadingButton>
                    </div>
                  ) : null}

                  {showFulfillAction && nextStep ? (
                    <div className="flex flex-col gap-2">
                      {nextStep.next === "shipped" ? (
                        <Input
                          aria-label="Tracking number (optional)"
                          placeholder="Tracking # (optional, e.g. VET12345)"
                          value={trackingInput}
                          onChange={(value) => setTrackingInput(value)}
                          inputClassName="font-mono"
                        />
                      ) : null}
                      <LoadingButton
                        variant={
                          showApproveActions || showCodControls
                            ? "secondary"
                            : "primary"
                        }
                        size="small"
                        leadingIcon={RiArrowRightLine}
                        isLoading={pendingAction === "fulfill"}
                        type="button"
                        disabled={isOrderBusy && pendingAction !== "fulfill"}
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
                        className="w-full"
                      >
                        {nextStep.label}
                      </LoadingButton>
                    </div>
                  ) : null}

                  {showRefundTrigger ? (
                    <Button
                      variant="secondary"
                      size="small"
                      leadingIcon={RiAnticlockwiseLine}
                      type="button"
                      disabled={isOrderBusy}
                      onClick={openRefundDialog}
                      className="w-full"
                    >
                      Refund
                    </Button>
                  ) : null}

                  {cancellable ? (
                    confirmingCancel ? (
                      <div className="flex items-center gap-2 pt-1 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:scale-[0.98] starting:opacity-0">
                        <Button
                          variant="secondary"
                          size="small"
                          type="button"
                          disabled={isOrderBusy}
                          onClick={() => setConfirmingCancel(false)}
                          className="flex-1"
                        >
                          Keep order
                        </Button>
                        <LoadingButton
                          variant="danger"
                          size="small"
                          leadingIcon={RiCloseLine}
                          isLoading={pendingAction === "cancel"}
                          type="button"
                          disabled={isOrderBusy && pendingAction !== "cancel"}
                          onClick={() =>
                            void runAction("cancel", () =>
                              advanceOrderStatus(order.id, "expired")
                            )
                          }
                          className="flex-1"
                        >
                          Confirm cancel
                        </LoadingButton>
                      </div>
                    ) : (
                      <Button
                        variant="secondary"
                        size="small"
                        type="button"
                        disabled={isOrderBusy}
                        onClick={() => setConfirmingCancel(true)}
                        className="w-full text-text-secondary"
                      >
                        Cancel order
                      </Button>
                    )
                  ) : null}
                </div>
              </section>
            ) : null}

            <section className="flex flex-col gap-3 rounded-2xl surface-card p-5">
              <h2 className="text-headline-medium text-text-primary">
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
                    buttonClassName="size-9 shrink-0 rounded-full bg-background-secondary-default ring-1 ring-inset ring-border-button-default"
                    className="size-full object-cover"
                  />
                ) : (
                  <PersonAvatar
                    name={order.customerName}
                    src={getUserAvatarUrl(
                      order.telegramUserId ||
                        order.telegramHandle ||
                        order.customerName
                    )}
                    size="lg"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-body-medium text-text-primary">
                      {order.customerName}
                    </span>
                    {order.telegramHandle ? (
                      <a
                        href={`https://t.me/${order.telegramHandle.replace(/^@/, "")}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-body-2-medium text-accent-600 hover:underline"
                      >
                        <span>
                          {order.customerName === order.telegramHandle
                            ? "Open Telegram"
                            : order.telegramHandle}
                        </span>
                        <RiExternalLinkLine
                          aria-hidden="true"
                          className="size-3"
                        />
                      </a>
                    ) : order.telegramUserId ? (
                      <a
                        href={`tg://user?id=${order.telegramUserId}`}
                        className="inline-flex shrink-0 items-center gap-1 text-body-2-medium text-accent-600 hover:underline"
                      >
                        <span>Message on Telegram</span>
                        <RiExternalLinkLine
                          aria-hidden="true"
                          className="size-3"
                        />
                      </a>
                    ) : null}
                  </div>
                  {order.telegramUserId ? (
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-body-2-regular text-text-tertiary">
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

              <div
                role="separator"
                className="h-px w-full shrink-0 bg-separator-border"
              />

              <div className="flex flex-col gap-2.5">
                {order.phone ? (
                  <a
                    href={`tel:${order.phone.replace(/\s+/g, "")}`}
                    className="inline-flex w-fit items-center gap-1.5 text-body-regular text-text-secondary transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:text-text-primary motion-reduce:transition-none"
                  >
                    <RiPhoneLine
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                    />
                    <span className="tabular-nums">{order.phone}</span>
                  </a>
                ) : null}

                {order.address || order.deliveryLocation ? (
                  <div className="flex flex-col gap-1 text-body-regular text-text-secondary">
                    <div className="flex items-start gap-1.5">
                      <RiMapPinLine
                        aria-hidden="true"
                        className="mt-0.5 size-3.5 shrink-0 text-text-tertiary"
                      />
                      <span className="leading-relaxed wrap-anywhere">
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
                        className="ms-5 inline-flex w-fit items-center gap-1 font-mono text-body-2-regular text-accent-600 tabular-nums hover:underline"
                      >
                        {`${order.deliveryLocation.coordinates.lat.toFixed(5)}, ${order.deliveryLocation.coordinates.lng.toFixed(5)}`}
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {order.note ? (
                  <p className="rounded-lg bg-background-secondary-default px-3 py-2 text-body-2-regular text-text-secondary">
                    {order.note}
                  </p>
                ) : null}

                {order.trackingNumber ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-background-secondary-default px-3 py-2 text-body-2-regular">
                    <span className="text-text-secondary">Tracking number</span>
                    {order.trackingUrl ? (
                      <a
                        href={order.trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 items-center gap-1 truncate font-mono text-accent-600 hover:underline"
                      >
                        <span className="truncate">{order.trackingNumber}</span>
                        <RiExternalLinkLine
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

                {order.sourcePost ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-background-secondary-default px-3 py-2 text-body-2-regular">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-caption-1-regular text-text-tertiary">
                        Source post
                      </span>
                      <span className="truncate text-body-2-medium text-text-primary">
                        {NETWORK_LABELS[order.sourcePost.network]}
                        {order.sourcePost.productName
                          ? ` · ${order.sourcePost.productName}`
                          : ""}
                      </span>
                    </div>
                    <ButtonNextLink
                      variant="link"
                      size="small"
                      href={
                        order.sourcePost.plannedPostId
                          ? `/dashboard/marketing?post=${encodeURIComponent(order.sourcePost.plannedPostId)}`
                          : "/dashboard/marketing?tab=posted"
                      }
                      className="shrink-0"
                    >
                      View post
                    </ButtonNextLink>
                  </div>
                ) : null}

                {order.trackingToken ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-background-secondary-default px-3 py-2 text-body-2-regular">
                    <span className="text-text-secondary">Tracking link</span>
                    <button
                      type="button"
                      onClick={handleCopyTrackingLink}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-body-2-medium text-accent-600 hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                    >
                      <span
                        key={copiedTracking ? "copied" : "copy"}
                        className="inline-flex items-center transition-[opacity,transform,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:scale-95 starting:opacity-0 starting:blur-xs"
                      >
                        {copiedTracking ? (
                          <RiCheckLine
                            aria-hidden="true"
                            className="size-3 text-status-lime-text"
                          />
                        ) : (
                          <RiFileCopyLine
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
                  <p className="text-body-2-regular text-text-tertiary">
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

      <ConfirmModal
        variant="danger"
        isOpen={refundOpen}
        onOpenChange={(nextOpen) => {
          if (pendingAction !== "refund") setRefundOpen(nextOpen)
        }}
        isLoading={pendingAction === "refund"}
        title={`Refund order #${order.orderNumber}?`}
        description={`Remaining refundable balance: ${formatMoney(progress.refundableMinor, order.currency)}.`}
        confirmLabel="Confirm refund"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmRefund()}
      >
        <div className="flex flex-col gap-3">
          <NumberInput
            id="refund-amount"
            label={`Refund amount (${order.currency})`}
            min={order.currency === "KHR" ? 1 : 0.01}
            step={order.currency === "KHR" ? "100" : "0.01"}
            value={refundAmountInput}
            onChange={(value) => setRefundAmountInput(value)}
            inputClassName="font-mono tabular-nums"
          />
          <Input
            id="refund-reason"
            label="Reason"
            placeholder="Customer requested cancellation"
            value={refundReason}
            onChange={(value) => setRefundReason(value)}
            hint="Optional"
          />
        </div>
      </ConfirmModal>
    </>
  )
}
