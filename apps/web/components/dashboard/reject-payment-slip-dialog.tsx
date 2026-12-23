"use client"

import * as React from "react"
import { RiCloseLine } from "@remixicon/react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import { useHangBong } from "@/components/dashboard/hangbong-provider"

export const REJECT_REASONS = [
  "Wrong amount",
  "Unclear screenshot",
  "Not received yet",
  "Duplicate slip",
] as const

export interface RejectPaymentSlipDialogProps {
  orderId: string | null
  orderNumber?: string
  onClose: () => void
}

export function RejectPaymentSlipDialog({
  orderId,
  orderNumber,
  onClose,
}: RejectPaymentSlipDialogProps) {
  const { rejectOrderPayment, isActionPending } = useHangBong()
  const [reason, setReason] = React.useState<string>(REJECT_REASONS[0])
  const [note, setNote] = React.useState("")
  const [rejecting, setRejecting] = React.useState(false)
  const rejectingRef = React.useRef(false)
  const [prevOrderId, setPrevOrderId] = React.useState<string | null>(orderId)

  if (prevOrderId !== orderId) {
    setPrevOrderId(orderId)
    if (orderId) {
      setReason(REJECT_REASONS[0])
      setNote("")
    }
  }

  const handleClose = React.useCallback(() => {
    if (rejectingRef.current) return
    onClose()
  }, [onClose])

  const handleConfirm = async () => {
    if (
      !orderId ||
      rejectingRef.current ||
      isActionPending(`order:${orderId}`)
    ) {
      return
    }
    const reasonText = note.trim() ? `${reason} — ${note.trim()}` : reason
    rejectingRef.current = true
    setRejecting(true)
    try {
      const ok = await rejectOrderPayment(orderId, reasonText)
      if (!ok) return
      setReason(REJECT_REASONS[0])
      setNote("")
      onClose()
    } finally {
      rejectingRef.current = false
      setRejecting(false)
    }
  }

  return (
    <Modal
      isOpen={Boolean(orderId)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose()
      }}
    >
      <ModalHeader
        title={
          orderNumber
            ? `Reject slip for #${orderNumber}`
            : "Reject payment slip"
        }
        description="The shopper will receive this reason in Telegram with a one-tap button to re-upload a valid slip."
      />
      <ModalBody className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {REJECT_REASONS.map((option) => {
            const active = reason === option
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => setReason(option)}
                className={cx(
                  "min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-body-medium transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none",
                  active
                    ? "border-transparent bg-status-blue-background text-accent-600"
                    : "border-border-button-default bg-background-full text-text-secondary hover:bg-background-secondary-default"
                )}
              >
                {option}
              </button>
            )
          })}
        </div>
        <Textarea
          label="Rejection note"
          value={note}
          placeholder="Optional details (e.g. transferred $5.50 instead of $6.50)"
          rows={3}
          onChange={(value) => setNote(value)}
          hint="Optional"
        />
      </ModalBody>
      <ModalFooter>
        <Button
          variant="secondary"
          size="small"
          type="button"
          disabled={rejecting}
          onClick={handleClose}
        >
          Cancel
        </Button>
        <LoadingButton
          variant="danger"
          size="small"
          leadingIcon={RiCloseLine}
          isLoading={rejecting}
          type="button"
          onClick={() => void handleConfirm()}
        >
          Confirm rejection
        </LoadingButton>
      </ModalFooter>
    </Modal>
  )
}
