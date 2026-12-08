"use client"

import * as React from "react"
import {
  formatMinor,
  type InboxConversation,
  type InboxMessage,
  type InboxProductItem,
} from "@hangbong/contracts"
import { PackageIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import { runServerAction } from "@/hooks"
import { sendInboxProductCard } from "@/lib/api/chat-commerce"
import { clientReads } from "@/lib/api/client-reads"
import type { Locale } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { SentIcon } from "@hugeicons/core-free-icons";

interface ProductPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  conversationId: string | null
  locale: Locale
  impersonationSessionId?: string
  initialSearch?: string
  onProductCardSent: (result: {
    conversation: InboxConversation
    message: InboxMessage
  }) => void
}

function formatPriceRange(product: InboxProductItem): string {
  const minLabel = formatMinor(product.minPriceMinor, product.currency)
  if (product.minPriceMinor === product.maxPriceMinor) return minLabel
  return `${minLabel} – ${formatMinor(product.maxPriceMinor, product.currency)}`
}

export function ProductPickerDialog({
  open,
  onOpenChange,
  ...props
}: ProductPickerDialogProps) {
  const [sendingProductId, setSendingProductId] = React.useState<string | null>(
    null
  )

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && sendingProductId !== null) return
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        variant="structured"
        size="lg"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        {open ? (
          <ProductPickerDialogBody
            key={`${props.conversationId ?? "none"}:${props.initialSearch ?? ""}`}
            {...props}
            sendingProductId={sendingProductId}
            setSendingProductId={setSendingProductId}
            onClose={() => handleOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ProductPickerDialogBody({
  storeId,
  conversationId,
  locale,
  impersonationSessionId,
  initialSearch,
  onProductCardSent,
  sendingProductId,
  setSendingProductId,
  onClose,
}: Omit<ProductPickerDialogProps, "open" | "onOpenChange"> & {
  sendingProductId: string | null
  setSendingProductId: React.Dispatch<React.SetStateAction<string | null>>
  onClose: () => void
}) {
  const initialQuery = initialSearch?.trim() ?? ""
  const [searchInput, setSearchInput] = React.useState(initialQuery)
  const [debouncedSearch, setDebouncedSearch] = React.useState(initialQuery)
  const [products, setProducts] = React.useState<InboxProductItem[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const sendingRef = React.useRef(false)

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 200)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadProducts = React.useCallback(async () => {
    if (!storeId) return
    setLoading(true)
    setError(null)
    const res = await runServerAction(() =>
      clientReads.searchInboxProducts(
        storeId,
        {
          search: debouncedSearch || undefined,
          limit: 20,
        },
        impersonationSessionId
      )
    )
    if (!res.ok) {
      setError(res.message)
      setLoading(false)
      return
    }
    setProducts(res.data)
    setLoading(false)
  }, [debouncedSearch, impersonationSessionId, storeId])

  React.useEffect(() => {
    let active = true
    void (async () => {
      await Promise.resolve()
      if (!active) return
      await loadProducts()
    })()
    return () => {
      active = false
    }
  }, [loadProducts])

  const handleSend = async (product: InboxProductItem) => {
    if (!conversationId || sendingRef.current) return
    sendingRef.current = true
    setSendingProductId(product.id)
    try {
      const res = await runServerAction(() =>
        sendInboxProductCard(
          storeId,
          conversationId,
          { productId: product.id, locale },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      onProductCardSent(res.data)
      toast.success({ heading: `Sent ${product.name} to chat` })
      onClose()
    } finally {
      sendingRef.current = false
      setSendingProductId(null)
    }
  }

  return (
    <>
      <DialogHeader divider>
        <div className="flex items-start justify-between gap-3">
          <DialogTitle
            className={locale === "km" ? "leading-relaxed" : undefined}
          >
            {locale === "km" ? "ផ្ញើកាតផលិតផល" : "Send product card"}
          </DialogTitle>
          <DialogCloseButton disabled={sendingProductId !== null} />
        </div>
        <DialogDescription>
          Search active products in your store catalog and send a product card
          with a direct Mini App link.
        </DialogDescription>
      </DialogHeader>

      <DialogBody className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto">
        <SearchField
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          size="small"
          placeholder="Search by product name or SKU"
          clearLabel="Clear product search"
        />

        {loading && products.length === 0 ? (
          <div className="flex flex-col divide-y divide-border-gray">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 py-3">
                <Skeleton className="size-12 shrink-0 rounded-lg" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <SkeletonText variant="text-body-small-medium" width="55%" />
                  <SkeletonText variant="text-body-mini-regular" width="35%" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <EmptyState
            size="section"
            icon="warning"
            title="Could not load products"
            description={error}
            action={
              <Button
                type="button"
                mode="secondary"
                size="small"
                iconStart="refresh"
                onClick={() => void loadProducts()}
              >
                Retry
              </Button>
            }
          />
        ) : products.length === 0 ? (
          <EmptyState
            size="section"
            icon="box"
            title={
              debouncedSearch ? "No matching products" : "No active products"
            }
            description={
              debouncedSearch
                ? "Try another product name or SKU."
                : "Publish active products in your catalog to share them in chat."
            }
          />
        ) : (
          <div className="flex flex-col divide-y divide-border-gray">
            {products.map((product) => {
              const title =
                locale === "km" && product.nameKm.trim()
                  ? product.nameKm
                  : product.name
              const thumbUrl = toSafeMediaUrl(product.imageUrl)
              const isSendingThis = sendingProductId === product.id

              return (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border">
                      {thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbUrl}
                          alt={title}
                          className="block size-full object-cover"
                        />
                      ) : (
                        <PackageIcon
                          aria-hidden="true"
                          className="size-5 text-text-tertiary"
                        />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        className={cn(
                          "truncate text-body-small-medium text-text-primary",
                          containsKhmer(title) && "leading-relaxed"
                        )}
                      >
                        {title}
                      </span>
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-body-mini-regular text-text-secondary tabular-nums">
                        <span>{formatPriceRange(product)}</span>
                        <span className="text-text-tertiary">
                          {product.totalAvailableQty} in stock
                        </span>
                      </div>
                    </div>
                  </div>

                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart={<HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />}
                    loading={{ isLoading: isSendingThis }}
                    disabled={sendingProductId !== null || !conversationId}
                    onClick={() => void handleSend(product)}
                  >
                    Send product card
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </DialogBody>

      <DialogFooter divider>
        <Button
          type="button"
          mode="secondary"
          disabled={sendingProductId !== null}
          onClick={onClose}
        >
          Close
        </Button>
      </DialogFooter>
    </>
  )
}
