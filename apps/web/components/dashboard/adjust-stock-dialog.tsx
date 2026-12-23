"use client"

import * as React from "react"
import { RiCheckLine } from "@remixicon/react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import type {
  ProductRecord,
  ProductVariant,
  StockAdjustmentReason,
} from "@/lib/hangbong-types"

const ADJUSTMENT_REASONS: StockAdjustmentReason[] = [
  "Restock",
  "Damaged",
  "Recount",
  "Return",
]

export type StockAdjustTarget = {
  product: ProductRecord
  variant: ProductVariant
}

export function AdjustStockDialog({
  target,
  onClose,
  onConfirm,
}: {
  target: StockAdjustTarget | null
  onClose: () => void
  onConfirm: (input: {
    productId: string
    variantId: string
    delta: number
    reason: StockAdjustmentReason
    note?: string
  }) => Promise<boolean>
}) {
  const [submitting, setSubmitting] = React.useState(false)

  return (
    <Modal
      isOpen={Boolean(target)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !submitting) onClose()
      }}
    >
      {target ? (
        <AdjustStockDialogBody
          key={`${target.product.id}:${target.variant.id}`}
          target={target}
          onClose={onClose}
          onConfirm={onConfirm}
          onSubmittingChange={setSubmitting}
        />
      ) : null}
    </Modal>
  )
}

export function AdjustStockDialogBody({
  target,
  onClose,
  onConfirm,
  onSubmittingChange,
}: {
  target: StockAdjustTarget
  onClose: () => void
  onConfirm: (input: {
    productId: string
    variantId: string
    delta: number
    reason: StockAdjustmentReason
    note?: string
  }) => Promise<boolean>
  onSubmittingChange: (submitting: boolean) => void
}) {
  const [direction, setDirection] = React.useState<"add" | "remove">("add")
  const [amount, setAmount] = React.useState("10")
  const [reason, setReason] = React.useState<StockAdjustmentReason>("Restock")
  const [note, setNote] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const submittingRef = React.useRef(false)

  const parsedQty = Math.min(
    1_000_000,
    Math.max(0, Number.parseInt(amount, 10) || 0)
  )
  const signedDelta = direction === "add" ? parsedQty : -parsedQty
  const currentOnHand = target.variant.onHand
  const currentReserved = target.variant.reserved
  const currentAvailable = Math.max(0, currentOnHand - currentReserved)
  const resultingOnHand = Math.max(currentReserved, currentOnHand + signedDelta)
  const resultingAvailable = Math.max(0, resultingOnHand - currentReserved)

  const handleConfirm = async () => {
    if (parsedQty === 0 || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    onSubmittingChange(true)
    try {
      const ok = await onConfirm({
        productId: target.product.id,
        variantId: target.variant.id,
        delta: signedDelta,
        reason,
        note: note.trim() || undefined,
      })
      if (ok) onClose()
    } finally {
      submittingRef.current = false
      setSubmitting(false)
      onSubmittingChange(false)
    }
  }

  return (
    <>
      <ModalHeader
        title="Adjust stock"
        description={
          <span className="line-clamp-2 min-w-0 wrap-anywhere">
            {target.product.name} · {target.variant.title} ({target.variant.sku}
            )
          </span>
        }
      />
      <ModalBody className="flex min-w-0 flex-col gap-4">
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-background-secondary-default p-3 text-center">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-2-regular text-text-tertiary">
              On hand
            </span>
            <span className="truncate text-headline-medium text-text-primary tabular-nums">
              {currentOnHand.toLocaleString("en-US")}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-2-regular text-text-tertiary">
              Reserved
            </span>
            <span className="truncate text-headline-medium text-text-secondary tabular-nums">
              −{currentReserved.toLocaleString("en-US")}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-2-regular text-text-tertiary">
              Available
            </span>
            <span className="truncate text-headline-medium text-accent-600 tabular-nums">
              {currentAvailable.toLocaleString("en-US")}
            </span>
          </div>
        </div>

        <Select
          label="Adjustment type"
          className="w-full"
          selectedKey={direction}
          onSelectionChange={(key) => {
            const next = String(key)
            setDirection(next as "add" | "remove")
          }}
        >
          <SelectItem id="add">Add stock</SelectItem>
          <SelectItem id="remove">Remove stock</SelectItem>
        </Select>

        <NumberInput
          label="Quantity"
          min={1}
          max={1_000_000}
          value={amount}
          onChange={(value) => setAmount(value)}
        />

        <div className="flex flex-col gap-1.5">
          <span className="text-body-medium text-text-primary">Reason</span>
          <div className="flex flex-wrap gap-1.5">
            {ADJUSTMENT_REASONS.map((option) => {
              const active = reason === option
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setReason(option)}
                  className={cx(
                    "min-h-9 rounded-2lg border px-3 py-1.5 text-body-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                    active
                      ? "border-transparent bg-button-ghost-background text-button-ghost-foreground"
                      : "border-border-button-default bg-background-full text-text-secondary hover:bg-background-secondary-default"
                  )}
                >
                  {option}
                </button>
              )
            })}
          </div>
        </div>

        <Textarea
          label="Audit note"
          maxLength={500}
          value={note}
          placeholder="Optional audit note (e.g. morning supplier delivery)"
          rows={2}
          onChange={(value) => setNote(value)}
          hint={
            <span className="tabular-nums">
              {note.length > 0 ? `${note.length} / 500` : "Optional"}
            </span>
          }
        />

        <div
          role="separator"
          className="h-px w-full shrink-0 bg-separator-border"
        />

        <div className="flex items-center justify-between gap-2 text-body-medium">
          <span className="shrink-0 text-text-secondary">
            Resulting available stock
          </span>
          <span className="min-w-0 truncate text-right text-text-primary tabular-nums">
            {currentAvailable.toLocaleString("en-US")} →{" "}
            {resultingAvailable.toLocaleString("en-US")}
          </span>
        </div>
      </ModalBody>
      <ModalFooter className="flex-wrap">
        <Button
          variant="secondary"
          size="small"
          type="button"
          disabled={submitting}
          onClick={onClose}
        >
          Cancel
        </Button>
        <LoadingButton
          size="small"
          leadingIcon={RiCheckLine}
          isLoading={submitting}
          type="button"
          disabled={parsedQty === 0}
          onClick={() => void handleConfirm()}
        >
          Save adjustment
        </LoadingButton>
      </ModalFooter>
    </>
  )
}
