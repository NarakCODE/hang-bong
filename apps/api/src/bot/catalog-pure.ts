import type { InlineKeyboard } from "grammy"

import {
  formatMinor,
  type BotUiConfig,
  type CatalogViewMode,
} from "@hangbong/contracts"

import { escapeHtml } from "../lib/html.js"

import { localizedName, type BotCopy } from "./i18n.js"
import {
  inlineRows,
  renderBotIcon,
  resolveButtonIcon,
  type BotButtonSpec,
} from "./renderer.js"
import { totalCartQty, type BotLanguage, type CartEntry } from "./state-pure.js"

export const CATALOG_PAGE_SIZE = 10
export const CATALOG_IMAGE_MAX_PAGE_SIZE = 10

export type CatalogPageProduct = {
  id: string
  name: string
  nameKm?: string | null
  variants: ReadonlyArray<{
    priceMinor: number
    currency: "USD" | "KHR"
    availableQty: number
  }>
}

export type CatalogPageCategory = {
  id: string
  name: string
  nameKm?: string | null
}

export function truncateRaw(text: string, maxChars: number): string {
  const trimmed = text.trim()
  if (maxChars <= 0 || trimmed.length === 0) return ""
  if (trimmed.length <= maxChars) return trimmed
  return `${trimmed.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`
}

export function formatProductPriceSummary(product: CatalogPageProduct): string {
  const inStock = product.variants.filter((v) => v.availableQty > 0)
  const pool = inStock.length > 0 ? inStock : product.variants
  if (pool.length === 0) return ""
  const currency = pool[0]?.currency ?? "USD"
  const prices = pool.map((v) => v.priceMinor)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max
    ? formatMinor(min, currency)
    : `${formatMinor(min, currency)}–${formatMinor(max, currency)}`
}

export function resolveCatalogPageSize(config?: {
  catalogPageSize?: number
}): number {
  const raw = config?.catalogPageSize
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return CATALOG_PAGE_SIZE
  }
  return Math.max(1, Math.min(20, Math.floor(raw)))
}

export function resolveCatalogViewPageSize(
  viewMode: CatalogViewMode,
  config?: { catalogPageSize?: number }
): number {
  const pageSize = resolveCatalogPageSize(config)
  return viewMode === "image"
    ? Math.min(CATALOG_IMAGE_MAX_PAGE_SIZE, pageSize)
    : pageSize
}

export function paginateCatalogItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number
): { page: number; pageCount: number; start: number; items: T[] } {
  const safeSize = Number.isFinite(pageSize)
    ? Math.max(1, Math.floor(pageSize))
    : CATALOG_PAGE_SIZE
  const pageCount = Math.max(1, Math.ceil(items.length / safeSize))
  const safeRequested = Number.isFinite(requestedPage)
    ? Math.floor(requestedPage)
    : 0
  const page = Math.max(0, Math.min(safeRequested, pageCount - 1))
  const start = page * safeSize
  return {
    page,
    pageCount,
    start,
    items: items.slice(start, start + safeSize),
  }
}

export function buildCatalogImagePageText(input: {
  config: BotUiConfig
  items: ReadonlyArray<CatalogPageProduct>
  searchQuery: string | null
  start: number
  page: number
  pageCount: number
  totalCount: number
  locale: BotLanguage
  copy: BotCopy
}): string {
  const iconCatalog = renderBotIcon(input.config, "catalog", "🖼")
  const header = input.searchQuery
    ? `<b>🔍 "${escapeHtml(truncateRaw(input.searchQuery, 60))}"</b> (${input.copy.pageLabel} ${input.page + 1}/${input.pageCount} · ${input.totalCount})`
    : `${iconCatalog} <b>${input.copy.availableProducts}</b> (${input.copy.pageLabel} ${input.page + 1}/${input.pageCount} · ${input.totalCount})`

  const lines: string[] = []
  let totalLen = header.length + 2
  for (const [idx, product] of input.items.entries()) {
    const num = input.start + idx + 1
    const name = escapeHtml(truncateRaw(localizedName(product, input.locale), 48))
    const price = formatProductPriceSummary(product)
    const totalAvailable = product.variants.reduce(
      (sum, v) => sum + Math.max(0, v.availableQty),
      0
    )
    const stock =
      totalAvailable <= 0
        ? input.copy.outOfStock
        : totalAvailable <= 5
          ? input.copy.onlyLeft(totalAvailable)
          : input.copy.inStock(totalAvailable)
    const line = price
      ? `${num}. <b>${name}</b> — <b>${escapeHtml(price)}</b> · ${stock}`
      : `${num}. <b>${name}</b> · ${stock}`
    const addedLen = (lines.length > 0 ? 1 : 0) + line.length
    if (totalLen + addedLen > 1000) {
      break
    }
    lines.push(line)
    totalLen += addedLen
  }

  return lines.length > 0
    ? `${header}\n\n${lines.join("\n")}`
    : header.slice(0, 1000)
}

export function buildCatalogImagePageKeyboard(input: {
  config: BotUiConfig
  categories: ReadonlyArray<CatalogPageCategory>
  items: ReadonlyArray<CatalogPageProduct>
  screen: {
    categoryId: string | null
    searchQuery: string | null
    cart: readonly CartEntry[]
  }
  start: number
  page: number
  pageCount: number
  locale: BotLanguage
  copy: BotCopy
}): InlineKeyboard {
  const rows: Array<Array<BotButtonSpec>> = []

  const categories = input.categories.slice(0, 6)
  if (categories.length > 0) {
    for (let i = 0; i < categories.length; i += 2) {
      rows.push(
        categories.slice(i, i + 2).map((category) => {
          const active = input.screen.categoryId === category.id
          return {
            text: `${active ? "✓ " : "🏷 "}${localizedName(category, input.locale)}`.slice(
              0,
              26
            ),
            data: `g:${category.id}`,
            icon: active ? ("check" as const) : ("tag" as const),
          }
        })
      )
    }
    if (input.screen.categoryId !== null) {
      rows.push([
        {
          text: input.copy.showAllCategories,
          data: "g:all",
          icon: "allCategories",
        },
      ])
    }
  }

  const crossIconId = resolveButtonIcon(input.config, "cross")
  const productIconId = resolveButtonIcon(input.config, "catalog")
  for (const [idx, product] of input.items.entries()) {
    const num = input.start + idx + 1
    const totalAvailable = product.variants.reduce(
      (sum, v) => sum + Math.max(0, v.availableQty),
      0
    )
    const price = formatProductPriceSummary(product)
    const isOos = totalAvailable <= 0
    const displayName = localizedName(product, input.locale)
    const label = isOos
      ? `${num}. ❌ ${displayName}`
      : price
        ? `${num}. 🛍 ${displayName} - ${price}`
        : `${num}. 🛍 ${displayName}`
    rows.push([
      {
        text: label.slice(0, 60),
        data: `p:${product.id}`,
        icon: isOos ? "cross" : "catalog",
        iconCustomEmojiId: isOos ? crossIconId : productIconId,
      },
    ])
  }

  if (input.pageCount > 1) {
    const prevPage = input.page > 0 ? input.page - 1 : input.pageCount - 1
    const nextPage = input.page + 1 < input.pageCount ? input.page + 1 : 0
    rows.push([
      { text: input.copy.prevButton, data: `n:${prevPage}`, icon: "prev" },
      {
        text: `🖼 ${input.page + 1} / ${input.pageCount}`,
        data: "q:imgpage",
        icon: "imageView",
      },
      { text: input.copy.nextButton, data: `n:${nextPage}`, icon: "next" },
    ])
  } else if (input.items.length > 0) {
    rows.push([{ text: "🖼 1 / 1", data: "q:imgpage", icon: "imageView" }])
  }

  const refreshIconId = resolveButtonIcon(input.config, "refresh")
  rows.push([
    {
      text: input.copy.refresh,
      data: `b:${input.page}`,
      icon: "refresh",
      iconCustomEmojiId: refreshIconId,
    },
    { text: input.copy.listView, data: "cv:list", icon: "listView" },
  ])

  const navRow: Array<BotButtonSpec> = []
  const cartQty = totalCartQty(input.screen.cart)
  if (cartQty > 0) {
    navRow.push({
      text: `${input.copy.viewCart} (${cartQty})`,
      data: "m:cart",
      icon: "cart",
    })
  }
  navRow.push({ text: input.copy.menuButton, data: "m:home", icon: "home" })
  rows.push(navRow)

  if (input.screen.searchQuery) {
    rows.push([
      { text: input.copy.clearSearch, data: "sc:clear", icon: "cross" },
    ])
  }

  return inlineRows(rows, { config: input.config })
}

export function buildCatalogListKeyboard(input: {
  config: BotUiConfig
  items: readonly CatalogPageProduct[]
  catalog: { categories: readonly CatalogPageCategory[] }
  screen: {
    categoryId: string | null
    searchQuery: string | null
    cart: readonly CartEntry[]
  }
  page: number
  pageCount: number
  locale: BotLanguage
  copy: BotCopy
}): InlineKeyboard {
  const rows: Array<Array<BotButtonSpec>> = []

  const categories = input.catalog.categories.slice(0, 6)
  if (categories.length > 0) {
    for (let i = 0; i < categories.length; i += 2) {
      rows.push(
        categories.slice(i, i + 2).map((category) => {
          const active = input.screen.categoryId === category.id
          return {
            text: `${active ? "✓ " : "🏷 "}${localizedName(category, input.locale)}`.slice(
              0,
              26
            ),
            data: `g:${category.id}`,
            icon: active ? ("check" as const) : ("tag" as const),
          }
        })
      )
    }
    if (input.screen.categoryId !== null) {
      rows.push([
        {
          text: input.copy.showAllCategories,
          data: "g:all",
          icon: "allCategories",
        },
      ])
    }
  }

  const crossIconId = resolveButtonIcon(input.config, "cross")
  const productIconId = resolveButtonIcon(input.config, "catalog")
  for (const product of input.items) {
    const totalAvailable = product.variants.reduce(
      (sum, v) => sum + Math.max(0, v.availableQty),
      0
    )
    const price = formatProductPriceSummary(product)
    const isOos = totalAvailable <= 0
    const displayName = localizedName(product, input.locale)
    const label = isOos
      ? `❌ ${displayName}`
      : price
        ? `🛍 ${displayName} - ${price}`
        : `🛍 ${displayName}`
    rows.push([
      {
        text: label.slice(0, 60),
        data: `p:${product.id}`,
        icon: isOos ? "cross" : "catalog",
        iconCustomEmojiId: isOos ? crossIconId : productIconId,
      },
    ])
  }

  if (input.pageCount > 1) {
    const prevPage = input.page > 0 ? input.page - 1 : input.pageCount - 1
    const nextPage = input.page + 1 < input.pageCount ? input.page + 1 : 0
    rows.push([
      { text: input.copy.prevButton, data: `n:${prevPage}`, icon: "prev" },
      {
        text: `📄 ${input.page + 1} / ${input.pageCount}`,
        data: "q:page",
        icon: "page",
      },
      { text: input.copy.nextButton, data: `n:${nextPage}`, icon: "next" },
    ])
  } else if (input.items.length > 0) {
    rows.push([{ text: "📄 1 / 1", data: "q:page", icon: "page" }])
  }

  const refreshIconId = resolveButtonIcon(input.config, "refresh")
  const footerRow: Array<BotButtonSpec> = [
    {
      text: input.copy.refresh,
      data: `b:${input.page}`,
      icon: "refresh",
      iconCustomEmojiId: refreshIconId,
    },
    {
      text: input.screen.searchQuery
        ? input.copy.searchAgain
        : input.copy.searchProducts,
      data: "m:search",
      icon: "search",
    },
  ]
  rows.push(footerRow)

  const navRow: Array<BotButtonSpec> = []
  const cartQty = totalCartQty(input.screen.cart)
  if (cartQty > 0) {
    navRow.push({
      text: `${input.copy.viewCart} (${cartQty})`,
      data: "m:cart",
      icon: "cart",
    })
  }
  navRow.push({ text: input.copy.menuButton, data: "m:home", icon: "home" })
  rows.push(navRow)

  if (input.screen.searchQuery) {
    rows.push([
      { text: input.copy.clearSearch, data: "sc:clear", icon: "cross" },
    ])
  }

  return inlineRows(rows, { config: input.config })
}
