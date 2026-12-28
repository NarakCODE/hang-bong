"use client"

import * as React from "react"
import type { StoreCaptionDraftDto } from "@hangbong/contracts"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import {
  PostThumb,
  productPhoto,
} from "@/components/dashboard/posts/post-parts"
import { SearchSelect } from "@/components/ui/search-select"
import type { Currency, ProductRecord } from "@/lib/hangbong-types"
import { productPickerInfo } from "@/lib/product-post"

/** `$12.50 · 34 in stock` */
export function ProductFacts({
  product,
  currency,
  isKm,
}: {
  product: ProductRecord
  currency: Currency
  isKm: boolean
}) {
  const { price, available, state } = productPickerInfo(product, currency)
  const stock =
    state === "draft"
      ? isKm
        ? "មិនទាន់ផ្សាយ"
        : "Not published"
      : state === "sold_out"
        ? isKm
          ? "អស់ស្តុក"
          : "Out of stock"
        : isKm
          ? `មានស្តុក ${available}`
          : `${available} in stock`
  return (
    <>
      {price} ·{" "}
      <span className={cx(state === "sold_out" && "text-text-error-primary")}>
        {stock}
      </span>
    </>
  )
}

/** Picks the product of a post. The list shows what helps to choose one. */
export function PostProductField({
  products,
  currency,
  drafts,
  ownProductId,
  value,
  error,
  isDisabled,
  isKm,
  onChange,
}: {
  products: readonly ProductRecord[]
  currency: Currency
  drafts: readonly StoreCaptionDraftDto[]
  /** The product whose draft is open here: it needs no "Has a draft". */
  ownProductId: string
  value: ProductRecord | null
  error: string | null
  isDisabled: boolean
  isKm: boolean
  onChange: (productId: string) => void
}) {
  const options = React.useMemo(() => {
    const withDraft = new Set(drafts.map((draft) => draft.productId))
    return products.map((product) => {
      const name = (isKm && product.nameKm) || product.name
      return {
        id: product.id,
        label: name,
        keywords: [product.name, product.nameKm],
        content: (
          <span className="flex min-w-0 flex-1 items-center gap-2.5">
            <PostThumb src={productPhoto(product)} className="size-9" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-body-medium leading-relaxed text-text-primary">
                {name}
              </span>
              <span
                className={cx(
                  "truncate text-body-2-regular text-text-secondary tabular-nums",
                  isKm && "leading-relaxed"
                )}
              >
                <ProductFacts
                  product={product}
                  currency={currency}
                  isKm={isKm}
                />
              </span>
            </span>
            {withDraft.has(product.id) && product.id !== ownProductId ? (
              <Chip
                variant="caption"
                color="neutral"
                className={cx("shrink-0", isKm && "leading-relaxed")}
              >
                {isKm ? "មានសេចក្តីព្រាង" : "Has a draft"}
              </Chip>
            ) : null}
          </span>
        ),
      }
    })
  }, [products, drafts, ownProductId, currency, isKm])

  return (
    <SearchSelect
      label={isKm ? "ផលិតផល" : "Product"}
      placeholder={isKm ? "ស្វែងរកផលិតផល" : "Search products"}
      emptyMessage={isKm ? "រកមិនឃើញផលិតផល" : "No products found"}
      options={options}
      value={value?.id ?? null}
      onChange={onChange}
      isRequired
      isDisabled={isDisabled}
      isInvalid={error !== null}
      validationBehavior="aria"
      hint={
        error ??
        (value ? (
          <ProductFacts product={value} currency={currency} isKm={isKm} />
        ) : undefined)
      }
    />
  )
}
