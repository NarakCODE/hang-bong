"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type InboxConversation,
  type InboxMessage,
  type PaymentRequest,
} from "@hangbong/contracts"
import { QrCodeIcon } from "lucide-react"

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
import { toast } from "@workspace/ui/components/ui/toast"
import {
  buildPublicPayUrl,
  parseMinorAmountInput,
} from "@/lib/chat-commerce-state"
import { runServerAction, useStoreQrAccounts } from "@/hooks"
import { createStorePaymentRequest } from "@/lib/api/chat-commerce"
import type { InboxCustomerOrderSummary } from "@/lib/api/inbox"
import type { Locale } from "@/lib/hangbong-types"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, Copy01Icon, LinkSquare02Icon } from "@hugeicons/core-free-icons";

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
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        {open ? (
          <PaymentRequestDialogBody
            key={props.conversationId ?? "none"}
            {...props}
            submitting={submitting}
            setSubmitting={setSubmitting}
            onClose={() => handleOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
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
  const [createdResult, setCreatedResult] = React.useState<PaymentRequest | null>(
    null
  )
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
    toast.success({ heading: "Payment link copied" })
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
      toast.success({
        heading: res.data.message
          ? "KHQR payment request sent to chat"
          : "KHQR payment link created — copy link to share",
      })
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
      <DialogHeader divider>
        <div className="flex items-start justify-between gap-3">
          <DialogTitle
            className={locale === "km" ? "leading-relaxed" : undefined}
          >
            Request KHQR payment
          </DialogTitle>
          <DialogCloseButton disabled={submitting} />
        </div>
        <DialogDescription>
          Generate a KHQR payment card and status link, and send it directly to
          this customer thread.
        </DialogDescription>
      </DialogHeader>

      {createdResult ? (
        <>
          <DialogBody className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5 rounded-lg bg-bg-secondary p-3.5">
              <span className="text-body-small-medium text-text-primary">
                {createdResult.title}
              </span>
              <span className="text-title-mini-medium text-text-primary tabular-nums">
                {formatMinor(createdResult.amountMinor, createdResult.currency)}
              </span>
              <span className="truncate font-mono text-body-mini-regular text-text-secondary">
                {createdPayUrl}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                mode="primary"
                iconStart={
                  copied ? (
                    <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />
                  )
                }
                onClick={handleCopyLink}
              >
                {copied ? "Copied link" : "Copy pay link"}
              </Button>
              <Button mode="secondary" asChild>
                <a
                  href={`/pay/${encodeURIComponent(createdResult.publicToken)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span>Open status page</span>
                  <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0" />
                </a>
              </Button>
            </div>
          </DialogBody>
          <DialogFooter divider>
            <Button type="button" mode="secondary" onClick={onClose}>
              Done
            </Button>
          </DialogFooter>
        </>
      ) : (
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="flex flex-col gap-4">
            {payableOrders.length > 0 ? (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="payment-request-type"
                  className="w-max text-body-small-medium text-text-primary select-none"
                >
                  Payment type
                </label>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    id="payment-request-type"
                    fullSizeAndButtonWithChevronToTheRight
                    mode="field"
                    aria-label="Payment request type"
                  >
                    {mode === "order"
                      ? "Link to existing order"
                      : "Custom amount"}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="start" fullWidth>
                    <Dropdown.RadioGroup
                      value={mode}
                      onValueChange={(next) =>
                        handleModeChange(next as "custom" | "order")
                      }
                    >
                      <Dropdown.RadioItem
                        value="custom"
                        className="transition-none"
                      >
                        Custom amount
                      </Dropdown.RadioItem>
                      <Dropdown.RadioItem
                        value="order"
                        className="transition-none"
                      >
                        Link to existing order
                      </Dropdown.RadioItem>
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              </div>
            ) : null}

            {mode === "order" && payableOrders.length > 0 ? (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="payment-request-order"
                  className="w-max text-body-small-medium text-text-primary select-none"
                >
                  Customer order
                </label>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    id="payment-request-order"
                    fullSizeAndButtonWithChevronToTheRight
                    mode="field"
                    aria-label="Select order"
                  >
                    {selectedOrder
                      ? `#${selectedOrder.orderNumber} (${formatMinor(
                          selectedOrder.totalMinor,
                          selectedOrder.currency === "KHR" ? "KHR" : "USD"
                        )})`
                      : "Select order"}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="start" fullWidth>
                    <Dropdown.RadioGroup
                      value={selectedOrderId}
                      onValueChange={handleOrderChange}
                    >
                      {payableOrders.map((order) => (
                        <Dropdown.RadioItem
                          key={order.id}
                          value={order.id}
                          className="transition-none"
                        >
                          #{order.orderNumber} ·{" "}
                          {formatMinor(
                            order.totalMinor,
                            order.currency === "KHR" ? "KHR" : "USD"
                          )}
                        </Dropdown.RadioItem>
                      ))}
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              </div>
            ) : null}

            <Input
              label="Payment title"
              placeholder="Deposit for custom order"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              reserveFeedbackSpace
            />

            {mode === "custom" ? (
              <div className="grid items-start gap-3 sm:grid-cols-[8rem_1fr]">
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="payment-request-currency"
                    className="w-max text-body-small-medium text-text-primary select-none"
                  >
                    Currency
                  </label>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      id="payment-request-currency"
                      fullSizeAndButtonWithChevronToTheRight
                      mode="field"
                      aria-label="Payment currency"
                    >
                      {currency}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start" fullWidth>
                      <Dropdown.RadioGroup
                        value={currency}
                        onValueChange={(next) => setCurrency(next as Currency)}
                      >
                        <Dropdown.RadioItem
                          value="USD"
                          className="transition-none"
                        >
                          USD ($)
                        </Dropdown.RadioItem>
                        <Dropdown.RadioItem
                          value="KHR"
                          className="transition-none"
                        >
                          KHR (៛)
                        </Dropdown.RadioItem>
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>

                <Input
                  label={`Amount (${currency})`}
                  placeholder={currency === "KHR" ? "18000" : "12.50"}
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(event) => setAmountInput(event.target.value)}
                  required
                  reserveFeedbackSpace
                />
              </div>
            ) : null}

            {matchingQrAccounts.length > 0 ? (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="payment-request-bank-qr"
                  className="w-max text-body-small-medium text-text-primary select-none"
                >
                  Bank QR account
                </label>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    id="payment-request-bank-qr"
                    fullSizeAndButtonWithChevronToTheRight
                    mode="field"
                    aria-label="Bank QR account"
                  >
                    {selectedQrAccount
                      ? `${selectedQrAccount.bankName} · ${selectedQrAccount.accountName} (${selectedQrAccount.currency})`
                      : "Default store QR / KHQR"}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="start" fullWidth>
                    <Dropdown.RadioGroup
                      value={selectedQrId}
                      onValueChange={setSelectedQrId}
                    >
                      <Dropdown.RadioItem
                        value="auto"
                        className="transition-none"
                      >
                        Default store QR / KHQR
                      </Dropdown.RadioItem>
                      {matchingQrAccounts.map((qr) => (
                        <Dropdown.RadioItem
                          key={qr.id}
                          value={qr.id}
                          className="transition-none"
                        >
                          {qr.bankName} · {qr.accountName} ({qr.currency})
                          {qr.isDefault ? " · Default" : ""}
                        </Dropdown.RadioItem>
                      ))}
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <label
                htmlFor="payment-request-expiry"
                className="w-max text-body-small-medium text-text-primary select-none"
              >
                Expires in
              </label>
              <Dropdown.Root>
                <Dropdown.Trigger
                  id="payment-request-expiry"
                  fullSizeAndButtonWithChevronToTheRight
                  mode="field"
                  aria-label="Payment request expiry"
                >
                  {activeExpiryLabel}
                </Dropdown.Trigger>
                <Dropdown.Content align="start" fullWidth>
                  <Dropdown.RadioGroup
                    value={expiryMinutes}
                    onValueChange={setExpiryMinutes}
                  >
                    {EXPIRY_PRESETS.map((preset) => (
                      <Dropdown.RadioItem
                        key={preset.minutes}
                        value={preset.minutes}
                        className="transition-none"
                      >
                        {preset.label}
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>

            <Input
              label="Note (optional)"
              placeholder="Reference note for customer"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />

            {formError ? (
              <p className="text-body-mini-regular text-red-emphasis">
                {formError}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter divider>
            <Button
              type="button"
              mode="ghost"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              mode="primary"
              iconStart={<QrCodeIcon aria-hidden="true" />}
              loading={{ isLoading: submitting }}
              disabled={submitting}
            >
              Send KHQR
            </Button>
          </DialogFooter>
        </form>
      )}
    </>
  )
}
