"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type InboxProductItem,
} from "@hangbong/contracts"
import { PackageIcon, PlusIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { Input } from "@workspace/ui/components/ui/input"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import { runServerAction } from "@/hooks"
import { clientReads } from "@/lib/api/client-reads"
import { parseMinorAmountInput } from "@/lib/chat-commerce-state"
import {
  inboxProductMatchesQuery,
  inboxVariantsMatchingQuery,
  type DraftOrderLine,
} from "@/lib/inbox-order-state"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"

// The first row is always "selected"; only show that while Enter would add it.
const ROW_CLASSES =
  "group-not-focus-within/search:not-hover:data-[selected=true]:bg-transparent"

type InboxVariant = InboxProductItem["variants"][number]

/** The store catalog at once, topped up with server search results. */
export function useOrderCatalog({
  storeId,
  impersonationSessionId,
  query,
  localProducts,
}: {
  storeId: string
  impersonationSessionId?: string
  query: string
  localProducts: readonly InboxProductItem[]
}) {
  const [remote, setRemote] = React.useState<readonly InboxProductItem[]>([])
  const [searchedFor, setSearchedFor] = React.useState<string | null>(null)
  const trimmed = query.trim()

  React.useEffect(() => {
    if (!storeId) return
    let active = true
    const timer = window.setTimeout(
      async () => {
        const res = await runServerAction(() =>
          clientReads.searchInboxProducts(
            storeId,
            { search: trimmed || undefined, limit: 20 },
            impersonationSessionId
          )
        )
        if (!active) return
        if (res.ok) setRemote(res.data)
        setSearchedFor(trimmed)
      },
      trimmed ? 180 : 0
    )
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [impersonationSessionId, storeId, trimmed])

  const products = React.useMemo(() => {
    const byId = new Map(localProducts.map((item) => [item.id, item]))
    for (const item of remote) byId.set(item.id, item)
    return Array.from(byId.values())
      .filter((item) => item.active && inboxProductMatchesQuery(item, trimmed))
      .slice(0, 20)
  }, [localProducts, remote, trimmed])

  return { products, searching: searchedFor !== trimmed }
}

/** Search results as one row per variant, so every row is a single tap. */
export function OrderProductResults({
  products,
  searching,
  query,
  isKm,
  onAdd,
  onAddCustom,
}: {
  products: readonly InboxProductItem[]
  searching: boolean
  query: string
  isKm: boolean
  onAdd: (product: InboxProductItem, variant: InboxVariant) => void
  onAddCustom: () => void
}) {
  const trimmed = query.trim()

  return (
    <>
      {products.length === 0 ? (
        <p
          role="status"
          className={cn(
            "px-2 py-3 text-body-small-regular text-text-tertiary",
            isKm && "leading-relaxed"
          )}
        >
          {searching
            ? isKm
              ? "កំពុងស្វែងរក..."
              : "Searching..."
            : trimmed
              ? isKm
                ? "រកមិនឃើញទំនិញទេ"
                : "No matching products"
              : isKm
                ? "មិនទាន់មានទំនិញទេ"
                : "No products yet"}
        </p>
      ) : null}

      {products.flatMap((product) => {
        const name =
          isKm && product.nameKm.trim() ? product.nameKm : product.name
        const thumbUrl = toSafeMediaUrl(product.imageUrl)
        return inboxVariantsMatchingQuery(product, trimmed).map((variant) => {
          const tracksStock = product.fulfillmentType === "physical"
          const outOfStock = tracksStock && variant.availableQty <= 0
          const variantTitle =
            product.variants.length > 1 ||
            variant.title.trim().toLowerCase() !== "default"
              ? variant.title.trim()
              : ""
          const detail = [
            variantTitle,
            !tracksStock
              ? ""
              : outOfStock
                ? isKm
                  ? "អស់ស្តុក"
                  : "Out of stock"
                : isKm
                  ? `នៅសល់ ${variant.availableQty}`
                  : `${variant.availableQty} left`,
          ]
            .filter(Boolean)
            .join(" · ")

          return (
            <Combobox.Item
              key={variant.id}
              value={variant.id}
              disabled={outOfStock}
              disableTooltip
              className={ROW_CLASSES}
              childrenClassName="flex items-center gap-2.5"
              onSelect={() => onAdd(product, variant)}
            >
              {thumbUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={thumbUrl}
                  alt=""
                  className="block size-8 shrink-0 rounded-md object-cover ring-1 ring-border ring-inset"
                />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-text-tertiary">
                  <PackageIcon aria-hidden="true" className="size-4" />
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  className={cn(
                    "truncate text-body-small-medium",
                    containsKhmer(name) && "leading-relaxed"
                  )}
                >
                  {name}
                </span>
                {detail ? (
                  <span
                    className={cn(
                      "truncate text-body-mini-regular text-text-tertiary tabular-nums",
                      containsKhmer(detail) && "leading-relaxed"
                    )}
                  >
                    {detail}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-body-small-regular tabular-nums">
                {formatMinor(variant.priceMinor, variant.currency)}
              </span>
            </Combobox.Item>
          )
        })
      })}

      <Combobox.Item
        value="custom-item"
        disableTooltip
        className={ROW_CLASSES}
        childrenClassName="flex items-center gap-2.5"
        onSelect={onAddCustom}
      >
        <span className="flex size-8 shrink-0 items-center justify-center text-text-secondary">
          <PlusIcon aria-hidden="true" className="size-4" />
        </span>
        <span
          className={cn(
            "min-w-0 truncate text-text-secondary",
            (isKm || containsKhmer(trimmed)) && "leading-relaxed"
          )}
        >
          {trimmed
            ? isKm
              ? `បន្ថែម “${trimmed}” ជាទំនិញផ្ទាល់ខ្លួន`
              : `Add “${trimmed}” as a custom item`
            : isKm
              ? "ទំនិញផ្ទាល់ខ្លួន"
              : "Custom item"}
        </span>
      </Combobox.Item>
    </>
  )
}

/** One-off line that isn't in the catalog, such as gift wrap. */
export function CustomItemForm({
  initialTitle,
  currency,
  isKm,
  onAdd,
  onCancel,
}: {
  initialTitle: string
  currency: Currency
  isKm: boolean
  onAdd: (line: DraftOrderLine) => void
  onCancel: () => void
}) {
  const [title, setTitle] = React.useState(initialTitle)
  const [qty, setQty] = React.useState("1")
  const [price, setPrice] = React.useState("")
  const [showErrors, setShowErrors] = React.useState(false)

  const parsedQty = Number(qty.trim())
  const parsedPrice = parseMinorAmountInput(price, currency)
  const titleError = title.trim()
    ? undefined
    : isKm
      ? "បញ្ចូលឈ្មោះទំនិញ"
      : "Enter an item name"
  const qtyError =
    Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty <= 999
      ? undefined
      : isKm
        ? "ពី 1 ដល់ 999"
        : "Use 1 to 999"
  const priceError =
    parsedPrice !== null
      ? undefined
      : currency === "KHR"
        ? isKm
          ? "ឧ. 18000"
          : "For example 18000"
        : isKm
          ? "ឧ. 4.50"
          : "For example 4.50"

  return (
    <form
      className="flex flex-col gap-3 p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (titleError || qtyError || parsedPrice === null) {
          setShowErrors(true)
          return
        }
        onAdd({
          key: `custom:${crypto.randomUUID()}`,
          kind: "custom",
          title: title.trim(),
          qty: parsedQty,
          unitPriceMinor: parsedPrice,
        })
      }}
    >
      <Input
        label={isKm ? "ឈ្មោះទំនិញ" : "Item name"}
        placeholder={isKm ? "ឧ. វេចខ្ចប់កាដូ" : "Gift wrap"}
        maxLength={200}
        autoFocus={!initialTitle}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={showErrors && Boolean(titleError)}
        errorMessage={titleError}
      />
      <div className="grid grid-cols-2 items-start gap-3">
        <Input
          label={isKm ? `តម្លៃ (${currency})` : `Price (${currency})`}
          placeholder={currency === "KHR" ? "18000" : "4.50"}
          inputMode="decimal"
          autoFocus={Boolean(initialTitle)}
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          error={showErrors && Boolean(priceError)}
          errorMessage={priceError}
        />
        <Input
          label={isKm ? "ចំនួន" : "Quantity"}
          inputMode="numeric"
          value={qty}
          onChange={(event) => setQty(event.target.value)}
          error={showErrors && Boolean(qtyError)}
          errorMessage={qtyError}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" mode="ghost" onClick={onCancel}>
          {isKm ? "បោះបង់" : "Cancel"}
        </Button>
        <Button type="submit" mode="secondary">
          {isKm ? "បន្ថែមទំនិញ" : "Add item"}
        </Button>
      </div>
    </form>
  )
}
