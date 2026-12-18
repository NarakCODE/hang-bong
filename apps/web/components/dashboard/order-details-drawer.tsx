"use client"

import * as React from "react"
import { DEFAULT_USD_TO_KHR_RATE, formatMinor } from "@hangbong/contracts"
import { buildGoogleMapsUrl } from "@hangbong/location"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  CopyIcon,
  MapPinIcon,
  PhoneIcon,
  PrinterIcon,
  RotateCcwIcon,
} from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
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
  type PrintTemplateId,
} from "@/components/pos/order-print-dialog"
import { useOrderTransactions, usePrintSettings } from "@/hooks"
import {
  buildPrintableOrderData,
  claimAutoPrintOrder,
  isDeviceAutoPrintEnabled,
} from "@/lib/order-documents"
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
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, Copy01Icon, LinkSquare02Icon, Wallet01Icon, ZoomInAreaIcon, ZoomOutAreaIcon } from "@hugeicons/core-free-icons";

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
  if (status === "paid" || (paymentMethod === "cod" && status === "pending_payment")) {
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
  const { activeStore, orders, currency, role } = useHangBong()
  const impersonation = useImpersonationSession()
  const printSettingsQuery = usePrintSettings(activeStore.id, undefined, {
    enabled: Boolean(activeStore.id && orderId),
  })
  const [printOpen, setPrintOpen] = React.useState(false)
  const [printTemplate, setPrintTemplate] =
    React.useState<PrintTemplateId>("receipt_80mm")

  const order = orderId ? (orders.find((o) => o.id === orderId) ?? null) : null
  const prevPaymentStatusRef = React.useRef<{ id: string; status: string } | null>(null)
  React.useEffect(() => {
    if (!order) {
      prevPaymentStatusRef.current = null
      return
    }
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
  }, [activeStore.id, printSettingsQuery.data?.autoPrint80mmOnPaid, order])
  const currentIndex = orderId ? orderIds.indexOf(orderId) : -1
  const hasPrev = currentIndex > 0
  const hasNext = currentIndex >= 0 && currentIndex < orderIds.length - 1

  const printableOrder = React.useMemo(() => {
    if (!order) return null
    return buildPrintableOrderData(order, activeStore, currency)
  }, [activeStore, currency, order])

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

    const drawerContent = <OrderDrawerBody key={order.id} orderId={order.id} />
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
        width: 600,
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
        width: 600,
        header: drawerHeader,
        content: drawerContent,
        footer: drawerFooter,
      })
    }
  }, [currentIndex, hasNext, hasPrev, order, orderIds])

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

  const canMarkPrinted =
    hasStorePermission(role, "orders:fulfill") && !impersonation
  const canSendToChat =
    hasStorePermission(role, "inbox:reply") && !impersonation

  return (
    <OrderPrintDialog
      open={printOpen}
      onOpenChange={setPrintOpen}
      order={printableOrder}
      storeId={activeStore.id}
      printConfig={printSettingsQuery.data}
      defaultTemplate={printTemplate}
      canMarkPrinted={canMarkPrinted}
      canSendToChat={canSendToChat}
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

export function OrderDrawerBody({ orderId }: { orderId: string }) {
  const { activeStore, orders, products, currency } = useHangBong()
  const impersonation = useImpersonationSession()
  const [copiedRef, setCopiedRef] = React.useState(false)
  const [slipExpanded, setSlipExpanded] = React.useState(false)
  const copyTimerRef = React.useRef<number | null>(null)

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
  const safeSlipImageUrl = !rawSlipUrl
    ? null
    : rawSlipUrl.startsWith("/api/stores/")
      ? impersonation?.id
        ? `${rawSlipUrl}?impersonationSessionId=${encodeURIComponent(impersonation.id)}`
        : rawSlipUrl
      : toSafeMediaUrl(rawSlipUrl)
  const safeCustomerAvatarUrl = toSafeMediaUrl(order?.customerAvatarUrl)
  const [failedAvatarUrl, setFailedAvatarUrl] = React.useState<string | null>(
    null
  )

  if (!order) return null

  const effectiveItems = order.items
  const effectiveSubtotalMinor = order.subtotalMinor
  const effectiveDeliveryFeeMinor = order.deliveryFeeMinor
  const effectiveTotalMinor = order.totalMinor

  const totalUnits = effectiveItems.reduce((sum, item) => sum + item.quantity, 0)
  const activeStage = stageIndex(order.status)
  const hasCustomerContact = Boolean(
    order.telegramHandle || order.phone || order.address || order.note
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
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <OrderDrawerStatusBadge orderId={order.id} />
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
          <button
            type="button"
            onClick={handleCopyOrderNumber}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-bg-primary ps-2 pe-2.5 font-mono text-body-mini-medium text-text-secondary transition-[background-color,color] duration-150 ease-out hover:bg-control-hover hover:text-text-primary active:bg-control-selected motion-reduce:transition-none"
          >
            <span
              key={copiedRef ? "copied" : "copy"}
              className="inline-flex items-center starting:scale-95 starting:opacity-0 starting:blur-xs transition-[opacity,transform,filter] duration-150 ease-out motion-reduce:transition-none"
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

        <div className="flex flex-col gap-0.5">
          <span className="text-body-mini-regular text-text-secondary">
            {new Intl.PluralRules("en-US").select(totalUnits) === "one"
              ? `${totalUnits} item`
              : `${totalUnits} items`}{" "}
            · {paymentMethodLabel(order.paymentMethod)}
          </span>
          <span className="text-title-small-medium text-text-primary tabular-nums">
            {formatMoney(effectiveTotalMinor, currency)}
          </span>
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
                    {stage.id === "shipped" && order.fulfillmentMode === "pickup"
                      ? "Ready for pickup"
                      : stage.label}
                  </span>
                </div>
              )
            })}
          </div>
        ) : null}
      </section>

      {/* Order line items */}
      <section className="flex flex-col gap-3">
        <h2 className="text-body-mini-medium text-text-secondary">Items</h2>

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
                  {item.itemNote?.trim() ? (
                    <p className="mt-0.5 text-body-mini-medium text-amber-emphasis">
                      Note: {item.itemNote.trim()}
                    </p>
                  ) : null}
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
                    <span>
                      {order.customerName === order.telegramHandle
                        ? "Open Telegram"
                        : order.telegramHandle}
                    </span>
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
              className="inline-flex w-fit items-center gap-1.5 text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary motion-reduce:transition-none"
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

          {order.trackingToken ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3 py-2 text-body-mini-regular">
              <span className="text-text-secondary">Customer tracking link</span>
              <button
                type="button"
                onClick={() => {
                  const url = `${window.location.origin}/track/${order.trackingToken}`
                  void navigator.clipboard?.writeText(url)
                  toast.success({ heading: "Copied order tracking link" })
                }}
                className="inline-flex cursor-pointer items-center gap-1 text-body-mini-medium text-blue-emphasis hover:underline"
              >
                <CopyIcon className="size-3" aria-hidden="true" />
                <span>Copy link</span>
              </button>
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
          <div className="mt-1 flex items-center justify-between gap-3 rounded-xl bg-bg-secondary px-3.5 py-2.5">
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
          <div className="mt-1 flex flex-col gap-2 rounded-xl bg-bg-secondary p-3.5">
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
  const trackingSyncKey = order ? `${order.id}:${order.trackingNumber ?? ""}` : ""
  const [prevTrackingSyncKey, setPrevTrackingSyncKey] = React.useState("")
  if (trackingSyncKey !== prevTrackingSyncKey) {
    setPrevTrackingSyncKey(trackingSyncKey)
    setTrackingInput(order?.trackingNumber ?? "")
  }
  if (!order) return null

  const canVerifyPayment = hasStorePermission(role, "orders:verify_payment")
  const canFulfill = hasStorePermission(role, "orders:fulfill")
  const canCancel = hasStorePermission(role, "orders:cancel")
  const canRefund = hasStorePermission(role, "finance:refund")
  const nextStep = nextFulfillmentStep(
    order.status,
    order.fulfillmentMode,
    order.paymentMethod
  )
  const cancellable =
    canCancel &&
    !["completed", "rejected", "expired", "refunded"].includes(order.status)

  const inferredPaidMinor =
    order.paidMinor ??
    (["paid", "preparing", "shipped", "ready_for_pickup", "completed"].includes(order.status)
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
