import type { Currency, OrderDraft } from "@hangbong/contracts"

import { parseMinorAmountInput } from "@/lib/chat-commerce-state"
import type {
  DraftOrderLine,
  DraftPaymentMethod,
  FulfillmentMode,
} from "@/lib/inbox-order-state"

export type DeliveryChoice =
  "pickup" | "fallback" | "manual" | `rate:${string}` | `zone:${string}`

export type InboxOrderForm = {
  delivery: DeliveryChoice
  freeShipping: boolean
  /** Custom delivery fee as typed. */
  feeInput: string
  note: string
  phone: string
  address: string
  paymentMethod: DraftPaymentMethod
  sendKhqr: boolean
}

/** Only what staff changed; everything else follows the defaults. */
export type InboxOrderFormEdits = Partial<InboxOrderForm>

const NO_EDITS: InboxOrderFormEdits = {}

/**
 * Order details typed per conversation. Kept outside the panel so saving a
 * draft, closing the panel, or switching chats never loses them, and outside
 * React state so inputs in the drawer update in step with typing.
 */
export function createInboxOrderFormStore() {
  const edits = new Map<string, InboxOrderFormEdits>()
  const listeners = new Set<() => void>()
  const set = (conversationId: string, next: InboxOrderFormEdits) => {
    edits.set(conversationId, next)
    listeners.forEach((listener) => listener())
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    get: (conversationId: string) => edits.get(conversationId) ?? NO_EDITS,
    patch(conversationId: string, patch: InboxOrderFormEdits) {
      set(conversationId, { ...edits.get(conversationId), ...patch })
    },
    /** For the next order: keeps who and where, drops the rest. */
    startNextOrder(conversationId: string) {
      const { phone, address } = edits.get(conversationId) ?? NO_EDITS
      set(conversationId, {
        ...(phone === undefined ? {} : { phone }),
        ...(address === undefined ? {} : { address }),
      })
    },
  }
}

export type InboxOrderFormStore = ReturnType<typeof createInboxOrderFormStore>

export function formatMinorInput(minor: number, currency: Currency): string {
  if (minor <= 0) return ""
  return currency === "KHR" ? String(minor) : (minor / 100).toFixed(2)
}

function draftDeliveryChoice(draft: OrderDraft): DeliveryChoice {
  if (draft.fulfillmentMode === "pickup") return "pickup"
  if (draft.deliveryRateId) return `rate:${draft.deliveryRateId}`
  if (draft.deliveryZoneId) return `zone:${draft.deliveryZoneId}`
  const overridden =
    draft.deliveryFeeSource === "manual_override" ||
    draft.freeShippingOverride ||
    draft.manualDeliveryFeeMinor !== null
  return overridden ? "manual" : "fallback"
}

export function getInboxOrderFormDefaults(input: {
  draft: OrderDraft | null
  customerPhone: string | null
  khqrAvailable: boolean
  defaultRateId: string | null
  rateIds: readonly string[]
  zoneIds: readonly string[]
}): InboxOrderForm {
  const { draft, rateIds, zoneIds, defaultRateId } = input
  const rateId =
    defaultRateId && rateIds.includes(defaultRateId)
      ? defaultRateId
      : rateIds[0]
  const delivery: DeliveryChoice = draft
    ? draftDeliveryChoice(draft)
    : rateId
      ? `rate:${rateId}`
      : zoneIds[0]
        ? `zone:${zoneIds[0]}`
        : "fallback"
  const draftFeeMinor = draft
    ? (draft.manualDeliveryFeeMinor ??
      (delivery === "manual" ? draft.deliveryFeeMinor : 0))
    : 0

  return {
    delivery,
    freeShipping: draft?.freeShippingOverride ?? false,
    feeInput: draft ? formatMinorInput(draftFeeMinor, draft.currency) : "",
    note: draft?.note ?? "",
    phone: input.customerPhone?.trim() ?? "",
    address: "",
    paymentMethod: input.khqrAvailable ? "khqr_direct" : "cod",
    sendKhqr: true,
  }
}

export function fulfillmentModeFor(delivery: DeliveryChoice): FulfillmentMode {
  return delivery === "pickup" ? "pickup" : "delivery"
}

/** Whether opening another draft would throw away work. */
export function hasUnsavedOrderChanges(input: {
  draft: OrderDraft | null
  lines: readonly DraftOrderLine[]
  edits: InboxOrderFormEdits
}): boolean {
  const { draft, lines, edits } = input
  if (!draft) return lines.length > 0
  if (edits.note !== undefined && edits.note.trim() !== (draft.note ?? "")) {
    return true
  }
  if (
    edits.delivery !== undefined &&
    edits.delivery !== draftDeliveryChoice(draft)
  ) {
    return true
  }
  if (
    edits.freeShipping !== undefined &&
    edits.freeShipping !== draft.freeShippingOverride
  ) {
    return true
  }
  if (
    edits.feeInput !== undefined &&
    (edits.delivery ?? draftDeliveryChoice(draft)) === "manual" &&
    parseMinorAmountInput(edits.feeInput, draft.currency) !==
      (draft.manualDeliveryFeeMinor ?? draft.deliveryFeeMinor)
  ) {
    return true
  }
  if (draft.items.length !== lines.length) return true
  return draft.items.some((item, index) => {
    const line = lines[index]!
    return (
      line.qty !== item.qty ||
      line.title !== item.title ||
      line.unitPriceMinor !== item.unitPriceMinor ||
      (line.kind === "catalog" && line.variantId !== item.variantId)
    )
  })
}
