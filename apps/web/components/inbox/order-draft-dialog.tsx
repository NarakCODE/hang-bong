"use client"

import * as React from "react"
import {
  formatMinor,
  type CreateOrderDraftItemInput,
  type Currency,
  type InboxConversation,
  type InboxMessage,
  type InboxProductItem,
  type OrderDraft,
  type PaymentRequest,
} from "@hangbong/contracts"
import { CheckIcon, MinusIcon, PlusIcon, Trash2Icon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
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
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Separator } from "@workspace/ui/components/ui/separator"
import { SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  buildPublicPayUrl,
  parseMinorAmountInput,
} from "@/lib/chat-commerce-state"
import { runServerAction } from "@/hooks"
import {
  confirmOrderDraft,
  createConversationOrderDraft,
  createStorePaymentRequest,
  searchInboxProducts,
} from "@/lib/api/chat-commerce"
import type { Locale } from "@/lib/hangbong-types"

type DraftLine =
  | {
      key: string
      kind: "catalog"
      variantId: string
      title: string
      qty: number
      unitPriceMinor: number
    }
  | {
      key: string
      kind: "custom"
      title: string
      qty: number
      unitPriceMinor: number
    }

interface OrderDraftDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  conversationId: string | null
  storeCurrency: Currency
  locale: Locale
  impersonationSessionId?: string
  initialDraft?: OrderDraft | null
  customerPhone?: string | null
  onDraftCreated: (draft: OrderDraft) => void
  onDraftConfirmed: (result: {
    draft: OrderDraft
    orderId: string
    alreadyConfirmed: boolean
    paymentRequestResult?: {
      paymentRequest: PaymentRequest
      message: InboxMessage | null
      conversation: InboxConversation | null
    }
  }) => void
}

export function OrderDraftDialog({
  open,
  onOpenChange,
  ...props
}: OrderDraftDialogProps) {
  const [submitting, setSubmitting] = React.useState<"save" | "confirm" | null>(
    null
  )

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && submitting !== null) return
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        variant="structured"
        size="lg"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        {open ? (
          <OrderDraftDialogContent
            key={props.initialDraft?.id ?? "new"}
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

function OrderDraftDialogContent({
  storeId,
  conversationId,
  storeCurrency,
  locale,
  impersonationSessionId,
  initialDraft = null,
  customerPhone,
  onDraftCreated,
  onDraftConfirmed,
  submitting,
  setSubmitting,
  onClose,
}: Omit<OrderDraftDialogProps, "open" | "onOpenChange"> & {
  submitting: "save" | "confirm" | null
  setSubmitting: React.Dispatch<
    React.SetStateAction<"save" | "confirm" | null>
  >
  onClose: () => void
}) {
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedSearch, setDebouncedSearch] = React.useState("")
  const [catalogProducts, setCatalogProducts] = React.useState<
    InboxProductItem[]
  >([])
  const [loadingProducts, setLoadingProducts] = React.useState(false)

  const [lines, setLines] = React.useState<DraftLine[]>([])
  const [deliveryFeeInput, setDeliveryFeeInput] = React.useState("")
  const [draftNote, setDraftNote] = React.useState("")

  const [customTitle, setCustomTitle] = React.useState("")
  const [customQty, setCustomQty] = React.useState("1")
  const [customPriceInput, setCustomPriceInput] = React.useState("")
  const [customError, setCustomError] = React.useState<string | null>(null)

  const [paymentMethod, setPaymentMethod] = React.useState<
    "khqr_direct" | "wallet"
  >("khqr_direct")
  const [phone, setPhone] = React.useState(() => customerPhone?.trim() ?? "")
  const [address, setAddress] = React.useState("")
  const [sendKhqrNow, setSendKhqrNow] = React.useState(true)

  const submittingRef = React.useRef(false)

  const isExistingDraft = Boolean(initialDraft)
  const activeCurrency = initialDraft?.currency ?? storeCurrency

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 200)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  React.useEffect(() => {
    if (!storeId || isExistingDraft) return
    let active = true
    void (async () => {
      setLoadingProducts(true)
      const res = await runServerAction(() =>
        searchInboxProducts(
          storeId,
          { search: debouncedSearch || undefined, limit: 10 },
          impersonationSessionId
        )
      )
      if (!active) return
      if (res.ok) {
        setCatalogProducts(res.data)
      }
      setLoadingProducts(false)
    })()
    return () => {
      active = false
    }
  }, [debouncedSearch, impersonationSessionId, isExistingDraft, storeId])

  const deliveryFeeMinor = React.useMemo(() => {
    if (initialDraft) return initialDraft.deliveryFeeMinor
    if (!deliveryFeeInput.trim()) return 0
    return parseMinorAmountInput(deliveryFeeInput, activeCurrency) ?? 0
  }, [activeCurrency, deliveryFeeInput, initialDraft])

  const subtotalMinor = React.useMemo(() => {
    if (initialDraft) return initialDraft.subtotalMinor
    return lines.reduce((sum, item) => sum + item.qty * item.unitPriceMinor, 0)
  }, [initialDraft, lines])

  const totalMinor = initialDraft
    ? initialDraft.totalMinor
    : subtotalMinor + deliveryFeeMinor

  const handleAddCatalogVariant = (
    product: InboxProductItem,
    variant: InboxProductItem["variants"][number]
  ) => {
    if (variant.currency !== activeCurrency) {
      toast.warning({
        heading: `Variant currency (${variant.currency}) does not match store currency (${activeCurrency})`,
      })
      return
    }
    setLines((prev) => {
      const existingIdx = prev.findIndex(
        (line) => line.kind === "catalog" && line.variantId === variant.id
      )
      if (existingIdx >= 0) {
        return prev.map((line, idx) =>
          idx === existingIdx ? { ...line, qty: Math.min(999, line.qty + 1) } : line
        )
      }
      const label =
        variant.title && variant.title.toLowerCase() !== "default"
          ? `${product.name} — ${variant.title}`
          : product.name
      return [
        ...prev,
        {
          key: `catalog:${variant.id}`,
          kind: "catalog",
          variantId: variant.id,
          title: label,
          qty: 1,
          unitPriceMinor: variant.priceMinor,
        },
      ]
    })
  }

  const handleAddCustomItem = () => {
    const cleanTitle = customTitle.trim()
    const qtyNum = Number(customQty.trim())
    const parsedPrice = parseMinorAmountInput(customPriceInput, activeCurrency)
    if (!cleanTitle) {
      setCustomError("Enter a custom item title.")
      return
    }
    if (!Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 999) {
      setCustomError("Quantity must be between 1 and 999.")
      return
    }
    if (parsedPrice === null) {
      setCustomError(
        activeCurrency === "KHR"
          ? "Enter a whole KHR amount (for example 18000)."
          : "Enter a valid USD amount (for example 4.50)."
      )
      return
    }
    setCustomError(null)
    setLines((prev) => [
      ...prev,
      {
        key: `custom:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: "custom",
        title: cleanTitle,
        qty: qtyNum,
        unitPriceMinor: parsedPrice,
      },
    ])
    setCustomTitle("")
    setCustomQty("1")
    setCustomPriceInput("")
  }

  const updateLineQty = (key: string, delta: number) => {
    setLines((prev) =>
      prev.map((line) =>
        line.key === key
          ? { ...line, qty: Math.max(1, Math.min(999, line.qty + delta)) }
          : line
      )
    )
  }

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((line) => line.key !== key))
  }

  const buildDraftItemsPayload = (): CreateOrderDraftItemInput[] =>
    lines.map((line) =>
      line.kind === "catalog"
        ? {
            kind: "catalog",
            variantId: line.variantId,
            qty: line.qty,
          }
        : {
            kind: "custom",
            title: line.title,
            qty: line.qty,
            unitPriceMinor: line.unitPriceMinor,
          }
    )

  const handleSaveDraft = async () => {
    if (!conversationId || submittingRef.current) return
    if (lines.length === 0) {
      toast.warning({ heading: "Add at least one item to save an order draft" })
      return
    }
    const parsedFee = deliveryFeeInput.trim()
      ? parseMinorAmountInput(deliveryFeeInput, activeCurrency)
      : 0
    if (parsedFee === null) {
      toast.warning({ heading: "Enter a valid delivery fee amount" })
      return
    }

    submittingRef.current = true
    setSubmitting("save")
    try {
      const res = await runServerAction(() =>
        createConversationOrderDraft(
          storeId,
          conversationId,
          {
            items: buildDraftItemsPayload(),
            currency: activeCurrency,
            deliveryFeeMinor: parsedFee,
            note: draftNote.trim() || undefined,
          },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      onDraftCreated(res.data)
      toast.success({ heading: "Order draft saved" })
      onClose()
    } finally {
      submittingRef.current = false
      setSubmitting(null)
    }
  }

  const handleSaveAndOrConfirm = async () => {
    if (!conversationId || submittingRef.current) return
    if (!initialDraft && lines.length === 0) {
      toast.warning({ heading: "Add at least one item before confirming" })
      return
    }

    let parsedFee = initialDraft?.deliveryFeeMinor ?? 0
    if (!initialDraft && deliveryFeeInput.trim()) {
      const fee = parseMinorAmountInput(deliveryFeeInput, activeCurrency)
      if (fee === null) {
        toast.warning({ heading: "Enter a valid delivery fee amount" })
        return
      }
      parsedFee = fee
    }

    submittingRef.current = true
    setSubmitting("confirm")
    try {
      let targetDraft = initialDraft
      if (!targetDraft) {
        const createRes = await runServerAction(() =>
          createConversationOrderDraft(
            storeId,
            conversationId,
            {
              items: buildDraftItemsPayload(),
              currency: activeCurrency,
              deliveryFeeMinor: parsedFee,
              note: draftNote.trim() || undefined,
            },
            impersonationSessionId
          )
        )
        if (!createRes.ok) {
          toast.warning({ heading: createRes.message })
          return
        }
        targetDraft = createRes.data
        onDraftCreated(targetDraft)
      }

      const confirmRes = await runServerAction(() =>
        confirmOrderDraft(
          storeId,
          targetDraft.id,
          {
            paymentMethod,
            phone: phone.trim() || undefined,
            address: address.trim() || undefined,
            note: draftNote.trim() || undefined,
          },
          impersonationSessionId
        )
      )
      if (!confirmRes.ok) {
        toast.warning({ heading: confirmRes.message })
        return
      }

      let paymentRequestResult:
        | {
            paymentRequest: PaymentRequest
            message: InboxMessage | null
            conversation: InboxConversation | null
          }
        | undefined

      if (paymentMethod === "khqr_direct" && sendKhqrNow) {
        const titlePreview =
          targetDraft.items[0]?.title?.slice(0, 100) ?? "Order payment"
        const prRes = await runServerAction(() =>
          createStorePaymentRequest(
            storeId,
            {
              conversationId,
              orderId: confirmRes.data.orderId,
              title: titlePreview,
              expiresInMinutes: 15,
            },
            impersonationSessionId
          )
        )
        if (!prRes.ok) {
          toast.warning({
            heading: "Order created, but KHQR request failed",
            description: prRes.message,
          })
        } else {
          paymentRequestResult = prRes.data
          if (typeof window !== "undefined" && navigator.clipboard) {
            const url = buildPublicPayUrl(
              window.location.origin,
              prRes.data.paymentRequest.publicToken
            )
            void navigator.clipboard.writeText(url)
          }
        }
      }

      onDraftConfirmed({
        ...confirmRes.data,
        paymentRequestResult,
      })

      toast.success({
        heading: paymentRequestResult
          ? "Order confirmed and KHQR sent"
          : confirmRes.data.alreadyConfirmed
            ? "Order already confirmed"
            : "Order confirmed",
      })
      onClose()
    } finally {
      submittingRef.current = false
      setSubmitting(null)
    }
  }

  return (
    <>
      <DialogHeader divider>
          <div className="flex items-start justify-between gap-3">
            <DialogTitle
              className={locale === "km" ? "leading-relaxed" : undefined}
            >
              {isExistingDraft ? "Confirm order draft" : "Create order draft"}
            </DialogTitle>
            <DialogCloseButton disabled={submitting !== null} />
          </div>
          <DialogDescription>
            {isExistingDraft
              ? "Review the saved quote and convert it into an order."
              : "Combine catalog items or custom quotes, save a draft, or confirm into an order."}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="flex max-h-[68vh] flex-col gap-5 overflow-y-auto">
          {!isExistingDraft ? (
            <>
              <div className="flex flex-col gap-2.5">
                <span className="text-body-small-medium text-text-primary">
                  Catalog items
                </span>
                <SearchField
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  size="small"
                  placeholder="Search catalog products or SKUs"
                  clearLabel="Clear catalog search"
                />
                {loadingProducts ? (
                  <div className="flex flex-col gap-2 py-2">
                    <SkeletonText variant="text-body-small-regular" width="70%" />
                    <SkeletonText variant="text-body-small-regular" width="55%" />
                  </div>
                ) : catalogProducts.length === 0 ? (
                  <p className="text-body-mini-regular text-text-tertiary">
                    No active catalog items match this search.
                  </p>
                ) : (
                  <div className="flex max-h-44 flex-col divide-y divide-border-gray overflow-y-auto">
                    {catalogProducts.map((product) =>
                      product.variants.map((variant) => (
                        <div
                          key={variant.id}
                          className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {product.name}
                              {variant.title &&
                              variant.title.toLowerCase() !== "default"
                                ? ` — ${variant.title}`
                                : ""}
                            </span>
                            <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                              {formatMinor(variant.priceMinor, variant.currency)}{" "}
                              · {variant.availableQty} available · {variant.sku}
                            </span>
                          </div>
                          <Button
                            type="button"
                            mode="secondary"
                            size="micro"
                            disabled={variant.availableQty <= 0}
                            onClick={() =>
                              handleAddCatalogVariant(product, variant)
                            }
                          >
                            Add
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              <Separator />

              <div className="flex flex-col gap-2.5">
                <span className="text-body-small-medium text-text-primary">
                  Custom quote item
                </span>
                <div className="grid items-start gap-2 sm:grid-cols-[1fr_5rem_7rem_auto]">
                  <Input
                    aria-label="Custom item title"
                    placeholder="Item description"
                    size="small"
                    value={customTitle}
                    onChange={(event) => setCustomTitle(event.target.value)}
                  />
                  <Input
                    aria-label="Custom item quantity"
                    placeholder="Qty"
                    size="small"
                    inputMode="numeric"
                    value={customQty}
                    onChange={(event) => setCustomQty(event.target.value)}
                  />
                  <Input
                    aria-label="Custom item price"
                    placeholder={activeCurrency === "KHR" ? "18000" : "4.50"}
                    size="small"
                    inputMode="decimal"
                    value={customPriceInput}
                    onChange={(event) => setCustomPriceInput(event.target.value)}
                  />
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    onClick={handleAddCustomItem}
                  >
                    Add item
                  </Button>
                </div>
                {customError ? (
                  <p className="text-body-mini-regular text-red-emphasis">
                    {customError}
                  </p>
                ) : null}
              </div>

              <Separator />
            </>
          ) : null}

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-body-small-medium text-text-primary">
                Draft items
              </span>
              <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                {initialDraft ? initialDraft.items.length : lines.length} items
              </span>
            </div>

            {initialDraft ? (
              <div className="flex flex-col divide-y divide-border-gray">
                {initialDraft.items.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {item.title}
                      </span>
                      <span className="ml-2 text-body-mini-regular text-text-tertiary tabular-nums">
                        {item.qty} ×{" "}
                        {formatMinor(item.unitPriceMinor, activeCurrency)}
                      </span>
                    </div>
                    <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                      {formatMinor(item.lineTotalMinor, activeCurrency)}
                    </span>
                  </div>
                ))}
              </div>
            ) : lines.length === 0 ? (
              <p className="text-body-mini-regular text-text-tertiary">
                No items added yet. Pick a catalog variant or add a custom quote
                above.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-border-gray">
                {lines.map((line) => (
                  <div
                    key={line.key}
                    className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {line.title}
                      </span>
                      <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                        {formatMinor(line.unitPriceMinor, activeCurrency)} each
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        mode="ghost"
                        size="icon-xs"
                        aria-label={`Decrease quantity for ${line.title}`}
                        onClick={() => updateLineQty(line.key, -1)}
                      >
                        <MinusIcon aria-hidden="true" className="size-3.5" />
                      </Button>
                      <span className="min-w-6 text-center text-body-small-medium text-text-primary tabular-nums">
                        {line.qty}
                      </span>
                      <Button
                        type="button"
                        mode="ghost"
                        size="icon-xs"
                        aria-label={`Increase quantity for ${line.title}`}
                        onClick={() => updateLineQty(line.key, 1)}
                      >
                        <PlusIcon aria-hidden="true" className="size-3.5" />
                      </Button>
                      <span className="min-w-16 text-right text-body-small-medium text-text-primary tabular-nums">
                        {formatMinor(
                          line.qty * line.unitPriceMinor,
                          activeCurrency
                        )}
                      </span>
                      <Button
                        type="button"
                        mode="ghost"
                        size="icon-xs"
                        aria-label={`Remove ${line.title}`}
                        onClick={() => removeLine(line.key)}
                      >
                        <Trash2Icon
                          aria-hidden="true"
                          className="size-3.5 text-red-emphasis"
                        />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-1 flex flex-col gap-1.5 rounded-lg bg-bg-secondary p-3 text-body-small-regular">
              <div className="flex items-baseline justify-between gap-2 text-text-secondary">
                <span>Subtotal</span>
                <span className="tabular-nums">
                  {formatMinor(subtotalMinor, activeCurrency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 text-text-secondary">
                <span>Delivery fee</span>
                <span className="tabular-nums">
                  {formatMinor(deliveryFeeMinor, activeCurrency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 border-t border-border-gray pt-1.5 text-body-regular-medium text-text-primary">
                <span>Total ({activeCurrency})</span>
                <span className="tabular-nums">
                  {formatMinor(totalMinor, activeCurrency)}
                </span>
              </div>
            </div>
          </div>

          <Separator />

          <div className="grid items-start gap-3 sm:grid-cols-2">
            {!isExistingDraft ? (
              <Input
                label={`Delivery fee (${activeCurrency})`}
                placeholder={activeCurrency === "KHR" ? "0" : "0.00"}
                inputMode="decimal"
                size="small"
                value={deliveryFeeInput}
                onChange={(event) => setDeliveryFeeInput(event.target.value)}
                reserveFeedbackSpace
              />
            ) : null}

            <div className="flex flex-col gap-1.5">
              <span className="text-body-mini-medium text-text-secondary">
                Payment method (on confirm)
              </span>
              <Dropdown.Root>
                <Dropdown.Trigger
                  fullSizeAndButtonWithChevronToTheRight
                  size="small"
                  aria-label="Order payment method"
                >
                  {paymentMethod === "khqr_direct"
                    ? "KHQR direct"
                    : "Customer wallet"}
                </Dropdown.Trigger>
                <Dropdown.Content align="start" fullWidth>
                  <Dropdown.RadioGroup
                    value={paymentMethod}
                    onValueChange={(next) =>
                      setPaymentMethod(next as "khqr_direct" | "wallet")
                    }
                  >
                    <Dropdown.RadioItem
                      value="khqr_direct"
                      className="transition-none"
                    >
                      KHQR direct
                    </Dropdown.RadioItem>
                    <Dropdown.RadioItem
                      value="wallet"
                      className="transition-none"
                    >
                      Customer wallet
                    </Dropdown.RadioItem>
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>

            <Input
              label="Phone (optional)"
              placeholder="012 345 678"
              size="small"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              reserveFeedbackSpace
            />

            <Input
              label="Delivery address (optional)"
              placeholder="Street, sangkat, khan"
              size="small"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              reserveFeedbackSpace
            />
          </div>

          <Input
            label="Note (optional)"
            placeholder="Delivery instructions or quote details"
            size="small"
            value={draftNote}
            onChange={(event) => setDraftNote(event.target.value)}
          />

          {paymentMethod === "khqr_direct" ? (
            <label className="flex cursor-pointer items-center gap-2.5 text-body-small-regular text-text-primary select-none">
              <Checkbox
                checked={sendKhqrNow}
                onCheckedChange={(checked) => setSendKhqrNow(checked === true)}
              />
              <span>Send KHQR payment request to chat immediately after confirming</span>
            </label>
          ) : null}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="ghost"
            disabled={submitting !== null}
            onClick={onClose}
          >
            Cancel
          </Button>
          {!isExistingDraft ? (
            <Button
              type="button"
              mode="secondary"
              iconStart={<PlusIcon aria-hidden="true" />}
              loading={{ isLoading: submitting === "save" }}
              disabled={submitting !== null || lines.length === 0 || !conversationId}
              onClick={() => void handleSaveDraft()}
            >
              Save draft
            </Button>
          ) : null}
          <Button
            type="button"
            mode="primary"
            iconStart={<CheckIcon aria-hidden="true" />}
            loading={{ isLoading: submitting === "confirm" }}
            disabled={
              submitting !== null ||
              (!isExistingDraft && lines.length === 0) ||
              !conversationId
            }
            onClick={() => void handleSaveAndOrConfirm()}
          >
            {isExistingDraft ? "Confirm order" : "Confirm & create order"}
          </Button>
        </DialogFooter>
    </>
  )
}
