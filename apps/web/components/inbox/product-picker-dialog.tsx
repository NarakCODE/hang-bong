"use client"

import * as React from "react"
import {
  formatMinor,
  type InboxConversation,
  type InboxMessage,
  type InboxProductItem,
} from "@hangbong/contracts"
import { RiBox3Line, RiRefreshLine, RiSendPlane2Line } from "@remixicon/react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import { runServerAction } from "@/hooks"
import { sendInboxProductCard } from "@/lib/api/chat-commerce"
import { clientReads } from "@/lib/api/client-reads"
import type { Locale } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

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

function ProductThumb({ src, alt }: { src?: string | null; alt: string }) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  return (
    <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-background-secondary-default ring-1 ring-border-button-default ring-inset">
      {src && failedSrc !== src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src)}
          className="block size-full object-cover"
        />
      ) : (
        <RiBox3Line
          aria-hidden="true"
          className="size-5 text-text-tertiary"
        />
      )}
    </div>
  )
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
    <Modal isOpen={open} onOpenChange={handleOpenChange} size="lg">
      {open ? (
        <ProductPickerDialogBody
          key={`${props.conversationId ?? "none"}:${props.initialSearch ?? ""}`}
          {...props}
          sendingProductId={sendingProductId}
          setSendingProductId={setSendingProductId}
          onClose={() => handleOpenChange(false)}
        />
      ) : null}
    </Modal>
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
        toast.warning(res.message)
        return
      }
      onProductCardSent(res.data)
      toast.success(`Sent ${product.name} to chat`)
      onClose()
    } finally {
      sendingRef.current = false
      setSendingProductId(null)
    }
  }

  return (
    <>
      <ModalHeader
        title={locale === "km" ? "ផ្ញើកាតផលិតផល" : "Send product card"}
        description="Search active products in your store catalog and send a product card with a direct Mini App link."
      />

      <ModalBody className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto overscroll-contain">
        <SearchField
          value={searchInput}
          placeholder="Search by product name or SKU"
          clearLabel="Clear product search"
          onChange={(value) => setSearchInput(value)}
        />

        {loading && products.length === 0 ? (
          <div className="flex flex-col divide-y divide-separator-border">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 py-3">
                <Skeleton className="size-12 shrink-0 rounded-lg" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "55%" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "35%" }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <EmptyState
            figure="no-results"
            size="section"
            title="Could not load products"
            description={error}
            actions={
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiRefreshLine}
                type="button"
                onClick={() => void loadProducts()}
              >
                Retry
              </Button>
            }
          />
        ) : products.length === 0 ? (
          <EmptyState
            size="section"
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
          <div className="flex flex-col divide-y divide-separator-border">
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
                    <ProductThumb src={thumbUrl} alt={title} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        title={title}
                        className={cx(
                          "truncate text-body-medium text-text-primary",
                          containsKhmer(title) && "leading-relaxed"
                        )}
                      >
                        {title}
                      </span>
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-body-2-regular text-text-secondary tabular-nums">
                        <span>{formatPriceRange(product)}</span>
                        <span className="text-text-tertiary">
                          {product.totalAvailableQty === 0
                            ? "Out of stock"
                            : `${product.totalAvailableQty.toLocaleString("en-US")} in stock`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <LoadingButton
                    variant="secondary"
                    size="small"
                    leadingIcon={RiSendPlane2Line}
                    isLoading={isSendingThis}
                    type="button"
                    className="shrink-0 whitespace-nowrap"
                    disabled={sendingProductId !== null || !conversationId}
                    onClick={() => void handleSend(product)}
                  >
                    Send product card
                  </LoadingButton>
                </div>
              )
            })}
          </div>
        )}
      </ModalBody>

      <ModalFooter>
        <Button
          variant="secondary"
          type="button"
          disabled={sendingProductId !== null}
          onClick={onClose}
        >
          Close
        </Button>
      </ModalFooter>
    </>
  )
}
