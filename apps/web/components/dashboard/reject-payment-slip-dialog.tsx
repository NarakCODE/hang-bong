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
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { cn } from "@/lib/utils"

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
    if (!orderId || rejectingRef.current || isActionPending(`order:${orderId}`)) {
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
    <Dialog
      open={Boolean(orderId)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose()
      }}
    >
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        <DialogHeader divider>
          <div className="flex items-start justify-between gap-3">
            <DialogTitle>
              {orderNumber
                ? `Reject slip for #${orderNumber}`
                : "Reject payment slip"}
            </DialogTitle>
            <DialogCloseButton aria-disabled={rejecting || undefined} />
          </div>
          <DialogDescription>
            The shopper will receive this reason in Telegram with a one-tap
            button to re-upload a valid slip.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {REJECT_REASONS.map((option) => {
              const active = reason === option
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setReason(option)}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-body-small-medium transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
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
          <Textarea
            label="Rejection note"
            endLabel="Optional"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional details (e.g. transferred $5.50 instead of $6.50)"
            rows={3}
          />
        </DialogBody>
        <DialogFooter divider>
          <Button
            type="button"
            mode="secondary"
            disabled={rejecting}
            onClick={handleClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            mode="destructive"
            iconStart="x"
            loading={{ isLoading: rejecting }}
            onClick={() => void handleConfirm()}
          >
            Confirm rejection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
