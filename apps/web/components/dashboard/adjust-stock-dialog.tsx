"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/ui/button"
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
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import type {
  ProductRecord,
  ProductVariant,
  StockAdjustmentReason,
} from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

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
  disablePortal = false,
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
  disablePortal?: boolean
}) {
  const [submitting, setSubmitting] = React.useState(false)

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !submitting) onClose()
      }}
    >
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        disablePortal={disablePortal}
        hasAccessibleTitle
        hasAccessibleDescription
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
      </DialogContent>
    </Dialog>
  )
}

function AdjustStockDialogBody({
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
      <DialogHeader divider>
        <div className="flex items-start justify-between gap-3">
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogCloseButton />
        </div>
        <DialogDescription
          title={`${target.product.name} · ${target.variant.title} (${target.variant.sku})`}
          className="line-clamp-2 min-w-0 wrap-anywhere"
        >
          {target.product.name} · {target.variant.title} ({target.variant.sku})
        </DialogDescription>
      </DialogHeader>
      <DialogBody scrollShadow className="flex min-w-0 flex-col gap-4">
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-bg-secondary p-3 text-center">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-mini-regular text-text-tertiary">
              On hand
            </span>
            <span className="truncate text-body-regular-medium text-text-primary tabular-nums">
              {currentOnHand.toLocaleString("en-US")}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-mini-regular text-text-tertiary">
              Reserved
            </span>
            <span className="truncate text-body-regular-medium text-text-secondary tabular-nums">
              −{currentReserved.toLocaleString("en-US")}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-mini-regular text-text-tertiary">
              Available
            </span>
            <span className="truncate text-body-regular-medium text-blue-emphasis tabular-nums">
              {currentAvailable.toLocaleString("en-US")}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span
            id="adjust-stock-direction-label"
            className="text-body-small-medium text-text-primary"
          >
            Adjustment type
          </span>
          <Dropdown.Root>
            <Dropdown.Trigger
              fullSizeAndButtonWithChevronToTheRight
              aria-label={`${direction === "add" ? "Add stock" : "Remove stock"} — stock adjustment direction`}
              className="w-full"
            >
              {direction === "add" ? "Add stock" : "Remove stock"}
            </Dropdown.Trigger>
            <Dropdown.Content fullWidth align="start">
              <Dropdown.RadioGroup
                value={direction}
                onValueChange={(next) =>
                  setDirection(next as "add" | "remove")
                }
              >
                <Dropdown.RadioItem value="add">Add stock</Dropdown.RadioItem>
                <Dropdown.RadioItem value="remove">
                  Remove stock
                </Dropdown.RadioItem>
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        </div>

        <Input
          label="Quantity"
          type="number"
          min={1}
          max={1_000_000}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />

        <div className="flex flex-col gap-1.5">
          <span className="text-body-small-medium text-text-primary">
            Reason
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ADJUSTMENT_REASONS.map((option) => {
              const active = reason === option
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setReason(option)}
                  className={cn(
                    "min-h-9 rounded-lg border px-3 py-1.5 text-body-small-medium transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                      : "border-border-gray bg-bg-primary text-text-secondary hover:bg-control-hover"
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
          contentClassName="max-h-36 overflow-y-auto"
          endLabel={
            <span className="tabular-nums">
              {note.length > 0 ? `${note.length} / 500` : "Optional"}
            </span>
          }
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Optional audit note (e.g. morning supplier delivery)"
          rows={2}
        />

        <Separator />

        <div className="flex items-center justify-between gap-2 text-body-small-medium">
          <span className="shrink-0 text-text-secondary">
            Resulting available stock
          </span>
          <span className="min-w-0 truncate text-right text-text-primary tabular-nums">
            {currentAvailable.toLocaleString("en-US")} →{" "}
            {resultingAvailable.toLocaleString("en-US")}
          </span>
        </div>
      </DialogBody>
      <DialogFooter divider className="flex-wrap">
        <Button
          type="button"
          mode="secondary"
          disabled={submitting}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="button"
          mode="primary"
          iconStart="check"
          disabled={parsedQty === 0}
          loading={{ isLoading: submitting }}
          onClick={() => void handleConfirm()}
        >
          Save adjustment
        </Button>
      </DialogFooter>
    </>
  )
}
