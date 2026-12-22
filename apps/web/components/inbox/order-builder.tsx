"use client"

import * as React from "react"
import {
  calculateOrderDeliveryFee,
  formatMinor,
  hasStorePermission,
  type Currency,
  type DeliveryZoneDto,
  type InboxConversationItem,
  type InboxMessage,
  type InboxProductItem,
  type OrderDraft,
  type PaymentRequest,
  type StoreDeliverySettingsBundle,
} from "@hangbong/contracts"
import {
  Add01Icon,
  Delete02Icon,
  FloppyDiskIcon,
  MinusSignIcon,
  MoreHorizontalIcon,
  SentIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  containsKhmer,
  formatCustomerName,
} from "@/components/inbox/inbox-utils"
import {
  DeliveryRow,
  OrderTextRow,
  PaymentRow,
} from "@/components/inbox/order-detail-rows"
import {
  CustomItemForm,
  OrderProductResults,
  useOrderCatalog,
} from "@/components/inbox/order-product-picker"
import { runServerAction } from "@/hooks"
import {
  cancelOrderDraft,
  confirmOrderDraft,
  createConversationOrderDraft,
  createStorePaymentRequest,
  updateConversationOrderDraft,
} from "@/lib/api/chat-commerce"
import {
  buildPublicPayUrl,
  parseMinorAmountInput,
} from "@/lib/chat-commerce-state"
import type { Locale } from "@/lib/hangbong-types"
import {
  fulfillmentModeFor,
  getInboxOrderFormDefaults,
  type InboxOrderFormEdits,
  type InboxOrderFormStore,
} from "@/lib/inbox-order-form"
import {
  addVariantToDraftLines,
  buildInboxOrderChatSummary,
  computeInboxOrderTotals,
  getInboxOrderBlocker,
  updateDraftLineQty,
  type DraftOrderLine,
} from "@/lib/inbox-order-state"
import { cn } from "@/lib/utils"

export type OrderBuilderProps = {
  storeId: string
  storeName: string
  storeCurrency: Currency
  locale: Locale
  impersonationSessionId?: string
  khqrAvailable: boolean
  activeDrafts: readonly OrderDraft[]
  selectedDraftId: string | null
  lines: readonly DraftOrderLine[]
  onLinesChange: React.Dispatch<React.SetStateAction<DraftOrderLine[]>>
  /** Typed order details, kept per conversation. */
  orderForms: InboxOrderFormStore
  /** Opens a draft, or starts an empty order with `null`. */
  onSelectDraft: (draft: OrderDraft | null) => void
  /** Same, but asks first when that would drop unsaved work. */
  onRequestOrder: (draft: OrderDraft | null) => void
  deliveryZones: readonly DeliveryZoneDto[]
  deliveryBundle?: StoreDeliverySettingsBundle | null
  onRefreshDeliverySettings?: () => void
  onSendSummaryMessage: (text: string) => Promise<boolean>
  /** The saved draft becomes the open one; typed details stay. */
  onDraftSaved: (draft: OrderDraft) => void
  onDraftCancelled: (draft: OrderDraft) => void
  onDraftConfirmed: (result: {
    draft: OrderDraft
    orderId: string
    alreadyConfirmed: boolean
    paymentRequestResult?: {
      paymentRequest: PaymentRequest
      message: InboxMessage | null
      conversation: InboxConversationItem | null
    }
  }) => void
}

type PendingAction = "save" | "confirm" | "summary" | "cancel"

function draftTitle(draft: OrderDraft): string {
  const [first, ...rest] = draft.items
  if (!first) return "—"
  return rest.length > 0 ? `${first.title} +${rest.length}` : first.title
}

export function OrderBuilder({
  storeId,
  storeName,
  storeCurrency,
  locale,
  impersonationSessionId,
  khqrAvailable,
  conversation,
  activeDrafts,
  selectedDraftId,
  lines,
  onLinesChange,
  orderForms,
  onSelectDraft,
  onRequestOrder,
  deliveryZones,
  deliveryBundle,
  onRefreshDeliverySettings,
  localProducts,
  onSendSummaryMessage,
  onDraftSaved,
  onDraftCancelled,
  onDraftConfirmed,
  inDrawer,
}: OrderBuilderProps & {
  conversation: InboxConversationItem
  localProducts: readonly InboxProductItem[]
  inDrawer: boolean
}) {
  const { activeStore, role } = useHangBong()
  const isKm = locale === "km"
  const conversationId = conversation.id
  const draft = activeDrafts.find((item) => item.id === selectedDraftId) ?? null
  const currency = draft?.currency ?? storeCurrency

  // Delivery options
  const settings = deliveryBundle?.settings ?? null
  const rates = React.useMemo(
    () =>
      (deliveryBundle?.providers ?? [])
        .filter((provider) => provider.active)
        .flatMap((provider) =>
          provider.rates
            .filter((rate) => rate.active)
            .map((rate) => ({ provider, rate }))
        ),
    [deliveryBundle]
  )
  const zones = React.useMemo(
    () =>
      (deliveryBundle?.zones ?? deliveryZones).filter((zone) => zone.active),
    [deliveryBundle?.zones, deliveryZones]
  )
  const canOverrideFee =
    hasStorePermission(role, "orders:override_delivery_fee") &&
    Boolean(settings?.allowStaffManualOverride)

  // Form: defaults, with whatever staff typed on top
  const edits = React.useSyncExternalStore(
    orderForms.subscribe,
    () => orderForms.get(conversationId),
    () => orderForms.get(conversationId)
  )
  const form = {
    ...getInboxOrderFormDefaults({
      draft,
      customerPhone: conversation.customer.phone,
      khqrAvailable,
      defaultRateId: settings?.defaultRateId ?? null,
      rateIds: rates.map(({ rate }) => rate.id),
      zoneIds: zones.map((zone) => zone.id),
    }),
    ...edits,
  }
  const edit = (patch: InboxOrderFormEdits) =>
    orderForms.patch(conversationId, patch)

  // Quote
  const fulfillmentMode = fulfillmentModeFor(form.delivery)
  const isDelivery = fulfillmentMode === "delivery"
  const selectedRate =
    rates.find(({ rate }) => form.delivery === `rate:${rate.id}`) ?? null
  const selectedZone =
    zones.find((zone) =>
      selectedRate
        ? zone.id === selectedRate.rate.zoneId
        : form.delivery === `zone:${zone.id}`
    ) ?? null
  const usesCustomFee = canOverrideFee && form.delivery === "manual"
  const freeDelivery = canOverrideFee && isDelivery && form.freeShipping
  const customFeeMinor = parseMinorAmountInput(form.feeInput, currency)
  const customFeeMissing =
    usesCustomFee && !freeDelivery && customFeeMinor === null
  const subtotalMinor = lines.reduce(
    (sum, line) => sum + line.qty * line.unitPriceMinor,
    0
  )
  const quote = calculateOrderDeliveryFee({
    orderCurrency: currency,
    subtotalMinor,
    usdToKhrRate: 4100,
    fulfillmentMode,
    settings: {
      pickupEnabled: settings?.pickupEnabled ?? true,
      allowStaffManualOverride: settings?.allowStaffManualOverride ?? false,
      fallbackFlatFeeMinor: settings?.fallbackFlatFeeMinor ?? 0,
      fallbackCurrency: settings?.fallbackCurrency ?? currency,
      quoteVersion: settings?.quoteVersion ?? 1,
    },
    provider: selectedRate?.provider ?? null,
    rate: selectedRate?.rate ?? null,
    zone: selectedZone,
    staffOverride:
      usesCustomFee || freeDelivery
        ? {
            freeShipping: freeDelivery,
            manualFeeMinor: usesCustomFee ? (customFeeMinor ?? 0) : null,
            canOverridePermission: canOverrideFee,
          }
        : null,
  })
  const totals = computeInboxOrderTotals({
    lines,
    deliveryFeeMinor: quote.chargedFeeMinor,
    paymentMethod: form.paymentMethod,
  })

  const codSupported =
    !isDelivery || !selectedRate || selectedRate.provider.supportsCod
  const blocker =
    getInboxOrderBlocker({
      lines,
      paymentMethod: form.paymentMethod,
      khqrAvailable,
      walletEnabled: activeStore.plan !== "Free",
      locale,
    }) ??
    (customFeeMissing
      ? isKm
        ? "បញ្ចូលថ្លៃដឹកឱ្យបានត្រឹមត្រូវ"
        : "Enter a valid delivery fee"
      : form.paymentMethod === "cod" && !codSupported
        ? isKm
          ? `${selectedRate?.provider.name} មិនគាំទ្រការទូទាត់ពេលដល់ទេ`
          : `${selectedRate?.provider.name} doesn’t take cash on delivery`
        : null)

  // Adding items
  const searchRef = React.useRef<HTMLInputElement | null>(null)
  const [query, setQuery] = React.useState("")
  const [browsing, setBrowsing] = React.useState(false)
  const [customTitle, setCustomTitle] = React.useState<string | null>(null)
  const [lineFeedback, setLineFeedback] = React.useState<string | null>(null)
  const { products, searching } = useOrderCatalog({
    storeId,
    impersonationSessionId,
    query,
    localProducts,
  })
  const addingCustom = customTitle !== null
  const picking =
    !addingCustom && (lines.length === 0 || browsing || query.trim().length > 0)

  const closePicker = () => {
    setQuery("")
    setBrowsing(false)
  }
  const handleAdd = (
    product: InboxProductItem,
    variant: InboxProductItem["variants"][number]
  ) => {
    const result = addVariantToDraftLines(lines, product, variant, currency)
    setLineFeedback(result.error ?? null)
    onLinesChange(result.lines)
    closePicker()
  }
  const changeQty = (line: DraftOrderLine, delta: number) => {
    setLineFeedback(null)
    onLinesChange((prev) =>
      line.qty + delta < 1
        ? prev.filter((item) => item.key !== line.key)
        : updateDraftLineQty(prev, line.key, delta)
    )
  }

  // Saving
  const [pending, setPending] = React.useState<PendingAction | null>(null)
  const pendingRef = React.useRef(false)
  const run = async (action: PendingAction, task: () => Promise<void>) => {
    if (pendingRef.current) return
    pendingRef.current = true
    setPending(action)
    try {
      await task()
    } finally {
      pendingRef.current = false
      setPending(null)
    }
  }

  const deliveryFields = {
    fulfillmentMode,
    deliveryProviderId:
      isDelivery && selectedRate ? selectedRate.provider.id : null,
    deliveryRateId: isDelivery && selectedRate ? selectedRate.rate.id : null,
    deliveryZoneId: isDelivery && selectedZone ? selectedZone.id : null,
    freeShipping: freeDelivery ? true : undefined,
    manualDeliveryFeeMinor: usesCustomFee ? (customFeeMinor ?? 0) : null,
    deliveryQuote: {
      quoteVersion: quote.quoteVersion,
      rateId: quote.rateId,
      rateVersion: quote.rateVersion,
      zoneId: quote.zoneId,
      fulfillmentMode: quote.fulfillmentMode,
      feeCollectionMode: quote.feeCollectionMode,
      currency: quote.orderCurrency,
      chargedFeeMinor: quote.chargedFeeMinor,
      courierPayableFeeMinor: quote.courierPayableFeeMinor,
    },
  }

  const reportFailure = (result: { code?: string; message: string }) => {
    if (
      result.code === "DELIVERY_QUOTE_STALE" ||
      result.code === "DELIVERY_RATE_UNAVAILABLE"
    ) {
      onRefreshDeliverySettings?.()
    }
    toast.warning({ heading: result.message })
  }

  const saveDraft = async (): Promise<OrderDraft | null> => {
    const body = {
      items: lines.map((line) =>
        line.kind === "catalog"
          ? { kind: line.kind, variantId: line.variantId, qty: line.qty }
          : {
              kind: line.kind,
              title: line.title,
              qty: line.qty,
              unitPriceMinor: line.unitPriceMinor,
            }
      ),
      currency,
      ...deliveryFields,
      deliveryFeeMinor: quote.chargedFeeMinor,
      note: form.note.trim() || undefined,
    }
    const res = await runServerAction(() =>
      draft
        ? updateConversationOrderDraft(
            storeId,
            draft.id,
            body,
            impersonationSessionId
          )
        : createConversationOrderDraft(
            storeId,
            conversationId,
            body,
            impersonationSessionId
          )
    )
    if (!res.ok) {
      reportFailure(res)
      return null
    }
    onDraftSaved(res.data)
    return res.data
  }

  const handleSave = () =>
    run("save", async () => {
      const isUpdate = draft !== null
      if (!(await saveDraft())) return
      toast.success({
        heading: isUpdate
          ? isKm
            ? "បានកែប្រែព្រាងការបញ្ជាទិញ"
            : "Order draft updated"
          : isKm
            ? "បានរក្សាទុកព្រាងការបញ្ជាទិញ"
            : "Order draft saved",
      })
    })

  const handleSendSummary = () =>
    run("summary", async () => {
      const sent = await onSendSummaryMessage(
        buildInboxOrderChatSummary({
          storeName,
          customerName: formatCustomerName(conversation.customer),
          lines,
          subtotalMinor: totals.subtotalMinor,
          deliveryFeeMinor: totals.deliveryFeeMinor,
          courierPayableFeeMinor: quote.courierPayableFeeMinor,
          totalMinor: totals.totalMinor,
          currency,
          fulfillmentMode,
          phone: form.phone,
          address: form.address,
          zoneName: selectedZone?.name,
          providerName: quote.providerName,
          rateName: quote.rateName,
          note: form.note,
          locale,
        })
      )
      if (sent) {
        toast.success({
          heading: isKm ? "បានផ្ញើសង្ខេបទៅការជជែក" : "Order summary sent to chat",
        })
      }
    })

  const sendPaymentRequest = async (saved: OrderDraft, orderId: string) => {
    const res = await runServerAction(() =>
      createStorePaymentRequest(
        storeId,
        {
          conversationId,
          orderId,
          title: saved.items[0]?.title.slice(0, 100) ?? "Order payment",
          expiresInMinutes: 15,
        },
        impersonationSessionId
      )
    )
    if (!res.ok) {
      toast.warning({
        heading: isKm
          ? "បានបង្កើតការបញ្ជាទិញ ប៉ុន្តែមិនអាចផ្ញើ KHQR"
          : "Order created, but KHQR link failed",
        description: res.message,
      })
      return undefined
    }
    const { paymentRequest, message, conversation: updated } = res.data
    void navigator.clipboard
      ?.writeText(
        buildPublicPayUrl(window.location.origin, paymentRequest.publicToken)
      )
      .catch(() => {})
    return {
      paymentRequest,
      message,
      conversation: updated
        ? { ...conversation, ...updated, customer: conversation.customer }
        : null,
    }
  }

  const handleConfirm = () =>
    run("confirm", async () => {
      if (blocker) return
      const saved = await saveDraft()
      if (!saved) return
      const res = await runServerAction(() =>
        confirmOrderDraft(
          storeId,
          saved.id,
          {
            paymentMethod: form.paymentMethod,
            ...deliveryFields,
            deliveryZoneId: deliveryFields.deliveryZoneId ?? undefined,
            phone: form.phone.trim() || undefined,
            address: isDelivery
              ? form.address.trim() || undefined
              : "Store pickup",
            note: form.note.trim() || undefined,
          },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        reportFailure(res)
        return
      }
      const paymentRequestResult =
        form.paymentMethod === "khqr_direct" && form.sendKhqr
          ? await sendPaymentRequest(saved, res.data.orderId)
          : undefined
      onDraftConfirmed({ ...res.data, paymentRequestResult })
      onSelectDraft(null)
      toast.success({
        heading: paymentRequestResult
          ? isKm
            ? "បានបង្កើតការបញ្ជាទិញ និងផ្ញើ KHQR"
            : "Order confirmed and KHQR sent"
          : isKm
            ? "បានបញ្ជាក់ការបញ្ជាទិញ"
            : "Order created",
      })
    })

  // Leaving the open order
  const [cancelTarget, setCancelTarget] = React.useState<OrderDraft | null>(
    null
  )
  const requestOrder = (next: OrderDraft | null) => {
    closePicker()
    setCustomTitle(null)
    setLineFeedback(null)
    onRequestOrder(next)
  }
  const handleCancelDraft = (target: OrderDraft) =>
    run("cancel", async () => {
      const res = await runServerAction(() =>
        cancelOrderDraft(storeId, target.id, impersonationSessionId)
      )
      if (!res.ok) {
        reportFailure(res)
        return
      }
      onDraftCancelled(res.data)
      onSelectDraft(null)
      setCancelTarget(null)
      toast.success({
        heading: isKm ? "បានបោះបង់ព្រាង" : "Order draft cancelled",
      })
    })

  const busy = pending !== null
  const canSave = lines.length > 0 && !customFeeMissing
  const itemsText = formatMinor(totals.subtotalMinor, currency)
  const totalCaption = !isDelivery
    ? isKm
      ? "ទទួលនៅហាង"
      : "Store pickup"
    : quote.courierPayableFeeMinor > 0
      ? isKm
        ? `អតិថិជនបង់ ${formatMinor(quote.courierPayableFeeMinor, currency)} ឱ្យអ្នកដឹក`
        : `Customer pays courier ${formatMinor(quote.courierPayableFeeMinor, currency)}`
      : totals.deliveryFeeMinor === 0
        ? isKm
          ? `${itemsText} + ដឹកឥតគិតថ្លៃ`
          : `${itemsText} + free delivery`
        : isKm
          ? `${itemsText} + ដឹក ${formatMinor(totals.deliveryFeeMinor, currency)}`
          : `${itemsText} + ${formatMinor(totals.deliveryFeeMinor, currency)} delivery`
  const freeDeliveryGapMinor = quote.freeShippingRemainingMinor ?? 0

  return (
    <>
      {activeDrafts.length > 0 ? (
        <div className="flex h-10 shrink-0 items-center border-b border-border-gray px-2">
          <Dropdown.Root>
            <Dropdown.Trigger
              fullSizeAndButtonWithChevronToTheRight
              mode="ghost"
              size="small"
              className="w-full"
              disabled={busy}
            >
              {draft
                ? isKm
                  ? `ព្រាង៖ ${draftTitle(draft)}`
                  : `Draft: ${draftTitle(draft)}`
                : isKm
                  ? `ការបញ្ជាទិញថ្មី · ព្រាង ${activeDrafts.length}`
                  : `New order · ${activeDrafts.length} ${activeDrafts.length === 1 ? "draft" : "drafts"}`}
            </Dropdown.Trigger>
            <Dropdown.Content align="start" fullWidth sideOffset={4}>
              <Dropdown.RadioGroup
                value={draft?.id ?? "new"}
                onValueChange={(next) =>
                  requestOrder(
                    activeDrafts.find((item) => item.id === next) ?? null
                  )
                }
              >
                <Dropdown.RadioItem value="new">
                  {isKm ? "ការបញ្ជាទិញថ្មី" : "New order"}
                </Dropdown.RadioItem>
                {activeDrafts.map((item) => (
                  <Dropdown.RadioItem
                    key={item.id}
                    value={item.id}
                    disableTooltip
                    childrenClassName="flex items-center justify-between gap-3"
                  >
                    <span
                      className={cn(
                        "truncate",
                        containsKhmer(draftTitle(item)) && "leading-relaxed"
                      )}
                    >
                      {draftTitle(item)}
                    </span>
                    <span className="shrink-0 text-text-tertiary tabular-nums">
                      {formatMinor(item.totalMinor, item.currency)}
                    </span>
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        </div>
      ) : null}

      {/* The search command captures Enter and arrow keys, so only the search and its results live inside it. */}
      <Combobox.Command
        shouldFilter={false}
        inert={busy}
        className={cn("group/search", !picking && "flex-none")}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setBrowsing(false)
          }
        }}
      >
        <Combobox.Input
          ref={searchRef}
          value={query}
          onValueChange={(next) => {
            setQuery(next)
            setCustomTitle(null)
          }}
          onClear={() => setQuery("")}
          clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear search"}
          classNameWrapper="h-11 shrink-0 px-4"
          className={cn(
            "text-base sm:text-body-small-regular",
            isKm && "leading-relaxed"
          )}
          aria-label={isKm ? "បន្ថែមទំនិញ" : "Add products"}
          placeholder={
            isKm ? "បន្ថែមទំនិញតាមឈ្មោះ ឬ SKU" : "Add a product by name or SKU"
          }
          onClick={() => {
            setCustomTitle(null)
            setBrowsing(true)
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && !picking) setBrowsing(true)
            if (event.key === "Enter" && !picking) event.preventDefault()
            if (event.key === "Escape" && (query || browsing)) closePicker()
          }}
        />
        {picking ? (
          <ScrollArea
            className="min-h-0 flex-1"
            viewportClassName="scroll-py-2"
            // Keeps focus in the search field, so the next product can be typed.
            onMouseDown={(event) => event.preventDefault()}
          >
            <Combobox.List
              height="none"
              className="overflow-visible p-2"
              label={isKm ? "ទំនិញ" : "Products"}
            >
              <OrderProductResults
                products={products}
                searching={searching}
                query={query}
                isKm={isKm}
                onAdd={handleAdd}
                onAddCustom={() => {
                  setCustomTitle(query.trim())
                  closePicker()
                }}
              />
            </Combobox.List>
          </ScrollArea>
        ) : null}
      </Combobox.Command>

      {picking ? null : (
        <ScrollArea className="min-h-0 min-w-0 flex-1" inert={busy}>
          {addingCustom ? (
            <CustomItemForm
              initialTitle={customTitle}
              currency={currency}
              isKm={isKm}
              onCancel={() => setCustomTitle(null)}
              onAdd={(line) => {
                setCustomTitle(null)
                setLineFeedback(null)
                onLinesChange((prev) => [...prev, line])
              }}
            />
          ) : (
            <div className="flex flex-col">
              <ul className="flex flex-col px-4 py-2">
                {lines.map((line) => {
                  const atLimit =
                    line.kind === "catalog"
                      ? line.qty >= line.maxQty
                      : line.qty >= 999
                  return (
                    <li
                      key={line.key}
                      className="flex min-h-12 items-center gap-2 py-1.5"
                    >
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span
                          title={line.title}
                          className={cn(
                            "truncate text-body-small-medium text-text-primary",
                            containsKhmer(line.title) && "leading-relaxed"
                          )}
                        >
                          {line.title}
                        </span>
                        <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                          {formatMinor(line.unitPriceMinor, currency)}
                          {atLimit && line.kind === "catalog"
                            ? isKm
                              ? " · អស់ពីស្តុក"
                              : " · all in stock added"
                            : ""}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center rounded-md bg-bg-secondary">
                        <Button
                          type="button"
                          mode="ghost"
                          size="icon-sm"
                          aria-label={
                            line.qty === 1
                              ? isKm
                                ? `លុប ${line.title}`
                                : `Remove ${line.title}`
                              : isKm
                                ? `បន្ថយចំនួន ${line.title}`
                                : `Decrease quantity for ${line.title}`
                          }
                          onClick={() => changeQty(line, -1)}
                        >
                          <HugeiconsIcon
                            icon={line.qty === 1 ? Delete02Icon : MinusSignIcon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </Button>
                        <span className="min-w-6 text-center text-body-small-medium text-text-primary tabular-nums">
                          {line.qty}
                        </span>
                        <Button
                          type="button"
                          mode="ghost"
                          size="icon-sm"
                          disabled={atLimit}
                          aria-label={
                            isKm
                              ? `បន្ថែមចំនួន ${line.title}`
                              : `Increase quantity for ${line.title}`
                          }
                          onClick={() => changeQty(line, 1)}
                        >
                          <HugeiconsIcon
                            icon={Add01Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                      <span className="min-w-16 shrink-0 text-right text-body-small-medium text-text-primary tabular-nums">
                        {formatMinor(line.qty * line.unitPriceMinor, currency)}
                      </span>
                    </li>
                  )
                })}
              </ul>
              {lineFeedback ? (
                <p
                  role="status"
                  className="px-4 pb-2 text-body-mini-regular text-amber-emphasis"
                >
                  {lineFeedback}
                </p>
              ) : null}

              <div className="flex flex-col gap-0.5 border-t border-border-gray py-2 pr-2 pl-4">
                <DeliveryRow
                  isKm={isKm}
                  value={form.delivery}
                  freeShipping={freeDelivery}
                  rates={rates}
                  zones={zones}
                  pickupEnabled={settings?.pickupEnabled !== false}
                  canOverrideFee={canOverrideFee}
                  flatFeeMinor={settings?.fallbackFlatFeeMinor ?? 0}
                  flatFeeCurrency={settings?.fallbackCurrency ?? currency}
                  orderCurrency={currency}
                  onChange={(delivery) =>
                    edit({ delivery, freeShipping: false })
                  }
                  onFreeShippingChange={(freeShipping) =>
                    edit({ freeShipping })
                  }
                />
                {usesCustomFee && !freeDelivery ? (
                  <OrderTextRow
                    label={isKm ? "ថ្លៃដឹក" : "Fee"}
                    isKm={isKm}
                    inputMode="decimal"
                    autoFocus={!form.feeInput}
                    placeholder={currency === "KHR" ? "0" : "0.00"}
                    value={form.feeInput}
                    onChange={(feeInput) => edit({ feeInput })}
                  />
                ) : null}
                <OrderTextRow
                  label={isKm ? "ទូរស័ព្ទ" : "Phone"}
                  isKm={isKm}
                  inputMode="tel"
                  maxLength={32}
                  placeholder={isKm ? "បន្ថែមលេខទូរស័ព្ទ" : "Add phone number"}
                  value={form.phone}
                  onChange={(phone) => edit({ phone })}
                />
                {isDelivery ? (
                  <OrderTextRow
                    label={isKm ? "អាសយដ្ឋាន" : "Address"}
                    isKm={isKm}
                    multiline
                    maxLength={300}
                    placeholder={
                      isKm ? "ផ្លូវ សង្កាត់ ខណ្ឌ" : "Street, sangkat, khan"
                    }
                    value={form.address}
                    onChange={(address) => edit({ address })}
                  />
                ) : null}
                <PaymentRow
                  isKm={isKm}
                  value={form.paymentMethod}
                  sendKhqr={form.sendKhqr}
                  khqrAvailable={khqrAvailable}
                  walletEnabled={activeStore.plan !== "Free"}
                  codSupported={codSupported}
                  onChange={(paymentMethod) => edit({ paymentMethod })}
                  onSendKhqrChange={(sendKhqr) => edit({ sendKhqr })}
                />
                <OrderTextRow
                  label={isKm ? "ចំណាំ" : "Note"}
                  isKm={isKm}
                  multiline
                  placeholder={isKm ? "បន្ថែមចំណាំ" : "Add a note"}
                  value={form.note}
                  onChange={(note) => edit({ note })}
                />
              </div>
            </div>
          )}
        </ScrollArea>
      )}

      {lines.length > 0 || draft ? (
        <div className="flex shrink-0 flex-col gap-3 border-t border-border-gray px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-baseline justify-between gap-2 text-text-primary">
              <span
                className={cn(
                  "text-body-small-medium",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm ? "សរុប" : "Total"}
              </span>
              <span className="text-title-mini-medium tabular-nums">
                {formatMinor(totals.totalMinor, currency)}
              </span>
            </div>
            <p
              className={cn(
                "text-body-mini-regular text-text-tertiary tabular-nums",
                isKm && "leading-relaxed"
              )}
            >
              {totalCaption}
            </p>
            {freeDeliveryGapMinor > 0 && lines.length > 0 ? (
              <p
                className={cn(
                  "text-body-mini-regular text-text-tertiary tabular-nums",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm
                  ? `ថែម ${formatMinor(freeDeliveryGapMinor, currency)} ទៀត ដើម្បីដឹកឥតគិតថ្លៃ`
                  : `Add ${formatMinor(freeDeliveryGapMinor, currency)} more for free delivery`}
              </p>
            ) : null}
          </div>

          {blocker ? (
            <p
              role="status"
              className={cn(
                "text-body-mini-regular text-amber-emphasis",
                isKm && "leading-relaxed"
              )}
            >
              {blocker}
            </p>
          ) : null}

          <div className="flex gap-2">
            <Button
              type="button"
              mode="primary"
              className="min-w-0 flex-1"
              loading={{ isLoading: pending === "confirm" }}
              disabled={busy || Boolean(blocker)}
              onClick={() => void handleConfirm()}
            >
              {form.paymentMethod === "khqr_direct" && form.sendKhqr
                ? isKm
                  ? "បញ្ជាក់ និងផ្ញើ KHQR"
                  : "Confirm & send KHQR"
                : isKm
                  ? "បញ្ជាក់ការបញ្ជាទិញ"
                  : "Confirm order"}
            </Button>
            <Dropdown.Root>
              <Dropdown.Trigger asChild>
                <Button
                  type="button"
                  mode="secondary"
                  size="icon"
                  aria-label={isKm ? "សកម្មភាពបន្ថែម" : "More order actions"}
                  loading={{ isLoading: busy && pending !== "confirm" }}
                  disabled={busy}
                >
                  <HugeiconsIcon
                    icon={MoreHorizontalIcon}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </Button>
              </Dropdown.Trigger>
              <Dropdown.Content
                align="end"
                side="top"
                size={208}
                sideOffset={6}
                restoreTriggerFocus
              >
                <Dropdown.Item
                  disabled={!canSave}
                  start={
                    <HugeiconsIcon
                      icon={SentIcon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  }
                  onSelect={() => void handleSendSummary()}
                >
                  {isKm ? "ផ្ញើសង្ខេបទៅការជជែក" : "Send summary to chat"}
                </Dropdown.Item>
                <Dropdown.Item
                  disabled={!canSave}
                  start={
                    <HugeiconsIcon
                      icon={FloppyDiskIcon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  }
                  onSelect={() => void handleSave()}
                >
                  {draft
                    ? isKm
                      ? "រក្សាទុកការកែប្រែ"
                      : "Save changes"
                    : isKm
                      ? "រក្សាទុកព្រាង"
                      : "Save draft"}
                </Dropdown.Item>
                <Dropdown.Separator />
                <Dropdown.Item
                  destructive
                  start={
                    <HugeiconsIcon
                      icon={Delete02Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  }
                  onSelect={() =>
                    draft ? setCancelTarget(draft) : requestOrder(null)
                  }
                >
                  {draft
                    ? isKm
                      ? "បោះបង់ព្រាង"
                      : "Cancel draft"
                    : isKm
                      ? "សម្អាតការបញ្ជាទិញ"
                      : "Clear order"}
                </Dropdown.Item>
              </Dropdown.Content>
            </Dropdown.Root>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open && pending !== "cancel") setCancelTarget(null)
        }}
        variant="destructive"
        overlayZIndex={inDrawer ? "drawer" : "dialog"}
        title={isKm ? "បោះបង់ព្រាងការបញ្ជាទិញ?" : "Cancel order draft?"}
        description={
          isKm
            ? "សកម្មភាពនេះនឹងបោះបង់ព្រាងនេះ និងបញ្ចេញស្តុកដែលបានបម្រុងទុក។"
            : "This cancels the saved order draft and releases any reserved stock."
        }
        confirmText={isKm ? "បោះបង់ព្រាង" : "Cancel draft"}
        cancelText={isKm ? "រក្សាទុក" : "Keep draft"}
        isLoading={pending === "cancel"}
        onConfirm={() => {
          if (cancelTarget) void handleCancelDraft(cancelTarget)
        }}
      />
    </>
  )
}
