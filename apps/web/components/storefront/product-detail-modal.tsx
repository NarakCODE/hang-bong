"use client"

import * as React from "react"
import NextImage from "next/image"
import {
  Badge,
  Button,
  Caption,
  Cell,
  CompactPagination,
  IconButton,
  Input,
  Modal,
  Section,
  Text,
  Title,
} from "@telegram-apps/telegram-ui"
import { Icon24Close } from "@telegram-apps/telegram-ui/dist/icons/24/close"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  triggerHaptic,
  useTelegramBackButton,
} from "@/components/storefront/telegram-webapp"
import type { ProductRecord } from "@/lib/api/schemas"
import { formatMoney } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import type { TelegramPlatform } from "@/lib/storefront-helpers"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, MinusSignIcon, Add01Icon } from "@hugeicons/core-free-icons";

interface ProductDetailModalProps {
  product: ProductRecord | null
  variantId: string | null
  imageIdx: number
  currency: "USD" | "KHR"
  platform: TelegramPlatform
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
  platform,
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

  const scrollCarouselTo = React.useCallback((nextIdx: number) => {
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
  }, [onSelectImage])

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

  return (
    <Modal
      open={Boolean(product)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      header={
        <Modal.Header
          after={
            <Modal.Close>
              <IconButton
                type="button"
                mode="plain"
                size="s"
                aria-label="Close product details"
              >
                <Icon24Close />
              </IconButton>
            </Modal.Close>
          }
        >
          {renderedProduct?.name}
        </Modal.Header>
      }
    >
      {renderedProduct && renderedVariant ? (
        <div className="mx-auto flex w-full max-w-lg flex-col">
          <div className="hangbong-tma-sheet-scroll flex flex-col gap-4 px-4 pb-8 pt-2">
            {detailPhotos.length > 0 ? (
              <div className="flex flex-col items-center gap-2.5">
                <div
                  ref={carouselRef}
                  onScroll={handleCarouselScroll}
                  className="hangbong-tma-carousel hangbong-tma-scroll-rail hangbong-tma-hero aspect-square w-full"
                >
                  {detailPhotos.map((photoUrl, idx) => (
                    <div
                      key={`${photoUrl}-slide-${idx}`}
                      className="aspect-square w-full shrink-0"
                    >
                      <LightboxImage
                        src={photoUrl}
                        alt={`${renderedProduct.name} ${idx + 1}`}
                        width={480}
                        height={480}
                        gallery={detailPhotos.map((url, gIdx) => ({
                          src: url,
                          alt: `${renderedProduct.name} ${gIdx + 1}`,
                        }))}
                        initialIndex={idx}
                        overDrawer
                        buttonClassName="size-full"
                        className="size-full object-cover"
                      />
                    </div>
                  ))}
                </div>
                {detailPhotos.length > 1 ? (
                  <>
                    <CompactPagination mode="default">
                      {detailPhotos.map((url, idx) => (
                        <CompactPagination.Item
                          key={`${url}-dot-${idx}`}
                          selected={idx === safeImageIdx}
                          aria-label={`View image ${idx + 1}`}
                          onClick={() => {
                            triggerHaptic("selection")
                            scrollCarouselTo(idx)
                          }}
                        >
                          {`Image ${idx + 1}`}
                        </CompactPagination.Item>
                      ))}
                    </CompactPagination>
                    <div className="hangbong-tma-scroll-rail flex w-full gap-2 overflow-x-auto pb-0.5">
                      {detailPhotos.map((url, idx) => (
                        <button
                          key={`${url}-thumb-${idx}`}
                          type="button"
                          onClick={() => {
                            triggerHaptic("selection")
                            scrollCarouselTo(idx)
                          }}
                          aria-label={`Select photo ${idx + 1}`}
                          data-selected={idx === safeImageIdx ? "true" : "false"}
                          className="hangbong-tma-thumb hangbong-tma-pressable size-12 shrink-0 cursor-pointer"
                        >
                          <NextImage
                            src={url}
                            alt={`${renderedProduct.name} ${idx + 1}`}
                            width={48}
                            height={48}
                            unoptimized
                            className="size-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-col gap-1.5">
              {platform !== "ios" ? (
                <Title level="3" weight="2" Component="h2">
                  {renderedProduct.name}
                </Title>
              ) : null}
              {renderedProduct.nameKm &&
              renderedProduct.nameKm !== renderedProduct.name ? (
                <Caption level="1" lang="km" className="leading-relaxed">
                  {renderedProduct.nameKm}
                </Caption>
              ) : null}

              <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
                <div className="flex flex-col gap-0.5">
                  <Title
                    level="2"
                    weight="2"
                    Component="span"
                    className="tabular-nums"
                  >
                    {formatMoney(renderedVariant.priceMinor, currency)}
                  </Title>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    type="number"
                    mode={detailOut ? "critical" : "secondary"}
                    className="m-0 shrink-0 tabular-nums"
                  >
                    {detailOut
                      ? "Sold out"
                      : `${renderedVariant.availableQty} available`}
                  </Badge>
                </div>
              </div>
            </div>

            {renderedProduct.description ? (
              <Caption
                level="1"
                className="max-w-prose whitespace-pre-line leading-relaxed"
              >
                {renderedProduct.description}
              </Caption>
            ) : null}

            {renderedProduct.variants.length > 0 ? (
              <Section
                header={
                  renderedProduct.variants.length > 1 ? "Variants" : "Variant"
                }
              >
                {renderedProduct.variants.map((variant) => {
                  const selected = variant.id === renderedVariant.id
                  const variantQty = cart[variant.id] ?? 0
                  const variantStock =
                    variant.availableQty > 0
                      ? `${formatMoney(variant.priceMinor, currency)} · ${variant.availableQty} available`
                      : `${formatMoney(variant.priceMinor, currency)} · Sold out`
                  return (
                    <Cell
                      key={variant.id}
                      Component="button"
                      type="button"
                      onClick={() => {
                        triggerHaptic("selection")
                        onSelectVariant(variant.id)
                      }}
                      subtitle={variantStock}
                      after={
                        <div className="flex min-w-14 items-center justify-end gap-2">
                          {variantQty > 0 ? (
                            <Badge
                              type="number"
                              mode="primary"
                              className="m-0 min-w-6 justify-center tabular-nums"
                            >
                              {variantQty}
                            </Badge>
                          ) : null}
                          <span className="flex size-4 shrink-0 items-center justify-center">
                            {selected ? (
                              <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
                            ) : null}
                          </span>
                        </div>
                      }
                      className="w-full text-left"
                    >
                      {variant.title}
                    </Cell>
                  )
                })}
              </Section>
            ) : null}

            {onItemNoteChange ? (
              <Section header="Special request (optional)">
                <Input
                  placeholder="e.g. No onions, less ice, gift wrap"
                  maxLength={240}
                  value={itemNote}
                  onChange={(event) =>
                    onItemNoteChange(renderedVariant.id, event.target.value)
                  }
                />
              </Section>
            ) : null}
          </div>

          <div className="hangbong-tma-modal-footer sticky bottom-0 flex items-center gap-3 px-4 pt-3">
            {detailOut ? (
              cartCount > 0 ? (
                <Button
                  type="button"
                  mode="filled"
                  size="l"
                  stretched
                  className="tabular-nums"
                  onClick={() => {
                    triggerHaptic("light")
                    if (onViewCart) {
                      onViewCart()
                    } else {
                      onCheckout()
                    }
                  }}
                >
                  View cart ({cartCount}) ·{" "}
                  {formatMoney(cartSubtotalMinor ?? cartTotalMinor, currency)}
                </Button>
              ) : (
                <Button
                  type="button"
                  mode="gray"
                  size="l"
                  stretched
                  onClick={onClose}
                >
                  Close
                </Button>
              )
            ) : detailQty === 0 ? (
              <Button
                type="button"
                mode="filled"
                size="l"
                stretched
                before={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-4" />}
                className="tabular-nums"
                onClick={handleAddToCart}
              >
                Add to cart · {formatMoney(renderedVariant.priceMinor, currency)}
              </Button>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <IconButton
                    type="button"
                    mode="gray"
                    size="m"
                    aria-label="Decrease quantity"
                    onClick={() => {
                      triggerHaptic("light")
                      onUpdateCart(
                        renderedVariant.id,
                        -1,
                        renderedVariant.availableQty
                      )
                    }}
                  >
                    <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden="true" className="size-4" />
                  </IconButton>
                  <Text weight="2" className="min-w-6 text-center tabular-nums">
                    {detailQty}
                  </Text>
                  <IconButton
                    type="button"
                    mode="bezeled"
                    size="m"
                    disabled={detailQty >= renderedVariant.availableQty}
                    aria-label="Increase quantity"
                    onClick={() => {
                      triggerHaptic("light")
                      onUpdateCart(
                        renderedVariant.id,
                        1,
                        renderedVariant.availableQty
                      )
                    }}
                  >
                    <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
                  </IconButton>
                </div>
                <Button
                  type="button"
                  mode="filled"
                  size="l"
                  stretched
                  className="tabular-nums"
                  onClick={() => {
                    triggerHaptic("light")
                    if (onViewCart) {
                      onViewCart()
                    } else {
                      onCheckout()
                    }
                  }}
                >
                  View cart ({cartCount}) ·{" "}
                  {formatMoney(cartSubtotalMinor ?? cartTotalMinor, currency)}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
