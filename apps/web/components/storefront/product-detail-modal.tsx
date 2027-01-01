"use client"

import * as React from "react"
import NextImage from "next/image"
import {
  RiAddLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiImageLine,
} from "@remixicon/react"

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
  const thumbRefs = React.useRef<Array<HTMLButtonElement | null>>([])
  const safeImageIdxRef = React.useRef(safeImageIdx)
  const programmaticTargetRef = React.useRef<number | null>(null)
  const settleTimerRef = React.useRef<number | null>(null)
  const [failedThumbs, setFailedThumbs] = React.useState<
    Partial<Record<string, boolean>>
  >({})

  React.useEffect(() => {
    safeImageIdxRef.current = safeImageIdx
  }, [safeImageIdx])

  const clearProgrammaticTarget = React.useCallback(() => {
    programmaticTargetRef.current = null
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current)
      settleTimerRef.current = null
    }
  }, [])

  React.useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current)
      }
    }
  }, [])

  const scrollCarouselTo = React.useCallback(
    (nextIdx: number, options?: { instant?: boolean }) => {
      const maxIdx = Math.max(0, detailPhotos.length - 1)
      const target = Math.max(0, Math.min(maxIdx, nextIdx))
      safeImageIdxRef.current = target
      onSelectImage(target)

      const el = carouselRef.current
      if (!el || el.clientWidth <= 0) return

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      const shouldInstant = Boolean(options?.instant || prefersReduced)
      const isRtl =
        typeof window !== "undefined" &&
        window.getComputedStyle(el).direction === "rtl"
      const left = (isRtl ? -target : target) * el.clientWidth

      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current)
        settleTimerRef.current = null
      }
      // Suppress intermediate onScroll updates/haptics during programmatic smooth scroll.
      programmaticTargetRef.current = target
      el.scrollTo({
        left,
        behavior: shouldInstant ? "auto" : "smooth",
      })

      settleTimerRef.current = window.setTimeout(
        () => {
          programmaticTargetRef.current = null
          settleTimerRef.current = null
        },
        shouldInstant ? 50 : 450
      )
    },
    [detailPhotos.length, onSelectImage]
  )

  const productId = product?.id
  const photoCount = detailPhotos.length
  React.useEffect(() => {
    if (!productId) {
      clearProgrammaticTarget()
      return
    }
    // Drawer mounts asynchronously in a portal; wait one frame so clientWidth is measured.
    const rafId = window.requestAnimationFrame(() => {
      const el = carouselRef.current
      if (!el || el.clientWidth <= 0) return
      const isRtl = window.getComputedStyle(el).direction === "rtl"
      const target = Math.max(
        0,
        Math.min(Math.max(0, photoCount - 1), safeImageIdxRef.current)
      )
      clearProgrammaticTarget()
      el.scrollTo({
        left: (isRtl ? -target : target) * el.clientWidth,
        behavior: "auto",
      })
    })
    return () => window.cancelAnimationFrame(rafId)
  }, [productId, photoCount, clearProgrammaticTarget])

  React.useEffect(() => {
    const el = carouselRef.current
    if (!el || !productId || photoCount <= 1) return
    const handleScrollEnd = () => {
      if (programmaticTargetRef.current !== null) {
        clearProgrammaticTarget()
      }
    }
    el.addEventListener("scrollend", handleScrollEnd)
    return () => el.removeEventListener("scrollend", handleScrollEnd)
  }, [productId, photoCount, clearProgrammaticTarget])

  React.useEffect(() => {
    if (!productId || photoCount <= 1) return
    const thumb = thumbRefs.current[safeImageIdx]
    if (!thumb) return
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    thumb.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: prefersReduced ? "auto" : "smooth",
    })
  }, [productId, photoCount, safeImageIdx])

  const handleCarouselScroll = () => {
    const el = carouselRef.current
    if (!product || !el || el.clientWidth <= 0 || detailPhotos.length <= 1) {
      return
    }
    if (programmaticTargetRef.current !== null) return
    const nextIdx = Math.max(
      0,
      Math.min(
        detailPhotos.length - 1,
        Math.round(Math.abs(el.scrollLeft) / el.clientWidth)
      )
    )
    if (nextIdx !== safeImageIdxRef.current) {
      safeImageIdxRef.current = nextIdx
      triggerHaptic("selection")
      onSelectImage(nextIdx)
    }
  }

  const handleCarouselKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>
  ) => {
    if (detailPhotos.length <= 1) return
    const isRtl =
      carouselRef.current !== null &&
      window.getComputedStyle(carouselRef.current).direction === "rtl"
    if (event.key === "ArrowRight") {
      event.preventDefault()
      scrollCarouselTo(safeImageIdx + (isRtl ? -1 : 1), { instant: true })
    } else if (event.key === "ArrowLeft") {
      event.preventDefault()
      scrollCarouselTo(safeImageIdx + (isRtl ? 1 : -1), { instant: true })
    } else if (event.key === "Home") {
      event.preventDefault()
      scrollCarouselTo(0, { instant: true })
    } else if (event.key === "End") {
      event.preventDefault()
      scrollCarouselTo(detailPhotos.length - 1, { instant: true })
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
              <div className="flex shrink-0 flex-col gap-2">
                <div
                  role="region"
                  aria-roledescription="carousel"
                  aria-label={`${renderedProduct.name} photos`}
                  tabIndex={detailPhotos.length > 1 ? 0 : undefined}
                  onKeyDown={handleCarouselKeyDown}
                  className="group/carousel relative shrink-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                >
                  <div
                    ref={carouselRef}
                    onScroll={handleCarouselScroll}
                    onPointerDown={clearProgrammaticTarget}
                    onTouchStart={clearProgrammaticTarget}
                    onWheel={clearProgrammaticTarget}
                    className="tma-rail snap-x snap-mandatory overflow-y-hidden rounded-2xl bg-background-secondary-default"
                  >
                    {detailPhotos.map((photoUrl, idx) => (
                      <div
                        key={`${photoUrl}-slide-${idx}`}
                        role="group"
                        aria-roledescription="slide"
                        aria-label={`${idx + 1} of ${detailPhotos.length}`}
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
                    <>
                      <button
                        type="button"
                        aria-label="Previous photo"
                        disabled={safeImageIdx <= 0}
                        tabIndex={safeImageIdx <= 0 ? -1 : 0}
                        onClick={() => {
                          triggerHaptic("selection")
                          scrollCarouselTo(safeImageIdx - 1)
                        }}
                        className={cx(
                          "absolute start-2 top-1/2 z-10 hidden size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border-button-default/70 bg-background-full/90 text-text-primary shadow-xs backdrop-blur-sm transition-[opacity,transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-border-focus-ring active:scale-[0.95] motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-full",
                          safeImageIdx <= 0
                            ? "pointer-events-none opacity-0"
                            : "[@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/carousel:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within/carousel:opacity-100"
                        )}
                      >
                        <RiArrowLeftSLine
                          aria-hidden="true"
                          className="size-4.5 rtl:rotate-180"
                        />
                      </button>

                      <button
                        type="button"
                        aria-label="Next photo"
                        disabled={safeImageIdx >= detailPhotos.length - 1}
                        tabIndex={
                          safeImageIdx >= detailPhotos.length - 1 ? -1 : 0
                        }
                        onClick={() => {
                          triggerHaptic("selection")
                          scrollCarouselTo(safeImageIdx + 1)
                        }}
                        className={cx(
                          "absolute end-2 top-1/2 z-10 hidden size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border-button-default/70 bg-background-full/90 text-text-primary shadow-xs backdrop-blur-sm transition-[opacity,transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-border-focus-ring active:scale-[0.95] motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-full",
                          safeImageIdx >= detailPhotos.length - 1
                            ? "pointer-events-none opacity-0"
                            : "[@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/carousel:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within/carousel:opacity-100"
                        )}
                      >
                        <RiArrowRightSLine
                          aria-hidden="true"
                          className="size-4.5 rtl:rotate-180"
                        />
                      </button>

                      <span
                        aria-live="polite"
                        className="pointer-events-none absolute end-2.5 bottom-2.5 z-10 rounded-full bg-background-full/90 px-2.5 py-0.5 text-caption-1-medium text-text-primary tabular-nums ring-1 ring-border-button-default/60 backdrop-blur-sm"
                      >
                        {`${safeImageIdx + 1} / ${detailPhotos.length}`}
                      </span>
                    </>
                  ) : null}
                </div>

                {detailPhotos.length > 1 ? (
                  <div className="tma-rail gap-2 p-0.5">
                    {detailPhotos.map((url, idx) => {
                      const isActive = idx === safeImageIdx
                      const thumbFailed = Boolean(failedThumbs[url])
                      return (
                        <button
                          key={`${url}-thumb-${idx}`}
                          ref={(node) => {
                            thumbRefs.current[idx] = node
                          }}
                          type="button"
                          onClick={() => {
                            triggerHaptic("selection")
                            scrollCarouselTo(idx)
                          }}
                          aria-label={`View photo ${idx + 1} of ${detailPhotos.length}`}
                          aria-pressed={isActive}
                          className={cx(
                            "flex size-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg bg-background-secondary-default transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring active:scale-[0.95] motion-reduce:transition-none",
                            isActive
                              ? "opacity-100 ring-2 ring-accent-500"
                              : "opacity-65 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-100"
                          )}
                        >
                          {thumbFailed ? (
                            <RiImageLine
                              aria-hidden="true"
                              className="size-4 text-foreground-icon-tertiary"
                            />
                          ) : (
                            <NextImage
                              src={url}
                              alt=""
                              width={48}
                              height={48}
                              unoptimized
                              draggable={false}
                              referrerPolicy={
                                /^https:\/\//i.test(url)
                                  ? "no-referrer"
                                  : undefined
                              }
                              onError={() =>
                                setFailedThumbs((prev) =>
                                  prev[url] ? prev : { ...prev, [url]: true }
                                )
                              }
                              className="size-full object-cover"
                            />
                          )}
                        </button>
                      )
                    })}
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
