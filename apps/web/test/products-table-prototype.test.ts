import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import {
  DEMO_PRODUCTS,
  WORST_CASE_PRODUCTS,
  summarizeProduct,
} from "../app/prototypes/products-table/fixtures"
import {
  VariantInsetSubtable,
  VariantMatrixDrawer,
  VariantTreeTable,
} from "../app/prototypes/products-table/variants"

test("summarizeProduct aggregates product variant counts, price ranges, and stock totals", () => {
  const multi = summarizeProduct(DEMO_PRODUCTS[0]!, "USD")
  assert.equal(multi.variantCountLabel, "3 variants")
  assert.equal(multi.priceRangeLabel, "$2.50 – $4.90")
  assert.equal(multi.totalAvailable, 45)
  assert.equal(multi.stockTone, "amber")

  const single = summarizeProduct(DEMO_PRODUCTS[2]!, "USD")
  assert.equal(single.isMultiVariant, false)
  assert.equal(single.variantCountLabel, "1 variant")
  assert.equal(single.priceRangeLabel, "$14.00")
  assert.equal(single.singleSku, "TEA-UJI-030")

  const worst = summarizeProduct(WORST_CASE_PRODUCTS[0]!, "USD")
  assert.equal(worst.priceRangeLabel, "$0.50 – $12345678.90")
  assert.equal(worst.totalAvailable, 1284)
})

test("all 3 product-table prototype variants collapse by default, expand child rows, and escape XSS", () => {
  const noop = () => {}
  const noopAsync = async () => true
  const baseProps = {
    currency: "USD" as const,
    onToggleExpand: noop,
    onAdjustStock: noop,
    onTogglePublish: noop,
    onQuickDeltaStock: noop,
    onInspectProduct: noop,
    onPostToChannel: noopAsync,
  }

  for (const Variant of [
    VariantTreeTable,
    VariantInsetSubtable,
    VariantMatrixDrawer,
  ]) {
    const collapsedHtml = renderToStaticMarkup(
      createElement(Variant, {
        ...baseProps,
        products: DEMO_PRODUCTS.slice(0, 3),
        expandedIds: new Set<string>(),
      })
    )
    assert.match(collapsedHtml, /Iced pandan latte/)
    if (Variant !== VariantMatrixDrawer) {
      assert.doesNotMatch(collapsedHtml, /COF-PAN-500/)
    } else {
      assert.doesNotMatch(collapsedHtml, /SKU item/)
    }
    assert.match(collapsedHtml, /TEA-UJI-030/)

    const expandedHtml = renderToStaticMarkup(
      createElement(Variant, {
        ...baseProps,
        products: WORST_CASE_PRODUCTS,
        expandedIds: new Set<string>([
          WORST_CASE_PRODUCTS[0]!.id,
          WORST_CASE_PRODUCTS[3]!.id,
        ]),
      })
    )
    assert.match(expandedHtml, /NORTHWIND-HOLDINGS-Q3-RESERVE/)
    assert.doesNotMatch(expandedHtml, /<script>alert\(1\)<\/script>/)
    assert.match(expandedHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  }
})
