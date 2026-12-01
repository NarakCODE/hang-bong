"use client"

import * as React from "react"
import { Button, Caption, Cell, Section } from "@telegram-apps/telegram-ui"

import { LightboxImage } from "@/components/ui/image-lightbox"
import type { OrderRecord } from "@/lib/api/schemas"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  formatOrderStatusLabel,
  getOrderStatusTone,
} from "@/lib/storefront-helpers"
import { cn } from "@/lib/utils"

interface ActiveOrderSectionProps {
  activeOrder: OrderRecord
  orderAction: "check" | "cancel" | null
  onCheckPayment: () => void
  onCancelOrder: () => void
}

const STATUS_TONE_CLASSES = {
  green: "bg-green-muted-fill text-green-emphasis",
  amber: "bg-amber-muted-fill text-amber-emphasis",
  red: "bg-red-muted-fill text-red-emphasis",
} as const

export function ActiveOrderSection({
  activeOrder,
  orderAction,
  onCheckPayment,
  onCancelOrder,
}: ActiveOrderSectionProps) {
  const safeKhqrUrl = toSafeMediaUrl(activeOrder.khqrImageUrl)
  const tone = getOrderStatusTone(activeOrder.status)
  const canCancel =
    activeOrder.status === "pending_payment" ||
    activeOrder.status === "pending_qr"

  const sectionChildren: React.ReactElement[] = [
    <Cell
      key="summary"
      Component="div"
      readOnly
      multiline
      subtitle={
        <span className="tabular-nums">Total {activeOrder.totalLabel}</span>
      }
      after={
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-0.5 text-body-mini-medium",
            STATUS_TONE_CLASSES[tone]
          )}
        >
          {formatOrderStatusLabel(activeOrder.status)}
        </span>
      }
    >
      <span className="font-mono tabular-nums">{activeOrder.orderNumber}</span>
    </Cell>,
  ]

  if (safeKhqrUrl) {
    sectionChildren.push(
      <div
        key="khqr"
        className="flex flex-col items-center gap-2 px-4 py-3"
      >
        <div className="hangbong-tma-khqr-surface flex justify-center rounded-xl bg-text-white p-3 text-text-black">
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
        <Caption level="1" className="hangbong-tma-hint text-center">
          Scan with Bakong or your banking app to pay
        </Caption>
      </div>
    )
  }

  sectionChildren.push(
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
          onClick={onCancelOrder}
        >
          Cancel
        </Button>
      ) : null}
    </div>
  )

  return <Section header="Active order">{sectionChildren}</Section>
}
