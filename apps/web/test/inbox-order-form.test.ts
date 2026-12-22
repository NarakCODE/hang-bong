import assert from "node:assert/strict"
import test from "node:test"
import type { OrderDraft } from "@hangbong/contracts"

import {
  createInboxOrderFormStore,
  getInboxOrderFormDefaults,
  hasUnsavedOrderChanges,
} from "../lib/inbox-order-form"
import { hydrateDraftLinesFromOrderDraft } from "../lib/inbox-order-state"

const VARIANT = "22222222-2222-4222-8222-222222222222"
const RATE = "33333333-3333-4333-8333-333333333333"

const DRAFT = {
  id: "11111111-1111-4111-8111-111111111111",
  currency: "USD",
  items: [
    {
      kind: "catalog",
      variantId: VARIANT,
      title: "Latte",
      qty: 2,
      unitPriceMinor: 250,
      lineTotalMinor: 500,
    },
  ],
  fulfillmentMode: "delivery",
  deliveryRateId: RATE,
  deliveryZoneId: null,
  deliveryFeeMinor: 150,
  deliveryFeeSource: "rate",
  freeShippingOverride: false,
  manualDeliveryFeeMinor: null,
  note: "Ring twice",
} as unknown as OrderDraft

const BASE = {
  draft: null,
  customerPhone: " 012 345 678 ",
  khqrAvailable: true,
  defaultRateId: null,
  rateIds: [] as string[],
  zoneIds: [] as string[],
}

test("typed details survive a save and are scoped to their conversation", () => {
  const store = createInboxOrderFormStore()
  let notified = 0
  const unsubscribe = store.subscribe(() => notified++)
  store.patch("a", { phone: "099", address: "St 271", note: "Hi" })
  store.patch("a", { paymentMethod: "cod" })
  assert.deepEqual(store.get("a"), {
    phone: "099",
    address: "St 271",
    note: "Hi",
    paymentMethod: "cod",
  })
  assert.deepEqual(store.get("b"), {})
  // useSyncExternalStore needs a stable snapshot between changes.
  assert.equal(store.get("b"), store.get("c"))
  assert.equal(notified, 2)
  unsubscribe()
  store.patch("a", { note: "" })
  assert.equal(notified, 2)
})

test("the next order keeps who and where, and nothing else", () => {
  const store = createInboxOrderFormStore()
  store.patch("a", { address: "St 271", note: "Hi", freeShipping: true })
  store.startNextOrder("a")
  assert.deepEqual(store.get("a"), { address: "St 271" })
})

test("new orders default to the store's rate, then a zone, then the flat fee", () => {
  const pick = (patch: Partial<typeof BASE> & { defaultRateId?: string }) =>
    getInboxOrderFormDefaults({ ...BASE, ...patch } as Parameters<
      typeof getInboxOrderFormDefaults
    >[0]).delivery
  assert.equal(
    pick({ rateIds: ["r1", "r2"], defaultRateId: "r2" as never }),
    "rate:r2"
  )
  assert.equal(
    pick({ rateIds: ["r1"], defaultRateId: "archived" as never }),
    "rate:r1"
  )
  assert.equal(pick({ zoneIds: ["z1"] }), "zone:z1")
  assert.equal(pick({}), "fallback")
})

test("payment starts on a method the store can take", () => {
  assert.equal(getInboxOrderFormDefaults(BASE).paymentMethod, "khqr_direct")
  assert.equal(
    getInboxOrderFormDefaults({ ...BASE, khqrAvailable: false }).paymentMethod,
    "cod"
  )
  assert.equal(getInboxOrderFormDefaults(BASE).phone, "012 345 678")
})

test("an opened draft restores its delivery, fee, and note", () => {
  const open = (patch: Partial<OrderDraft>) =>
    getInboxOrderFormDefaults({ ...BASE, draft: { ...DRAFT, ...patch } })
  assert.equal(open({}).delivery, `rate:${RATE}`)
  assert.equal(open({}).note, "Ring twice")
  assert.equal(open({ fulfillmentMode: "pickup" }).delivery, "pickup")
  const manual = open({
    deliveryRateId: null,
    deliveryFeeSource: "manual_override",
    manualDeliveryFeeMinor: 175,
  })
  assert.equal(manual.delivery, "manual")
  assert.equal(manual.feeInput, "1.75")
})

test("only real changes ask before leaving an order", () => {
  const lines = hydrateDraftLinesFromOrderDraft(DRAFT, [])
  const changed = (
    edits: Parameters<typeof hasUnsavedOrderChanges>[0]["edits"],
    next = lines,
    draft: OrderDraft | null = DRAFT
  ) => hasUnsavedOrderChanges({ draft, lines: next, edits })
  assert.equal(changed({}), false)
  assert.equal(
    changed({ note: "Ring twice ", delivery: `rate:${RATE}` }),
    false
  )
  // Drafts don't store these, so they never count as unsaved.
  assert.equal(changed({ phone: "099", address: "St 1" }), false)
  assert.equal(changed({ note: "" }), true)
  assert.equal(changed({ delivery: "pickup" }), true)
  assert.equal(changed({}, [{ ...lines[0]!, qty: 3 }]), true)
  assert.equal(changed({}, []), true)
  assert.equal(changed({}, [], null), false)
  assert.equal(changed({}, lines, null), true)
  const manual = {
    ...DRAFT,
    deliveryRateId: null,
    deliveryFeeSource: "manual_override",
    manualDeliveryFeeMinor: 150,
  } as OrderDraft
  assert.equal(changed({ feeInput: "1.5" }, lines, manual), false)
  assert.equal(changed({ feeInput: "2" }, lines, manual), true)
})
