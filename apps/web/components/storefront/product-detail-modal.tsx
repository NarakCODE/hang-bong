"use client"

import Image from "next/image"
import {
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
  onClose: () => void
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
  onClose,
  onSelectVariant,
  onSelectImage,
  onUpdateCart,
}: ProductDetailModalProps) {
  useTelegramBackButton(Boolean(product), onClose, inTelegram)

  const activeVariant =
    product?.variants.find((variant) => variant.id === variantId) ??
    product?.variants[0] ??
    null
  const detailQty = activeVariant ? (cart[activeVariant.id] ?? 0) : 0
  const detailOut = (activeVariant?.availableQty ?? 0) <= 0

  const detailPhotos = product
    ? [
        ...new Set(
          [product.imageUrl, ...(product.galleryUrls ?? [])]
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
          {product?.name}
        </Modal.Header>
      }
    >
      {product && activeVariant ? (
        <div className="mx-auto flex w-full max-w-lg flex-col">
          <div className="flex flex-col gap-4 px-4 pb-5 pt-2">
            {activePhoto ? (
              <div className="flex flex-col items-center gap-2.5">
                <div className="hangbong-tma-media-frame aspect-square w-full overflow-hidden rounded-xl">
                  <LightboxImage
                    src={activePhoto}
                    alt={product.name}
                    width={480}
                    height={480}
                    gallery={detailPhotos.map((url, idx) => ({
                      src: url,
                      alt: `${product.name} ${idx + 1}`,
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
                          <Image
                            src={url}
                            alt={`${product.name} ${idx + 1}`}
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
                  {product.name}
                </Title>
              ) : null}
              {product.nameKm && product.nameKm !== product.name ? (
                <Text className="hangbong-tma-hint leading-relaxed">
                  {product.nameKm}
                </Text>
              ) : null}

              <div className="flex items-baseline justify-between gap-3 pt-1">
                <Title
                  level="2"
                  weight="2"
                  Component="span"
                  className="tabular-nums"
                >
                  {formatMoney(activeVariant.priceMinor, currency)}
                </Title>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-0.5 text-body-mini-medium tabular-nums",
                    detailOut
                      ? "bg-red-muted-fill text-red-emphasis"
                      : "bg-green-muted-fill text-green-emphasis"
                  )}
                >
                  {detailOut
                    ? "Sold out"
                    : `${activeVariant.availableQty} available`}
                </span>
              </div>
            </div>

            {product.description ? (
              <Caption
                level="1"
                className="hangbong-tma-hint max-w-prose whitespace-pre-line leading-relaxed"
              >
                {product.description}
              </Caption>
            ) : null}

            {product.variants.length > 1 ? (
              <Section header="Options">
                {product.variants.map((variant) => {
                  const selected = variant.id === activeVariant.id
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
                        selected ? (
                          <CheckIcon
                            aria-hidden="true"
                            className="size-4 hangbong-tma-accent-text"
                          />
                        ) : undefined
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
              <Button
                type="button"
                mode="gray"
                size="l"
                stretched
                onClick={onClose}
              >
                Close
              </Button>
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
                  onUpdateCart(activeVariant.id, 1, activeVariant.availableQty)
                }}
              >
                Add to cart · {formatMoney(activeVariant.priceMinor, currency)}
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
                        activeVariant.id,
                        -1,
                        activeVariant.availableQty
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
                    disabled={detailQty >= activeVariant.availableQty}
                    aria-label="Increase quantity"
                    onClick={() => {
                      triggerHaptic("light")
                      onUpdateCart(
                        activeVariant.id,
                        1,
                        activeVariant.availableQty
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
                  onClick={onClose}
                >
                  Done ·{" "}
                  {formatMoney(activeVariant.priceMinor * detailQty, currency)}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
