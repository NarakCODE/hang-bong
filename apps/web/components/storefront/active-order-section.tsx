"use client"

import * as React from "react"
import { formatMinor } from "@hangbong/contracts"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { cx } from "@workspace/ui/utils/cx"
import { khmerLeading, ShopSection } from "@/components/storefront/shop-parts"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { StepSwap } from "@/components/ui/step-swap"
import type { OrderRecord } from "@/lib/api/schemas"
import { chipColor } from "@/lib/chip-color"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  formatOrderStatusLabel,
  getOrderStatusTone,
} from "@/lib/storefront-helpers"

interface ActiveOrderSectionProps {
  activeOrder: OrderRecord
  orderAction: "check" | "cancel" | "slip" | null
  onCheckPayment: () => void
  onCancelOrder: () => void
  onUploadSlip?: (input: {
    imageBase64: string
    contentType: "image/png" | "image/jpeg" | "image/webp"
    transactionRef?: string
    senderBankName?: string
  }) => Promise<void>
}

export function ActiveOrderSection({
  activeOrder,
  orderAction,
  onCheckPayment,
  onCancelOrder,
  onUploadSlip,
}: ActiveOrderSectionProps) {
  const safeKhqrUrl = toSafeMediaUrl(activeOrder.khqrImageUrl)
  const canCancel = activeOrder.status === "pending_payment"
  const canUploadSlip =
    Boolean(onUploadSlip) &&
    activeOrder.paymentMethod === "khqr_direct" &&
    (activeOrder.status === "pending_payment" ||
      activeOrder.status === "rejected" ||
      activeOrder.status === "awaiting_verification")
  const [slipOpen, setSlipOpen] = React.useState(false)
  const [confirmingCancel, setConfirmingCancel] = React.useState(false)
  const [txRef, setTxRef] = React.useState("")
  const [senderBank, setSenderBank] = React.useState("")
  const [fileError, setFileError] = React.useState<string | null>(null)
  const fileRef = React.useRef<HTMLInputElement | null>(null)

  const orderResetKey = `${activeOrder.id}:${activeOrder.status}`
  const [prevOrderResetKey, setPrevOrderResetKey] =
    React.useState(orderResetKey)
  if (orderResetKey !== prevOrderResetKey) {
    setPrevOrderResetKey(orderResetKey)
    setConfirmingCancel(false)
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file || !onUploadSlip) return
    if (
      file.type !== "image/png" &&
      file.type !== "image/jpeg" &&
      file.type !== "image/webp"
    ) {
      setFileError("Upload a PNG, JPEG, or WebP screenshot.")
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError("Screenshot must be 5 MB or smaller.")
      return
    }
    setFileError(null)
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : ""
      const comma = result.indexOf(",")
      const base64 = comma >= 0 ? result.slice(comma + 1) : result
      void onUploadSlip({
        imageBase64: base64,
        contentType: file.type as "image/png" | "image/jpeg" | "image/webp",
        transactionRef: txRef.trim() || undefined,
        senderBankName: senderBank.trim() || undefined,
      }).then(() => {
        setSlipOpen(false)
        setTxRef("")
        setSenderBank("")
      })
    }
    reader.onerror = () =>
      setFileError(
        "Could not read the screenshot. Choose another PNG, JPEG, or WebP image and try again."
      )
    reader.readAsDataURL(file)
  }

  const carrierLabel =
    activeOrder.fulfillmentMode === "pickup"
      ? "Store pickup"
      : activeOrder.deliveryProviderName
        ? `${activeOrder.deliveryProviderName}${activeOrder.deliveryRateName ? ` — ${activeOrder.deliveryRateName}` : ""}`
        : (activeOrder.deliveryZoneName ?? null)

  const isBusy = orderAction !== null

  return (
    <ShopSection>
      <div className="flex items-start justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-col gap-0.5 text-body-regular text-text-secondary tabular-nums">
          <span className="text-headline-semibold text-text-primary">
            {activeOrder.totalLabel}
          </span>
          {carrierLabel ? (
            <span className={khmerLeading(carrierLabel)}>{carrierLabel}</span>
          ) : null}
          {(activeOrder.courierPayableFeeMinor ?? 0) > 0 ? (
            <span>
              Pay to courier:{" "}
              {formatMinor(
                activeOrder.courierPayableFeeMinor ?? 0,
                activeOrder.currency
              )}
            </span>
          ) : null}
          {activeOrder.trackingNumber ? (
            <span className="wrap-break-word select-text">
              Tracking:{" "}
              {activeOrder.trackingUrl ? (
                <a
                  href={activeOrder.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-sm text-text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                >
                  {activeOrder.trackingNumber}
                </a>
              ) : (
                activeOrder.trackingNumber
              )}
            </span>
          ) : null}
        </div>
        <Chip
          variant="caption"
          color={chipColor(getOrderStatusTone(activeOrder.status))}
          className="shrink-0"
        >
          {formatOrderStatusLabel(activeOrder.status)}
        </Chip>
      </div>

      {safeKhqrUrl ? (
        <div className="flex flex-col items-center gap-2 px-4 py-4 text-center text-body-regular text-text-secondary">
          {/* Always dark on white, so phones can scan it in dark mode too. */}
          <div className="rounded-2xl border border-border-button-default bg-white p-3 text-black">
            <LightboxImage
              src={safeKhqrUrl}
              alt="KHQR payment code"
              width={220}
              height={220}
              surface="light"
              buttonClassName="size-52 rounded-md"
              className="size-full object-contain"
            />
          </div>
          <p className={khmerLeading(activeOrder.qrAccountName)}>
            {activeOrder.qrBankName
              ? `${activeOrder.qrBankName}${activeOrder.qrAccountName ? ` · ${activeOrder.qrAccountName}` : ""}`
              : "Scan with Bakong or your banking app to pay"}
          </p>
          {activeOrder.qrInstructions ? (
            <p
              className={cx(
                "text-body-2-regular text-pretty",
                khmerLeading(activeOrder.qrInstructions)
              )}
            >
              {activeOrder.qrInstructions}
            </p>
          ) : null}
        </div>
      ) : null}

      {canUploadSlip ? (
        <div className="px-4 py-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />
          <StepSwap
            activeKey={slipOpen ? "form" : "trigger"}
            variant="view"
          >
            {!slipOpen ? (
              <LoadingButton
                variant="secondary"
                className="w-full"
                disabled={isBusy && orderAction !== "slip"}
                isLoading={orderAction === "slip"}
                onClick={() => setSlipOpen(true)}
              >
                {activeOrder.status === "rejected"
                  ? "Resubmit transfer slip"
                  : "Upload transfer slip"}
              </LoadingButton>
            ) : (
              <div className="flex flex-col gap-3">
                <Input
                  label="Transaction reference"
                  hint="Optional"
                  enterKeyHint="next"
                  autoCorrect="off"
                  spellCheck="false"
                  placeholder="ABA-20261206-12345"
                  value={txRef}
                  onChange={setTxRef}
                />
                <Input
                  label="Sender bank"
                  hint="Optional"
                  enterKeyHint="done"
                  autoCorrect="off"
                  placeholder="ABA Bank"
                  value={senderBank}
                  onChange={setSenderBank}
                />
                {fileError ? (
                  <p
                    role="alert"
                    className="text-body-regular text-text-error-primary"
                  >
                    {fileError}
                  </p>
                ) : null}
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    disabled={orderAction === "slip"}
                    onClick={() => setSlipOpen(false)}
                  >
                    Close
                  </Button>
                  <LoadingButton
                    className="flex-1"
                    isLoading={orderAction === "slip"}
                    disabled={isBusy && orderAction !== "slip"}
                    onClick={() => fileRef.current?.click()}
                  >
                    Choose screenshot & send
                  </LoadingButton>
                </div>
              </div>
            )}
          </StepSwap>
        </div>
      ) : null}

      <div className="px-4 py-3">
        <StepSwap
          activeKey={canCancel && confirmingCancel ? "confirm" : "actions"}
          variant="view"
        >
          {canCancel && confirmingCancel ? (
            <div role="alert" className="flex flex-col gap-3">
              <p className="text-body-regular text-text-primary">
                Cancel order #{activeOrder.orderNumber}? Reserved items will be
                released.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  onClick={() => setConfirmingCancel(false)}
                >
                  Keep order
                </Button>
                <Button
                  variant="danger"
                  disabled={isBusy}
                  onClick={() => {
                    setConfirmingCancel(false)
                    onCancelOrder()
                  }}
                >
                  Cancel order
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              {canCancel ? (
                <LoadingButton
                  variant="secondary"
                  className="shrink-0"
                  disabled={isBusy && orderAction !== "cancel"}
                  isLoading={orderAction === "cancel"}
                  onClick={() => setConfirmingCancel(true)}
                >
                  Cancel
                </LoadingButton>
              ) : null}
              <LoadingButton
                className="flex-1"
                disabled={isBusy && orderAction !== "check"}
                isLoading={orderAction === "check"}
                onClick={onCheckPayment}
              >
                Check payment
              </LoadingButton>
            </div>
          )}
        </StepSwap>
      </div>
    </ShopSection>
  )
}
