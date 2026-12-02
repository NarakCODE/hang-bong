"use client"

import * as React from "react"
import {
  AppRoot,
  Button,
  Caption,
  FixedLayout,
  List,
  Snackbar,
  Text,
} from "@telegram-apps/telegram-ui"
import { AlertTriangleIcon, CheckIcon } from "lucide-react"

import { ActiveOrderSection } from "@/components/storefront/active-order-section"
import { CheckoutModal } from "@/components/storefront/checkout-modal"
import { ProductCatalog } from "@/components/storefront/product-catalog"
import { ProductDetailModal } from "@/components/storefront/product-detail-modal"
import { StorefrontHeader } from "@/components/storefront/storefront-header"
import {
  triggerHaptic,
  useTelegramWebApp,
} from "@/components/storefront/telegram-webapp"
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
import { formatMoney, getStoreLogoUrl } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  buildVariantLookup,
  computeCartSummary,
  computeNextCartState,
  filterStorefrontProducts,
} from "@/lib/storefront-helpers"
import { cn } from "@/lib/utils"

interface StorefrontSnackbarState {
  id: number
  tone: "success" | "warning"
  message: string
}

export function MiniAppStorefront({ data }: { data: PublicStorefrontData }) {
  const { store, categories, products } = data
  const ui = store.uiConfig
  const logoUrl = toSafeMediaUrl(store.logoUrl) || getStoreLogoUrl(store.slug)
  const botHandle = store.botUsername?.replace(/^@/, "") ?? ""
  const startBotUrl = botHandle ? `https://t.me/${botHandle}?start=shop` : null

  const tg = useTelegramWebApp()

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
  const [orderAction, setOrderAction] = React.useState<
    "check" | "cancel" | null
  >(null)
  const [snackbar, setSnackbar] =
    React.useState<StorefrontSnackbarState | null>(null)

  const walletReqIdRef = React.useRef(0)
  const toppingUpRef = React.useRef(false)
  const submittingRef = React.useRef(false)
  const orderActionRef = React.useRef(false)
  const snackbarSeqRef = React.useRef(0)

  const showSnackbar = React.useCallback(
    (tone: "success" | "warning", message: string) => {
      const id = ++snackbarSeqRef.current
      setSnackbar({ id, tone, message })
    },
    []
  )

  const variantLookup = React.useMemo(
    () => buildVariantLookup(products),
    [products]
  )

  const visibleProducts = React.useMemo(
    () =>
      filterStorefrontProducts(products, {
        activeCategory,
        search,
        outOfStockBehavior: ui.outOfStockBehavior,
      }),
    [activeCategory, products, search, ui.outOfStockBehavior]
  )

  const cartSummary = React.useMemo(
    () => computeCartSummary(cart, variantLookup, store.deliveryFeeMinor),
    [cart, store.deliveryFeeMinor, variantLookup]
  )

  const updateCart = React.useCallback(
    (variantId: string, delta: number, maxQty: number) => {
      setCart((prev) => computeNextCartState(prev, variantId, delta, maxQty))
    },
    []
  )

  const handleCheckoutCartChange = React.useCallback(
    (variantId: string, delta: number, maxQty: number) => {
      const next = computeNextCartState(cart, variantId, delta, maxQty)
      setCart(next)
      if (Object.keys(next).length === 0 && !submittingRef.current) {
        setCheckoutOpen(false)
      }
    },
    [cart]
  )

  const fetchWallet = React.useCallback(async () => {
    if (!tg.initData || !store.walletEnabled) return
    const reqId = ++walletReqIdRef.current
    await Promise.resolve()
    if (reqId !== walletReqIdRef.current) return
    setWalletLoading(true)
    setWalletError(null)
    try {
      const res = await getStorefrontWallet(store.slug, tg.initData)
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
  }, [tg.initData, store.slug, store.walletEnabled])

  React.useEffect(() => {
    if (!checkoutOpen || !tg.initData || !store.walletEnabled) return
    void fetchWallet()
    return () => {
      walletReqIdRef.current += 1
    }
  }, [checkoutOpen, fetchWallet, tg.initData, store.walletEnabled])

  const handleStaticTopup = async (amountMinor: number) => {
    if (!tg.initData || toppingUpRef.current) return
    toppingUpRef.current = true
    setToppingUpAmount(amountMinor)
    try {
      const res = await staticTopupStorefrontWallet(
        store.slug,
        tg.initData,
        amountMinor
      )
      if (!res.ok) {
        triggerHaptic("warning")
        showSnackbar("warning", res.message)
        return
      }
      setWallet(res.data.wallet)
      setWalletError(null)
      triggerHaptic("success")
      showSnackbar("success", `Added ${res.data.amountLabel} to wallet`)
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
      const result = await createStorefrontOrder(store.slug, tg.initData, {
        items,
        paymentMethod,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        note: note.trim() || undefined,
      })
      if (!result.ok) {
        triggerHaptic("warning")
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(result.data)
      setCart({})
      setCheckoutOpen(false)
      triggerHaptic("success")
      showSnackbar("success", `Order ${result.data.orderNumber} created`)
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
        tg.initData,
        activeOrder.id
      )
      if (!result.ok) {
        triggerHaptic("warning")
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(result.data)
      triggerHaptic("success")
      showSnackbar(
        "success",
        `Status: ${result.data.status.replace(/_/g, " ")}`
      )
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
        tg.initData,
        activeOrder.id
      )
      if (!result.ok) {
        triggerHaptic("warning")
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(null)
      triggerHaptic("warning")
      showSnackbar("warning", `Order ${result.data.orderNumber} cancelled`)
    } finally {
      orderActionRef.current = false
      setOrderAction(null)
    }
  }

  const detailProduct = detailProductId
    ? products.find((item) => item.id === detailProductId) ?? null
    : null
  const showStickyCartBar =
    cartSummary.count > 0 && !detailProductId && !checkoutOpen

  return (
    <AppRoot
      appearance={tg.colorScheme}
      platform={tg.platform}
      data-accent={ui.accentPreset}
      data-radius={ui.radius}
      className={cn("hangbong-tma", tg.colorScheme === "dark" && "dark")}
    >
      <div
        data-appearance={tg.colorScheme}
        className="mx-auto flex min-h-dvh w-full max-w-lg flex-col pb-28"
      >
        <List className="flex flex-1 flex-col gap-3 p-4">
          <StorefrontHeader
            store={store}
            logoUrl={logoUrl}
            startBotUrl={startBotUrl}
            initData={tg.initData}
            categories={categories}
            activeCategory={activeCategory}
            onCategoryChange={setActiveCategory}
            search={search}
            onSearchChange={setSearch}
          />

          {activeOrder ? (
            <ActiveOrderSection
              activeOrder={activeOrder}
              orderAction={orderAction}
              onCheckPayment={() => void handleCheckPayment()}
              onCancelOrder={() => void handleCancelOrder()}
            />
          ) : null}

          <main className="flex flex-1 flex-col">
            <ProductCatalog
              key={`${activeCategory}:${ui.productLayout}`}
              products={visibleProducts}
              currency={store.currency}
              productLayout={ui.productLayout}
              cart={cart}
              hasActiveFilters={
                activeCategory !== "all" || search.trim().length > 0
              }
              onResetFilters={() => {
                setActiveCategory("all")
                setSearch("")
              }}
              onSelectProduct={(productId, variantId) => {
                setDetailProductId(productId)
                setDetailVariantId(variantId)
                setDetailImageIdx(0)
              }}
              onUpdateCart={updateCart}
            />
          </main>
        </List>

        {showStickyCartBar ? (
          <FixedLayout vertical="bottom" className="hangbong-tma-bar px-4 py-3">
            <div className="mx-auto flex w-full max-w-lg items-center justify-between gap-3">
              <div className="flex flex-col">
                <Caption level="1" className="hangbong-tma-hint tabular-nums">
                  {cartSummary.count}{" "}
                  {cartSummary.count === 1 ? "item" : "items"}
                </Caption>
                <Text weight="2" className="tabular-nums">
                  {formatMoney(cartSummary.totalMinor, store.currency)}
                </Text>
              </div>
              <Button
                type="button"
                mode="filled"
                size="m"
                onClick={() => {
                  triggerHaptic("light")
                  setCheckoutOpen(true)
                }}
              >
                Checkout
              </Button>
            </div>
          </FixedLayout>
        ) : null}
      </div>

      <ProductDetailModal
        product={detailProduct}
        variantId={detailVariantId}
        imageIdx={detailImageIdx}
        currency={store.currency}
        platform={tg.platform}
        inTelegram={tg.inTelegram}
        cart={cart}
        onClose={() => {
          setDetailProductId(null)
          setDetailVariantId(null)
          setDetailImageIdx(0)
        }}
        onSelectVariant={setDetailVariantId}
        onSelectImage={setDetailImageIdx}
        onUpdateCart={updateCart}
      />

      <CheckoutModal
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        store={store}
        platform={tg.platform}
        inTelegram={tg.inTelegram}
        initData={tg.initData}
        startBotUrl={startBotUrl}
        cartSummary={cartSummary}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        wallet={wallet}
        walletLoading={walletLoading}
        walletError={walletError}
        onRetryWallet={() => void fetchWallet()}
        toppingUpAmount={toppingUpAmount}
        onStaticTopup={(amount) => void handleStaticTopup(amount)}
        phone={phone}
        onPhoneChange={setPhone}
        address={address}
        onAddressChange={setAddress}
        note={note}
        onNoteChange={setNote}
        submitting={submitting}
        onUpdateCart={handleCheckoutCartChange}
        onSubmit={(event) => void handleCheckoutSubmit(event)}
      />

      {snackbar ? (
        <Snackbar
          key={snackbar.id}
          duration={3200}
          className="hangbong-tma-snackbar"
          before={
            snackbar.tone === "warning" ? (
              <AlertTriangleIcon
                aria-hidden="true"
                className="size-5 text-amber-base"
              />
            ) : (
              <CheckIcon aria-hidden="true" className="size-5 text-green-base" />
            )
          }
          onClose={() => {
            const currentId = snackbar.id
            setSnackbar((prev) => (prev?.id === currentId ? null : prev))
          }}
        >
          {snackbar.message}
        </Snackbar>
      ) : null}
    </AppRoot>
  )
}
