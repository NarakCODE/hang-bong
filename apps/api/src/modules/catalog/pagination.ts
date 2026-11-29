import type {
  NumberedPageMeta,
  ProductListMeta,
  ProductStatusCounts,
} from "@hangbong/contracts"

import { decodeCursor, encodeCursor } from "../../lib/cursor.js"

export type ResolvedPagination =
  | {
      mode: "page"
      page: number
      limit: number
      offset: number
      cursor: null
    }
  | {
      mode: "cursor"
      page: undefined
      limit: number
      offset: 0
      cursor: { createdAt: Date; id: string }
    }

/** Resolve page-offset vs keyset-cursor pagination; explicit `page` takes precedence over `cursor`. */
export function resolvePaginationMode(
  query: { cursor?: string; page?: number; limit?: number },
  defaultLimit: number
): ResolvedPagination {
  const rawLimit = query.limit ?? defaultLimit
  const limit = Math.min(100, Math.max(1, Math.trunc(rawLimit)))

  if (query.page !== undefined) {
    const page = Math.max(1, Math.trunc(query.page))
    return {
      mode: "page",
      page,
      limit,
      offset: (page - 1) * limit,
      cursor: null,
    }
  }

  const decoded = query.cursor ? decodeCursor(query.cursor) : null
  if (decoded) {
    return {
      mode: "cursor",
      page: undefined,
      limit,
      offset: 0,
      cursor: decoded,
    }
  }

  return {
    mode: "page",
    page: 1,
    limit,
    offset: 0,
    cursor: null,
  }
}

/** Slice a `limit + 1` result set and derive `hasMore` and `nextCursor`. */
export function slicePageRows<T>(
  rows: readonly T[],
  limit: number,
  getCursorKey: (row: T) => { createdAt: Date; id: string }
): { items: T[]; hasMore: boolean; nextCursor: string | null } {
  const hasMore = rows.length > limit
  const items = hasMore ? rows.slice(0, limit) : [...rows]
  const last = items.at(-1)
  const nextCursor =
    hasMore && last
      ? encodeCursor(getCursorKey(last).createdAt, getCursorKey(last).id)
      : null
  return { items, hasMore, nextCursor }
}

export function computeTotalPages(total: number, limit: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, limit)))
}

export function buildProductListMeta(input: {
  hasMore: boolean
  nextCursor: string | null
  page?: number
  limit: number
  total: number
  counts: ProductStatusCounts
}): ProductListMeta {
  return {
    hasMore: input.hasMore,
    nextCursor: input.nextCursor,
    ...(input.page !== undefined ? { page: input.page } : {}),
    limit: input.limit,
    total: input.total,
    totalPages: computeTotalPages(input.total, input.limit),
    counts: input.counts,
  }
}

export function buildNumberedPageMeta(input: {
  hasMore: boolean
  nextCursor: string | null
  page: number
  limit: number
  total: number
}): NumberedPageMeta {
  return {
    hasMore: input.hasMore,
    nextCursor: input.nextCursor,
    page: input.page,
    limit: input.limit,
    total: input.total,
    totalPages: computeTotalPages(input.total, input.limit),
  }
}
