"use client"

import * as React from "react"
import {
  AppRoot,
  Badge,
  Button,
  Cell,
  List,
  Placeholder,
  Section,
  Snackbar,
  Tabbar,
  Text,
} from "@telegram-apps/telegram-ui"
import {
  AlertTriangleIcon,
  CheckIcon,
  ReceiptTextIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
} from "lucide-react"

import { ActiveOrderSection } from "@/components/storefront/active-order-section"
import { CartProductSections } from "@/components/storefront/cart-product-sections"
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
  computeSwitchedVariantCartState,
  filterStorefrontProducts,
} from "@/lib/storefront-helpers"
import { cn } from "@/lib/utils"

type StorefrontTab = "shop" | "cart" | "order"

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

  const [activeTab, setActiveTab] = React.useState<StorefrontTab>("shop")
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

  const switchCartVariant = React.useCallback(
    (fromVariantId: string, toVariantId: string) => {
      const target = variantLookup.get(toVariantId)
      if (!target) return
      setCart((prev) =>
        computeSwitchedVariantCartState(
          prev,
          fromVariantId,
          toVariantId,
          target.availableQty
        )
      )
    },
    [variantLookup]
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
      setActiveTab("order")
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

  return (
    <AppRoot
      appearance={tg.colorScheme}
      platform={tg.platform}
      data-accent={ui.accentPreset}
      className={cn(
        "hangbong-tma",
        tg.nativeTheme && "hangbong-tma-native",
        tg.colorScheme === "dark" && "dark"
      )}
    >
      <div
        data-appearance={tg.colorScheme}
        className={cn(
          "hangbong-tma-shell mx-auto flex w-full max-w-lg flex-col",
          activeTab === "cart" &&
            cartSummary.items.length > 0 &&
            "hangbong-tma-shell-action"
        )}
      >
        <List>
          {activeTab === "shop" ? (
            <>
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

              <main>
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
            </>
          ) : null}

          {activeTab === "cart" ? (
            <main className="flex flex-col gap-3">
              {cartSummary.items.length === 0 ? (
                <Section>
                  <Placeholder
                    header="Your cart is empty"
                    description="Add items from the catalog to place an order."
                    action={
                      <Button
                        type="button"
                        mode="bezeled"
                        size="m"
                        onClick={() => {
                          triggerHaptic("selection")
                          setActiveTab("shop")
                        }}
                      >
                        Browse catalog
                      </Button>
                    }
                  >
                    <ShoppingCartIcon aria-hidden="true" className="size-10" />
                  </Placeholder>
                </Section>
              ) : (
                <>
                  <CartProductSections
                    items={cartSummary.items}
                    products={products}
                    currency={store.currency}
                    onUpdateCart={updateCart}
                    onSwitchVariant={switchCartVariant}
                  />

                  <Section header="Summary">
                    <Cell
                      Component="div"
                      readOnly
                      after={
                        <Text className="tabular-nums">
                          {formatMoney(cartSummary.subtotalMinor, store.currency)}
                        </Text>
                      }
                    >
                      Subtotal
                    </Cell>
                    {cartSummary.deliveryFeeMinor > 0 ? (
                      <Cell
                        Component="div"
                        readOnly
                        after={
                          <Text className="tabular-nums">
                            {formatMoney(
                              cartSummary.deliveryFeeMinor,
                              store.currency
                            )}
                          </Text>
                        }
                      >
                        Delivery fee
                      </Cell>
                    ) : null}
                    <Cell
                      Component="div"
                      readOnly
                      after={
                        <Text weight="2" className="tabular-nums">
                          {formatMoney(cartSummary.totalMinor, store.currency)}
                        </Text>
                      }
                    >
                      Total
                    </Cell>
                  </Section>
                </>
              )}
            </main>
          ) : null}

          {activeTab === "order" ? (
            <main>
              {activeOrder ? (
                <ActiveOrderSection
                  activeOrder={activeOrder}
                  orderAction={orderAction}
                  onCheckPayment={() => void handleCheckPayment()}
                  onCancelOrder={() => void handleCancelOrder()}
                />
              ) : (
                <Section>
                  <Placeholder
                    header="No active order"
                    description="Your KHQR payment status and receipt appear here after checkout."
                    action={
                      <Button
                        type="button"
                        mode="bezeled"
                        size="m"
                        onClick={() => {
                          triggerHaptic("selection")
                          setActiveTab("shop")
                        }}
                      >
                        Browse catalog
                      </Button>
                    }
                  >
                    <ReceiptTextIcon aria-hidden="true" className="size-10" />
                  </Placeholder>
                </Section>
              )}
            </main>
          ) : null}
        </List>

        {activeTab === "cart" && cartSummary.items.length > 0 ? (
          <div className="hangbong-tma-actionbar">
            <Button
              type="button"
              mode="filled"
              size="l"
              stretched
              className="tabular-nums"
              onClick={() => {
                triggerHaptic("light")
                setCheckoutOpen(true)
              }}
            >
              Checkout · {formatMoney(cartSummary.totalMinor, store.currency)}
            </Button>
          </div>
        ) : null}

        <Tabbar
          role="navigation"
          aria-label="Storefront navigation"
          className="hangbong-tma-tabbar"
        >
          <Tabbar.Item
            text="Shop"
            selected={activeTab === "shop"}
            aria-current={activeTab === "shop" ? "page" : undefined}
            onClick={() => {
              triggerHaptic("selection")
              setActiveTab("shop")
            }}
          >
            <ShoppingBagIcon aria-hidden="true" className="size-7" />
          </Tabbar.Item>
          <Tabbar.Item
            text="Cart"
            selected={activeTab === "cart"}
            aria-current={activeTab === "cart" ? "page" : undefined}
            onClick={() => {
              triggerHaptic("selection")
              setActiveTab("cart")
            }}
          >
            <div className="relative inline-flex items-center justify-center">
              <ShoppingCartIcon aria-hidden="true" className="size-7" />
              {cartSummary.count > 0 ? (
                <Badge
                  type="number"
                  mode="primary"
                  className="absolute left-4 -top-1.5 m-0 min-w-6 justify-center tabular-nums"
                >
                  {cartSummary.count}
                </Badge>
              ) : null}
            </div>
          </Tabbar.Item>
          <Tabbar.Item
            text="Order"
            selected={activeTab === "order"}
            aria-current={activeTab === "order" ? "page" : undefined}
            onClick={() => {
              triggerHaptic("selection")
              setActiveTab("order")
            }}
          >
            <div className="relative inline-flex items-center justify-center">
              <ReceiptTextIcon aria-hidden="true" className="size-7" />
              {activeOrder ? (
                <Badge
                  type="dot"
                  mode="primary"
                  className="absolute -right-2 -top-0.5 m-0"
                />
              ) : null}
            </div>
          </Tabbar.Item>
        </Tabbar>
      </div>

      <ProductDetailModal
        product={detailProduct}
        variantId={detailVariantId}
        imageIdx={detailImageIdx}
        currency={store.currency}
        platform={tg.platform}
        inTelegram={tg.inTelegram}
        cart={cart}
        cartCount={cartSummary.count}
        cartTotalMinor={cartSummary.totalMinor}
        onClose={() => {
          setDetailProductId(null)
          setDetailVariantId(null)
          setDetailImageIdx(0)
        }}
        onCheckout={() => {
          setDetailProductId(null)
          setDetailVariantId(null)
          setDetailImageIdx(0)
          setCheckoutOpen(true)
        }}
        onSelectVariant={setDetailVariantId}
        onSelectImage={setDetailImageIdx}
        onUpdateCart={updateCart}
      />

      <CheckoutModal
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        store={store}
        products={products}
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
        onSwitchVariant={switchCartVariant}
        onSubmit={(event) => void handleCheckoutSubmit(event)}
      />

      {snackbar ? (
        <Snackbar
          key={snackbar.id}
          duration={3200}
          className={cn(
            "hangbong-tma-snackbar",
            activeTab === "cart" &&
              cartSummary.items.length > 0 &&
              "hangbong-tma-snackbar-action"
          )}
          before={
            snackbar.tone === "warning" ? (
              <AlertTriangleIcon
                aria-hidden="true"
                className="hangbong-tma-tone-warning size-5"
              />
            ) : (
              <CheckIcon
                aria-hidden="true"
                className="hangbong-tma-tone-success size-5"
              />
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
