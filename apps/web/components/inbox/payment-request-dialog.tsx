"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type InboxConversation,
  type InboxMessage,
  type PaymentRequest,
} from "@hangbong/contracts"
import {
  RiCheckLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiQrCodeLine,
} from "@remixicon/react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import {
  Button,
  ButtonLink,
} from "@workspace/ui/components/base/buttons/button"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Input } from "@workspace/ui/components/base/input/input"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { toast } from "@/lib/toast"
import {
  buildPublicPayUrl,
  parseMinorAmountInput,
} from "@/lib/chat-commerce-state"
import { runServerAction, useStoreQrAccounts } from "@/hooks"
import { createStorePaymentRequest } from "@/lib/api/chat-commerce"
import type { InboxCustomerOrderSummary } from "@/lib/api/inbox"
import type { Locale } from "@/lib/hangbong-types"

const EXPIRY_PRESETS = [
  { minutes: "15", label: "15 minutes" },
  { minutes: "30", label: "30 minutes" },
  { minutes: "60", label: "1 hour" },
  { minutes: "1440", label: "24 hours" },
] as const

interface PaymentRequestDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  conversationId: string | null
  storeCurrency: Currency
  orders: readonly InboxCustomerOrderSummary[]
  locale: Locale
  impersonationSessionId?: string
  initialAmount?: string
  initialNote?: string
  initialCurrency?: Currency
  initialTitle?: string
  onCreated: (result: {
    paymentRequest: PaymentRequest
    message: InboxMessage | null
    conversation: InboxConversation | null
  }) => void
}

export function PaymentRequestDialog({
  open,
  onOpenChange,
  ...props
}: PaymentRequestDialogProps) {
  const [submitting, setSubmitting] = React.useState(false)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && submitting) return
    onOpenChange(nextOpen)
  }

  return (
    <Modal isOpen={open} onOpenChange={handleOpenChange}>
      {open ? (
        <PaymentRequestDialogBody
          key={props.conversationId ?? "none"}
          {...props}
          submitting={submitting}
          setSubmitting={setSubmitting}
          onClose={() => handleOpenChange(false)}
        />
      ) : null}
    </Modal>
  )
}

function PaymentRequestDialogBody({
  storeId,
  conversationId,
  storeCurrency,
  orders,
  locale,
  impersonationSessionId,
  initialAmount,
  initialNote,
  initialCurrency,
  initialTitle,
  onCreated,
  submitting,
  setSubmitting,
  onClose,
}: Omit<PaymentRequestDialogProps, "open" | "onOpenChange"> & {
  submitting: boolean
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>
  onClose: () => void
}) {
  const payableOrders = React.useMemo(
    () =>
      orders.filter(
        (order) =>
          order.status === "pending_payment" ||
          order.status === "awaiting_verification"
      ),
    [orders]
  )

  const [mode, setMode] = React.useState<"custom" | "order">("custom")
  const [selectedOrderId, setSelectedOrderId] = React.useState<string>(
    () => payableOrders[0]?.id ?? ""
  )
  const [title, setTitle] = React.useState(() => {
    const explicitTitle = initialTitle?.trim()
    if (explicitTitle) return explicitTitle
    const noteText = initialNote?.trim()
    if (noteText) return noteText
    if (initialAmount?.trim()) {
      return locale === "km" ? "ការទូទាត់ KHQR" : "KHQR payment"
    }
    return ""
  })
  const [currency, setCurrency] = React.useState<Currency>(
    () => initialCurrency ?? storeCurrency
  )
  const [amountInput, setAmountInput] = React.useState(
    () => initialAmount?.trim() ?? ""
  )
  const [expiryMinutes, setExpiryMinutes] = React.useState<string>("15")
  const [note, setNote] = React.useState(() => initialNote?.trim() ?? "")
  const [formError, setFormError] = React.useState<string | null>(null)
  const submittingRef = React.useRef(false)
  const [createdResult, setCreatedResult] =
    React.useState<PaymentRequest | null>(null)
  const [copied, setCopied] = React.useState(false)

  const selectedOrder = React.useMemo(
    () => payableOrders.find((order) => order.id === selectedOrderId) ?? null,
    [payableOrders, selectedOrderId]
  )

  const qrAccountsQuery = useStoreQrAccounts(storeId, {
    activeOnly: true,
    impersonationSessionId,
  })
  const activeQrAccounts = React.useMemo(
    () => qrAccountsQuery.data ?? [],
    [qrAccountsQuery.data]
  )
  const [selectedQrId, setSelectedQrId] = React.useState<string>("auto")

  const matchingQrAccounts = React.useMemo(() => {
    const targetCurrency =
      mode === "order" && selectedOrder
        ? selectedOrder.currency === "KHR"
          ? "KHR"
          : "USD"
        : currency
    const exact = activeQrAccounts.filter(
      (qr) => qr.currency === targetCurrency
    )
    return exact.length > 0 ? exact : activeQrAccounts
  }, [activeQrAccounts, currency, mode, selectedOrder])

  const selectedQrAccount = React.useMemo(
    () =>
      selectedQrId === "auto"
        ? null
        : (activeQrAccounts.find((qr) => qr.id === selectedQrId) ?? null),
    [activeQrAccounts, selectedQrId]
  )

  const handleModeChange = (nextMode: "custom" | "order") => {
    setMode(nextMode)
    setFormError(null)
    if (nextMode === "order" && selectedOrder && !title.trim()) {
      setTitle(`Order #${selectedOrder.orderNumber}`)
    }
  }

  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId)
    const found = payableOrders.find((o) => o.id === orderId)
    if (found) {
      setTitle(`Order #${found.orderNumber}`)
    }
  }

  const createdPayUrl = React.useMemo(() => {
    if (!createdResult) return ""
    const origin = typeof window !== "undefined" ? window.location.origin : ""
    return buildPublicPayUrl(origin, createdResult.publicToken)
  }, [createdResult])

  const handleCopyLink = () => {
    if (!createdPayUrl) return
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(createdPayUrl)
    }
    setCopied(true)
    toast.success("Payment link copied")
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submittingRef.current) return

    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setFormError("Enter a payment title.")
      return
    }

    let amountMinor: number | undefined
    if (mode === "custom") {
      const parsed = parseMinorAmountInput(amountInput, currency)
      if (parsed === null || parsed <= 0) {
        setFormError(
          currency === "KHR"
            ? "Enter a positive whole KHR amount (for example 18000)."
            : "Enter a positive USD amount (for example 12.50)."
        )
        return
      }
      amountMinor = parsed
    } else if (!selectedOrder) {
      setFormError("Select an unpaid order.")
      return
    }

    setFormError(null)
    submittingRef.current = true
    setSubmitting(true)
    try {
      const res = await runServerAction(() =>
        createStorePaymentRequest(
          storeId,
          {
            conversationId: conversationId ?? undefined,
            orderId: mode === "order" ? selectedOrder?.id : undefined,
            title: cleanTitle,
            amountMinor: mode === "custom" ? amountMinor : undefined,
            currency: mode === "custom" ? currency : undefined,
            expiresInMinutes: Number(expiryMinutes) || 15,
            note: note.trim() || undefined,
            qrAccountId: selectedQrAccount?.id,
          },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        setFormError(res.message)
        return
      }

      onCreated(res.data)
      setCreatedResult(res.data.paymentRequest)
      if (typeof window !== "undefined" && navigator.clipboard) {
        const url = buildPublicPayUrl(
          window.location.origin,
          res.data.paymentRequest.publicToken
        )
        void navigator.clipboard.writeText(url)
      }
      toast.success(
        res.data.message
          ? "KHQR payment request sent to chat"
          : "KHQR payment link created — copy link to share"
      )
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const activeExpiryLabel =
    EXPIRY_PRESETS.find((preset) => preset.minutes === expiryMinutes)?.label ??
    "15 minutes"

  return (
    <>
      <ModalHeader
        title="Request KHQR payment"
        description="Generate a KHQR payment card and status link, and send it directly to this customer thread."
      />

      {createdResult ? (
        <>
          <ModalBody className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5 rounded-lg bg-background-secondary-default p-3.5">
              <span className="text-body-medium text-text-primary">
                {createdResult.title}
              </span>
              <span className="text-title-3-medium text-text-primary tabular-nums">
                {formatMinor(createdResult.amountMinor, createdResult.currency)}
              </span>
              <span className="truncate font-mono text-body-2-regular text-text-secondary">
                {createdPayUrl}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="small"
                leadingIcon={copied ? RiCheckLine : RiFileCopyLine}
                type="button"
                onClick={handleCopyLink}
              >
                {copied ? "Copied link" : "Copy pay link"}
              </Button>
              <ButtonLink
                variant="secondary"
                size="small"
                trailingIcon={RiExternalLinkLine}
                href={`/pay/${encodeURIComponent(createdResult.publicToken)}`}
                target="_blank"
                rel="noreferrer"
              >
                Open status page
              </ButtonLink>
            </div>
          </ModalBody>
          <ModalFooter>
            <Button
              variant="secondary"
              size="small"
              type="button"
              onClick={onClose}
            >
              Done
            </Button>
          </ModalFooter>
        </>
      ) : (
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalBody className="flex flex-col gap-4">
            {payableOrders.length > 0 ? (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="payment-request-type"
                  className="w-max text-body-medium text-text-primary select-none"
                >
                  Payment type
                </label>
                <Select
                  aria-label="Payment request type"
                  selectedKey={mode}
                  onSelectionChange={(key) => {
                    const next = String(key)
                    handleModeChange(next as "custom" | "order")
                  }}
                >
                  <SelectItem id="custom">Custom amount</SelectItem>
                  <SelectItem id="order">Link to existing order</SelectItem>
                </Select>
              </div>
            ) : null}

            {mode === "order" && payableOrders.length > 0 ? (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="payment-request-order"
                  className="w-max text-body-medium text-text-primary select-none"
                >
                  Customer order
                </label>
                <Select
                  aria-label="Select order"
                  selectedKey={selectedOrderId}
                  onSelectionChange={(key) => handleOrderChange(String(key))}
                >
                  {payableOrders.map((order) => (
                    <SelectItem id={order.id} key={order.id}>
                      #{order.orderNumber} ·{" "}
                      {formatMinor(
                        order.totalMinor,
                        order.currency === "KHR" ? "KHR" : "USD"
                      )}
                    </SelectItem>
                  ))}
                </Select>
              </div>
            ) : null}

            <Input
              label="Payment title"
              placeholder="Deposit for custom order"
              value={title}
              isRequired
              onChange={(value) => setTitle(value)}
            />

            {mode === "custom" ? (
              <div className="grid items-start gap-3 sm:grid-cols-[8rem_1fr]">
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="payment-request-currency"
                    className="w-max text-body-medium text-text-primary select-none"
                  >
                    Currency
                  </label>
                  <Select
                    aria-label="Payment currency"
                    selectedKey={currency}
                    onSelectionChange={(key) => {
                      const next = String(key)
                      setCurrency(next as Currency)
                    }}
                  >
                    <SelectItem id="USD">USD ($)</SelectItem>
                    <SelectItem id="KHR">KHR (៛)</SelectItem>
                  </Select>
                </div>

                <Input
                  label={`Amount (${currency})`}
                  placeholder={currency === "KHR" ? "18000" : "12.50"}
                  inputMode="decimal"
                  value={amountInput}
                  isRequired
                  onChange={(value) => setAmountInput(value)}
                />
              </div>
            ) : null}

            {matchingQrAccounts.length > 0 ? (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="payment-request-bank-qr"
                  className="w-max text-body-medium text-text-primary select-none"
                >
                  Bank QR account
                </label>
                <Select
                  aria-label="Bank QR account"
                  selectedKey={selectedQrId}
                  onSelectionChange={(key) => setSelectedQrId(String(key))}
                >
                  <SelectItem id="auto">Default store QR / KHQR</SelectItem>
                  {matchingQrAccounts.map((qr) => (
                    <SelectItem id={qr.id} key={qr.id}>
                      {qr.bankName} · {qr.accountName} ({qr.currency})
                      {qr.isDefault ? " · Default" : ""}
                    </SelectItem>
                  ))}
                </Select>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <label
                htmlFor="payment-request-expiry"
                className="w-max text-body-medium text-text-primary select-none"
              >
                Expires in
              </label>
              <Select
                aria-label="Payment request expiry"
                selectedKey={expiryMinutes}
                onSelectionChange={(key) => setExpiryMinutes(String(key))}
              >
                {EXPIRY_PRESETS.map((preset) => (
                  <SelectItem
                    id={preset.minutes}
                    key={preset.minutes}
                    textValue={preset.label}
                  >
                    {preset.label}
                  </SelectItem>
                ))}
              </Select>
            </div>

            <Input
              label="Note (optional)"
              placeholder="Reference note for customer"
              value={note}
              onChange={(value) => setNote(value)}
            />

            {formError ? (
              <p className="text-body-2-regular text-text-error-primary">
                {formError}
              </p>
            ) : null}
          </ModalBody>

          <ModalFooter>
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
              leadingIcon={RiQrCodeLine}
              isLoading={submitting}
              type="submit"
              disabled={submitting}
            >
              Send KHQR
            </LoadingButton>
          </ModalFooter>
        </form>
      )}
    </>
  )
}
