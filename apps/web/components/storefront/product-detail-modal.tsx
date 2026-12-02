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
  Modal,
  Section,
  Text,
  Title,
} from "@telegram-apps/telegram-ui"
import { CheckIcon, MinusIcon, PlusIcon, XIcon } from "lucide-react"

import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  triggerHaptic,
  useTelegramBackButton,
} from "@/components/storefront/telegram-webapp"
import type { ProductRecord } from "@/lib/api/schemas"
import { formatMoney } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import type { TelegramPlatform } from "@/lib/storefront-helpers"
import { cn } from "@/lib/utils"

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
  onClose: () => void
  onCheckout: () => void
  onSelectVariant: (variantId: string) => void
  onSelectImage: (idx: number) => void
  onUpdateCart: (variantId: string, delta: number, maxQty: number) => void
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
  onClose,
  onCheckout,
  onSelectVariant,
  onSelectImage,
  onUpdateCart,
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
  const activePhoto = detailPhotos[safeImageIdx] ?? null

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
                <XIcon aria-hidden="true" className="size-5" />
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
          <div className="flex flex-col gap-4 px-4 pb-5 pt-2">
            {activePhoto ? (
              <div className="flex flex-col items-center gap-2.5">
                <div className="aspect-square w-full overflow-hidden rounded-xl border border-border-gray bg-bg-tertiary">
                  <LightboxImage
                    src={activePhoto}
                    alt={renderedProduct.name}
                    width={480}
                    height={480}
                    gallery={detailPhotos.map((url, idx) => ({
                      src: url,
                      alt: `${renderedProduct.name} ${idx + 1}`,
                    }))}
                    initialIndex={safeImageIdx}
                    overDrawer
                    buttonClassName="size-full"
                    className="size-full object-cover"
                  />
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
                            onSelectImage(idx)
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
                            onSelectImage(idx)
                          }}
                          aria-label={`Select photo ${idx + 1}`}
                          className={cn(
                            "size-12 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset transition-none",
                            idx === safeImageIdx
                              ? "ring-2 ring-blue-base"
                              : "ring-border opacity-75 hover:opacity-100"
                          )}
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
                <Text className="leading-relaxed text-text-secondary">
                  {renderedProduct.nameKm}
                </Text>
              ) : null}

              <div className="flex items-baseline justify-between gap-3 pt-1">
                <Title
                  level="2"
                  weight="2"
                  Component="span"
                  className="tabular-nums"
                >
                  {formatMoney(renderedVariant.priceMinor, currency)}
                </Title>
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

            {renderedProduct.description ? (
              <Caption
                level="1"
                className="max-w-prose whitespace-pre-line leading-relaxed text-text-secondary"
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
                              <CheckIcon aria-hidden="true" className="size-4" />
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
                    onCheckout()
                  }}
                >
                  Checkout · {formatMoney(cartTotalMinor, currency)}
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
                before={<PlusIcon aria-hidden="true" className="size-4" />}
                className="tabular-nums"
                onClick={() => {
                  triggerHaptic("light")
                  onUpdateCart(
                    renderedVariant.id,
                    1,
                    renderedVariant.availableQty
                  )
                }}
              >
                Add to cart ·{" "}
                {formatMoney(renderedVariant.priceMinor, currency)}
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
                    <MinusIcon aria-hidden="true" className="size-4" />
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
                    <PlusIcon aria-hidden="true" className="size-4" />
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
                    onCheckout()
                  }}
                >
                  Checkout · {formatMoney(cartTotalMinor, currency)}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
