"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import { NumberField } from "@workspace/ui/components/base/number-field/number-field"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import {
  Popover,
  PopoverFooter,
  PopoverTrigger,
} from "@workspace/ui/components/base/popover/popover"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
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

export type AdjustStockConfirmFn = (input: {
  productId: string
  variantId: string
  delta: number
  reason: StockAdjustmentReason
  note?: string
}) => Promise<boolean>

function AdjustStockFields({
  formId,
  onHand,
  reserved,
  signedDelta,
  amount,
  direction,
  reason,
  note,
  submitting,
  onAmountChange,
  onDirectionChange,
  onReasonChange,
  onNoteChange,
  onSubmit,
}: {
  formId: string
  onHand: number
  reserved: number
  signedDelta: number
  amount: number
  direction: "add" | "remove"
  reason: StockAdjustmentReason
  note: string
  submitting: boolean
  onAmountChange: (value: number) => void
  onDirectionChange: (value: "add" | "remove") => void
  onReasonChange: (value: StockAdjustmentReason) => void
  onNoteChange: (value: string) => void
  onSubmit: (event: React.FormEvent) => void
}) {
  const nextOnHand = Math.max(reserved, onHand + signedDelta)
  return (
    <form
      id={formId}
      noValidate
      onSubmit={onSubmit}
      className="flex min-w-0 flex-col gap-3"
    >
      <Select
        label="Adjustment type"
        className="w-full"
        triggerClassName="w-full"
        popoverClassName="w-(--trigger-width)"
        selectedKey={direction}
        isDisabled={submitting}
        onSelectionChange={(key) => {
          if (key !== null) onDirectionChange(String(key) as "add" | "remove")
        }}
      >
        <SelectItem id="add" textValue="Add stock">
          Add stock
        </SelectItem>
        <SelectItem id="remove" textValue="Remove stock">
          Remove stock
        </SelectItem>
      </Select>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 text-body-2-regular">
          <span className="text-text-secondary">On hand</span>
          <span className="text-body-2-medium tabular-nums">
            <span
              className={
                signedDelta !== 0 ? "text-text-tertiary" : "text-text-primary"
              }
            >
              {onHand.toLocaleString("en-US")}
            </span>
            {signedDelta !== 0 ? (
              <>
                <span className="text-text-tertiary">{" → "}</span>
                <span className="text-text-primary">
                  {nextOnHand.toLocaleString("en-US")}
                </span>
              </>
            ) : null}
          </span>
        </div>
        <NumberField
          label="Quantity"
          minValue={0}
          maxValue={1_000_000}
          step={1}
          formatOptions={{ maximumFractionDigits: 0 }}
          value={amount}
          isDisabled={submitting}
          onChange={onAmountChange}
        />
      </div>

      <Select
        label="Reason"
        className="w-full"
        triggerClassName="w-full"
        popoverClassName="w-(--trigger-width)"
        selectedKey={reason}
        isDisabled={submitting}
        onSelectionChange={(key) => {
          if (key !== null) onReasonChange(String(key) as StockAdjustmentReason)
        }}
      >
        {ADJUSTMENT_REASONS.map((option) => (
          <SelectItem id={option} key={option} textValue={option}>
            {option}
          </SelectItem>
        ))}
      </Select>

      <LabeledField
        label="Note"
        action={
          <span className="text-body-2-regular text-text-tertiary">
            Optional
          </span>
        }
      >
        {(labelId) => (
          <Textarea
            aria-labelledby={labelId}
            maxLength={500}
            value={note}
            placeholder="Morning supplier delivery"
            rows={2}
            isDisabled={submitting}
            onChange={onNoteChange}
            hint={
              note.length > 0 ? (
                <span className="tabular-nums">{note.length} / 500</span>
              ) : undefined
            }
          />
        )}
      </LabeledField>
    </form>
  )
}

function useAdjustStockForm({
  target,
  onClose,
  onConfirm,
  onSubmittingChange,
}: {
  target: StockAdjustTarget
  onClose: () => void
  onConfirm: AdjustStockConfirmFn
  onSubmittingChange: (submitting: boolean) => void
}) {
  const [direction, setDirection] = React.useState<"add" | "remove">("add")
  const [amount, setAmount] = React.useState(0)
  const [reason, setReason] = React.useState<StockAdjustmentReason>("Restock")
  const [note, setNote] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const submittingRef = React.useRef(false)

  const parsedQty = Number.isFinite(amount)
    ? Math.min(1_000_000, Math.max(0, Math.trunc(amount)))
    : 0
  const signedDelta = direction === "add" ? parsedQty : -parsedQty
  const nextOnHand = Math.max(
    target.variant.reserved,
    target.variant.onHand + signedDelta
  )
  const hasChange = signedDelta !== 0 && nextOnHand !== target.variant.onHand

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!hasChange || submittingRef.current) return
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

  return {
    direction,
    setDirection,
    amount,
    setAmount,
    reason,
    setReason,
    note,
    setNote,
    submitting,
    hasChange,
    signedDelta,
    handleSubmit,
  }
}

function AdjustStockPopoverBody({
  target,
  onClose,
  onConfirm,
  onSubmittingChange,
}: {
  target: StockAdjustTarget
  onClose: () => void
  onConfirm: AdjustStockConfirmFn
  onSubmittingChange: (submitting: boolean) => void
}) {
  const formId = React.useId()
  const state = useAdjustStockForm({
    target,
    onClose,
    onConfirm,
    onSubmittingChange,
  })

  return (
    <>
      <AdjustStockFields
        formId={formId}
        onHand={target.variant.onHand}
        reserved={target.variant.reserved}
        signedDelta={state.signedDelta}
        amount={state.amount}
        direction={state.direction}
        reason={state.reason}
        note={state.note}
        submitting={state.submitting}
        onAmountChange={state.setAmount}
        onDirectionChange={state.setDirection}
        onReasonChange={state.setReason}
        onNoteChange={state.setNote}
        onSubmit={(event) => void state.handleSubmit(event)}
      />
      <PopoverFooter>
        <LoadingButton
          size="small"
          type="submit"
          form={formId}
          isLoading={state.submitting}
          disabled={!state.hasChange}
          className="w-full"
        >
          Save adjustment
        </LoadingButton>
      </PopoverFooter>
    </>
  )
}

export function AdjustStockPopover({
  product,
  variant,
  onConfirm,
  trigger,
  placement = "bottom end",
}: {
  product: ProductRecord
  variant: ProductVariant
  onConfirm: AdjustStockConfirmFn
  trigger: React.ReactNode
  placement?: React.ComponentProps<typeof Popover>["placement"]
}) {
  const [open, setOpen] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const submittingRef = React.useRef(false)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && submittingRef.current) return
    setOpen(nextOpen)
  }

  const handleSubmittingChange = (next: boolean) => {
    submittingRef.current = next
    setSubmitting(next)
  }

  return (
    <PopoverTrigger isOpen={open} onOpenChange={handleOpenChange}>
      {trigger}
      <Popover
        placement={placement}
        aria-label="Adjust stock"
        className="w-80"
      >
        {({ close }) => (
          <AdjustStockPopoverBody
            key={`${product.id}:${variant.id}`}
            target={{ product, variant }}
            onClose={() => {
              if (!submittingRef.current) close()
            }}
            onConfirm={onConfirm}
            onSubmittingChange={handleSubmittingChange}
          />
        )}
      </Popover>
    </PopoverTrigger>
  )
}

export function AdjustStockDialog({
  target,
  onClose,
  onConfirm,
}: {
  target: StockAdjustTarget | null
  onClose: () => void
  onConfirm: AdjustStockConfirmFn
}) {
  const [submitting, setSubmitting] = React.useState(false)

  return (
    <Modal
      isOpen={Boolean(target)}
      isDismissable={!submitting}
      isKeyboardDismissDisabled={submitting}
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
  onConfirm: AdjustStockConfirmFn
  onSubmittingChange: (submitting: boolean) => void
}) {
  const formId = React.useId()
  const state = useAdjustStockForm({
    target,
    onClose,
    onConfirm,
    onSubmittingChange,
  })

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
      <ModalBody className="min-w-0">
        <AdjustStockFields
          formId={formId}
          onHand={target.variant.onHand}
          reserved={target.variant.reserved}
          signedDelta={state.signedDelta}
          amount={state.amount}
          direction={state.direction}
          reason={state.reason}
          note={state.note}
          submitting={state.submitting}
          onAmountChange={state.setAmount}
          onDirectionChange={state.setDirection}
          onReasonChange={state.setReason}
          onNoteChange={state.setNote}
          onSubmit={(event) => void state.handleSubmit(event)}
        />
      </ModalBody>
      <ModalFooter className="flex-wrap">
        <Button
          variant="secondary"
          type="button"
          disabled={state.submitting}
          onClick={onClose}
        >
          Cancel
        </Button>
        <LoadingButton
          type="submit"
          form={formId}
          isLoading={state.submitting}
          disabled={!state.hasChange}
        >
          Save adjustment
        </LoadingButton>
      </ModalFooter>
    </>
  )
}
