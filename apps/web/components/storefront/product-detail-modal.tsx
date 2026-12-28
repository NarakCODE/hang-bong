"use client"

import * as React from "react"
import NextImage from "next/image"
import { RiAddLine } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  Drawer,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
} from "@workspace/ui/components/base/drawer/drawer"
import { Input } from "@workspace/ui/components/base/input/input"
import { cx } from "@workspace/ui/utils/cx"
import {
  khmerLeading,
  QuantityStepper,
  ShopChoiceList,
  ShopSection,
} from "@/components/storefront/shop-parts"
import {
  triggerHaptic,
  useTelegramBackButton,
} from "@/components/storefront/telegram-webapp"
import { LightboxImage } from "@/components/ui/image-lightbox"
import type { ProductRecord } from "@/lib/api/schemas"
import { formatMoney } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

interface ProductDetailModalProps {
  product: ProductRecord | null
  variantId: string | null
  imageIdx: number
  currency: "USD" | "KHR"
  inTelegram: boolean
  cart: Record<string, number>
  cartCount: number
  cartTotalMinor: number
  cartSubtotalMinor?: number
  onClose: () => void
  onCheckout: () => void
  onViewCart?: () => void
  onSelectVariant: (variantId: string) => void
  onSelectImage: (idx: number) => void
  onUpdateCart: (variantId: string, delta: number, maxQty: number) => void
  itemNote?: string
  onItemNoteChange?: (variantId: string, note: string) => void
}

export function ProductDetailModal({
  product,
  variantId,
  imageIdx,
  currency,
  inTelegram,
  cart,
  cartCount,
  cartTotalMinor,
  cartSubtotalMinor,
  onClose,
  onCheckout,
  onViewCart,
  onSelectVariant,
  onSelectImage,
  onUpdateCart,
  itemNote = "",
  onItemNoteChange,
}: ProductDetailModalProps) {
  useTelegramBackButton(Boolean(product), onClose, inTelegram)

  const activeVariant =
    product?.variants.find((variant) => variant.id === variantId) ??
    product?.variants[0] ??
    null

  const [retained, setRetained] = React.useState<{
    product: ProductRecord
    variant: ProductRecord["variants"][number]
  } | null>(null)

  if (
    product &&
    activeVariant &&
    (retained?.product !== product || retained?.variant !== activeVariant)
  ) {
    setRetained({ product, variant: activeVariant })
  }

  const renderedProduct = product ?? retained?.product ?? null
  const renderedVariant = activeVariant ?? retained?.variant ?? null

  const detailQty = renderedVariant ? (cart[renderedVariant.id] ?? 0) : 0
  const detailOut = (renderedVariant?.availableQty ?? 0) <= 0

  const handleAddToCart = () => {
    if (!renderedVariant) return
    triggerHaptic("light")
    onUpdateCart(renderedVariant.id, 1, renderedVariant.availableQty)
  }

  const detailPhotos = renderedProduct
    ? [
        ...new Set(
          [renderedProduct.imageUrl, ...(renderedProduct.galleryUrls ?? [])]
            .map((url) => toSafeMediaUrl(url))
            .filter((url): url is string => Boolean(url))
        ),
      ]
    : []
  const safeImageIdx =
    detailPhotos.length > 0
      ? Math.max(0, Math.min(detailPhotos.length - 1, imageIdx))
      : 0

  const carouselRef = React.useRef<HTMLDivElement | null>(null)
  const safeImageIdxRef = React.useRef(safeImageIdx)
  React.useEffect(() => {
    safeImageIdxRef.current = safeImageIdx
  }, [safeImageIdx])

  const scrollCarouselTo = React.useCallback(
    (nextIdx: number) => {
      onSelectImage(nextIdx)
      const el = carouselRef.current
      if (!el || el.clientWidth <= 0) return
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      el.scrollTo({
        left: nextIdx * el.clientWidth,
        behavior: prefersReduced ? "auto" : "smooth",
      })
    },
    [onSelectImage]
  )

  const productId = product?.id
  React.useEffect(() => {
    const el = carouselRef.current
    if (!el || !productId) return
    if (el.clientWidth > 0) {
      el.scrollTo({
        left: safeImageIdxRef.current * el.clientWidth,
        behavior: "auto",
      })
    }
  }, [productId])

  const handleCarouselScroll = () => {
    const el = carouselRef.current
    if (!el || el.clientWidth <= 0 || detailPhotos.length <= 1) return
    const nextIdx = Math.max(
      0,
      Math.min(
        detailPhotos.length - 1,
        Math.round(el.scrollLeft / el.clientWidth)
      )
    )
    if (nextIdx !== safeImageIdxRef.current) {
      safeImageIdxRef.current = nextIdx
      triggerHaptic("selection")
      onSelectImage(nextIdx)
    }
  }

  const goToCart = () => {
    triggerHaptic("light")
    if (onViewCart) onViewCart()
    else onCheckout()
  }
  const viewCartLabel = `View cart (${cartCount}) · ${formatMoney(cartSubtotalMinor ?? cartTotalMinor, currency)}`

  return (
    <Drawer
      placement="bottom"
      isOpen={Boolean(product)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      overlayClassName="pb-[max(0.5rem,var(--tma-safe-bottom))]"
      className="mx-auto w-full max-w-lg"
    >
      {renderedProduct && renderedVariant ? (
        <>
          <DrawerHeader
            title={
              <span className={khmerLeading(renderedProduct.name)}>
                {renderedProduct.name}
              </span>
            }
            description={
              renderedProduct.nameKm &&
              renderedProduct.nameKm !== renderedProduct.name ? (
                <span lang="km" className="leading-relaxed">
                  {renderedProduct.nameKm}
                </span>
              ) : null
            }
            closeLabel="Close product details"
          />
          <DrawerBody className="flex flex-col gap-5">
            {detailPhotos.length > 0 ? (
              <div className="flex flex-col gap-2">
                <div
                  ref={carouselRef}
                  onScroll={handleCarouselScroll}
                  className="tma-rail snap-x snap-mandatory rounded-2xl bg-background-secondary-default"
                >
                  {detailPhotos.map((photoUrl, idx) => (
                    <div
                      key={`${photoUrl}-slide-${idx}`}
                      className="aspect-square w-full shrink-0 snap-start snap-always"
                    >
                      <LightboxImage
                        src={photoUrl}
                        alt={`${renderedProduct.name} ${idx + 1}`}
                        width={480}
                        height={480}
                        gallery={detailPhotos.map((url, galleryIdx) => ({
                          src: url,
                          alt: `${renderedProduct.name} ${galleryIdx + 1}`,
                        }))}
                        initialIndex={idx}
                        buttonClassName="size-full"
                        className="size-full object-cover"
                      />
                    </div>
                  ))}
                </div>
                {detailPhotos.length > 1 ? (
                  <div className="tma-rail gap-2 p-0.5">
                    {detailPhotos.map((url, idx) => (
                      <button
                        key={`${url}-thumb-${idx}`}
                        type="button"
                        onClick={() => {
                          triggerHaptic("selection")
                          scrollCarouselTo(idx)
                        }}
                        aria-label={`View photo ${idx + 1} of ${detailPhotos.length}`}
                        aria-pressed={idx === safeImageIdx}
                        className={cx(
                          "ease size-12 shrink-0 cursor-pointer overflow-hidden rounded-lg transition-opacity duration-150 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                          idx === safeImageIdx
                            ? "ring-2 ring-accent-500"
                            : "opacity-70"
                        )}
                      >
                        <NextImage
                          src={url}
                          alt=""
                          width={48}
                          height={48}
                          unoptimized
                          className="size-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="text-title-2-semibold text-text-primary tabular-nums">
                    {formatMoney(renderedVariant.priceMinor, currency)}
                  </span>
                  <span
                    className={cx(
                      "text-body-regular text-text-secondary",
                      khmerLeading(renderedVariant.title)
                    )}
                  >
                    {renderedVariant.title}
                  </span>
                </p>
                <Chip
                  variant="caption"
                  color={detailOut ? "rose" : "soft"}
                  className="tabular-nums"
                >
                  {detailOut
                    ? "Sold out"
                    : `${renderedVariant.availableQty} available`}
                </Chip>
              </div>
              {renderedProduct.description ? (
                <p className="max-w-prose text-body-regular leading-relaxed whitespace-pre-line text-text-secondary">
                  {renderedProduct.description}
                </p>
              ) : null}
            </div>

            {renderedProduct.variants.length > 1 ? (
              <ShopSection title="Options">
                <ShopChoiceList
                  label="Options"
                  value={renderedVariant.id}
                  onChange={onSelectVariant}
                  choices={renderedProduct.variants.map((variant) => {
                    const inCart = cart[variant.id] ?? 0
                    return {
                      id: variant.id,
                      title: variant.title,
                      hint: `${formatMoney(variant.priceMinor, currency)} · ${
                        variant.availableQty > 0
                          ? `${variant.availableQty} available`
                          : "Sold out"
                      }`,
                      after:
                        inCart > 0 ? (
                          <Chip variant="caption" color="soft">
                            {inCart} in cart
                          </Chip>
                        ) : null,
                    }
                  })}
                />
              </ShopSection>
            ) : null}

            {onItemNoteChange ? (
              <Input
                label="Special request"
                hint="Optional"
                placeholder="e.g. No onions, less ice, gift wrap"
                maxLength={240}
                value={itemNote}
                onChange={(next) => onItemNoteChange(renderedVariant.id, next)}
              />
            ) : null}
          </DrawerBody>

          <DrawerFooter className="flex-row items-center">
            {!detailOut && detailQty === 0 ? (
              <Button
                leadingIcon={RiAddLine}
                className="h-11 flex-1 tabular-nums transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:opacity-0"
                onClick={handleAddToCart}
              >
                {`Add to cart · ${formatMoney(renderedVariant.priceMinor, currency)}`}
              </Button>
            ) : (
              <div className="flex w-full items-center gap-2 transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:opacity-0">
                {!detailOut ? (
                  <QuantityStepper
                    name={renderedProduct.name}
                    size="medium"
                    qty={detailQty}
                    max={renderedVariant.availableQty}
                    onStep={(delta) =>
                      onUpdateCart(
                        renderedVariant.id,
                        delta,
                        renderedVariant.availableQty
                      )
                    }
                    className="h-11 px-0.5"
                  />
                ) : null}
                {cartCount > 0 ? (
                  <Button
                    className="h-11 min-w-0 flex-1 tabular-nums"
                    onClick={goToCart}
                  >
                    {viewCartLabel}
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    className="h-11 flex-1"
                    onClick={onClose}
                  >
                    Close
                  </Button>
                )}
              </div>
            )}
          </DrawerFooter>
        </>
      ) : null}
    </Drawer>
  )
}
