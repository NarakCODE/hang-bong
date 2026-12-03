"use client"

import * as React from "react"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
  MapPinIcon,
  PhoneIcon,
  WalletIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  formatMoney,
  hasStorePermission,
  type OrderRecord,
  type OrderStatus,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"

export const ORDER_STATUS_BADGE: Record<
  OrderStatus,
  { label: string; type: BadgeType }
> = {
  awaiting_verification: { label: "Awaiting verification", type: "amber" },
  pending_qr: { label: "Pending QR", type: "gray" },
  paid: { label: "Paid", type: "green" },
  preparing: { label: "Preparing", type: "blue" },
  shipped: { label: "Out for delivery", type: "cyan" },
  completed: { label: "Completed", type: "green" },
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
  if (method === "khqr_dynamic") return "Automated Bakong KHQR"
  return "KHQR transfer slip"
}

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
  const { orders } = useHangBong()
  const order = orderId ? (orders.find((o) => o.id === orderId) ?? null) : null
  const currentIndex = orderId ? orderIds.indexOf(orderId) : -1
  const hasPrev = currentIndex > 0
  const hasNext = currentIndex >= 0 && currentIndex < orderIds.length - 1

  return (
    <Sheet open={Boolean(order)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 border-border-gray bg-bg-primary p-0 text-text-primary shadow-high duration-200 ease-out data-closed:duration-150 sm:max-w-lg"
      >
        {order ? (
          <>
            <SheetHeader className="shrink-0 border-b border-border-gray px-6 py-4">
              <div className="flex items-center justify-between gap-2 pr-8">
                <div className="flex min-w-0 items-center gap-2.5">
                  <SheetTitle className="truncate font-mono text-title-mini-medium text-text-primary tabular-nums">
                    Order #{order.orderNumber}
                  </SheetTitle>
                  <OrderDrawerStatusBadge orderId={order.id} />
                </div>
                {orderIds.length > 1 && currentIndex >= 0 ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      {currentIndex + 1} / {orderIds.length}
                    </span>
                    <Button
                      type="button"
                      mode="ghost"
                      size="micro"
                      disabled={!hasPrev}
                      aria-label="Previous order"
                      onClick={() => {
                        const prevId = orderIds[currentIndex - 1]
                        if (prevId) onSelectOrder(prevId)
                      }}
                    >
                      <ChevronLeftIcon aria-hidden="true" className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      mode="ghost"
                      size="micro"
                      disabled={!hasNext}
                      aria-label="Next order"
                      onClick={() => {
                        const nextId = orderIds[currentIndex + 1]
                        if (nextId) onSelectOrder(nextId)
                      }}
                    >
                      <ChevronRightIcon aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                ) : null}
              </div>
              <SheetDescription className="sr-only">
                Order details, line items, customer info, and payment status for{" "}
                {order.orderNumber}.
              </SheetDescription>
            </SheetHeader>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <OrderDrawerBody key={order.id} orderId={order.id} />
            </div>

            <div className="shrink-0 border-t border-border-gray bg-bg-primary px-6 py-4">
              <OrderDrawerFooter
                key={order.id}
                orderId={order.id}
                onRequestReject={onRequestReject}
              />
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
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
  const { orders, products, currency } = useHangBong()
  const [copiedRef, setCopiedRef] = React.useState(false)
  const [slipExpanded, setSlipExpanded] = React.useState(false)
  const copyTimerRef = React.useRef<number | null>(null)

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

  const safeSlipImageUrl = toSafeMediaUrl(order?.slipImageUrl)
  const safeCustomerAvatarUrl = toSafeMediaUrl(order?.customerAvatarUrl)
  const [failedAvatarUrl, setFailedAvatarUrl] = React.useState<string | null>(
    null
  )
  const customerInitials = React.useMemo(() => {
    const raw = (order?.customerName ?? "").replace(/^@/, "").trim()
    if (!raw) return "TG"
    const parts = raw.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      return `${Array.from(parts[0]!)[0] ?? ""}${Array.from(parts[1]!)[0] ?? ""}`.toUpperCase()
    }
    return Array.from(raw).slice(0, 2).join("").toUpperCase()
  }, [order?.customerName])

  if (!order) return null

  const totalUnits = order.items.reduce((sum, item) => sum + item.quantity, 0)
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
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-body-mini-regular text-text-secondary">
              {totalUnits} {totalUnits === 1 ? "item" : "items"} ·{" "}
              {paymentMethodLabel(order.paymentMethod)}
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {formatMoney(order.totalMinor, currency)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopyOrderNumber}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-bg-primary px-2.5 font-mono text-body-mini-medium text-text-secondary transition-[transform,background-color,color] duration-150 ease-out hover:bg-control-hover hover:text-text-primary active:scale-[0.97] motion-reduce:transition-none"
          >
            <span
              key={copiedRef ? "copied" : "copy"}
              className="inline-flex items-center starting:scale-95 starting:opacity-0 starting:blur-[2px] transition-[opacity,transform,filter] duration-150 ease-out motion-reduce:transition-none"
            >
              {copiedRef ? (
                <CheckIcon
                  aria-hidden="true"
                  className="size-3.5 text-green-emphasis"
                />
              ) : (
                <CopyIcon aria-hidden="true" className="size-3.5" />
              )}
            </span>
            <span>{order.orderNumber}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-mini-regular text-text-tertiary">
          <span>Placed {order.createdAt}</span>
          {order.paidAt ? <span>Paid {order.paidAt}</span> : null}
        </div>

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

      {/* Order line items */}
      <section className="flex flex-col gap-3">
        <h2 className="text-body-mini-medium text-text-secondary">
          Items
        </h2>
        <div className="divide-y divide-border-gray">
          {order.items.map((item) => {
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
              {formatMoney(order.subtotalMinor, currency)}
            </span>
          </div>
          <div className="flex items-baseline justify-between text-body-mini-regular text-text-secondary">
            <span>Delivery</span>
            <span className="tabular-nums">
              {order.deliveryFeeMinor === 0
                ? "Free"
                : formatMoney(order.deliveryFeeMinor, currency)}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between text-body-regular-medium text-text-primary">
            <span>Total</span>
            <span className="tabular-nums">
              {formatMoney(order.totalMinor, currency)}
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
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-bg-secondary text-body-mini-medium text-text-secondary ring-1 ring-inset ring-border"
              >
                {customerInitials}
              </span>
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
                    <ExternalLinkIcon aria-hidden="true" className="size-3" />
                  </a>
                ) : order.telegramUserId ? (
                  <a
                    href={`tg://user?id=${order.telegramUserId}`}
                    className="inline-flex shrink-0 items-center gap-1 text-body-mini-medium text-blue-emphasis hover:underline"
                  >
                    <span>Message on Telegram</span>
                    <ExternalLinkIcon aria-hidden="true" className="size-3" />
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

          {order.address ? (
            <div className="flex items-start gap-1.5 text-body-small-regular text-text-secondary">
              <MapPinIcon
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0 text-text-tertiary"
              />
              <span className="leading-relaxed">{order.address}</span>
            </div>
          ) : null}

          {order.note ? (
            <p className="rounded-lg bg-bg-secondary px-3 py-2 text-body-mini-regular text-text-secondary">
              {order.note}
            </p>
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
                  <ZoomOutIcon aria-hidden="true" />
                ) : (
                  <ZoomInIcon aria-hidden="true" />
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
              <WalletIcon aria-hidden="true" className="size-4 shrink-0" />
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
            <div className="flex flex-col gap-0.5">
              <span className="text-title-mini-medium text-text-primary tabular-nums">
                {formatMoney(order.slip.transferredMinor, currency)}
              </span>
              <span className="font-mono text-body-mini-regular text-text-tertiary">
                {order.slip.reference} · {order.slip.transferredAt}
              </span>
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
        ) : (
          <div className="rounded-xl bg-bg-secondary px-4 py-3 text-body-small-regular text-text-secondary">
            Waiting for customer to scan KHQR and upload a transfer slip.
          </div>
        )}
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
    role,
    orders,
    approveOrderPayment,
    advanceOrderStatus,
    isActionPending,
  } = useHangBong()
  const [confirmingCancel, setConfirmingCancel] = React.useState(false)
  const [pendingAction, setPendingAction] = React.useState<
    "approve" | "fulfill" | "cancel" | null
  >(null)
  const actionRef = React.useRef(false)

  const order = orders.find((o) => o.id === orderId)
  if (!order) return null

  const canVerifyPayment = hasStorePermission(role, "orders:verify_payment")
  const canFulfill = hasStorePermission(role, "orders:fulfill")
  const canCancel = hasStorePermission(role, "orders:cancel")
  const nextStep = nextFulfillmentStep(order.status)
  const cancellable =
    canCancel && !["completed", "rejected", "expired"].includes(order.status)
  const isOrderBusy =
    pendingAction !== null || isActionPending(`order:${order.id}`)

  const runFooterAction = async (
    action: "approve" | "fulfill" | "cancel",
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
    } finally {
      actionRef.current = false
      setPendingAction(null)
    }
  }

  return (
    <div className="flex w-full flex-col gap-2">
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
        <Button
          type="button"
          mode="primary"
          iconStart="arrow-right"
          className="w-full"
          disabled={isOrderBusy && pendingAction !== "fulfill"}
          loading={{ isLoading: pendingAction === "fulfill" }}
          onClick={() =>
            void runFooterAction("fulfill", () =>
              advanceOrderStatus(order.id, nextStep.next)
            )
          }
        >
          {nextStep.label}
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
    </div>
  )
}
