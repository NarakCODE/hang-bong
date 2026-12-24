import assert from "node:assert/strict"
import test from "node:test"

import { applyBatchEdit, isBatchValueValid } from "@/lib/batch-edit"

const variant = { priceMinor: 450, onHand: 8 }

test("batch edit works out new prices", () => {
  assert.equal(applyBatchEdit(variant, "raise_pct", 10, "USD").priceMinor, 495)
  assert.equal(applyBatchEdit(variant, "lower_pct", 50, "USD").priceMinor, 225)
  assert.equal(applyBatchEdit(variant, "set_price", 3.2, "USD").priceMinor, 320)
  assert.equal(
    applyBatchEdit({ priceMinor: 8000, onHand: 1 }, "set_price", 9500, "KHR")
      .priceMinor,
    9500
  )
})

test("batch edit works out new stock and never goes below zero", () => {
  assert.equal(applyBatchEdit(variant, "add_stock", 5, "USD").onHand, 13)
  assert.equal(applyBatchEdit(variant, "remove_stock", 20, "USD").onHand, 0)
  assert.equal(applyBatchEdit(variant, "set_stock", 0, "USD").onHand, 0)
})

test("batch edit reports variants that would not change", () => {
  assert.equal(applyBatchEdit(variant, "set_price", 4.5, "USD").changed, false)
  assert.equal(applyBatchEdit(variant, "set_stock", 8, "USD").changed, false)
  assert.equal(applyBatchEdit(variant, "raise_pct", NaN, "USD").changed, false)
  assert.equal(applyBatchEdit(variant, "add_stock", 1, "USD").changed, true)
})

test("batch edit rejects numbers that make no sense", () => {
  assert.equal(isBatchValueValid("raise_pct", 0), false)
  assert.equal(isBatchValueValid("lower_pct", 120), false)
  assert.equal(isBatchValueValid("add_stock", 1.5), false)
  assert.equal(isBatchValueValid("set_stock", -1), false)
  assert.equal(isBatchValueValid("set_price", 0), true)
})
