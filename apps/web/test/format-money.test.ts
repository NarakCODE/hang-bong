import assert from "node:assert/strict"
import test from "node:test"

import { formatMoney } from "@/lib/hangbong-types"

test("riel amounts are whole riels, not cents to convert", () => {
  assert.equal(formatMoney(14_000, "KHR"), "14,000\u2009៛")
  assert.equal(formatMoney(14_000, "KHR", "KHR"), "14,000\u2009៛")
  assert.equal(formatMoney(450, "USD"), "$4.50")
})

test("the dashboard's display currency converts from the store currency", () => {
  assert.equal(formatMoney(450, "KHR", "USD"), "18,000\u2009៛")
  assert.equal(formatMoney(18_000, "USD", "KHR"), "$4.50")
})
