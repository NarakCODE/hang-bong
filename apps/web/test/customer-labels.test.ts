import assert from "node:assert/strict"
import test from "node:test"

import type { CustomerLabelDto } from "@hangbong/contracts"

import {
  findLabelByName,
  nextLabelColor,
  searchLabels,
  sortLabels,
  toggleLabelId,
} from "../lib/customer-labels"

const label = (
  id: string,
  name: string,
  color: CustomerLabelDto["color"] = "blue"
): CustomerLabelDto => ({
  id,
  name,
  color,
  storeId: "store",
  customerCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
})

const labels = [label("a", "VIP"), label("b", "Wholesale", "green")]

test("findLabelByName ignores case and spacing, blanks, and the label being renamed", () => {
  assert.equal(findLabelByName(labels, "  vip ")?.id, "a")
  assert.equal(findLabelByName(labels, "vi"), undefined)
  assert.equal(findLabelByName(labels, "   "), undefined)
  assert.equal(findLabelByName(labels, "VIP", "a"), undefined)
  assert.equal(findLabelByName(labels, "vip", "b")?.id, "a")
})

test("searchLabels matches part of a name and returns everything for a blank search", () => {
  assert.deepEqual(
    searchLabels(labels, "SALE").map((item) => item.id),
    ["b"]
  )
  assert.equal(searchLabels(labels, " ").length, 2)
})

test("sortLabels orders by name ignoring case without mutating the input", () => {
  const unsorted = [
    label("w", "Wholesale"),
    label("v", "vip"),
    label("a", "Ads"),
  ]
  assert.deepEqual(
    sortLabels(unsorted).map((item) => item.id),
    ["a", "v", "w"]
  )
  assert.equal(unsorted[0]?.id, "w")
})

test("nextLabelColor picks the least-used color and never gray", () => {
  assert.equal(nextLabelColor([]), "blue")
  assert.equal(nextLabelColor(labels), "amber")
  assert.equal(
    nextLabelColor(
      (["blue", "green", "amber", "red", "purple"] as const).map((color) => ({
        color,
      }))
    ),
    "blue"
  )
})

test("toggleLabelId adds and removes without mutating the input", () => {
  const ids = ["a"]
  assert.deepEqual(toggleLabelId(ids, "b"), ["a", "b"])
  assert.deepEqual(toggleLabelId(ids, "a"), [])
  assert.deepEqual(ids, ["a"])
})
