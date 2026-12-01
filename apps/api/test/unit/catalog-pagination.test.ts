import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  cursorQuerySchema,
  numberedPageMetaSchema,
  pageMetaSchema,
  productListMetaSchema,
  productListQuerySchema,
  productStatusFilterSchema,
  stockAdjustmentListQuerySchema,
} from "@hangbong/contracts"

import { encodeCursor } from "../../src/lib/cursor.js"
import {
  buildNumberedPageMeta,
  buildProductListMeta,
  computeTotalPages,
  resolvePaginationMode,
  slicePageRows,
} from "../../src/modules/catalog/pagination.js"

describe("catalog pagination contracts", () => {
  it("validates productListQuerySchema defaults, coercion, status, and bounds", () => {
    const defaults = productListQuerySchema.parse({})
    assert.equal(defaults.limit, 10)
    assert.equal(defaults.page, undefined)
    assert.equal(defaults.cursor, undefined)
    assert.equal(defaults.q, undefined)
    assert.equal(defaults.status, undefined)

    const coerced = productListQuerySchema.parse({
      page: "3",
      limit: "25",
      q: "  coffee  ",
      status: "published",
    })
    assert.deepEqual(coerced, {
      page: 3,
      limit: 25,
      q: "coffee",
      status: "published",
    })

    for (const status of ["all", "published", "draft"] as const) {
      assert.equal(productStatusFilterSchema.parse(status), status)
    }

    assert.equal(productListQuerySchema.safeParse({ page: 0 }).success, false)
    assert.equal(productListQuerySchema.safeParse({ page: -2 }).success, false)
    assert.equal(productListQuerySchema.safeParse({ page: 1.5 }).success, false)
    assert.equal(productListQuerySchema.safeParse({ page: "" }).success, false)
    assert.equal(productListQuerySchema.safeParse({ limit: 0 }).success, false)
    assert.equal(productListQuerySchema.safeParse({ limit: 101 }).success, false)
    assert.equal(
      productListQuerySchema.safeParse({ status: "archived" }).success,
      false
    )
    assert.equal(
      productListQuerySchema.safeParse({ q: "x".repeat(81) }).success,
      false
    )
  })

  it("validates stockAdjustmentListQuerySchema defaults, coercion, and bounds", () => {
    const defaults = stockAdjustmentListQuerySchema.parse({})
    assert.equal(defaults.limit, 50)
    assert.equal(defaults.page, undefined)
    assert.equal(defaults.cursor, undefined)

    const parsed = stockAdjustmentListQuerySchema.parse({
      page: "2",
      limit: "10",
    })
    assert.deepEqual(parsed, { page: 2, limit: 10 })

    assert.equal(
      stockAdjustmentListQuerySchema.safeParse({ page: 0 }).success,
      false
    )
    assert.equal(
      stockAdjustmentListQuerySchema.safeParse({ limit: 0 }).success,
      false
    )
    assert.equal(
      stockAdjustmentListQuerySchema.safeParse({ limit: 101 }).success,
      false
    )
  })

  it("keeps cursorQuerySchema and pageMetaSchema backwards compatible", () => {
    const cursorOnly = cursorQuerySchema.parse({ cursor: "abc", limit: "50" })
    assert.deepEqual(cursorOnly, { cursor: "abc", limit: 50 })

    assert.equal(
      pageMetaSchema.safeParse({ hasMore: true, nextCursor: "abc" }).success,
      true
    )
    assert.equal(
      productListMetaSchema.safeParse({
        hasMore: false,
        nextCursor: null,
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 1,
        counts: { all: 0, published: 0, draft: 0 },
      }).success,
      true
    )
    assert.equal(
      numberedPageMetaSchema.safeParse({
        hasMore: true,
        nextCursor: "next",
        page: 1,
        limit: 10,
        total: 12,
        totalPages: 2,
      }).success,
      true
    )
  })
})

describe("catalog pagination helpers", () => {
  it("resolves page, cursor, and default modes with page taking precedence", () => {
    const validCursor = encodeCursor(
      new Date("2026-06-01T00:00:00.000Z"),
      "550e8400-e29b-41d4-a716-446655440000"
    )

    assert.deepEqual(resolvePaginationMode({}, 20), {
      mode: "page",
      page: 1,
      limit: 20,
      offset: 0,
      cursor: null,
    })

    assert.deepEqual(
      resolvePaginationMode({ page: 3, limit: 10, cursor: validCursor }, 20),
      {
        mode: "page",
        page: 3,
        limit: 10,
        offset: 20,
        cursor: null,
      }
    )

    const cursorMode = resolvePaginationMode(
      { cursor: validCursor, limit: 25 },
      20
    )
    assert.equal(cursorMode.mode, "cursor")
    assert.equal(cursorMode.page, undefined)
    assert.equal(cursorMode.limit, 25)
    assert.equal(cursorMode.offset, 0)
    assert.equal(
      cursorMode.cursor?.id,
      "550e8400-e29b-41d4-a716-446655440000"
    )

    // Malformed cursor safely falls back to page 1.
    assert.deepEqual(resolvePaginationMode({ cursor: "bad", limit: 50 }, 50), {
      mode: "page",
      page: 1,
      limit: 50,
      offset: 0,
      cursor: null,
    })
  })

  it("slices limit + 1 rows accurately at boundaries and computes meta", () => {
    const makeRow = (n: number) => ({
      id: `00000000-0000-4000-8000-00000000000${n}`,
      createdAt: new Date(`2026-06-0${n}T00:00:00.000Z`),
    })

    const empty = slicePageRows([], 10, (r) => r)
    assert.deepEqual(empty, { items: [], hasMore: false, nextCursor: null })

    const exact = slicePageRows([makeRow(1), makeRow(2)], 2, (r) => r)
    assert.equal(exact.items.length, 2)
    assert.equal(exact.hasMore, false)
    assert.equal(exact.nextCursor, null)

    const overflow = slicePageRows(
      [makeRow(1), makeRow(2), makeRow(3)],
      2,
      (r) => r
    )
    assert.equal(overflow.items.length, 2)
    assert.equal(overflow.hasMore, true)
    assert.equal(
      overflow.nextCursor,
      encodeCursor(makeRow(2).createdAt, makeRow(2).id)
    )

    assert.equal(computeTotalPages(0, 10), 1)
    assert.equal(computeTotalPages(10, 10), 1)
    assert.equal(computeTotalPages(11, 10), 2)

    assert.deepEqual(
      buildProductListMeta({
        hasMore: false,
        nextCursor: null,
        page: undefined,
        limit: 10,
        total: 0,
        counts: { all: 3, published: 2, draft: 1 },
      }),
      {
        hasMore: false,
        nextCursor: null,
        limit: 10,
        total: 0,
        totalPages: 1,
        counts: { all: 3, published: 2, draft: 1 },
      }
    )

    assert.deepEqual(
      buildNumberedPageMeta({
        hasMore: true,
        nextCursor: "cur",
        page: 1,
        limit: 10,
        total: 25,
      }),
      {
        hasMore: true,
        nextCursor: "cur",
        page: 1,
        limit: 10,
        total: 25,
        totalPages: 3,
      }
    )
  })
})
