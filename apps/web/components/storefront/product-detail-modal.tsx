"use client"

import * as React from "react"
import NextImage from "next/image"
import {
  Badge,
  Banner,
  Button,
  Caption,
  Cell,
  Checkbox,
  CompactPagination,
  IconButton,
  Modal,
  Radio,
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
import {
  resolveTieredUnitPrice,
  type ModifierGroup,
  type PriceTier,
  type ProductCatalogExtras,
} from "@/lib/static-mvp-helpers"
import type { TelegramPlatform } from "@/lib/storefront-helpers"
import { HugeiconsIcon } from "@hugeicons/react";
import { Notification03Icon, Tick02Icon, Clock01Icon, MinusSignIcon, Add01Icon } from "@hugeicons/core-free-icons";

export interface VariantModifierSelection {
  optionIdsByGroup: Record<string, string[]>
  deltaMinor: number
  summary: string
}

function buildDefaultPriceTiers(basePriceMinor: number): PriceTier[] {
  if (basePriceMinor < 50) return []
  const tier3 = Math.max(1, Math.round(basePriceMinor * 0.95))
  const tier5 = Math.max(1, Math.round(basePriceMinor * 0.9))
  const tier10 = Math.max(1, Math.round(basePriceMinor * 0.85))
  return [
    { id: "tier-3", minQty: 3, unitPriceMinor: tier3 },
    { id: "tier-5", minQty: 5, unitPriceMinor: tier5 },
    { id: "tier-10", minQty: 10, unitPriceMinor: tier10 },
  ]
}

export function resolveProductPreviewExtras(
  product: ProductRecord,
  _currency: "USD" | "KHR",
  override?: ProductCatalogExtras | null
): ProductCatalogExtras {
  const combinedText = `${product.name} ${product.description}`
  const textSignalsPreorder =
    /pre-?order|made to order|custom|fresh roast|batch|limited/i.test(
      combinedText
    )

  const isPreorder = override ? override.isPreorder : textSignalsPreorder

  const preorderEta =
    override?.preorderEta?.trim() || "Ships in 3–5 business days"

  const priceTiersByVariantId: Record<string, PriceTier[]> = {}
  for (const variant of product.variants) {
    const customTiers = override?.priceTiersByVariantId?.[variant.id]
    priceTiersByVariantId[variant.id] =
      customTiers && customTiers.length > 0
        ? customTiers
        : buildDefaultPriceTiers(variant.priceMinor)
  }

  const modifierGroups =
    override && override.modifierGroups.length > 0 ? override.modifierGroups : []

  return {
    productId: product.id,
    isPreorder,
    preorderEta,
    publishAt: override?.publishAt ?? null,
    modifierGroups,
    costByVariantId: override?.costByVariantId ?? {},
    priceTiersByVariantId,
  }
}

function buildDefaultOptionMap(
  groups: readonly ModifierGroup[]
): Record<string, string[]> {
  const map: Record<string, string[]> = {}
  for (const group of groups) {
    const activeOptions = group.options.filter((opt) => opt.active)
    if (group.required && activeOptions.length > 0) {
      map[group.id] = [activeOptions[0]!.id]
    } else {
      map[group.id] = []
    }
  }
  return map
}

function computeModifierSelection(
  groups: readonly ModifierGroup[],
  optionIdsByGroup: Record<string, string[]>
): VariantModifierSelection {
  let deltaMinor = 0
  const labels: string[] = []
  for (const group of groups) {
    const chosenIds = new Set(optionIdsByGroup[group.id] ?? [])
    for (const opt of group.options) {
      if (!opt.active || !chosenIds.has(opt.id)) continue
      deltaMinor += Math.max(0, opt.priceDeltaMinor)
      if (opt.priceDeltaMinor > 0 || !group.required) {
        labels.push(opt.name)
      }
    }
  }
  return {
    optionIdsByGroup,
    deltaMinor,
    summary: labels.join(", "),
  }
}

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
  productExtras?: ProductCatalogExtras | null
  modifierSelectionByVariant?: Record<string, VariantModifierSelection>
  onModifierSelectionChange?: (
    variantId: string,
    selection: VariantModifierSelection
  ) => void
  backInStockAlerts?: Record<string, boolean>
  onToggleBackInStockAlert?: (
    variantId: string,
    productName: string,
    variantTitle: string
  ) => void
  onClose: () => void
  onCheckout: () => void
  onViewCart?: () => void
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
  cartSubtotalMinor,
  productExtras,
  modifierSelectionByVariant,
  onModifierSelectionChange,
  backInStockAlerts,
  onToggleBackInStockAlert,
  onClose,
  onCheckout,
  onViewCart,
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

  const [localModifierMaps, setLocalModifierMaps] = React.useState<
    Record<string, Record<string, string[]>>
  >({})
  const [localAlerts, setLocalAlerts] = React.useState<Record<string, boolean>>(
    {}
  )

  if (
    product &&
    activeVariant &&
    (retained?.product !== product || retained?.variant !== activeVariant)
  ) {
    setRetained({ product, variant: activeVariant })
  }

  const renderedProduct = product ?? retained?.product ?? null
  const renderedVariant = activeVariant ?? retained?.variant ?? null

  const extras = React.useMemo(
    () =>
      renderedProduct
        ? resolveProductPreviewExtras(renderedProduct, currency, productExtras)
        : null,
    [currency, productExtras, renderedProduct]
  )

  const detailQty = renderedVariant ? (cart[renderedVariant.id] ?? 0) : 0
  const detailOut = (renderedVariant?.availableQty ?? 0) <= 0

  const variantTiers = React.useMemo(
    () =>
      renderedVariant && extras
        ? (extras.priceTiersByVariantId[renderedVariant.id] ?? [])
        : [],
    [extras, renderedVariant]
  )

  const effectiveQtyForTier = detailQty > 0 ? detailQty : 1
  const tierInfo = renderedVariant
    ? resolveTieredUnitPrice(
        renderedVariant.priceMinor,
        effectiveQtyForTier,
        variantTiers
      )
    : { unitPriceMinor: 0, appliedTierMinQty: null }

  const activeOptionMap = React.useMemo(() => {
    if (!renderedVariant || !extras) return {}
    const controlled =
      modifierSelectionByVariant?.[renderedVariant.id]?.optionIdsByGroup
    if (controlled) return controlled
    return (
      localModifierMaps[renderedVariant.id] ??
      buildDefaultOptionMap(extras.modifierGroups)
    )
  }, [extras, localModifierMaps, modifierSelectionByVariant, renderedVariant])

  const modifierSelection = React.useMemo(
    () =>
      extras
        ? computeModifierSelection(extras.modifierGroups, activeOptionMap)
        : { optionIdsByGroup: {}, deltaMinor: 0, summary: "" },
    [activeOptionMap, extras]
  )

  const effectiveUnitPriceMinor =
    tierInfo.unitPriceMinor + modifierSelection.deltaMinor

  const isAlertEnabled = renderedVariant
    ? Boolean(
        backInStockAlerts
          ? backInStockAlerts[renderedVariant.id]
          : localAlerts[renderedVariant.id]
      )
    : false

  const nextTier = React.useMemo(() => {
    if (variantTiers.length === 0) return null
    const sorted = [...variantTiers].sort((a, b) => a.minQty - b.minQty)
    return sorted.find((tier) => tier.minQty > detailQty) ?? null
  }, [detailQty, variantTiers])

  const handleToggleModifierOption = (
    group: ModifierGroup,
    optionId: string
  ) => {
    if (!renderedVariant || !extras) return
    const current = activeOptionMap[group.id] ?? []
    let nextIds: string[]
    if (group.maxSelect === 1) {
      if (current.includes(optionId)) {
        nextIds = group.required ? current : []
      } else {
        nextIds = [optionId]
      }
    } else if (current.includes(optionId)) {
      if (group.required && current.length <= Math.max(1, group.minSelect)) {
        nextIds = current
      } else {
        nextIds = current.filter((id) => id !== optionId)
      }
    } else {
      if (current.length >= group.maxSelect) {
        nextIds = [...current.slice(1), optionId]
      } else {
        nextIds = [...current, optionId]
      }
    }

    const nextOptionMap = {
      ...activeOptionMap,
      [group.id]: nextIds,
    }
    const nextSelection = computeModifierSelection(
      extras.modifierGroups,
      nextOptionMap
    )
    setLocalModifierMaps((prev) => ({
      ...prev,
      [renderedVariant.id]: nextOptionMap,
    }))
    onModifierSelectionChange?.(renderedVariant.id, nextSelection)
    triggerHaptic("selection")
  }

  const handleToggleBackInStock = () => {
    if (!renderedProduct || !renderedVariant) return
    triggerHaptic("success")
    if (onToggleBackInStockAlert) {
      onToggleBackInStockAlert(
        renderedVariant.id,
        renderedProduct.name,
        renderedVariant.title
      )
      return
    }
    setLocalAlerts((prev) => ({
      ...prev,
      [renderedVariant.id]: !prev[renderedVariant.id],
    }))
  }

  const handleAddToCart = () => {
    if (!renderedVariant) return
    onModifierSelectionChange?.(renderedVariant.id, modifierSelection)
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
    el.scrollTo({
      left: nextIdx * el.clientWidth,
      behavior: "smooth",
    })
  }, [onSelectImage])

  React.useEffect(() => {
    const el = carouselRef.current
    if (!el || !product) return
    if (el.clientWidth > 0) {
      el.scrollTo({ left: safeImageIdx * el.clientWidth, behavior: "auto" })
    }
  }, [product?.id])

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
      {renderedProduct && renderedVariant && extras ? (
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
                <Caption level="1" className="leading-relaxed">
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
                    {formatMoney(effectiveUnitPriceMinor, currency)}
                  </Title>
                  {modifierSelection.deltaMinor > 0 ||
                  tierInfo.appliedTierMinQty !== null ? (
                    <Caption level="1" className="tabular-nums">
                      {tierInfo.appliedTierMinQty !== null
                        ? `${tierInfo.appliedTierMinQty}+ tier ${formatMoney(tierInfo.unitPriceMinor, currency)}`
                        : `Base ${formatMoney(renderedVariant.priceMinor, currency)}`}
                      {modifierSelection.deltaMinor > 0
                        ? ` + add-ons ${formatMoney(modifierSelection.deltaMinor, currency)}`
                        : ""}
                    </Caption>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {extras.isPreorder ? (
                    <Badge
                      type="number"
                      mode="primary"
                      className="m-0 shrink-0"
                    >
                      Pre-order
                    </Badge>
                  ) : null}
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

            {extras.isPreorder ? (
              <Banner
                type="inline"
                before={<HugeiconsIcon icon={Clock01Icon} strokeWidth={2} aria-hidden="true" className="size-5 shrink-0" />}
                header="Pre-order item"
                description={`Estimated dispatch: ${extras.preorderEta}. Payment reserves your allocation.`}
              />
            ) : null}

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

            {detailOut ? (
              <Section
                header="Back in stock alert"
                footer={
                  isAlertEnabled
                    ? "We will send a Telegram message as soon as this variant is restocked."
                    : "Get notified in Telegram when inventory arrives."
                }
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Text weight="2" className="truncate">
                      {renderedVariant.title}
                    </Text>
                    <Caption level="1">
                      {isAlertEnabled
                        ? "Alert enabled for your Telegram account"
                        : "Currently out of stock"}
                    </Caption>
                  </div>
                  <Button
                    type="button"
                    mode={isAlertEnabled ? "bezeled" : "filled"}
                    size="s"
                    before={
                      isAlertEnabled ? (
                        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
                      ) : (
                        <HugeiconsIcon icon={Notification03Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
                      )
                    }
                    onClick={handleToggleBackInStock}
                  >
                    {isAlertEnabled
                      ? "Alert enabled"
                      : "Notify me when back in stock"}
                  </Button>
                </div>
              </Section>
            ) : null}

            {variantTiers.length > 0 ? (
              <Section
                header="Wholesale & tiered pricing"
                footer={
                  nextTier
                    ? `Add ${nextTier.minQty - detailQty} more to unlock ${formatMoney(nextTier.unitPriceMinor, currency)} each.`
                    : "Best wholesale tier applied to this variant."
                }
              >
                {variantTiers.map((tier) => {
                  const isActiveTier =
                    detailQty > 0 && tierInfo.appliedTierMinQty === tier.minQty
                  const savingsPct =
                    renderedVariant.priceMinor > 0
                      ? Math.max(
                          0,
                          Math.round(
                            ((renderedVariant.priceMinor - tier.unitPriceMinor) /
                              renderedVariant.priceMinor) *
                              100
                          )
                        )
                      : 0
                  return (
                    <Cell
                      key={tier.id}
                      Component="div"
                      readOnly
                      subtitle={
                        savingsPct > 0
                          ? `Save ${savingsPct}% per unit`
                          : "Volume rate"
                      }
                      after={
                        <div className="flex items-center gap-2">
                          {isActiveTier ? (
                            <Badge
                              type="number"
                              mode="primary"
                              className="m-0 shrink-0"
                            >
                              Active
                            </Badge>
                          ) : null}
                          <Text weight="2" className="tabular-nums">
                            {formatMoney(tier.unitPriceMinor, currency)}
                          </Text>
                        </div>
                      }
                    >
                      <span className="tabular-nums">{tier.minQty}+ units</span>
                    </Cell>
                  )
                })}
              </Section>
            ) : null}

            {extras.modifierGroups.map((group) => {
              const activeOptions = group.options.filter((opt) => opt.active)
              if (activeOptions.length === 0) return null
              const selectedIds = new Set(activeOptionMap[group.id] ?? [])
              const isSingleSelect = group.maxSelect === 1
              return (
                <Section
                  key={group.id}
                  header={`${group.name} · ${group.required ? "Required" : "Optional"}`}
                >
                  {activeOptions.map((option) => {
                    const checked = selectedIds.has(option.id)
                    return (
                      <Cell
                        key={option.id}
                        Component="label"
                        before={
                          isSingleSelect ? (
                            <Radio
                              name={`modifier-${renderedVariant.id}-${group.id}`}
                              checked={checked}
                              onChange={() =>
                                handleToggleModifierOption(group, option.id)
                              }
                            />
                          ) : (
                            <Checkbox
                              checked={checked}
                              onChange={() =>
                                handleToggleModifierOption(group, option.id)
                              }
                            />
                          )
                        }
                        after={
                          <Caption level="1" className="tabular-nums">
                            {option.priceDeltaMinor > 0
                              ? `+${formatMoney(option.priceDeltaMinor, currency)}`
                              : "Included"}
                          </Caption>
                        }
                      >
                        {option.name}
                      </Cell>
                    )
                  })}
                </Section>
              )
            })}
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
                Add to cart · {formatMoney(effectiveUnitPriceMinor, currency)}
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
