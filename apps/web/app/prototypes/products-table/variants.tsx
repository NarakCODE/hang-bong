"use client"

import * as React from "react"
import { ChevronRightIcon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ProductRowActions } from "@/components/dashboard/product-row-actions"
import type { Currency, ProductRecord, ProductVariant } from "@/lib/hangbong-types"
import { formatMoney } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

import { getVariantAvailable, summarizeProduct } from "./fixtures"

export interface PrototypeTableProps {
  products: ProductRecord[]
  currency: Currency
  expandedIds: ReadonlySet<string>
  onToggleExpand: (productId: string) => void
  onAdjustStock: (product: ProductRecord, variant: ProductVariant) => void
  onTogglePublish: (product: ProductRecord) => void
  onQuickDeltaStock?: (
    product: ProductRecord,
    variant: ProductVariant,
    delta: number
  ) => void
  onInspectProduct: (product: ProductRecord) => void
  onPostToChannel: (productId: string) => Promise<boolean>
}

function getStockBadgeProps(variant: ProductVariant) {
  const available = getVariantAvailable(variant)
  const isOut = available === 0
  const isLow = !isOut && available <= variant.lowStockThreshold
  return {
    available,
    title: isOut
      ? "Out of stock"
      : isLow
        ? `${available} left`
        : `${available} available`,
    type: (isOut ? "red" : isLow ? "amber" : "green") as "red" | "amber" | "green",
  }
}

function ProductInitialSquare({ label }: { label: string }) {
  const trimmed = label.trim() || "P"
  return (
    <div
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border-gray bg-bg-secondary text-body-mini-medium text-text-secondary select-none"
    >
      {Array.from(trimmed)[0]?.toUpperCase() ?? "P"}
    </div>
  )
}

function ExpandCaretButton({
  expanded,
  productName,
  variantCountLabel,
  onClick,
}: {
  expanded: boolean
  productName: string
  variantCountLabel: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      aria-label={`${expanded ? "Collapse" : "Expand"} ${productName} (${variantCountLabel})`}
      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
    >
      <ChevronRightIcon
        aria-hidden="true"
        className={cn(
          "size-4 transition-transform duration-150 ease-out motion-reduce:transition-none",
          expanded && "rotate-90"
        )}
      />
    </button>
  )
}

function MobileVariantList({
  products,
  currency,
  expandedIds,
  onToggleExpand,
  onAdjustStock,
  onTogglePublish,
  onInspectProduct,
  onPostToChannel,
}: PrototypeTableProps) {
  return (
    <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
      {products.map((product) => {
        const summary = summarizeProduct(product, currency)
        const isExpanded =
          summary.isMultiVariant && expandedIds.has(product.id)
        const firstVariant = product.variants[0]

        return (
          <div key={product.id} className="flex flex-col gap-2.5 p-3.5">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <ProductInitialSquare label={product.imageLabel} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => onInspectProduct(product)}
                    className="wrap-anywhere text-left text-body-small-medium text-text-primary hover:text-blue-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {product.name}
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5 text-body-mini-regular text-text-tertiary tabular-nums">
                    <span>
                      {summary.isMultiVariant
                        ? summary.variantCountLabel
                        : summary.singleSku}
                    </span>
                    <span>·</span>
                    <span>{summary.priceRangeLabel}</span>
                  </div>
                </div>
              </div>
              {firstVariant ? (
                <ProductRowActions
                  product={product}
                  variant={firstVariant}
                  botUsername="hangbong_demo_bot"
                  botConnected
                  telegramChannelId="@hangbong_channel"
                  canEditCatalog
                  canAdjustStock
                  isTogglingPublish={false}
                  onEdit={() => onInspectProduct(product)}
                  onAdjustStock={onAdjustStock}
                  onTogglePublish={onTogglePublish}
                  onPostToChannel={onPostToChannel}
                />
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  title={product.active ? "Published" : "Draft"}
                  type={product.active ? "green" : "gray"}
                  size="small"
                />
                <Badge
                  title={summary.stockBadgeLabel}
                  type={summary.stockTone}
                  size="small"
                />
              </div>

              {summary.isMultiVariant ? (
                <Button
                  type="button"
                  mode="ghost"
                  size="micro"
                  onClick={() => onToggleExpand(product.id)}
                  aria-expanded={isExpanded}
                  className="gap-1 text-text-secondary"
                >
                  <span>{isExpanded ? "Hide variants" : "Show variants"}</span>
                  <ChevronRightIcon
                    aria-hidden="true"
                    className={cn(
                      "size-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none",
                      isExpanded && "rotate-90"
                    )}
                  />
                </Button>
              ) : null}
            </div>

            {isExpanded ? (
              <div className="flex flex-col divide-y divide-border-gray rounded-lg bg-bg-secondary/60 px-3 py-1 starting:opacity-0 starting:-translate-y-1 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none motion-reduce:starting:translate-y-0">
                {product.variants.map((variant) => {
                  const badge = getStockBadgeProps(variant)
                  const variantLabel = variant.title.trim() || "Untitled variant"
                  const variantSku = variant.sku.trim() || "No SKU"
                  return (
                    <div
                      key={variant.id}
                      className="flex flex-col gap-1.5 py-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="wrap-anywhere text-body-mini-medium text-text-primary">
                            {variantLabel}
                          </p>
                          <p className="wrap-anywhere font-mono text-body-mini-regular text-text-tertiary">
                            {variantSku}
                          </p>
                        </div>
                        <span className="shrink-0 text-body-mini-medium whitespace-nowrap text-text-primary tabular-nums">
                          {formatMoney(variant.priceMinor, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          title={badge.title}
                          type={badge.type}
                          size="micro"
                        />
                        <Button
                          type="button"
                          mode="secondary"
                          size="micro"
                          onClick={() => onAdjustStock(product, variant)}
                        >
                          Adjust stock
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Variant 1 — Tree table (Quiet):
 * Parent and variant rows share one column-aligned grid. Multi-variant parents collapse by default
 * and reveal indented child <tr> rows with matching SKU, price, and stock columns.
 */
export function VariantTreeTable(props: PrototypeTableProps) {
  const {
    products,
    currency,
    expandedIds,
    onToggleExpand,
    onAdjustStock,
    onTogglePublish,
    onInspectProduct,
    onPostToChannel,
  } = props

  return (
    <>
      <MobileVariantList {...props} />
      <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
              <th className="w-[34%] px-4 py-2.5 font-medium">Product</th>
              <th className="w-[12%] px-4 py-2.5 font-medium">Status</th>
              <th className="hidden w-[16%] px-4 py-2.5 font-medium md:table-cell">
                SKU / Variants
              </th>
              <th className="w-[14%] px-4 py-2.5 text-right font-medium">
                Price
              </th>
              <th className="w-[16%] px-4 py-2.5 font-medium">
                Available stock
              </th>
              <th className="w-[8%] px-4 py-2.5 text-right font-medium">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-gray">
            {products.map((product) => {
              const summary = summarizeProduct(product, currency)
              const isExpanded =
                summary.isMultiVariant && expandedIds.has(product.id)
              const firstVariant = product.variants[0]

              return (
                <React.Fragment key={product.id}>
                  <tr className="transition-none hover:bg-control-hover/40">
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2">
                        {summary.isMultiVariant ? (
                          <ExpandCaretButton
                            expanded={isExpanded}
                            productName={product.name}
                            variantCountLabel={summary.variantCountLabel}
                            onClick={() => onToggleExpand(product.id)}
                          />
                        ) : (
                          <span className="size-7 shrink-0" aria-hidden="true" />
                        )}
                        <ProductInitialSquare label={product.imageLabel} />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <button
                            type="button"
                            onClick={() => onInspectProduct(product)}
                            className="truncate text-left text-body-small-medium text-text-primary hover:text-blue-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title={product.name}
                          >
                            {product.name}
                          </button>
                          <span className="truncate text-body-mini-regular text-text-tertiary tabular-nums">
                            {summary.isMultiVariant
                              ? summary.variantCountLabel
                              : firstVariant?.title.trim() || "Single item"}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        title={product.active ? "Published" : "Draft"}
                        type={product.active ? "green" : "gray"}
                        size="small"
                      />
                    </td>
                    <td className="hidden px-4 py-3 font-mono text-body-mini-regular text-text-secondary md:table-cell">
                      <span className="block truncate tabular-nums">
                        {summary.isMultiVariant
                          ? summary.variantCountLabel
                          : summary.singleSku}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-body-small-medium text-text-primary tabular-nums">
                      <span className="block truncate">
                        {summary.priceRangeLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5">
                        <Badge
                          title={summary.stockBadgeLabel}
                          type={summary.stockTone}
                          size="small"
                        />
                        <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                          {summary.totalOnHand.toLocaleString("en-US")} on hand
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {firstVariant ? (
                        <ProductRowActions
                          product={product}
                          variant={firstVariant}
                          botUsername="hangbong_demo_bot"
                          botConnected
                          telegramChannelId="@hangbong_channel"
                          canEditCatalog
                          canAdjustStock
                          isTogglingPublish={false}
                          onEdit={() => onInspectProduct(product)}
                          onAdjustStock={onAdjustStock}
                          onTogglePublish={onTogglePublish}
                          onPostToChannel={onPostToChannel}
                        />
                      ) : null}
                    </td>
                  </tr>

                  {isExpanded
                    ? product.variants.map((variant, variantIdx) => {
                        const badge = getStockBadgeProps(variant)
                        const isLast = variantIdx === product.variants.length - 1
                        const variantLabel =
                          variant.title.trim() || "Untitled variant"
                        const variantSku = variant.sku.trim() || "No SKU"
                        return (
                          <tr
                            key={variant.id}
                            className="bg-bg-secondary/40 starting:opacity-0 transition-opacity duration-150 ease-out hover:bg-control-hover/35 motion-reduce:transition-none"
                          >
                            <td className="py-2.5 pr-4 pl-14">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "h-4 w-2.5 shrink-0 border-l border-b border-border-gray rounded-bl-xs",
                                    isLast && "border-text-quaternary/50"
                                  )}
                                />
                                <span className="wrap-anywhere text-body-small-regular text-text-primary">
                                  {variantLabel}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-body-mini-regular text-text-tertiary">
                              Variant {variantIdx + 1}
                            </td>
                            <td className="hidden px-4 py-2.5 font-mono text-body-mini-regular text-text-secondary md:table-cell">
                              <span
                                className="block truncate"
                                title={variantSku}
                              >
                                {variantSku}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right text-body-small-regular text-text-primary tabular-nums">
                              {formatMoney(variant.priceMinor, currency)}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                  title={badge.title}
                                  type={badge.type}
                                  size="micro"
                                />
                                <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                                  {variant.onHand} / {variant.reserved} res
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <Button
                                type="button"
                                mode="secondary"
                                size="micro"
                                onClick={() => onAdjustStock(product, variant)}
                              >
                                Adjust
                              </Button>
                            </td>
                          </tr>
                        )
                      })
                    : null}
                </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

/**
 * Variant 2 — Inset sub-table (Structured):
 * Clean parent summary row reveals a flat hairline-divided inset variant matrix in a colspan band,
 * isolating long variant titles and SKUs without cramping the parent columns.
 */
export function VariantInsetSubtable(props: PrototypeTableProps) {
  const {
    products,
    currency,
    expandedIds,
    onToggleExpand,
    onAdjustStock,
    onTogglePublish,
    onInspectProduct,
    onPostToChannel,
  } = props

  return (
    <>
      <MobileVariantList {...props} />
      <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
              <th className="w-[38%] px-4 py-2.5 font-medium">Product</th>
              <th className="w-[12%] px-4 py-2.5 font-medium">Status</th>
              <th className="w-[16%] px-4 py-2.5 text-right font-medium">
                Price range
              </th>
              <th className="w-[24%] px-4 py-2.5 font-medium">
                Inventory summary
              </th>
              <th className="w-[10%] px-4 py-2.5 text-right font-medium">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-gray">
            {products.map((product) => {
              const summary = summarizeProduct(product, currency)
              const isExpanded =
                summary.isMultiVariant && expandedIds.has(product.id)
              const firstVariant = product.variants[0]

              return (
                <React.Fragment key={product.id}>
                  <tr className="transition-none hover:bg-control-hover/40">
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {summary.isMultiVariant ? (
                          <ExpandCaretButton
                            expanded={isExpanded}
                            productName={product.name}
                            variantCountLabel={summary.variantCountLabel}
                            onClick={() => onToggleExpand(product.id)}
                          />
                        ) : (
                          <span className="size-7 shrink-0" aria-hidden="true" />
                        )}
                        <ProductInitialSquare label={product.imageLabel} />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <button
                            type="button"
                            onClick={() => onInspectProduct(product)}
                            className="truncate text-left text-body-small-medium text-text-primary hover:text-blue-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title={product.name}
                          >
                            {product.name}
                          </button>
                          <div className="flex flex-wrap items-center gap-1.5 text-body-mini-regular text-text-tertiary tabular-nums">
                            {summary.isMultiVariant ? (
                              <button
                                type="button"
                                onClick={() => onToggleExpand(product.id)}
                                className="cursor-pointer rounded-sm text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {summary.variantCountLabel}
                              </button>
                            ) : (
                              <span className="font-mono">
                                {summary.singleSku}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        title={product.active ? "Published" : "Draft"}
                        type={product.active ? "green" : "gray"}
                        size="small"
                      />
                    </td>
                    <td className="px-4 py-3 text-right text-body-small-medium text-text-primary tabular-nums">
                      <span className="block truncate">
                        {summary.priceRangeLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          title={summary.stockBadgeLabel}
                          type={summary.stockTone}
                          size="small"
                        />
                        <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                          {summary.totalOnHand.toLocaleString("en-US")} on hand ·{" "}
                          {summary.totalReserved.toLocaleString("en-US")} res
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {firstVariant ? (
                        <ProductRowActions
                          product={product}
                          variant={firstVariant}
                          botUsername="hangbong_demo_bot"
                          botConnected
                          telegramChannelId="@hangbong_channel"
                          canEditCatalog
                          canAdjustStock
                          isTogglingPublish={false}
                          onEdit={() => onInspectProduct(product)}
                          onAdjustStock={onAdjustStock}
                          onTogglePublish={onTogglePublish}
                          onPostToChannel={onPostToChannel}
                        />
                      ) : null}
                    </td>
                  </tr>

                  {isExpanded ? (
                    <tr className="bg-bg-secondary/45">
                      <td colSpan={5} className="py-2 pr-4 pl-14">
                        <div className="overflow-hidden border-l-2 border-border-gray pl-4 starting:opacity-0 starting:-translate-y-1 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none motion-reduce:starting:translate-y-0">
                          <table className="w-full table-fixed border-collapse text-left">
                            <thead>
                              <tr className="border-b border-border-gray text-body-mini-medium text-text-tertiary">
                                <th className="w-[34%] py-1.5 pr-3 font-medium">
                                  Variant
                                </th>
                                <th className="w-[24%] py-1.5 pr-3 font-medium">
                                  SKU
                                </th>
                                <th className="w-[14%] py-1.5 pr-3 text-right font-medium">
                                  Unit price
                                </th>
                                <th className="w-[18%] py-1.5 pr-3 font-medium">
                                  Stock
                                </th>
                                <th className="w-[10%] py-1.5 text-right font-medium">
                                  Manage
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border-gray">
                              {product.variants.map((variant) => {
                                const badge = getStockBadgeProps(variant)
                                const variantLabel =
                                  variant.title.trim() || "Untitled variant"
                                const variantSku =
                                  variant.sku.trim() || "No SKU"
                                return (
                                  <tr key={variant.id}>
                                    <td className="wrap-anywhere py-2 pr-3 text-body-small-regular text-text-primary">
                                      {variantLabel}
                                    </td>
                                    <td className="py-2 pr-3 font-mono text-body-mini-regular text-text-secondary">
                                      <span
                                        className="block wrap-anywhere"
                                        title={variantSku}
                                      >
                                        {variantSku}
                                      </span>
                                    </td>
                                    <td className="py-2 pr-3 text-right text-body-small-medium text-text-primary tabular-nums">
                                      {formatMoney(variant.priceMinor, currency)}
                                    </td>
                                    <td className="py-2 pr-3">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <Badge
                                          title={badge.title}
                                          type={badge.type}
                                          size="micro"
                                        />
                                        <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                                          {variant.onHand} / {variant.reserved}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="py-2 text-right whitespace-nowrap">
                                      <Button
                                        type="button"
                                        mode="secondary"
                                        size="micro"
                                        onClick={() =>
                                          onAdjustStock(product, variant)
                                        }
                                      >
                                        Adjust
                                      </Button>
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

/**
 * Variant 3 — Inline chip triage (Dense / Fast):
 * Parent rows preview up to 3 compact clickable variant chips without expanding, plus expanded
 * quick +/- stock steppers for counter/warehouse speed.
 */
export function VariantMatrixDrawer(props: PrototypeTableProps) {
  const {
    products,
    currency,
    expandedIds,
    onToggleExpand,
    onAdjustStock,
    onTogglePublish,
    onQuickDeltaStock,
    onInspectProduct,
    onPostToChannel,
  } = props

  return (
    <>
      <MobileVariantList {...props} />
      <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
              <th className="w-[44%] px-4 py-2.5 font-medium">
                Product & variants
              </th>
              <th className="w-[11%] px-4 py-2.5 font-medium">Status</th>
              <th className="w-[15%] px-4 py-2.5 text-right font-medium">
                Price range
              </th>
              <th className="w-[20%] px-4 py-2.5 font-medium">
                Aggregated stock
              </th>
              <th className="w-[10%] px-4 py-2.5 text-right font-medium">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-gray">
            {products.map((product) => {
              const summary = summarizeProduct(product, currency)
              const isExpanded =
                summary.isMultiVariant && expandedIds.has(product.id)
              const firstVariant = product.variants[0]
              const previewVariants = product.variants.slice(0, 3)
              const hiddenCount = Math.max(0, product.variants.length - 3)

              return (
                <React.Fragment key={product.id}>
                  <tr className="transition-none hover:bg-control-hover/40">
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {summary.isMultiVariant ? (
                          <ExpandCaretButton
                            expanded={isExpanded}
                            productName={product.name}
                            variantCountLabel={summary.variantCountLabel}
                            onClick={() => onToggleExpand(product.id)}
                          />
                        ) : (
                          <span className="size-7 shrink-0" aria-hidden="true" />
                        )}
                        <ProductInitialSquare label={product.imageLabel} />
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectProduct(product)}
                              className="max-w-full truncate text-left text-body-small-medium text-text-primary hover:text-blue-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              title={product.name}
                            >
                              {product.name}
                            </button>
                            <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                              {summary.isMultiVariant
                                ? summary.variantCountLabel
                                : summary.singleSku}
                            </span>
                          </div>
                          {summary.isMultiVariant && !isExpanded ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {previewVariants.map((variant) => {
                                const avail = getVariantAvailable(variant)
                                const shortLabel =
                                  variant.title.trim() || variant.sku.trim() || "Var"
                                return (
                                  <button
                                    key={variant.id}
                                    type="button"
                                    onClick={() =>
                                      onAdjustStock(product, variant)
                                    }
                                    className="inline-flex max-w-36 cursor-pointer items-center gap-1 rounded-sm border border-border-gray bg-bg-secondary px-1.5 py-0.5 text-body-mini-regular text-text-secondary transition-colors duration-150 ease-out hover:border-text-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                                    title={`${shortLabel} · ${variant.sku} · ${avail} available`}
                                  >
                                    <span className="truncate">{shortLabel}</span>
                                    <span
                                      className={cn(
                                        "shrink-0 tabular-nums",
                                        avail === 0
                                          ? "text-red-emphasis"
                                          : avail <= variant.lowStockThreshold
                                            ? "text-amber-emphasis"
                                            : "text-text-primary"
                                      )}
                                    >
                                      {avail}
                                    </span>
                                  </button>
                                )
                              })}
                              {hiddenCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => onToggleExpand(product.id)}
                                  className="cursor-pointer rounded-sm px-1.5 py-0.5 text-body-mini-medium text-blue-emphasis hover:bg-control-hover tabular-nums"
                                >
                                  +{hiddenCount} more
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <Badge
                        title={product.active ? "Published" : "Draft"}
                        type={product.active ? "green" : "gray"}
                        size="small"
                      />
                    </td>
                    <td className="px-4 py-3 text-right align-top text-body-small-medium text-text-primary tabular-nums">
                      <span className="block truncate">
                        {summary.priceRangeLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-col gap-0.5">
                        <Badge
                          title={summary.stockBadgeLabel}
                          type={summary.stockTone}
                          size="small"
                        />
                        <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                          {summary.totalOnHand.toLocaleString("en-US")} on hand ·{" "}
                          {summary.totalReserved.toLocaleString("en-US")} res
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                      {firstVariant ? (
                        <ProductRowActions
                          product={product}
                          variant={firstVariant}
                          botUsername="hangbong_demo_bot"
                          botConnected
                          telegramChannelId="@hangbong_channel"
                          canEditCatalog
                          canAdjustStock
                          isTogglingPublish={false}
                          onEdit={() => onInspectProduct(product)}
                          onAdjustStock={onAdjustStock}
                          onTogglePublish={onTogglePublish}
                          onPostToChannel={onPostToChannel}
                        />
                      ) : null}
                    </td>
                  </tr>

                  {isExpanded
                    ? product.variants.map((variant) => {
                        const badge = getStockBadgeProps(variant)
                        const variantLabel =
                          variant.title.trim() || "Untitled variant"
                        const variantSku = variant.sku.trim() || "No SKU"
                        return (
                          <tr
                            key={variant.id}
                            className="bg-bg-secondary/40 starting:opacity-0 transition-opacity duration-150 ease-out hover:bg-control-hover/35 motion-reduce:transition-none"
                          >
                            <td className="py-2 pr-4 pl-14">
                              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                                <span className="wrap-anywhere text-body-small-regular text-text-primary">
                                  {variantLabel}
                                </span>
                                <span
                                  className="max-w-full truncate font-mono text-body-mini-regular text-text-tertiary"
                                  title={variantSku}
                                >
                                  {variantSku}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-2 text-body-mini-regular text-text-tertiary">
                              SKU item
                            </td>
                            <td className="px-4 py-2 text-right text-body-small-regular text-text-primary tabular-nums">
                              {formatMoney(variant.priceMinor, currency)}
                            </td>
                            <td className="px-4 py-2">
                              <div className="flex items-center gap-1.5">
                                <Badge
                                  title={badge.title}
                                  type={badge.type}
                                  size="micro"
                                />
                                {onQuickDeltaStock ? (
                                  <div className="inline-flex items-center rounded-sm border border-border-gray bg-bg-primary">
                                    <button
                                      type="button"
                                      aria-label={`Decrease stock for ${variantLabel}`}
                                      disabled={variant.onHand <= 0}
                                      onClick={() =>
                                        onQuickDeltaStock(product, variant, -1)
                                      }
                                      className="px-1.5 py-0.5 text-body-mini-medium text-text-secondary hover:bg-control-hover disabled:opacity-40"
                                    >
                                      −
                                    </button>
                                    <span className="min-w-7 px-1 text-center text-body-mini-medium text-text-primary tabular-nums">
                                      {variant.onHand}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`Increase stock for ${variantLabel}`}
                                      onClick={() =>
                                        onQuickDeltaStock(product, variant, 1)
                                      }
                                      className="px-1.5 py-0.5 text-body-mini-medium text-text-secondary hover:bg-control-hover"
                                    >
                                      +
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-4 py-2 text-right whitespace-nowrap">
                              <Button
                                type="button"
                                mode="secondary"
                                size="micro"
                                onClick={() => onAdjustStock(product, variant)}
                              >
                                Adjust
                              </Button>
                            </td>
                          </tr>
                        )
                      })
                    : null}
                </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
