"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Pagination } from "@workspace/ui/components/ui/pagination"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  AdjustStockDialog,
  type StockAdjustTarget,
} from "@/components/dashboard/adjust-stock-dialog"
import type {
  ProductRecord,
  ProductVariant,
  StockAdjustmentReason,
} from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

import {
  DEMO_PRODUCTS,
  ONE_PRODUCT_FIXTURE,
  WORST_CASE_PRODUCTS,
  type CatalogFixtureKey,
} from "./fixtures"
import {
  VariantInsetSubtable,
  VariantMatrixDrawer,
  VariantTreeTable,
} from "./variants"
import "./picker.css"

const VARIANTS = [
  { id: "tree", label: "Tree table", Component: VariantTreeTable },
  { id: "inset", label: "Inset sub-table", Component: VariantInsetSubtable },
  { id: "matrix", label: "Chip triage", Component: VariantMatrixDrawer },
] as const

const PAGE_SIZES = [3, 5, 10] as const
const WIDTH_CLASS: Record<"320" | "768" | "full", string> = {
  "320": "w-80 max-w-full mx-auto border-x border-border-gray",
  "768": "w-3xl max-w-full mx-auto border-x border-border-gray",
  full: "w-full max-w-6xl mx-auto",
}

function cloneProducts(items: ProductRecord[]): ProductRecord[] {
  return items.map((p) => ({
    ...p,
    variants: p.variants.map((v) => ({ ...v })),
  }))
}

export function ProductsTableHarness() {
  const searchParams = useSearchParams()

  const initialVariant = React.useMemo(() => {
    const requested = Number.parseInt(searchParams.get("v") ?? "", 10)
    return requested >= 1 && requested <= VARIANTS.length ? requested - 1 : 0
  }, [searchParams])

  const initialFixture = React.useMemo((): CatalogFixtureKey => {
    const param = searchParams.get("data")
    if (
      param === "demo" ||
      param === "worst" ||
      param === "one" ||
      param === "empty"
    ) {
      return param
    }
    return "demo"
  }, [searchParams])

  const initialWidth = React.useMemo((): "320" | "768" | "full" => {
    const w = searchParams.get("width")
    return w === "320" || w === "768" ? w : "full"
  }, [searchParams])

  const [activeIndex, setActiveIndex] = React.useState(initialVariant)
  const [replayKey, setReplayKey] = React.useState(0)
  const [pickerReady, setPickerReady] = React.useState(false)
  const [highlightStyle, setHighlightStyle] = React.useState({
    width: 0,
    left: 0,
  })
  const pickerRef = React.useRef<HTMLElement | null>(null)
  const itemRefs = React.useRef<Array<HTMLButtonElement | null>>([])

  const [fixtureKey, setFixtureKey] = React.useState<CatalogFixtureKey>(
    initialFixture
  )
  const [widthKey, setWidthKey] = React.useState<"320" | "768" | "full">(
    initialWidth
  )
  const [catalogByFixture, setCatalogByFixture] = React.useState<
    Record<CatalogFixtureKey, ProductRecord[]>
  >(() => ({
    demo: cloneProducts(DEMO_PRODUCTS),
    worst: cloneProducts(WORST_CASE_PRODUCTS),
    one: cloneProducts(ONE_PRODUCT_FIXTURE),
    empty: [],
  }))

  const [search, setSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "published" | "draft"
  >("all")
  const [pageSize, setPageSize] = React.useState<number>(5)
  const [page, setPage] = React.useState<number>(1)
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [adjustTarget, setAdjustTarget] =
    React.useState<StockAdjustTarget | null>(null)

  const syncUrlParam = React.useCallback((key: string, value: string) => {
    const url = new URL(window.location.href)
    url.searchParams.set(key, value)
    window.history.replaceState(null, "", url.toString())
  }, [])

  const selectVariant = React.useCallback(
    (index: number) => {
      if (index < 0 || index >= VARIANTS.length) return
      setActiveIndex(index)
      setExpandedIds(new Set())
      setReplayKey((prev) => prev + 1)
      syncUrlParam("v", String(index + 1))
    },
    [syncUrlParam]
  )

  const selectFixture = React.useCallback(
    (next: CatalogFixtureKey) => {
      setFixtureKey(next)
      setPage(1)
      setSearch("")
      setStatusFilter("all")
      setExpandedIds(new Set())
      syncUrlParam("data", next)
    },
    [syncUrlParam]
  )

  const selectWidth = React.useCallback(
    (next: "320" | "768" | "full") => {
      setWidthKey(next)
      syncUrlParam("width", next)
    },
    [syncUrlParam]
  )

  const triggerReplay = React.useCallback(() => {
    setReplayKey((prev) => prev + 1)
  }, [])

  const measureHighlight = React.useCallback(() => {
    const btn = itemRefs.current[activeIndex]
    if (!btn) return
    setHighlightStyle({ width: btn.offsetWidth, left: btn.offsetLeft })
  }, [activeIndex])

  React.useLayoutEffect(() => {
    measureHighlight()
  }, [measureHighlight])

  React.useEffect(() => {
    const raf1 = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setPickerReady(true))
    })
    window.addEventListener("resize", measureHighlight)
    return () => {
      window.cancelAnimationFrame(raf1)
      window.removeEventListener("resize", measureHighlight)
    }
  }, [measureHighlight])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
          target.isContentEditable)
      ) {
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const num = Number.parseInt(event.key, 10)
      if (num >= 1 && num <= VARIANTS.length) {
        selectVariant(num - 1)
      } else if (event.key === "ArrowRight") {
        selectVariant((activeIndex + 1) % VARIANTS.length)
      } else if (event.key === "ArrowLeft") {
        selectVariant((activeIndex - 1 + VARIANTS.length) % VARIANTS.length)
      } else if (event.key === "r" || event.key === "R") {
        triggerReplay()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [activeIndex, selectVariant, triggerReplay])

  const allProducts = catalogByFixture[fixtureKey]

  const counts = React.useMemo(() => {
    const needle = search.trim().toLowerCase()
    const matchesSearch = (product: ProductRecord) => {
      if (!needle) return true
      if (
        product.name.toLowerCase().includes(needle) ||
        product.nameKm.toLowerCase().includes(needle)
      ) {
        return true
      }
      return product.variants.some(
        (v) =>
          v.title.toLowerCase().includes(needle) ||
          v.sku.toLowerCase().includes(needle)
      )
    }

    const searched = allProducts.filter(matchesSearch)
    return {
      all: searched.length,
      published: searched.filter((p) => p.active).length,
      draft: searched.filter((p) => !p.active).length,
      searched,
    }
  }, [allProducts, search])

  const filteredProducts = React.useMemo(() => {
    if (statusFilter === "published") {
      return counts.searched.filter((p) => p.active)
    }
    if (statusFilter === "draft") {
      return counts.searched.filter((p) => !p.active)
    }
    return counts.searched
  }, [counts.searched, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pagedProducts = React.useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredProducts.slice(start, start + pageSize)
  }, [filteredProducts, pageSize, safePage])

  const handleToggleExpand = React.useCallback((productId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(productId)) next.delete(productId)
      else next.add(productId)
      return next
    })
  }, [])

  const expandableIdsOnPage = React.useMemo(
    () => pagedProducts.filter((p) => p.variants.length > 1).map((p) => p.id),
    [pagedProducts]
  )
  const allExpandedOnPage =
    expandableIdsOnPage.length > 0 &&
    expandableIdsOnPage.every((id) => expandedIds.has(id))

  const handleToggleExpandAll = () => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (allExpandedOnPage) {
        for (const id of expandableIdsOnPage) next.delete(id)
      } else {
        for (const id of expandableIdsOnPage) next.add(id)
      }
      return next
    })
  }

  const applyVariantDelta = React.useCallback(
    (productId: string, variantId: string, delta: number) => {
      setCatalogByFixture((prev) => ({
        ...prev,
        [fixtureKey]: prev[fixtureKey].map((product) => {
          if (product.id !== productId) return product
          return {
            ...product,
            variants: product.variants.map((variant) =>
              variant.id === variantId
                ? { ...variant, onHand: Math.max(0, variant.onHand + delta) }
                : variant
            ),
          }
        }),
      }))
    },
    [fixtureKey]
  )

  const handleConfirmAdjustStock = async (input: {
    productId: string
    variantId: string
    delta: number
    reason: StockAdjustmentReason
    note?: string
  }) => {
    applyVariantDelta(input.productId, input.variantId, input.delta)
    toast.success({
      heading: `Stock adjusted (${input.delta > 0 ? `+${input.delta}` : input.delta})`,
      description: input.note ? `${input.reason}: ${input.note}` : input.reason,
    })
    return true
  }

  const handleTogglePublish = (product: ProductRecord) => {
    setCatalogByFixture((prev) => ({
      ...prev,
      [fixtureKey]: prev[fixtureKey].map((item) =>
        item.id === product.id ? { ...item, active: !item.active } : item
      ),
    }))
    toast.success({
      heading: product.active ? "Moved to draft" : "Product published",
    })
  }

  const ActiveVariant = VARIANTS[activeIndex]?.Component ?? VariantTreeTable

  return (
    <div className="min-h-screen bg-bg-base pb-24">
      {/* /break-ui top fixture + viewport strip (kept clear of bottom PICKER.md pill) */}
      <div className="border-b border-border-gray bg-bg-secondary/60 px-4 py-2">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-body-mini-medium text-text-secondary">
              Dataset:
            </span>
            {(
              [
                ["demo", "Demo data"],
                ["worst", "Worst case"],
                ["one", "1 product"],
                ["empty", "Empty"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => selectFixture(key)}
                className={cn(
                  "cursor-pointer rounded-sm px-2 py-1 text-body-mini-medium transition-none",
                  fixtureKey === key
                    ? "bg-bg-primary text-text-primary ring-1 ring-border-gray"
                    : "text-text-secondary hover:text-text-primary"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-body-mini-medium text-text-secondary">
              Frame:
            </span>
            {(["320", "768", "full"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => selectWidth(w)}
                className={cn(
                  "cursor-pointer rounded-sm px-2 py-1 text-body-mini-medium transition-none tabular-nums",
                  widthKey === w
                    ? "bg-bg-primary text-text-primary ring-1 ring-border-gray"
                    : "text-text-secondary hover:text-text-primary"
                )}
              >
                {w === "full" ? "Full" : `${w}px`}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div key={`${activeIndex}:${replayKey}`} className={WIDTH_CLASS[widthKey]}>
        <div className="flex flex-col gap-5 p-4 md:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h1 className="text-title-mini-medium text-text-primary">
                Products & inventory
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {expandableIdsOnPage.length > 0 ? (
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  onClick={handleToggleExpandAll}
                >
                  {allExpandedOnPage ? "Collapse all" : "Expand all"}
                </Button>
              ) : null}
              <Button type="button" mode="primary" size="small">
                Add product
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-sm">
              <SearchField
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
                placeholder="Search product or SKU"
                clearLabel="Clear product search"
              />
            </div>

            <Tabs.Root
              value={statusFilter}
              onValueChange={(next) => {
                if (next === "all" || next === "published" || next === "draft") {
                  setStatusFilter(next)
                  setPage(1)
                }
              }}
            >
              <Tabs.List
                aria-label="Filter products by status"
                className="border-b border-fill-quaternary"
              >
                <Tabs.Trigger value="all" className="h-9 tabular-nums">
                  All (
                  <span className="inline-block min-w-[2ch] text-center tabular-nums">
                    {counts.all}
                  </span>
                  )
                </Tabs.Trigger>
                <Tabs.Trigger value="published" className="h-9 tabular-nums">
                  Published (
                  <span className="inline-block min-w-[2ch] text-center tabular-nums">
                    {counts.published}
                  </span>
                  )
                </Tabs.Trigger>
                <Tabs.Trigger value="draft" className="h-9 tabular-nums">
                  Draft (
                  <span className="inline-block min-w-[2ch] text-center tabular-nums">
                    {counts.draft}
                  </span>
                  )
                </Tabs.Trigger>
              </Tabs.List>
            </Tabs.Root>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
              <EmptyState
                size="section"
                icon={search || statusFilter !== "all" ? "search" : "box"}
                title={
                  search || statusFilter !== "all"
                    ? "No matching products"
                    : "No products yet"
                }
                description={
                  search || statusFilter !== "all"
                    ? "Try another product name, SKU, or status filter."
                    : "Add your first product to populate your storefront catalog."
                }
                action={
                  search || statusFilter !== "all" ? (
                    <Button
                      mode="secondary"
                      onClick={() => {
                        setSearch("")
                        setStatusFilter("all")
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <ActiveVariant
                products={pagedProducts}
                currency="USD"
                expandedIds={expandedIds}
                onToggleExpand={handleToggleExpand}
                onAdjustStock={(product, variant) =>
                  setAdjustTarget({ product, variant })
                }
                onTogglePublish={handleTogglePublish}
                onQuickDeltaStock={(product, variant, delta) => {
                  applyVariantDelta(product.id, variant.id, delta)
                  toast.success({
                    heading: `${variant.sku.trim() || variant.title}: ${Math.max(0, variant.onHand + delta)} on hand`,
                  })
                }}
                onInspectProduct={(product) => {
                  toast.info({
                    heading: product.name,
                    description: `${product.variants.length} variant(s)`,
                  })
                }}
                onPostToChannel={async (id) => {
                  toast.success({ heading: `Posted ${id} to channel` })
                  return true
                }}
              />

              <Pagination
                page={safePage}
                limit={pageSize}
                offset={(safePage - 1) * pageSize}
                totalItems={filteredProducts.length}
                onPageChange={(next) =>
                  setPage(Math.max(1, Math.min(totalPages, next)))
                }
                showPageIndicatorBetweenArrows
                aria-label="Products pagination"
                className="flex-wrap"
                leftContent={
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      size="small"
                      aria-label="Products per page"
                      className="min-w-24 justify-between tabular-nums"
                    >
                      {pageSize} / page
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start" size={148}>
                      <Dropdown.RadioGroup
                        value={String(pageSize)}
                        onValueChange={(next) => {
                          const parsed = Number.parseInt(next, 10)
                          if (PAGE_SIZES.includes(parsed as 3 | 5 | 10)) {
                            setPageSize(parsed)
                            setPage(1)
                          }
                        }}
                      >
                        {PAGE_SIZES.map((option) => (
                          <Dropdown.RadioItem
                            key={option}
                            value={String(option)}
                            className="tabular-nums"
                          >
                            {option} per page
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                }
              />
            </>
          )}
        </div>
      </div>

      <AdjustStockDialog
        target={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onConfirm={handleConfirmAdjustStock}
      />

      {/* Verbatim PICKER.md bottom pill */}
      <nav
        ref={pickerRef}
        className="proto-picker"
        data-ready={pickerReady ? "" : undefined}
        aria-label="Prototype variants"
      >
        <span
          className="proto-picker-highlight"
          aria-hidden="true"
          style={{
            width: `${highlightStyle.width}px`,
            transform: `translateX(${highlightStyle.left}px)`,
          }}
        />
        {VARIANTS.map((variant, index) => {
          const active = index === activeIndex
          return (
            <button
              key={variant.id}
              ref={(el) => {
                itemRefs.current[index] = el
              }}
              type="button"
              className="proto-picker-item"
              data-active={active ? "" : undefined}
              aria-current={active ? "true" : undefined}
              onClick={() => selectVariant(index)}
            >
              {variant.label}
            </button>
          )
        })}
        <span className="proto-picker-divider" aria-hidden="true" />
        <button
          type="button"
          className="proto-picker-item proto-picker-replay"
          aria-label="Replay animation (R)"
          onClick={triggerReplay}
        >
          ↻
        </button>
      </nav>
    </div>
  )
}
