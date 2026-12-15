"use client"

import * as React from "react"
import { formatMinor } from "@hangbong/contracts"
import {
  Badge,
  Button,
  Caption,
  Cell,
  Input,
  Section,
} from "@telegram-apps/telegram-ui"

import { LightboxImage } from "@/components/ui/image-lightbox"
import type { OrderRecord } from "@/lib/api/schemas"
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

const BADGE_MODES = {
  green: "primary",
  amber: "secondary",
  red: "critical",
} as const

export function ActiveOrderSection({
  activeOrder,
  orderAction,
  onCheckPayment,
  onCancelOrder,
  onUploadSlip,
}: ActiveOrderSectionProps) {
  const safeKhqrUrl = toSafeMediaUrl(activeOrder.khqrImageUrl)
  const tone = getOrderStatusTone(activeOrder.status)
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
        : activeOrder.deliveryZoneName ?? null

  const sectionChildren: React.ReactElement[] = [
    <Cell
      key="summary"
      Component="div"
      readOnly
      multiline
      subtitle={
        <span className="flex flex-col gap-0.5 tabular-nums">
          <span>Total {activeOrder.totalLabel}</span>
          {carrierLabel ? <span>{carrierLabel}</span> : null}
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
            <span>
              Tracking:{" "}
              {activeOrder.trackingUrl ? (
                <a
                  href={activeOrder.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="select-text underline"
                >
                  {activeOrder.trackingNumber}
                </a>
              ) : (
                <span className="select-text">{activeOrder.trackingNumber}</span>
              )}
            </span>
          ) : null}
        </span>
      }
      after={
        <Badge
          type="number"
          mode={BADGE_MODES[tone]}
          className="m-0 shrink-0"
        >
          {formatOrderStatusLabel(activeOrder.status)}
        </Badge>
      }
    >
      <span className="select-text font-mono tabular-nums">
        {activeOrder.orderNumber}
      </span>
    </Cell>,
  ]

  if (safeKhqrUrl) {
    sectionChildren.push(
      <div
        key="khqr"
        className="flex flex-col items-center gap-2 px-4 py-3"
      >
        <div className="flex justify-center rounded-xl border border-border-gray bg-text-white p-3 text-text-black">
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
        <Caption level="1" className="text-center">
          {activeOrder.qrBankName
            ? `${activeOrder.qrBankName}${activeOrder.qrAccountName ? ` · ${activeOrder.qrAccountName}` : ""}`
            : "Scan with Bakong or your banking app to pay"}
        </Caption>
        {activeOrder.qrInstructions ? (
          <Caption level="2" className="text-center">
            {activeOrder.qrInstructions}
          </Caption>
        ) : null}
      </div>
    )
  }

  if (canUploadSlip) {
    sectionChildren.push(
      <div key="slip-upload" className="flex flex-col gap-2 px-4 py-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleFileChange}
        />
        {!slipOpen ? (
          <Button
            type="button"
            mode="bezeled"
            size="m"
            stretched
            disabled={orderAction !== null}
            loading={orderAction === "slip"}
            onClick={() => setSlipOpen(true)}
          >
            {activeOrder.status === "rejected"
              ? "Resubmit transfer slip"
              : "Upload transfer slip"}
          </Button>
        ) : (
          <div className="flex flex-col gap-2">
            <Input
              header="Transaction reference (optional)"
              enterKeyHint="next"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="ABA-20261206-12345"
              value={txRef}
              onChange={(event) => setTxRef(event.target.value)}
            />
            <Input
              header="Sender bank (optional)"
              enterKeyHint="done"
              autoCorrect="off"
              placeholder="ABA Bank"
              value={senderBank}
              onChange={(event) => setSenderBank(event.target.value)}
            />
            {fileError ? (
              <Caption level="1" className="hangbong-tma-tone-warning">
                {fileError}
              </Caption>
            ) : null}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                mode="filled"
                size="m"
                stretched
                loading={orderAction === "slip"}
                disabled={orderAction !== null}
                onClick={() => fileRef.current?.click()}
              >
                Choose screenshot & send
              </Button>
              <Button
                type="button"
                mode="outline"
                size="m"
                disabled={orderAction === "slip"}
                onClick={() => setSlipOpen(false)}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </div>
    )
  }

  sectionChildren.push(
    canCancel && confirmingCancel ? (
      <div
        key="actions"
        role="alert"
        className="flex flex-col gap-2.5 bg-red-muted-fill px-4 py-3"
      >
        <Caption level="1" className="text-red-emphasis">
          Cancel order #{activeOrder.orderNumber}? Reserved items will be
          released.
        </Caption>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            mode="outline"
            size="m"
            stretched
            disabled={orderAction === "cancel"}
            onClick={() => setConfirmingCancel(false)}
          >
            Keep order
          </Button>
          <Button
            type="button"
            mode="bezeled"
            size="m"
            stretched
            loading={orderAction === "cancel"}
            disabled={orderAction === "check"}
            className="border border-red-border bg-bg-primary text-red-emphasis"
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
      <div key="actions" className="flex items-center gap-2 px-4 py-3">
        <Button
          type="button"
          mode="filled"
          size="m"
          stretched
          disabled={orderAction === "cancel"}
          loading={orderAction === "check"}
          onClick={onCheckPayment}
        >
          Check payment
        </Button>
        {canCancel ? (
          <Button
            type="button"
            mode="outline"
            size="m"
            disabled={orderAction === "check"}
            loading={orderAction === "cancel"}
            className="text-red-emphasis"
            onClick={() => setConfirmingCancel(true)}
          >
            Cancel
          </Button>
        ) : null}
      </div>
    )
  )

  return <Section header="Active order">{sectionChildren}</Section>
}
