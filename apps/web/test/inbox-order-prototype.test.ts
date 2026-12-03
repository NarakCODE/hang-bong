import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { VariantCard } from "../app/prototypes/inbox-order/variant-card"
import { VariantDock } from "../app/prototypes/inbox-order/variant-dock"
import { VariantTicket } from "../app/prototypes/inbox-order/variant-ticket"
import {
  FREE_OVER_CENTS,
  addableFromQuery,
  applyAdd,
  applyDistrict,
  applyPrice,
  applyProvince,
  applyQty,
  buildPaymentMessage,
  buildSummary,
  computeTotals,
  filterCatalog,
  initialDraft,
  parseDollarsLoose,
  pushOutbound,
  sanitizeMoney,
  sendBlocker,
} from "../app/prototypes/inbox-order/order-model"

const SUMMARY = [
  "Order for ស្រីមុំ ឈួន",
  "2 × Iced Khmer latte, Regular — $5.00",
  "Delivery — $1.50",
  "Total — $6.50",
  "Pay with KHQR",
].join("\n")

test("seeded latte order totals stay in cents and free shipping is manual", () => {
  const draft = initialDraft()
  assert.deepEqual(computeTotals(draft), {
    subtotal: 500,
    discount: 0,
    delivery: 150,
    total: 650,
    codDue: 0,
  })
  assert.equal(draft.freeShipping, false)
  assert.equal(buildSummary(draft), SUMMARY)
  assert.equal(
    buildPaymentMessage(draft),
    "Pay $6.50 with KHQR: https://pay.hangbong.test/khqr/srey-latte"
  )
  assert.equal(buildSummary(draft).includes("Confirmed"), false)
  assert.equal(buildSummary(draft).includes("New"), false)
})

test("discount, deal price, pickup, and COD change what is still to collect", () => {
  const priced = applyPrice(initialDraft(), "latte-reg", 200)
  assert.equal(computeTotals(priced).subtotal, 400)
  assert.equal(computeTotals(priced).total, 550)

  const discounted = { ...initialDraft(), discount: "100" }
  assert.equal(computeTotals(discounted).discount, 500)
  assert.equal(computeTotals(discounted).total, 150)

  const overFreeThreshold = {
    ...initialDraft(),
    lines: [
      {
        key: "latte-lg",
        variantId: "latte-lg",
        qty: 5,
        unitPrice: FREE_OVER_CENTS,
      },
    ],
  }
  assert.ok(computeTotals(overFreeThreshold).subtotal > FREE_OVER_CENTS)
  assert.equal(overFreeThreshold.freeShipping, false)
  assert.equal(computeTotals(overFreeThreshold).delivery, 150)

  const free = { ...initialDraft(), freeShipping: true }
  assert.equal(computeTotals(free).delivery, 0)
  assert.match(buildSummary(free), /Delivery — free/)

  const pickup = {
    ...initialDraft(),
    fulfillment: "pickup" as const,
    addressMode: "new" as const,
    street: "",
  }
  assert.equal(computeTotals(pickup).delivery, 0)
  assert.equal(sendBlocker(pickup), null)
  assert.match(buildSummary(pickup), /Pickup at BKK1 — \$0\.00/)

  const cod = { ...initialDraft(), payment: "cod" as const }
  assert.equal(computeTotals(cod).codDue, 650)
  assert.equal(
    buildPaymentMessage(cod),
    "Cash on delivery: $6.50 due when the order arrives."
  )
  assert.equal(
    buildPaymentMessage({ ...initialDraft(), payment: "aba" }),
    "Pay $6.50 with ABA PayWay: https://pay.hangbong.test/aba/srey-latte"
  )
})

test("stock, search, address, and send rules", () => {
  assert.equal(sanitizeMoney("12a.3.4"), "12.34")
  assert.equal(parseDollarsLoose("1."), 100)
  assert.equal(parseDollarsLoose(""), null)
  assert.equal(parseDollarsLoose("1.234"), null)

  const incremented = applyAdd(initialDraft(), "latte-reg")
  assert.equal(incremented.notice, null)
  assert.equal(incremented.draft.lines[0]?.qty, 3)

  let capped = initialDraft()
  for (let i = 0; i < 4; i += 1) capped = applyAdd(capped, "latte-reg").draft
  const blocked = applyAdd(capped, "latte-reg")
  assert.equal(blocked.notice, "Only 5 in stock")
  assert.equal(blocked.draft.lines[0]?.qty, 5)

  const cold = applyAdd(initialDraft(), "cold-brew")
  assert.equal(cold.notice, "Out of stock")
  assert.equal(cold.draft.lines.length, 1)

  const qty = applyQty(initialDraft(), "latte-reg", 9)
  assert.equal(qty.notice, "Only 5 in stock")
  assert.equal(qty.draft.lines[0]?.qty, 5)
  assert.equal(applyQty(initialDraft(), "latte-reg", 0).draft.lines[0]?.qty, 1)

  assert.equal(addableFromQuery("")?.id, "latte-reg")
  assert.equal(addableFromQuery("cold"), null)
  assert.equal(addableFromQuery("matcha")?.id, "matcha")
  assert.equal(filterCatalog("កាហ្វេ").length, 2)
  assert.equal(filterCatalog("RC-CRO")[0]?.id, "croissant")
  assert.equal(filterCatalog("zzz").length, 0)

  const kandal = applyProvince(initialDraft(), "Kandal")
  assert.equal(kandal.district, "Ta Khmau")
  assert.equal(kandal.commune, "Ta Khmau")
  const toulKork = applyDistrict(initialDraft(), "Toul Kork")
  assert.equal(toulKork.commune, "Boeung Kak 1")

  assert.equal(sendBlocker(initialDraft()), null)
  assert.equal(sendBlocker({ ...initialDraft(), lines: [] }), "Add a product first")
  assert.equal(
    sendBlocker({ ...initialDraft(), addressMode: "new", street: "  " }),
    "Add a street for delivery"
  )

  const noted = { ...initialDraft(), note: "  Less ice  " }
  assert.match(buildSummary(noted), /Note: Less ice/)

  const thread = pushOutbound(
    [{ id: "m1", direction: "in", body: "Hi", at: "09:14" }],
    "On the way"
  )
  assert.equal(thread[1]?.direction, "out")
  assert.equal(thread[1]?.body, "On the way")
})

test("each inbox order variant renders the chat and the cashier form", () => {
  const telegram = renderToStaticMarkup(createElement(VariantTicket))
  const closed = renderToStaticMarkup(
    createElement(VariantTicket, { startOpen: false })
  )
  const messenger = renderToStaticMarkup(createElement(VariantDock))
  const instagram = renderToStaticMarkup(createElement(VariantCard))

  for (const html of [telegram, messenger, instagram]) {
    assert.match(html, /ស្រីមុំ ឈួន/)
    assert.ok(
      html.includes("https://api.dicebear.com/11.x/jonna/svg?seed=Felix")
    )
    assert.match(html, /data-slot="avatar-image"/)
    assert.match(html, /យក ២ ធម្មតា/)
    assert.match(html, /Iced Khmer latte/)
    assert.match(html, /\$6\.50/)
    assert.match(html, /HB-0988/)
    assert.match(html, /HB-0910/)
    assert.match(html, /Cold brew/)
    assert.match(html, /Out of stock/)
    assert.match(html, /ABA PayWay/)
    assert.match(html, /KHQR/)
    assert.match(html, /Cash on delivery/)
    assert.match(html, /Free over \$15/)
    assert.match(html, /Send payment link/)
    assert.match(html, /Copy into chat/)
    assert.match(html, /St 306/)
    assert.match(html, /Inbox · this chat/)
    assert.match(html, /data-slot="message-scroller"/)
    assert.match(html, /data-slot="bubble"/)
    assert.match(html, /data-position="first"/)
    assert.match(html, /data-position="last"/)
    assert.match(html, /Buy now/)
    assert.equal(html.includes("Add a product first"), false)
    assert.equal(html.includes("Warehouse"), false)
    assert.equal(html.includes("Wholesale"), false)
    assert.equal(html.includes(">Email<"), false)
  }

  assert.match(telegram, /data-variant="telegram"/)
  assert.match(telegram, /Last seen recently/)
  assert.match(telegram, /December 3/)
  assert.match(telegram, /Read/)
  assert.match(telegram, /Love, 1/)
  assert.match(telegram, /2764\.png/)
  assert.equal(telegram.includes("Today"), false)
  assert.match(telegram, /max-h-\[58%\]/)
  assert.match(telegram, /Create order/)
  assert.match(telegram, /Close/)
  assert.match(telegram, /Send order/)
  assert.equal(/Seen/.test(telegram), false)
  assert.equal(telegram.includes("Active now"), false)
  assert.equal(telegram.includes("@sreymom"), false)
  assert.equal(telegram.includes("Draft order"), false)
  assert.equal(telegram.includes('aria-label="Message"'), false)
  assert.equal(telegram.includes("Add emoji"), false)

  assert.match(closed, /Create order/)
  assert.match(closed, /aria-label="Message"/)
  assert.match(closed, /Add emoji/)
  assert.match(closed, /placeholder="Message"/)
  assert.equal(closed.includes("Close"), false)
  assert.equal(closed.includes("Send order"), false)
  assert.equal(closed.includes("Cold brew"), false)

  assert.match(messenger, /data-variant="messenger"/)
  assert.match(messenger, /Today/)
  assert.match(messenger, /Active now/)
  assert.match(messenger, /Seen/)
  assert.match(messenger, /placeholder="Aa"/)
  assert.match(messenger, /md:border-l/)
  assert.match(messenger, /max-h-\[52%\]/)
  assert.match(messenger, /Send order/)
  assert.match(messenger, /aria-label="Message"/)
  assert.match(messenger, /Add emoji/)
  assert.equal(messenger.includes("Last seen recently"), false)
  assert.equal(messenger.includes("@sreymom"), false)
  assert.equal(messenger.includes("max-h-[58%]"), false)
  assert.equal(messenger.includes("Draft order"), false)

  assert.match(instagram, /data-variant="instagram"/)
  assert.match(instagram, /Today/)
  assert.match(instagram, /@sreymom/)
  assert.match(instagram, /Active now/)
  assert.match(instagram, /Seen/)
  assert.match(instagram, /placeholder="Message"/)
  assert.match(instagram, /max-w-xl/)
  assert.match(instagram, /Draft order/)
  assert.match(instagram, /Confirm order/)
  assert.match(instagram, /aria-label="Message"/)
  assert.match(instagram, /Add emoji/)
  assert.equal(instagram.includes("Last seen recently"), false)
  assert.equal(instagram.includes("md:border-l"), false)
  assert.equal(instagram.includes("max-h-[58%]"), false)
})
