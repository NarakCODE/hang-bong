import assert from "node:assert/strict"
import test from "node:test"

import type { InboxQuickReply } from "@hangbong/contracts"
import type { InboxCustomerOrderSummary } from "@/lib/api/inbox"
import {
  filterBuiltinSlashCommands,
  filterCustomerOrdersForSlash,
  filterQuickRepliesForLanguage,
  formatOrderStatusSummary,
  isReservedSlashShortcut,
  parseInboxSlashInput,
  parseKhqrSlashArgs,
  RESERVED_INBOX_SLASH_COMMANDS,
} from "@/lib/inbox-slash-commands"

const STORE_ID = "00000000-0000-4000-8000-0000000000a1"

const SAMPLE_REPLIES: InboxQuickReply[] = [
  {
    id: "00000000-0000-4000-8000-000000000301",
    storeId: STORE_ID,
    shortcut: "delivery",
    title: "Phnom Penh delivery",
    bodyEn: "Delivery in Phnom Penh takes 1-2 hours.",
    bodyKm: "ដឹកជញ្ជូននៅភ្នំពេញប្រើពេល ១-២ ម៉ោង។",
    createdAt: "2026-12-02T09:00:00.000Z",
    updatedAt: "2026-12-02T09:00:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000302",
    storeId: STORE_ID,
    shortcut: "en_only",
    title: "English only greeting",
    bodyEn: "Welcome to our store!",
    bodyKm: "",
    createdAt: "2026-12-02T09:00:00.000Z",
    updatedAt: "2026-12-02T09:00:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000303",
    storeId: STORE_ID,
    shortcut: "km_only",
    title: "Khmer only thanks",
    bodyEn: "",
    bodyKm: "សូមអរគុណច្រើន!",
    createdAt: "2026-12-02T09:00:00.000Z",
    updatedAt: "2026-12-02T09:00:00.000Z",
  },
]

const SAMPLE_ORDERS: InboxCustomerOrderSummary[] = [
  {
    id: "ord-1",
    orderNumber: "HB-1042",
    status: "preparing",
    paymentMethod: "khqr_direct",
    totalMinor: 1250,
    currency: "USD",
    createdAt: "2026-12-03T08:00:00.000Z",
  },
  {
    id: "ord-2",
    orderNumber: "HB-1039",
    status: "completed",
    paymentMethod: "khqr_slip",
    totalMinor: 24000,
    currency: "KHR",
    createdAt: "2026-12-01T08:00:00.000Z",
  },
]

test("parseInboxSlashInput handles root, command search, non-slash, and multiline inputs", () => {
  assert.deepEqual(parseInboxSlashInput("hello"), { active: false })
  assert.deepEqual(parseInboxSlashInput("/khqr 10\nnext"), { active: false })
  assert.deepEqual(parseInboxSlashInput("/"), {
    active: true,
    mode: "root",
    query: "",
  })
  assert.deepEqual(parseInboxSlashInput("/kh"), {
    active: true,
    mode: "command_search",
    query: "kh",
  })
  assert.deepEqual(parseInboxSlashInput("/unknown extra"), { active: false })
})

test("parseKhqrSlashArgs parses positive USD/KHR amounts and optional note", () => {
  assert.deepEqual(parseKhqrSlashArgs(""), {
    amountInput: "",
    amountValid: false,
    currencyHint: null,
    note: "",
    hasArgs: false,
  })

  assert.deepEqual(parseKhqrSlashArgs("12.50 deposit for latte"), {
    amountInput: "12.50",
    amountValid: true,
    currencyHint: "USD",
    note: "deposit for latte",
    hasArgs: true,
  })

  assert.deepEqual(parseKhqrSlashArgs("18,000 order #42"), {
    amountInput: "18000",
    amountValid: true,
    currencyHint: null,
    note: "order #42",
    hasArgs: true,
  })

  assert.deepEqual(parseKhqrSlashArgs("18000khr"), {
    amountInput: "18000",
    amountValid: true,
    currencyHint: "KHR",
    note: "",
    hasArgs: true,
  })

  assert.equal(parseKhqrSlashArgs("0").amountValid, false)
  assert.equal(parseKhqrSlashArgs("-5").amountValid, false)
  assert.equal(parseKhqrSlashArgs("abc").amountValid, false)
  assert.equal(parseKhqrSlashArgs("12.345").amountValid, false)
})

test("parseInboxSlashInput parses /khqr, /item, /order, /km, and /en with arguments", () => {
  assert.deepEqual(parseInboxSlashInput("/khqr 4.50 iced coffee"), {
    active: true,
    mode: "khqr",
    amountInput: "4.50",
    amountValid: true,
    currencyHint: "USD",
    note: "iced coffee",
    hasArgs: true,
  })

  assert.deepEqual(parseInboxSlashInput("/item matcha latte"), {
    active: true,
    mode: "item",
    query: "matcha latte",
  })

  assert.deepEqual(parseInboxSlashInput("/order #1042"), {
    active: true,
    mode: "order",
    query: "#1042",
  })

  assert.deepEqual(parseInboxSlashInput("/km del"), {
    active: true,
    mode: "lang_quick_reply",
    lang: "km",
    query: "del",
  })

  assert.deepEqual(parseInboxSlashInput("/en "), {
    active: true,
    mode: "lang_quick_reply",
    lang: "en",
    query: "",
  })
})

test("filterQuickRepliesForLanguage enforces target language body availability", () => {
  assert.deepEqual(
    filterQuickRepliesForLanguage(SAMPLE_REPLIES, "", "km").map(
      (r) => r.shortcut
    ),
    ["delivery", "km_only"]
  )
  assert.deepEqual(
    filterQuickRepliesForLanguage(SAMPLE_REPLIES, "", "en").map(
      (r) => r.shortcut
    ),
    ["delivery", "en_only"]
  )
  assert.deepEqual(
    filterQuickRepliesForLanguage(SAMPLE_REPLIES, "del", "km").map(
      (r) => r.shortcut
    ),
    ["delivery"]
  )
})

test("filterCustomerOrdersForSlash and formatOrderStatusSummary match refs and format cleanly", () => {
  assert.deepEqual(
    filterCustomerOrdersForSlash(SAMPLE_ORDERS, "#1042").map((o) => o.id),
    ["ord-1"]
  )
  assert.deepEqual(
    filterCustomerOrdersForSlash(SAMPLE_ORDERS, "completed").map((o) => o.id),
    ["ord-2"]
  )
  assert.equal(filterCustomerOrdersForSlash(SAMPLE_ORDERS, "9999").length, 0)

  assert.equal(
    formatOrderStatusSummary(SAMPLE_ORDERS[0]!, "en"),
    "Order #HB-1042 — Preparing ($12.50)"
  )
  assert.equal(
    formatOrderStatusSummary(SAMPLE_ORDERS[0]!, "km"),
    "ការបញ្ជាទិញ #HB-1042 — កំពុងរៀបចំ ($12.50)"
  )
  assert.equal(
    formatOrderStatusSummary(SAMPLE_ORDERS[1]!, "en"),
    "Order #HB-1039 — Completed (24,000៛)"
  )
})

test("reserved shortcut check and builtin command filtering", () => {
  for (const name of RESERVED_INBOX_SLASH_COMMANDS) {
    assert.equal(isReservedSlashShortcut(name), true)
    assert.equal(isReservedSlashShortcut(` /${name.toUpperCase()} `), true)
  }
  assert.equal(isReservedSlashShortcut("delivery"), false)
  assert.equal(isReservedSlashShortcut(""), false)

  assert.equal(
    filterBuiltinSlashCommands("", { khqrEnabled: true }).length,
    5
  )
  assert.deepEqual(
    filterBuiltinSlashCommands("", { khqrEnabled: false }).map((c) => c.name),
    ["item", "order", "km", "en"]
  )
})
