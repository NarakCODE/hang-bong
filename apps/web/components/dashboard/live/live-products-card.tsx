"use client"

import * as React from "react"
import type { LiveSessionVariantStockDto } from "@hangbong/contracts"
import { RiFileCopyLine, RiPriceTag3Line } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { PostThumb } from "@/components/dashboard/posts/post-parts"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSearch,
} from "@/components/ui/data-table"
import { ButtonNextLink } from "@/components/ui/links"
import { formatMoney } from "@/lib/hangbong-types"
import { buildPinnedLiveCodeSheet } from "@/lib/live-selling"
import { toSafeMediaUrl } from "@/lib/media-url"
import { toast } from "@/lib/toast"

export function LiveProductsCard({
  variants,
  isKm,
}: {
  variants: readonly LiveSessionVariantStockDto[]
  isKm: boolean
}) {
  const [search, setSearch] = React.useState("")

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return variants
    return variants.filter((v) =>
      [v.liveCode, v.productName, v.productNameKm, v.variantTitle, v.sku].some(
        (field) => field.toLowerCase().includes(q)
      )
    )
  }, [search, variants])

  const copySheet = async () => {
    const sheet = buildPinnedLiveCodeSheet(variants, isKm)
    if (!sheet) {
      toast.warning(
        isKm
          ? "មិនមានទំនិញដែលមានលេខកូដផ្សាយផ្ទាល់ទេ"
          : "No products with live codes yet"
      )
      return
    }
    try {
      await navigator.clipboard.writeText(sheet)
      toast.success(
        isKm
          ? "បានចម្លងតារាងកូដសម្រាប់ Pin មតិ"
          : "Pinned comment code sheet copied"
      )
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងបានទេ" : "Could not copy code sheet")
    }
  }

  const copySingleCode = async (item: LiveSessionVariantStockDto) => {
    const name = (isKm && item.productNameKm) || item.productName
    const text = `${item.liveCode} — ${name} (${formatMoney(item.priceMinor, item.currency)})`
    try {
      await navigator.clipboard.writeText(text)
      toast.success(
        isKm ? `បានចម្លងកូដ ${item.liveCode}` : `Copied code ${item.liveCode}`
      )
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងបានទេ" : "Could not copy code")
    }
  }

  const stockTone = (available: number): "lime" | "yellow" | "rose" => {
    if (available <= 0) return "rose"
    if (available <= 3) return "yellow"
    return "lime"
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2
            className={cx(
              "text-headline-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "ទំនិញ និងលេខកូដផ្សាយផ្ទាល់" : "Active live products & codes"}
          </h2>
          <p
            className={cx(
              "text-body-2-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm
              ? "អ្នកទិញអាចខមិន «កូដ + ចំនួន» (ឧ. A01 2) ដើម្បីរក្សាស្តុកភ្លាមៗ។"
              : "Buyers comment CODE + QTY (e.g. A01 2) to hold stock instantly."}
          </p>
        </div>
        {variants.length > 0 ? (
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiFileCopyLine}
            onClick={() => void copySheet()}
          >
            {isKm ? "ចម្លងតារាងកូដ" : "Copy code sheet"}
          </Button>
        ) : null}
      </div>

      <DataTableCard
        search={
          <DataTableSearch
            aria-label={isKm ? "ស្វែងរកកូដ ឬទំនិញ" : "Search live codes"}
            placeholder={isKm ? "ស្វែងរកកូដ ឬទំនិញ" : "Search code or product"}
            shape="rounded"
            value={search}
            onChange={setSearch}
          />
        }
      >
        {filtered.length === 0 ? (
          <DataTableMessage>
            <EmptyState
              figure="no-results"
              size="section"
              title={
                variants.length === 0
                  ? isKm
                    ? "មិនទាន់មានទំនិញដាក់កូដផ្សាយផ្ទាល់ទេ"
                    : "No live-coded products yet"
                  : isKm
                    ? "រកមិនឃើញលេខកូដ"
                    : "No matching live codes"
              }
              description={
                variants.length === 0
                  ? isKm
                    ? "បន្ថែម Live Code លើវ៉ារ្យ៉ង់ផលិតផល ដើម្បីចាប់យកមតិកម្មង់ដោយស្វ័យប្រវត្តិ។"
                    : "Add a Live Code to product variants to auto-capture comment orders."
                  : isKm
                    ? "សូមសាកស្វែងរកពាក្យផ្សេង។"
                    : "Try another code or product name."
              }
              actions={
                variants.length === 0 ? (
                  <ButtonNextLink
                    variant="secondary"
                    size="small"
                    leadingIcon={RiPriceTag3Line}
                    href="/dashboard/products"
                  >
                    {isKm ? "ទៅកាន់ផលិតផល" : "Open products"}
                  </ButtonNextLink>
                ) : undefined
              }
            />
          </DataTableMessage>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <Table
                aria-label={
                  isKm ? "តារាងទំនិញផ្សាយផ្ទាល់" : "Active live products"
                }
              >
                <TableHeader>
                  <TableColumn>{isKm ? "កូដ" : "Code"}</TableColumn>
                  <TableColumn isRowHeader>
                    {isKm ? "ផលិតផល" : "Product"}
                  </TableColumn>
                  <TableColumn className="text-end">
                    {isKm ? "តម្លៃ" : "Price"}
                  </TableColumn>
                  <TableColumn className="text-end">
                    {isKm ? "នៅសល់" : "Available"}
                  </TableColumn>
                  <TableColumn className="text-end">
                    {isKm ? "កំពុងរក្សា" : "Reserved"}
                  </TableColumn>
                  <TableColumn>
                    <span className="sr-only">
                      {isKm ? "សកម្មភាព" : "Actions"}
                    </span>
                  </TableColumn>
                </TableHeader>
                <TableBody>
                  {filtered.map((item) => {
                    const name = (isKm && item.productNameKm) || item.productName
                    return (
                      <TableRow key={item.variantId} id={item.variantId}>
                        <TableCell className="whitespace-nowrap">
                          <Chip
                            variant="bold"
                            color="blue"
                            className="font-mono tabular-nums"
                          >
                            {item.liveCode}
                          </Chip>
                        </TableCell>
                        <TableCell className="w-full max-w-0">
                          <span className="flex min-w-0 items-center gap-3">
                            <PostThumb
                              src={toSafeMediaUrl(item.imageUrl) ?? null}
                            />
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span
                                className={cx(
                                  "truncate text-body-medium text-text-primary",
                                  isKm && "leading-relaxed"
                                )}
                              >
                                {name}
                              </span>
                              <span className="truncate text-body-2-regular text-text-secondary tabular-nums">
                                {item.variantTitle} · {item.sku}
                              </span>
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="text-end whitespace-nowrap">
                          <Chip
                            variant="subtle"
                            color="gray"
                            className="tabular-nums"
                          >
                            {formatMoney(item.priceMinor, item.currency)}
                          </Chip>
                        </TableCell>
                        <TableCell className="text-end whitespace-nowrap">
                          <Chip
                            variant="bold"
                            color={stockTone(item.availableQty)}
                            className="tabular-nums"
                          >
                            {item.availableQty}
                          </Chip>
                        </TableCell>
                        <TableCell className="text-end text-text-secondary tabular-nums">
                          {item.reservedQty}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <span className="flex justify-end">
                            <Button
                              variant="secondary"
                              size="small"
                              leadingIcon={RiFileCopyLine}
                              onClick={() => void copySingleCode(item)}
                            >
                              {isKm ? "ចម្លង" : "Copy"}
                            </Button>
                          </span>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
            <DataTableList className="md:hidden">
              {filtered.map((item) => {
                const name = (isKm && item.productNameKm) || item.productName
                return (
                  <div
                    key={item.variantId}
                    className="flex items-center justify-between gap-3 px-3 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <Chip
                        variant="bold"
                        color="blue"
                        className="shrink-0 font-mono tabular-nums"
                      >
                        {item.liveCode}
                      </Chip>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span
                          className={cx(
                            "truncate text-body-medium text-text-primary",
                            isKm && "leading-relaxed"
                          )}
                        >
                          {name}
                        </span>
                        <span className="truncate text-caption-1-regular text-text-secondary tabular-nums">
                          {formatMoney(item.priceMinor, item.currency)} ·{" "}
                          {item.availableQty <= 0
                            ? isKm
                              ? "អស់ស្តុក"
                              : "Out of stock"
                            : isKm
                              ? `${item.availableQty} ក្នុងស្តុក`
                              : `${item.availableQty} in stock`}{" "}
                          ·{" "}
                          {isKm
                            ? `រក្សា ${item.reservedQty}`
                            : `${item.reservedQty} held`}
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="small"
                      leadingIcon={RiFileCopyLine}
                      onClick={() => void copySingleCode(item)}
                    >
                      {isKm ? "ចម្លង" : "Copy"}
                    </Button>
                  </div>
                )
              })}
            </DataTableList>
          </>
        )}
      </DataTableCard>
    </section>
  )
}
