"use client"

import * as React from "react"
import Image from "next/image"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  CheckIcon,
  ExternalLinkIcon,
  MinusIcon,
  PlusIcon,
  ShoppingBagIcon,
  XIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  SegmentedToggleGroup,
  SegmentedToggleGroupItem,
} from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Skeleton } from "@workspace/ui/components/ui/skeleton"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import type { OrderRecord } from "@/lib/api/schemas"
import {
  cancelStorefrontOrder,
  checkStorefrontOrderPayment,
  createStorefrontOrder,
  getStorefrontWallet,
  staticTopupStorefrontWallet,
  type PublicStorefrontData,
  type WalletSummary,
} from "@/lib/api/storefront"
import {
  formatMoney,
  getStoreLogoUrl,
  type AccentPreset,
  type RadiusStyle,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"

type TelegramWebAppWindow = Window & {
  Telegram?: {
    WebApp?: {
      initData?: string
      colorScheme?: "light" | "dark"
      ready?: () => void
      expand?: () => void
      onEvent?: (eventType: string, callback: () => void) => void
      offEvent?: (eventType: string, callback: () => void) => void
    }
  }
}

type TelegramWebAppSnapshot = {
  initData: string
  telegramDark: boolean
}

const SERVER_TELEGRAM_SNAPSHOT: TelegramWebAppSnapshot = {
  initData: "",
  telegramDark: false,
}

let cachedTelegramSnapshot: TelegramWebAppSnapshot = SERVER_TELEGRAM_SNAPSHOT

function readTelegramSnapshot(): TelegramWebAppSnapshot {
  if (typeof window === "undefined") return SERVER_TELEGRAM_SNAPSHOT
  const tg = (window as TelegramWebAppWindow).Telegram?.WebApp
  const initData = tg?.initData ?? ""
  const telegramDark = tg?.colorScheme === "dark"
  if (
    cachedTelegramSnapshot.initData === initData &&
    cachedTelegramSnapshot.telegramDark === telegramDark
  ) {
    return cachedTelegramSnapshot
  }
  cachedTelegramSnapshot = { initData, telegramDark }
  return cachedTelegramSnapshot
}

function subscribeTelegramWebApp(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const tg = (window as TelegramWebAppWindow).Telegram?.WebApp
  tg?.onEvent?.("themeChanged", callback)
  window.addEventListener("load", callback, { once: true })
  return () => {
    tg?.offEvent?.("themeChanged", callback)
    window.removeEventListener("load", callback)
  }
}

function getServerTelegramSnapshot(): TelegramWebAppSnapshot {
  return SERVER_TELEGRAM_SNAPSHOT
}

const ACCENT_CLASSES: Record<AccentPreset, { button: string; pill: string }> = {
  cobalt: {
    button: "bg-brand-cobalt text-text-white",
    pill: "bg-blue-muted-fill text-blue-emphasis",
  },
  green: {
    button: "bg-green-base text-text-white",
    pill: "bg-green-muted-fill text-green-emphasis",
  },
  orange: {
    button: "bg-orange-base text-text-white",
    pill: "bg-orange-muted-fill text-orange-emphasis",
  },
  amber: {
    button: "bg-amber-base text-text-black",
    pill: "bg-amber-muted-fill text-amber-emphasis",
  },
  purple: {
    button: "bg-purple-base text-text-white",
    pill: "bg-purple-muted-fill text-purple-emphasis",
  },
}

const RADIUS_CLASSES: Record<RadiusStyle, { card: string; button: string }> = {
  sharp: { card: "rounded-sm", button: "rounded-sm" },
  rounded: { card: "rounded-xl", button: "rounded-lg" },
  pill: { card: "rounded-2xl", button: "rounded-full" },
}

export function MiniAppStorefront({ data }: { data: PublicStorefrontData }) {
  const { store, categories, products } = data
  const ui = store.uiConfig
  const accent = ACCENT_CLASSES[ui.accentPreset] ?? ACCENT_CLASSES.cobalt
  const radius = RADIUS_CLASSES[ui.radius] ?? RADIUS_CLASSES.rounded
  const logoUrl = toSafeMediaUrl(store.logoUrl) || getStoreLogoUrl(store.slug)
  const botHandle = store.botUsername?.replace(/^@/, "") ?? ""
  const startBotUrl = botHandle ? `https://t.me/${botHandle}?start=shop` : null

  const { initData, telegramDark } = React.useSyncExternalStore(
    subscribeTelegramWebApp,
    readTelegramSnapshot,
    getServerTelegramSnapshot
  )
  const [activeCategory, setActiveCategory] = React.useState<string>("all")
  const [search, setSearch] = React.useState("")
  const [cart, setCart] = React.useState<Record<string, number>>({})
  const [detailProductId, setDetailProductId] = React.useState<string | null>(
    null
  )
  const [detailVariantId, setDetailVariantId] = React.useState<string | null>(
    null
  )
  const [detailImageIdx, setDetailImageIdx] = React.useState(0)
  const [checkoutOpen, setCheckoutOpen] = React.useState(false)
  const [paymentMethod, setPaymentMethod] = React.useState<
    "khqr_direct" | "wallet"
  >(store.walletEnabled ? "wallet" : "khqr_direct")
  const [wallet, setWallet] = React.useState<WalletSummary | null>(null)
  const [walletLoading, setWalletLoading] = React.useState(false)
  const [walletError, setWalletError] = React.useState<string | null>(null)
  const [toppingUpAmount, setToppingUpAmount] = React.useState<number | null>(
    null
  )
  const [phone, setPhone] = React.useState("")
  const [address, setAddress] = React.useState("")
  const [note, setNote] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [activeOrder, setActiveOrder] = React.useState<OrderRecord | null>(null)
  const [orderAction, setOrderAction] = React.useState<"check" | "cancel" | null>(
    null
  )

  const walletReqIdRef = React.useRef(0)
  const toppingUpRef = React.useRef(false)
  const submittingRef = React.useRef(false)
  const orderActionRef = React.useRef(false)

  React.useEffect(() => {
    const tg = (window as TelegramWebAppWindow).Telegram?.WebApp
    if (!tg) return
    tg.ready?.()
    tg.expand?.()
  }, [])

  const variantLookup = React.useMemo(() => {
    const map = new Map<
      string,
      {
        productName: string
        variantTitle: string
        priceMinor: number
        availableQty: number
      }
    >()
    for (const product of products) {
      for (const variant of product.variants) {
        map.set(variant.id, {
          productName: product.name,
          variantTitle: variant.title,
          priceMinor: variant.priceMinor,
          availableQty: variant.availableQty,
        })
      }
    }
    return map
  }, [products])

  const visibleProducts = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((product) => {
      if (activeCategory !== "all" && product.categoryId !== activeCategory) {
        return false
      }
      const totalAvailable = product.variants.reduce(
        (sum, v) => sum + Math.max(0, v.availableQty),
        0
      )
      if (ui.outOfStockBehavior === "hide" && totalAvailable === 0) {
        return false
      }
      if (!q) return true
      return (
        product.name.toLowerCase().includes(q) ||
        product.nameKm.toLowerCase().includes(q)
      )
    })
  }, [activeCategory, products, search, ui.outOfStockBehavior])

  const cartSummary = React.useMemo(() => {
    let count = 0
    let subtotalMinor = 0
    for (const [variantId, qty] of Object.entries(cart)) {
      if (qty <= 0) continue
      const item = variantLookup.get(variantId)
      if (!item) continue
      count += qty
      subtotalMinor += item.priceMinor * qty
    }
    return {
      count,
      subtotalMinor,
      totalMinor: subtotalMinor + (count > 0 ? store.deliveryFeeMinor : 0),
    }
  }, [cart, store.deliveryFeeMinor, variantLookup])

  const updateCart = (variantId: string, delta: number, maxQty: number) => {
    setCart((prev) => {
      const current = prev[variantId] ?? 0
      const next = Math.max(0, Math.min(maxQty, current + delta))
      if (next === 0) {
        const copy = { ...prev }
        delete copy[variantId]
        return copy
      }
      return { ...prev, [variantId]: next }
    })
  }

  const fetchWallet = React.useCallback(async () => {
    if (!initData || !store.walletEnabled) return
    const reqId = ++walletReqIdRef.current
    await Promise.resolve()
    if (reqId !== walletReqIdRef.current) return
    setWalletLoading(true)
    setWalletError(null)
    try {
      const res = await getStorefrontWallet(store.slug, initData)
      if (reqId !== walletReqIdRef.current) return
      if (res.ok) {
        setWallet(res.data)
      } else {
        setWalletError(res.message)
      }
    } finally {
      if (reqId === walletReqIdRef.current) {
        setWalletLoading(false)
      }
    }
  }, [initData, store.slug, store.walletEnabled])

  React.useEffect(() => {
    if (!checkoutOpen || !initData || !store.walletEnabled) return
    void fetchWallet()
    return () => {
      walletReqIdRef.current += 1
    }
  }, [checkoutOpen, fetchWallet, initData, store.walletEnabled])

  const handleStaticTopup = async (amountMinor: number) => {
    if (!initData || toppingUpRef.current) return
    toppingUpRef.current = true
    setToppingUpAmount(amountMinor)
    try {
      const res = await staticTopupStorefrontWallet(
        store.slug,
        initData,
        amountMinor
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setWallet(res.data.wallet)
      setWalletError(null)
      toast.success({ heading: `Added ${res.data.amountLabel} to wallet` })
    } finally {
      toppingUpRef.current = false
      setToppingUpAmount(null)
    }
  }

  const handleCheckoutSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submittingRef.current || toppingUpRef.current || cartSummary.count === 0)
      return
    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([variantId, qty]) => ({ variantId, qty }))
    submittingRef.current = true
    setSubmitting(true)
    try {
      const result = await createStorefrontOrder(store.slug, initData, {
        items,
        paymentMethod,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        note: note.trim() || undefined,
      })
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setActiveOrder(result.data)
      setCart({})
      setCheckoutOpen(false)
      toast.success({ heading: `Order ${result.data.orderNumber} created` })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleCheckPayment = async () => {
    if (!activeOrder || orderActionRef.current) return
    orderActionRef.current = true
    setOrderAction("check")
    try {
      const result = await checkStorefrontOrderPayment(
        store.slug,
        initData,
        activeOrder.id
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setActiveOrder(result.data)
      toast.success({ heading: `Status: ${result.data.status}` })
    } finally {
      orderActionRef.current = false
      setOrderAction(null)
    }
  }

  const handleCancelOrder = async () => {
    if (!activeOrder || orderActionRef.current) return
    orderActionRef.current = true
    setOrderAction("cancel")
    try {
      const result = await cancelStorefrontOrder(
        store.slug,
        initData,
        activeOrder.id
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setActiveOrder(null)
      toast.warning({ heading: `Order ${result.data.orderNumber} cancelled` })
    } finally {
      orderActionRef.current = false
      setOrderAction(null)
    }
  }

  return (
    <div
      className={cn(
        "min-h-screen bg-bg-base text-text-primary",
        telegramDark && "dark"
      )}
    >
      <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col pb-24">
        {ui.showAnnouncement && ui.announcement.trim() ? (
          <div className="border-b border-border-gray bg-blue-muted-fill px-4 py-2 text-center text-body-mini-medium text-blue-emphasis">
            {ui.announcement}
          </div>
        ) : null}

        {/* Store header */}
        <header className="flex flex-col gap-3 border-b border-border-gray bg-bg-primary px-4 py-4">
          <div className="flex items-center gap-3">
            <LightboxImage
              src={logoUrl}
              alt={ui.displayName || store.name}
              width={44}
              height={44}
              buttonClassName="size-11 shrink-0 rounded-full border border-border-gray bg-bg-secondary"
              className="size-full object-cover"
            />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-title-mini-medium text-text-primary">
                {ui.displayName || store.name}
              </h1>
              {ui.tagline ? (
                <p className="truncate text-body-mini-regular text-text-secondary">
                  {ui.tagline}
                </p>
              ) : null}
            </div>
            {startBotUrl && !initData ? (
              <Button
                mode="secondary"
                size="micro"
                href={startBotUrl}
                iconEnd={<ExternalLinkIcon aria-hidden="true" />}
              >
                Open bot
              </Button>
            ) : null}
          </div>

          <SearchField
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products"
          />

          {categories.length > 0 ? (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setActiveCategory("all")}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full px-3 py-1 text-body-mini-medium transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none",
                  activeCategory === "all"
                    ? accent.pill
                    : "bg-bg-secondary text-text-secondary"
                )}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setActiveCategory(category.id)}
                  className={cn(
                    "shrink-0 cursor-pointer rounded-full px-3 py-1 text-body-mini-medium transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none",
                    activeCategory === category.id
                      ? accent.pill
                      : "bg-bg-secondary text-text-secondary"
                  )}
                >
                  {category.name}
                </button>
              ))}
            </div>
          ) : null}
        </header>

        {/* Active order KHQR payment panel */}
        {activeOrder ? (
          <section className="mx-4 mt-4 flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-4 starting:opacity-0 starting:translate-y-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-body-small-medium text-text-primary">
                {activeOrder.orderNumber}
              </span>
              <Badge
                title={activeOrder.status.replace(/_/g, " ")}
                type={
                  activeOrder.status === "paid" ||
                  activeOrder.status === "completed"
                    ? "green"
                    : "amber"
                }
                size="small"
              />
            </div>
            <p className="text-body-small-regular text-text-secondary tabular-nums">
              Total: {activeOrder.totalLabel}
            </p>
            {(() => {
              const safeKhqrUrl = toSafeMediaUrl(activeOrder.khqrImageUrl)
              if (!safeKhqrUrl) return null
              return (
                <div className="flex justify-center rounded-lg border border-border-gray bg-text-white p-3 text-text-black">
                  <LightboxImage
                    src={safeKhqrUrl}
                    alt="KHQR payment code"
                    width={220}
                    height={220}
                    surface="light"
                    buttonClassName="size-52 rounded-md"
                    className="size-full object-contain"
                  />
                </div>
              )
            })()}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                mode="primary"
                size="small"
                disabled={orderAction === "cancel"}
                loading={{ isLoading: orderAction === "check" }}
                onClick={() => void handleCheckPayment()}
                className="flex-1"
              >
                Check payment
              </Button>
              {activeOrder.status === "pending_payment" ||
              activeOrder.status === "pending_qr" ? (
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  disabled={orderAction === "check"}
                  loading={{ isLoading: orderAction === "cancel" }}
                  onClick={() => void handleCancelOrder()}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Product catalog */}
        <main className="flex flex-1 flex-col gap-3 p-4">
          {visibleProducts.length === 0 ? (
            <EmptyState
              size="section"
              icon={<ShoppingBagIcon aria-hidden="true" />}
              title="No products found"
              description="Try another category or search term."
            />
          ) : (
            <div
              className={cn(
                ui.productLayout === "grid_2col" && "grid grid-cols-2 gap-3",
                ui.productLayout === "list_compact" && "flex flex-col gap-2.5",
                ui.productLayout === "featured_cards" && "flex flex-col gap-4"
              )}
            >
              {visibleProducts.map((product) => {
                const defaultVariant = product.variants[0]
                if (!defaultVariant) return null
                const qty = cart[defaultVariant.id] ?? 0
                const outOfStock = defaultVariant.availableQty <= 0

                return (
                  <div
                    key={product.id}
                    className={cn(
                      "flex flex-col justify-between gap-2.5 border border-border-gray bg-bg-primary p-3",
                      radius.card
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setDetailProductId(product.id)
                        setDetailVariantId(defaultVariant.id)
                        setDetailImageIdx(0)
                      }}
                      className="flex cursor-pointer flex-col gap-1.5 text-left"
                    >
                      {(() => {
                        const safeProductImage = toSafeMediaUrl(product.imageUrl)
                        if (!safeProductImage) return null
                        return (
                          <div className="aspect-square w-full overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border">
                            <Image
                              src={safeProductImage}
                              alt={product.name}
                              width={240}
                              height={240}
                              unoptimized
                              className="size-full object-cover"
                            />
                          </div>
                        )
                      })()}
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-body-small-medium text-text-primary">
                          {product.name}
                        </span>
                        {outOfStock ? (
                          <Badge title="Sold out" type="red" size="micro" />
                        ) : null}
                      </div>
                      {product.description ? (
                        <p className="line-clamp-2 text-body-mini-regular text-text-secondary">
                          {product.description}
                        </p>
                      ) : null}
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-body-small-medium text-text-primary tabular-nums">
                        {formatMoney(defaultVariant.priceMinor, store.currency)}
                      </span>
                      {outOfStock ? null : qty === 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateCart(
                              defaultVariant.id,
                              1,
                              defaultVariant.availableQty
                            )
                          }
                          className={cn(
                            "flex h-7 cursor-pointer items-center gap-1 px-2.5 text-body-mini-medium transition-[transform,opacity] duration-150 ease-out hover:opacity-90 active:scale-[0.97] motion-reduce:transition-none",
                            accent.button,
                            radius.button
                          )}
                        >
                          <PlusIcon aria-hidden="true" className="size-3.5" />
                          <span>Add</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() =>
                              updateCart(
                                defaultVariant.id,
                                -1,
                                defaultVariant.availableQty
                              )
                            }
                            className="flex size-7 cursor-pointer items-center justify-center rounded-md bg-bg-secondary text-text-primary transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none"
                          >
                            <MinusIcon aria-hidden="true" className="size-3.5" />
                          </button>
                          <span className="min-w-4 text-center text-body-mini-medium tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() =>
                              updateCart(
                                defaultVariant.id,
                                1,
                                defaultVariant.availableQty
                              )
                            }
                            className={cn(
                              "flex size-7 cursor-pointer items-center justify-center rounded-md transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none",
                              accent.button
                            )}
                          >
                            <PlusIcon aria-hidden="true" className="size-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </main>

        {/* Sticky cart footer */}
        {cartSummary.count > 0 ? (
          <div className="fixed inset-x-0 bottom-0 border-t border-border-gray bg-bg-primary p-3 starting:opacity-0 starting:translate-y-2 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none">
            <div className="mx-auto flex w-full max-w-lg items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="text-body-mini-regular text-text-secondary tabular-nums">
                  {cartSummary.count} {cartSummary.count === 1 ? "item" : "items"}
                </span>
                <span className="text-body-regular-medium text-text-primary tabular-nums">
                  {formatMoney(cartSummary.totalMinor, store.currency)}
                </span>
              </div>
              <Button
                type="button"
                mode="primary"
                size="regular"
                onClick={() => setCheckoutOpen(true)}
              >
                Checkout
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Product Details Drawer */}
      {(() => {
        const detailProduct = detailProductId
          ? products.find((item) => item.id === detailProductId) ?? null
          : null
        const activeVariant =
          detailProduct?.variants.find((v) => v.id === detailVariantId) ??
          detailProduct?.variants[0] ??
          null
        const detailQty = activeVariant ? (cart[activeVariant.id] ?? 0) : 0
        const detailOut = (activeVariant?.availableQty ?? 0) <= 0

        const detailPhotos = detailProduct
          ? [
              ...new Set(
                [
                  detailProduct.imageUrl,
                  ...(detailProduct.galleryUrls ?? []),
                ]
                  .map((u) => toSafeMediaUrl(u))
                  .filter((u): u is string => Boolean(u))
              ),
            ]
          : []
        const activePhoto =
          detailPhotos[detailImageIdx] ?? detailPhotos[0] ?? null

        return (
          <Drawer
            direction="bottom"
            open={Boolean(detailProduct)}
            onOpenChange={(open) => {
              if (!open) {
                setDetailProductId(null)
                setDetailVariantId(null)
                setDetailImageIdx(0)
              }
            }}
          >
            <DrawerContent className="mx-auto w-full max-w-lg">
              {detailProduct && activeVariant ? (
                <>
                  <DrawerHeader className="shrink-0 flex-row items-start justify-between gap-3 border-b border-border-gray px-5 pt-2 pb-4 text-left">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <DrawerTitle className="text-title-mini-medium">
                        {detailProduct.name}
                      </DrawerTitle>
                      {detailProduct.nameKm &&
                      detailProduct.nameKm !== detailProduct.name ? (
                        <DrawerDescription className="leading-relaxed">
                          {detailProduct.nameKm}
                        </DrawerDescription>
                      ) : null}
                    </div>
                    <DrawerClose asChild>
                      <Button
                        type="button"
                        mode="ghost"
                        size="icon-sm"
                        aria-label="Close product details"
                        className="shrink-0"
                      >
                        <XIcon aria-hidden="true" className="size-4" />
                      </Button>
                    </DrawerClose>
                  </DrawerHeader>
                  <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-4">
                    {activePhoto ? (
                      <div className="flex flex-col gap-2">
                        <div className="aspect-square w-full overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border">
                          <LightboxImage
                            src={activePhoto}
                            alt={detailProduct.name}
                            width={400}
                            height={400}
                            gallery={detailPhotos.map((url, idx) => ({
                              src: url,
                              alt: `${detailProduct.name} ${idx + 1}`,
                            }))}
                            initialIndex={detailImageIdx}
                            overDrawer
                            buttonClassName="size-full"
                            className="size-full object-cover"
                          />
                        </div>
                        {detailPhotos.length > 1 ? (
                          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                            {detailPhotos.map((url, idx) => (
                              <button
                                key={`${url}-${idx}`}
                                type="button"
                                onClick={() => setDetailImageIdx(idx)}
                                className={cn(
                                  "size-12 shrink-0 cursor-pointer overflow-hidden rounded-md bg-bg-secondary ring-1 ring-inset transition-none",
                                  idx === detailImageIdx
                                    ? "ring-2 ring-blue-base"
                                    : "ring-border opacity-75 hover:opacity-100"
                                )}
                              >
                                <Image
                                  src={url}
                                  alt={`${detailProduct.name} ${idx + 1}`}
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

                    {detailProduct.description ? (
                      <p className="max-w-prose whitespace-pre-line text-body-small-regular leading-relaxed text-text-secondary">
                        {detailProduct.description}
                      </p>
                    ) : null}

                    {detailProduct.variants.length > 1 ? (
                      <div className="flex flex-col gap-2">
                        <span className="text-body-small-medium text-text-primary">
                          Options
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {detailProduct.variants.map((variant) => {
                            const selected = variant.id === activeVariant.id
                            return (
                              <button
                                key={variant.id}
                                type="button"
                                onClick={() => setDetailVariantId(variant.id)}
                                className={cn(
                                  "cursor-pointer rounded-lg border px-3 py-1.5 text-body-mini-medium transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none",
                                  selected
                                    ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                                    : "border-border-gray bg-bg-primary text-text-secondary hover:bg-control-hover"
                                )}
                              >
                                {variant.title} ·{" "}
                                {formatMoney(variant.priceMinor, store.currency)}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-title-mini-medium text-text-primary tabular-nums">
                        {formatMoney(activeVariant.priceMinor, store.currency)}
                      </span>
                      <Badge
                        title={
                          detailOut
                            ? "Sold out"
                            : `${activeVariant.availableQty} available`
                        }
                        type={detailOut ? "red" : "green"}
                        size="small"
                      />
                    </div>
                  </div>
                  <DrawerFooter className="mt-0 shrink-0 flex-row items-center justify-end gap-2 border-t border-border-gray px-5 py-4">
                    {detailOut ? (
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        onClick={() => setDetailProductId(null)}
                      >
                        Close
                      </Button>
                    ) : detailQty === 0 ? (
                      <Button
                        type="button"
                        mode="primary"
                        size="small"
                        iconStart={<PlusIcon aria-hidden="true" />}
                        onClick={() =>
                          updateCart(
                            activeVariant.id,
                            1,
                            activeVariant.availableQty
                          )
                        }
                      >
                        Add to cart
                      </Button>
                    ) : (
                      <div className="flex w-full items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            mode="secondary"
                            size="small"
                            aria-label="Decrease quantity"
                            onClick={() =>
                              updateCart(
                                activeVariant.id,
                                -1,
                                activeVariant.availableQty
                              )
                            }
                          >
                            <MinusIcon aria-hidden="true" className="size-4" />
                          </Button>
                          <span className="min-w-6 text-center text-body-regular-medium tabular-nums">
                            {detailQty}
                          </span>
                          <Button
                            type="button"
                            mode="secondary"
                            size="small"
                            aria-label="Increase quantity"
                            onClick={() =>
                              updateCart(
                                activeVariant.id,
                                1,
                                activeVariant.availableQty
                              )
                            }
                          >
                            <PlusIcon aria-hidden="true" className="size-4" />
                          </Button>
                        </div>
                        <Button
                          type="button"
                          mode="primary"
                          size="small"
                          onClick={() => setDetailProductId(null)}
                        >
                          Done
                        </Button>
                      </div>
                    )}
                  </DrawerFooter>
                </>
              ) : null}
            </DrawerContent>
          </Drawer>
        )
      })()}

      {/* Checkout Drawer */}
      <Drawer
        direction="bottom"
        dismissible={!submitting}
        open={checkoutOpen}
        onOpenChange={(next) => {
          if (!submitting) setCheckoutOpen(next)
        }}
      >
        <DrawerContent className="mx-auto w-full max-w-lg">
          <DrawerHeader className="shrink-0 flex-row items-start justify-between gap-3 border-b border-border-gray px-5 pt-2 pb-4 text-left">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <DrawerTitle className="text-title-mini-medium">
                Confirm order
              </DrawerTitle>
              <DrawerDescription>
                {cartSummary.count} {cartSummary.count === 1 ? "item" : "items"} ·{" "}
                {formatMoney(cartSummary.totalMinor, store.currency)}
              </DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button
                type="button"
                mode="ghost"
                size="icon-sm"
                disabled={submitting}
                aria-label="Close checkout"
                className="shrink-0"
              >
                <XIcon aria-hidden="true" className="size-4" />
              </Button>
            </DrawerClose>
          </DrawerHeader>
          <form
            onSubmit={(event) => void handleCheckoutSubmit(event)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-4">
              {!initData ? (
                <div className="flex flex-col gap-2 rounded-lg bg-amber-muted-fill p-3 text-amber-emphasis">
                  <span className="text-body-small-medium">
                    Open inside Telegram to place an order
                  </span>
                  <span className="text-body-mini-regular">
                    Send /start to the store bot in Telegram, then open the Mini
                    App from the chat menu.
                  </span>
                  {startBotUrl ? (
                    <div>
                      <Button
                        mode="secondary"
                        size="micro"
                        href={startBotUrl}
                        iconEnd={<ExternalLinkIcon aria-hidden="true" />}
                      >
                        Start bot in Telegram
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {store.walletEnabled ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    Payment method
                  </span>
                  <SegmentedToggleGroup
                    value={paymentMethod}
                    onValueChange={(next) =>
                      setPaymentMethod(next as "khqr_direct" | "wallet")
                    }
                  >
                    <SegmentedToggleGroupItem value="wallet">
                      Wallet
                    </SegmentedToggleGroupItem>
                    <SegmentedToggleGroupItem value="khqr_direct">
                      KHQR
                    </SegmentedToggleGroupItem>
                  </SegmentedToggleGroup>
                  {paymentMethod === "wallet" && initData ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3 py-2">
                      {walletLoading ? (
                        <Skeleton width="120px" height="16px" />
                      ) : walletError ? (
                        <div className="flex items-center gap-2">
                          <span className="text-body-mini-regular text-red-emphasis">
                            {walletError}
                          </span>
                          <Button
                            type="button"
                            mode="ghost"
                            size="micro"
                            onClick={() => void fetchWallet()}
                          >
                            Retry
                          </Button>
                        </div>
                      ) : (
                        <span className="text-body-mini-medium text-text-primary tabular-nums">
                          Balance:{" "}
                          {wallet?.balanceLabel ?? formatMoney(0, store.currency)}
                        </span>
                      )}
                      <div className="flex items-center gap-1.5">
                        {(store.currency === "KHR"
                          ? [40_000, 200_000]
                          : [1000, 5000]
                        ).map((amt) => (
                          <Button
                            key={amt}
                            type="button"
                            mode="secondary"
                            size="micro"
                            disabled={
                              walletLoading ||
                              (toppingUpAmount !== null &&
                                toppingUpAmount !== amt)
                            }
                            loading={{ isLoading: toppingUpAmount === amt }}
                            onClick={() => void handleStaticTopup(amt)}
                          >
                            +{formatMoney(amt, store.currency)}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {ui.checkoutFields.phone ? (
                <Input
                  label="Phone number"
                  placeholder="012 345 678"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
              ) : null}

              {ui.checkoutFields.address ? (
                <Input
                  label="Delivery address"
                  placeholder="Street, Sangkat, Phnom Penh"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                />
              ) : null}

              {ui.checkoutFields.note ? (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="tma-order-note"
                    className="text-body-small-medium text-text-primary"
                  >
                    Order note
                  </label>
                  <Textarea
                    id="tma-order-note"
                    rows={2}
                    placeholder="Optional delivery instructions"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </div>
              ) : null}

              <Separator />

              <div className="flex items-center justify-between text-body-small-medium text-text-primary tabular-nums">
                <span>Total</span>
                <span>{formatMoney(cartSummary.totalMinor, store.currency)}</span>
              </div>
            </div>
            <DrawerFooter className="mt-0 shrink-0 flex-row items-center justify-end gap-2 border-t border-border-gray px-5 py-4">
              <Button
                type="button"
                mode="ghost"
                size="small"
                disabled={submitting}
                onClick={() => setCheckoutOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                mode="primary"
                size="small"
                disabled={!initData || toppingUpAmount !== null}
                loading={{ isLoading: submitting }}
                iconStart={<CheckIcon aria-hidden="true" />}
              >
                Place order
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>
    </div>
  )
}
